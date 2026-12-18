import type { RawPersonDetection, TrackedPerson } from './types';

function computeIoU(
  a: { xMin: number; yMin: number; width: number; height: number },
  b: { xMin: number; yMin: number; width: number; height: number },
): number {
  const ax2 = a.xMin + a.width;
  const ay2 = a.yMin + a.height;
  const bx2 = b.xMin + b.width;
  const by2 = b.yMin + b.height;

  const ix1 = Math.max(a.xMin, b.xMin);
  const iy1 = Math.max(a.yMin, b.yMin);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);

  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const inter = iw * ih;
  if (inter <= 0) return 0;

  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

function isCrosshairInside(box: {
  xMin: number;
  yMin: number;
  width: number;
  height: number;
}): boolean {
  const pad = 0.015;
  return (
    0.5 >= box.xMin - pad &&
    0.5 <= box.xMin + box.width + pad &&
    0.5 >= box.yMin - pad &&
    0.5 <= box.yMin + box.height + pad
  );
}

/**
 * Maintains temporary frame-to-frame IDs (P-01, P-02, ...) for 2D person detections
 * using IoU + centroid proximity matching and a brief lost-target grace window.
 */
export class PersonTracker {
  private tracks: TrackedPerson[] = [];
  private nextIdNumber = 1;
  private readonly lostGraceMs = 650;
  private readonly smoothingAlpha = 0.55;

  update(detections: RawPersonDetection[], nowMs: number): TrackedPerson[] {
    const matchedDetIndices = new Set<number>();
    const updatedTracks: TrackedPerson[] = [];

    // Greedy best-IoU + proximity matching against existing tracks
    for (const track of this.tracks) {
      let bestDetIdx = -1;
      let bestScore = 0;

      for (let i = 0; i < detections.length; i++) {
        if (matchedDetIndices.has(i)) continue;
        const det = detections[i];
        const iou = computeIoU(track, det);
        const detCx = det.xMin + det.width * 0.5;
        const detCy = det.yMin + det.height * 0.5;
        const dist = Math.hypot(detCx - track.centerX, detCy - track.centerY);

        // Combine IoU and proximity so fast camera pans still retain IDs briefly
        const proximityScore = Math.max(0, 1 - dist / 0.28);
        const score = iou * 0.72 + proximityScore * 0.28;

        if ((iou > 0.14 || dist < 0.16) && score > bestScore) {
          bestScore = score;
          bestDetIdx = i;
        }
      }

      if (bestDetIdx !== -1) {
        matchedDetIndices.add(bestDetIdx);
        const det = detections[bestDetIdx];
        const a = this.smoothingAlpha;

        const xMin = track.xMin * (1 - a) + det.xMin * a;
        const yMin = track.yMin * (1 - a) + det.yMin * a;
        const width = track.width * (1 - a) + det.width * a;
        const height = track.height * (1 - a) + det.height * a;

        updatedTracks.push({
          id: track.id,
          xMin,
          yMin,
          width,
          height,
          centerX: xMin + width * 0.5,
          centerY: yMin + height * 0.5,
          confidence: det.confidence,
          status: 'tracked',
          framesTracked: track.framesTracked + 1,
          missedMs: 0,
          lastSeenMs: nowMs,
          isCenteredInCrosshair: isCrosshairInside({ xMin, yMin, width, height }),
        });
      } else {
        const missedMs = nowMs - track.lastSeenMs;
        if (missedMs <= this.lostGraceMs) {
          updatedTracks.push({
            ...track,
            status: 'lost',
            missedMs,
            isCenteredInCrosshair: false,
          });
        }
      }
    }

    // Spawn temporary IDs for newly detected people
    for (let i = 0; i < detections.length; i++) {
      if (matchedDetIndices.has(i)) continue;
      const det = detections[i];
      const id = `P-${String(this.nextIdNumber++).padStart(2, '0')}`;
      if (this.nextIdNumber > 99) this.nextIdNumber = 1;

      updatedTracks.push({
        id,
        ...det,
        centerX: det.xMin + det.width * 0.5,
        centerY: det.yMin + det.height * 0.5,
        status: 'tracked',
        framesTracked: 1,
        missedMs: 0,
        lastSeenMs: nowMs,
        isCenteredInCrosshair: isCrosshairInside(det),
      });
    }

    this.tracks = updatedTracks;
    return this.tracks;
  }

  getTracks(): TrackedPerson[] {
    return this.tracks;
  }

  reset(): void {
    this.tracks = [];
  }
}
