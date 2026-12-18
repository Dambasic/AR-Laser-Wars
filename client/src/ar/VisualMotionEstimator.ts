/**
 * Samples low-resolution luma frames from the active camera video and dispatches
 * them to a Web Worker for non-blocking 2D visual optical-flow estimation.
 */
export interface VisualFlowSample {
  flowDx: number;
  flowDy: number;
  featureCount: number;
  insufficientFeatures: boolean;
  workerActive: boolean;
}

export class VisualMotionEstimator {
  private readonly sampleWidth = 96;
  private readonly sampleHeight = 54;
  private readonly sampleIntervalMs = 100; // 10 Hz lightweight sampling

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private worker: Worker | null = null;
  private lastSampleMs = 0;
  private workerBusy = false;
  private disposed = false;

  private latest: VisualFlowSample = {
    flowDx: 0,
    flowDy: 0,
    featureCount: 0,
    insufficientFeatures: true,
    workerActive: false,
  };

  init(): void {
    if (this.disposed || typeof document === 'undefined') return;

    this.canvas = document.createElement('canvas');
    this.canvas.width = this.sampleWidth;
    this.canvas.height = this.sampleHeight;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });

    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(
          new URL('./motionWorker.ts', import.meta.url),
          { type: 'module' },
        );
        this.worker.onmessage = (event: MessageEvent<{
          type: string;
          flowDx: number;
          flowDy: number;
          featureCount: number;
          insufficientFeatures: boolean;
        }>) => {
          this.workerBusy = false;
          if (event.data?.type === 'flow') {
            this.latest = {
              flowDx: event.data.flowDx,
              flowDy: event.data.flowDy,
              featureCount: event.data.featureCount,
              insufficientFeatures: event.data.insufficientFeatures,
              workerActive: true,
            };
          }
        };
        this.worker.onerror = () => {
          this.workerBusy = false;
          this.latest.workerActive = false;
        };
        this.latest.workerActive = true;
      } catch {
        this.worker = null;
        this.latest.workerActive = false;
      }
    }
  }

  sample(video: HTMLVideoElement, nowMs: number): VisualFlowSample {
    if (
      this.disposed ||
      !this.worker ||
      !this.ctx ||
      this.workerBusy ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      nowMs - this.lastSampleMs < this.sampleIntervalMs
    ) {
      return this.latest;
    }

    this.lastSampleMs = nowMs;
    this.ctx.drawImage(video, 0, 0, this.sampleWidth, this.sampleHeight);
    const img = this.ctx.getImageData(0, 0, this.sampleWidth, this.sampleHeight);
    const rgba = img.data;
    const total = this.sampleWidth * this.sampleHeight;
    const luma = new Uint8Array(total);

    for (let i = 0, p = 0; i < total; i++, p += 4) {
      // Fast integer luminance approximation
      luma[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    }

    this.workerBusy = true;
    this.worker.postMessage(
      {
        type: 'frame',
        width: this.sampleWidth,
        height: this.sampleHeight,
        luma,
      },
      [luma.buffer],
    );

    return this.latest;
  }

  getLatest(): VisualFlowSample {
    return this.latest;
  }

  dispose(): void {
    this.disposed = true;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.ctx = null;
    this.canvas = null;
    this.workerBusy = false;
  }
}
