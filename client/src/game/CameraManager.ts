import type { CameraPermissionStatus } from '@shared/types';

export interface CameraStartResult {
  status: CameraPermissionStatus;
  resolutionLabel: string | null;
  errorMessage: string | null;
}

/**
 * Manages live camera capture via standard browser `navigator.mediaDevices.getUserMedia()`.
 * Isolated from Three.js rendering and multiplayer networking.
 */
export class CameraManager {
  private stream: MediaStream | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private status: CameraPermissionStatus = 'idle';

  getStatus(): CameraPermissionStatus {
    return this.status;
  }

  getStream(): MediaStream | null {
    return this.stream;
  }

  getVideoElement(): HTMLVideoElement | null {
    return this.videoElement;
  }

  async start(videoElement: HTMLVideoElement): Promise<CameraStartResult> {
    this.stop();
    this.videoElement = videoElement;

    if (typeof window === 'undefined' || !window.isSecureContext) {
      this.status = 'insecure-context';
      return {
        status: 'insecure-context',
        resolutionLabel: null,
        errorMessage:
          'Camera access requires HTTPS in production (or localhost during development).',
      };
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.status = 'error';
      return {
        status: 'error',
        resolutionLabel: null,
        errorMessage:
          'This browser does not support navigator.mediaDevices.getUserMedia().',
      };
    }

    this.status = 'requesting';

    try {
      // Prefer rear camera and cap framerate at 30fps to conserve mobile battery
      const stream = await this.acquireStreamWithFallback();
      this.stream = stream;

      videoElement.playsInline = true;
      videoElement.muted = true;
      videoElement.autoplay = true;
      videoElement.setAttribute('playsinline', '');
      videoElement.setAttribute('muted', '');
      videoElement.srcObject = stream;

      try {
        await videoElement.play();
      } catch {
        // Ignore benign play() interruption races if user exits immediately
      }

      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings?.();
      const resolutionLabel =
        settings?.width && settings?.height
          ? `${settings.width}×${settings.height}`
          : 'Live Rear Camera';

      this.status = 'granted';
      return {
        status: 'granted',
        resolutionLabel,
        errorMessage: null,
      };
    } catch (err) {
      const error = err as DOMException | Error;
      const name = error?.name ?? 'Error';

      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        this.status = 'denied';
        return {
          status: 'denied',
          resolutionLabel: null,
          errorMessage:
            'Camera permission was denied. Allow camera access in Safari/Chrome site settings and tap Retry.',
        };
      }

      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        this.status = 'no-camera';
        return {
          status: 'no-camera',
          resolutionLabel: null,
          errorMessage:
            'No camera hardware was detected on this device.',
        };
      }

      this.status = 'error';
      return {
        status: 'error',
        resolutionLabel: null,
        errorMessage:
          error?.message || `Unable to access camera (${name}).`,
      };
    }
  }

  private async acquireStreamWithFallback(): Promise<MediaStream> {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      });
    } catch (err) {
      const name = (err as DOMException)?.name;
      if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
            audio: false,
          });
        } catch {
          return await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }
      throw err;
    }
  }

  stop(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.srcObject = null;
      this.videoElement = null;
    }
    this.status = 'idle';
  }
}
