import { FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';
import type { PersonDetectionStatus, RawPersonDetection } from './types';

const WASM_BASE_PATH = '/mediapipe/wasm';
const MODEL_ASSET_PATH = '/mediapipe/models/efficientdet_lite0.tflite';

export interface DetectorRunResult {
  ranInference: boolean;
  detections: RawPersonDetection[];
  inferenceMs: number;
}

/**
 * Wraps MediaPipe Tasks Vision ObjectDetector filtered strictly to "person".
 * Produces 2D screen-space bounding boxes only (NOT 3D world coordinates).
 */
export class PersonDetector {
  private detector: ObjectDetector | null = null;
  private status: PersonDetectionStatus = 'idle';
  private backend: 'GPU' | 'CPU' | 'none' = 'none';
  private errorMessage: string | null = null;

  private lastVideoTime = -1;
  private lastInferAtMs = 0;
  private adaptiveMinIntervalMs = 85; // ~12 FPS default for mobile efficiency
  private disposed = false;

  getStatus(): PersonDetectionStatus {
    return this.status;
  }

  getBackend(): 'GPU' | 'CPU' | 'none' {
    return this.backend;
  }

  getError(): string | null {
    return this.errorMessage;
  }

  getTargetIntervalMs(): number {
    return this.adaptiveMinIntervalMs;
  }

  async init(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.detector) return true;

    if (typeof WebAssembly !== 'object') {
      this.status = 'unavailable';
      this.errorMessage = 'WebAssembly is not supported in this browser.';
      return false;
    }

    this.status = 'loading';
    this.errorMessage = null;

    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_BASE_PATH);
      if (this.disposed) return false;

      // Try GPU delegate first for mobile battery efficiency, fall back to CPU
      try {
        this.detector = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_ASSET_PATH,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          categoryAllowlist: ['person'],
          scoreThreshold: 0.42,
          maxResults: 6,
        });
        this.backend = 'GPU';
      } catch {
        if (this.disposed) return false;
        this.detector = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_ASSET_PATH,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          categoryAllowlist: ['person'],
          scoreThreshold: 0.42,
          maxResults: 6,
        });
        this.backend = 'CPU';
      }

      if (this.disposed) {
        this.detector.close();
        this.detector = null;
        return false;
      }

      this.status = 'active';
      return true;
    } catch (err) {
      this.status = 'error';
      this.backend = 'none';
      this.errorMessage =
        err instanceof Error
          ? err.message
          : 'Failed to initialize MediaPipe person detector.';
      return false;
    }
  }

  detect(
    video: HTMLVideoElement,
    viewportWidth: number,
    viewportHeight: number,
    nowMs: number,
  ): DetectorRunResult {
    if (
      this.disposed ||
      !this.detector ||
      this.status !== 'active' ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return { ranInference: false, detections: [], inferenceMs: 0 };
    }

    // Throttle detection cadence adaptively to avoid overheating / UI stalls
    if (nowMs - this.lastInferAtMs < this.adaptiveMinIntervalMs) {
      return { ranInference: false, detections: [], inferenceMs: 0 };
    }

    if (video.currentTime === this.lastVideoTime) {
      return { ranInference: false, detections: [], inferenceMs: 0 };
    }

    this.lastVideoTime = video.currentTime;
    this.lastInferAtMs = nowMs;

    const t0 = performance.now();
    const result = this.detector.detectForVideo(video, nowMs);
    const inferenceMs = Math.max(0.1, performance.now() - t0);

    // Adapt throttle on slower mobile devices
    if (inferenceMs > 65) {
      this.adaptiveMinIntervalMs = Math.min(220, Math.round(inferenceMs * 2.2));
    } else if (inferenceMs < 25) {
      this.adaptiveMinIntervalMs = 80;
    } else {
      this.adaptiveMinIntervalMs = 110;
    }

    const detections = this.projectObjectCoverDetections(
      result.detections ?? [],
      video.videoWidth,
      video.videoHeight,
      Math.max(1, viewportWidth),
      Math.max(1, viewportHeight),
    );

    return {
      ranInference: true,
      detections,
      inferenceMs,
    };
  }

  /**
   * Maps pixel coordinates from source video into normalized [0..1] screen
   * coordinates matching CSS `object-fit: cover`.
   */
  private projectObjectCoverDetections(
    rawDetections: Array<{
      boundingBox?: {
        originX: number;
        originY: number;
        width: number;
        height: number;
      };
      categories?: Array<{ score?: number; categoryName?: string }>;
    }>,
    videoW: number,
    videoH: number,
    viewW: number,
    viewH: number,
  ): RawPersonDetection[] {
    const scale = Math.max(viewW / videoW, viewH / videoH);
    const scaledW = videoW * scale;
    const scaledH = videoH * scale;
    const offsetX = (viewW - scaledW) / 2;
    const offsetY = (viewH - scaledH) / 2;

    const projected: RawPersonDetection[] = [];

    for (const det of rawDetections) {
      const box = det.boundingBox;
      if (!box) continue;

      const confidence = det.categories?.[0]?.score ?? 0;
      if (confidence < 0.4) continue;

      const screenX = box.originX * scale + offsetX;
      const screenY = box.originY * scale + offsetY;
      const screenW = box.width * scale;
      const screenH = box.height * scale;

      const xMin = Math.max(0, Math.min(1, screenX / viewW));
      const yMin = Math.max(0, Math.min(1, screenY / viewH));
      const xMax = Math.max(0, Math.min(1, (screenX + screenW) / viewW));
      const yMax = Math.max(0, Math.min(1, (screenY + screenH) / viewH));

      const width = xMax - xMin;
      const height = yMax - yMin;

      if (width < 0.02 || height < 0.04) continue;

      projected.push({
        xMin,
        yMin,
        width,
        height,
        confidence,
      });
    }

    return projected;
  }

  setPaused(paused: boolean): void {
    if (this.status === 'active' && paused) {
      this.status = 'paused';
    } else if (this.status === 'paused' && !paused && this.detector) {
      this.status = 'active';
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.detector) {
      try {
        this.detector.close();
      } catch {
        // Ignore double-close
      }
      this.detector = null;
    }
    this.status = 'idle';
    this.backend = 'none';
  }
}
