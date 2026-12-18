/**
 * Dedicated Web Worker for lightweight 2D block-matching optical flow.
 * Estimates screen-space camera pan/tilt displacement without blocking the UI thread.
 * NOTE: This estimates 2D pixel shift only — it is NOT 6DoF SLAM or 3D world odometry.
 */

interface FrameMessage {
  type: 'frame';
  width: number;
  height: number;
  luma: Uint8Array;
}

interface FlowResultMessage {
  type: 'flow';
  flowDx: number;
  flowDy: number;
  featureCount: number;
  insufficientFeatures: boolean;
}

let prevLuma: Uint8Array | null = null;
let prevW = 0;
let prevH = 0;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

self.onmessage = (event: MessageEvent<FrameMessage>) => {
  const msg = event.data;
  if (msg.type !== 'frame') return;

  const { width, height, luma } = msg;

  if (!prevLuma || prevW !== width || prevH !== height) {
    prevLuma = luma;
    prevW = width;
    prevH = height;
    const initReply: FlowResultMessage = {
      type: 'flow',
      flowDx: 0,
      flowDy: 0,
      featureCount: 0,
      insufficientFeatures: true,
    };
    self.postMessage(initReply);
    return;
  }

  const patchRadius = 2; // 5x5 patch
  const searchRadius = 6;
  const margin = patchRadius + searchRadius + 1;

  const gridCols = 6;
  const gridRows = 4;
  const cellW = Math.floor((width - margin * 2) / gridCols);
  const cellH = Math.floor((height - margin * 2) / gridRows);

  const dxList: number[] = [];
  const dyList: number[] = [];

  for (let gr = 0; gr < gridRows; gr++) {
    for (let gc = 0; gc < gridCols; gc++) {
      const startX = margin + gc * cellW;
      const startY = margin + gr * cellH;

      // Pick highest-gradient texture corner inside this cell
      let bestX = -1;
      let bestY = -1;
      let bestGrad = 28; // minimum contrast threshold to ignore flat walls

      for (let y = startY; y < startY + cellH; y += 2) {
        for (let x = startX; x < startX + cellW; x += 2) {
          const idx = y * width + x;
          const gx = Math.abs(prevLuma[idx + 1] - prevLuma[idx - 1]);
          const gy = Math.abs(prevLuma[idx + width] - prevLuma[idx - width]);
          const grad = gx + gy;
          if (grad > bestGrad) {
            bestGrad = grad;
            bestX = x;
            bestY = y;
          }
        }
      }

      if (bestX === -1) continue;

      // Block-matching search in current frame
      let bestSad = Number.POSITIVE_INFINITY;
      let secondSad = Number.POSITIVE_INFINITY;
      let bestDx = 0;
      let bestDy = 0;

      for (let dy = -searchRadius; dy <= searchRadius; dy++) {
        for (let dx = -searchRadius; dx <= searchRadius; dx++) {
          let sad = 0;
          for (let py = -patchRadius; py <= patchRadius; py++) {
            const pRow = (bestY + py) * width + bestX;
            const cRow = (bestY + py + dy) * width + (bestX + dx);
            for (let px = -patchRadius; px <= patchRadius; px++) {
              sad += Math.abs(prevLuma[pRow + px] - luma[cRow + px]);
            }
          }
          if (sad < bestSad) {
            secondSad = bestSad;
            bestSad = sad;
            bestDx = dx;
            bestDy = dy;
          } else if (sad < secondSad) {
            secondSad = sad;
          }
        }
      }

      // Reject ambiguous matches (low uniqueness or high residual)
      if (bestSad < 420 && secondSad > bestSad * 1.05) {
        dxList.push(bestDx);
        dyList.push(bestDy);
      }
    }
  }

  prevLuma = luma;
  prevW = width;
  prevH = height;

  const featureCount = dxList.length;
  const insufficientFeatures = featureCount < 4;

  const reply: FlowResultMessage = {
    type: 'flow',
    flowDx: insufficientFeatures ? 0 : median(dxList) / width,
    flowDy: insufficientFeatures ? 0 : median(dyList) / height,
    featureCount,
    insufficientFeatures,
  };

  self.postMessage(reply);
};
