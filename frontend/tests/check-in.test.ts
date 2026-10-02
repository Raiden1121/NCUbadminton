import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const checkInSource = readFileSync(
  new URL("../src/pages/CheckInPage.tsx", import.meta.url),
  "utf8",
);

describe("admin QR scanner", () => {
  it("uses the cross-browser QR scanner instead of the native BarcodeDetector API", () => {
    expect(checkInSource).toContain('from "../lib/qr-scanner.js"');
    expect(checkInSource).toContain("createQrScanner");
    expect(checkInSource).not.toContain("BarcodeDetector");
    expect(checkInSource).not.toContain("requestAnimationFrame");
  });

  it("keeps manual confirmation and stops the scanner across lifecycle states", () => {
    expect(checkInSource).toContain("await scanner.start(");
    expect(checkInSource).toContain("setQrToken(value)");
    expect(checkInSource).toContain("scannerRef.current?.stop();");
    expect(checkInSource).toContain("useEffect(() => () => stopCamera(), []);");
    expect(checkInSource).toContain("checkInByQr");
    expect(checkInSource).toContain('placeholder="貼上會員 QR token"');
  });
});
