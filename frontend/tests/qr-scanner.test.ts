import { describe, expect, it, vi } from "vitest";
import { NotFoundException } from "@zxing/library";
import type { BrowserQRCodeReader, IScannerControls } from "@zxing/browser";
import {
  createQrScanner,
  type QrScannerReader,
} from "../src/lib/qr-scanner.js";

describe("QR scanner adapter", () => {
  it("uses the rear camera and forwards a decoded token", async () => {
    const controls = { stop: vi.fn() };
    let decodeCallback:
      Parameters<BrowserQRCodeReader["decodeFromConstraints"]>[2] | undefined;
    const reader: QrScannerReader = {
      decodeFromConstraints: vi.fn(async (constraints, video, callback) => {
        expect(constraints).toEqual({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        expect(video).toBe(videoElement);
        decodeCallback = callback;
        return controls;
      }),
    };
    const videoElement = {} as HTMLVideoElement;
    const onDetected = vi.fn();

    const scanner = createQrScanner(reader);
    await expect(scanner.start(videoElement, onDetected)).resolves.toBe(
      controls,
    );

    decodeCallback?.(
      { getText: () => "  opaque-qr-token  " } as never,
      undefined,
      controls,
    );

    expect(onDetected).toHaveBeenCalledWith("opaque-qr-token");
  });

  it("does not forward an empty decoded value", async () => {
    let decodeCallback:
      Parameters<BrowserQRCodeReader["decodeFromConstraints"]>[2] | undefined;
    const reader: QrScannerReader = {
      decodeFromConstraints: vi.fn(async (_constraints, _video, callback) => {
        decodeCallback = callback;
        return { stop: vi.fn() };
      }),
    };
    const onDetected = vi.fn();

    await createQrScanner(reader).start({} as HTMLVideoElement, onDetected);
    decodeCallback?.({ getText: () => "  " } as never, undefined, {
      stop: vi.fn(),
    });

    expect(onDetected).not.toHaveBeenCalled();
  });

  it("ignores ordinary decode misses but reports terminal decoder errors", async () => {
    let decodeCallback:
      Parameters<BrowserQRCodeReader["decodeFromConstraints"]>[2] | undefined;
    const reader: QrScannerReader = {
      decodeFromConstraints: vi.fn(async (_constraints, _video, callback) => {
        decodeCallback = callback;
        return { stop: vi.fn() };
      }),
    };
    const onError = vi.fn();
    const scanner = createQrScanner(reader);

    await scanner.start({} as HTMLVideoElement, vi.fn(), onError);
    decodeCallback?.(undefined, NotFoundException.getNotFoundInstance(), {
      stop: vi.fn(),
    });
    expect(onError).not.toHaveBeenCalled();

    const fatalError = new Error("decoder stopped");
    decodeCallback?.(undefined, fatalError as never, { stop: vi.fn() });
    expect(onError).toHaveBeenCalledWith(fatalError);
  });

  it("stops a pending camera start when the scanner is cancelled", async () => {
    let resolveStart: ((controls: IScannerControls) => void) | undefined;
    const reader: QrScannerReader = {
      decodeFromConstraints: vi.fn(
        () =>
          new Promise<IScannerControls>((resolve) => {
            resolveStart = resolve;
          }),
      ),
    };
    const scanner = createQrScanner(reader);
    const pendingStart = scanner.start({} as HTMLVideoElement, vi.fn());
    scanner.stop();

    const controls = { stop: vi.fn() };
    resolveStart?.(controls);

    await expect(pendingStart).resolves.toBe(controls);
    expect(controls.stop).toHaveBeenCalledOnce();
  });
});
