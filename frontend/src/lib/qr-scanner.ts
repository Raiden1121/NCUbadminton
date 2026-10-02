import { BrowserQRCodeReader, type IScannerControls } from "@zxing/browser";
import {
  ChecksumException,
  FormatException,
  NotFoundException,
} from "@zxing/library";

export type QrDecodeCallback = Parameters<
  BrowserQRCodeReader["decodeFromConstraints"]
>[2];

export interface QrScannerReader {
  decodeFromConstraints(
    constraints: MediaStreamConstraints,
    preview: HTMLVideoElement,
    callback: QrDecodeCallback,
  ): Promise<IScannerControls>;
}

export interface QrScanner {
  start(
    video: HTMLVideoElement,
    onDetected: (value: string) => void,
    onError?: (error: unknown) => void,
  ): Promise<IScannerControls>;
  stop(): void;
}

const cameraConstraints: MediaStreamConstraints = {
  video: { facingMode: { ideal: "environment" } },
  audio: false,
};

export function createQrScanner(
  reader: QrScannerReader = new BrowserQRCodeReader(),
): QrScanner {
  let activeControls: IScannerControls | null = null;
  let startGeneration = 0;

  function stop() {
    startGeneration += 1;
    const controls = activeControls;
    activeControls = null;
    controls?.stop();
  }

  return {
    async start(video, onDetected, onError) {
      stop();
      const generation = startGeneration;
      const controls = await reader.decodeFromConstraints(
        cameraConstraints,
        video,
        (result, error) => {
          const value = result?.getText().trim();
          if (value) {
            onDetected(value);
            return;
          }
          if (
            error &&
            !(error instanceof NotFoundException) &&
            !(error instanceof ChecksumException) &&
            !(error instanceof FormatException)
          ) {
            onError?.(error);
          }
        },
      );
      if (generation !== startGeneration) {
        controls.stop();
        return controls;
      }
      activeControls = controls;
      return controls;
    },
    stop,
  };
}
