import { useEffect, useRef, useState, type FormEvent } from "react";
import { ScanLine } from "lucide-react";
import { ApiClientError, checkInByQr } from "../lib/api-client.js";

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorConstructorLike {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
}

declare global {
  interface Window {
    BarcodeDetector?: BarcodeDetectorConstructorLike;
  }
}

function resultMessage(method: "TOKEN" | "CASH" | "ADMIN_EXEMPT", tokenAmount: number, cashAmount: number, nextBalance: number): string {
  if (method === "ADMIN_EXEMPT") return "管理員報到完成。";
  if (method === "CASH") return `報到完成，現金 ${cashAmount} 元；會員 Token 餘額維持 ${nextBalance}。`;
  return `報到完成，扣除 ${tokenAmount} Token；剩餘 ${nextBalance} Token。`;
}

export function CheckInPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationRef = useRef<number | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraMessage, setCameraMessage] = useState("按下開始掃描後，允許瀏覽器使用手機相機。");
  const [qrToken, setQrToken] = useState("");
  const [status, setStatus] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function stopCamera() {
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    animationRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraActive(false);
  }

  useEffect(() => () => stopCamera(), []);

  async function scanFrame(detector: BarcodeDetectorLike): Promise<void> {
    const video = videoRef.current;
    if (!video || !streamRef.current) return;
    try {
      const results = await detector.detect(video);
      const value = results.find((result) => result.rawValue?.trim())?.rawValue?.trim();
      if (value) {
        setQrToken(value);
        setCameraMessage("已讀取 QR Code，請確認後按下報到。");
        stopCamera();
        return;
      }
    } catch {
      setCameraMessage("相機讀取失敗，請改用下方手動輸入。");
      stopCamera();
      return;
    }
    animationRef.current = requestAnimationFrame(() => void scanFrame(detector));
  }

  async function startCamera() {
    setStatus(null);
    if (!window.BarcodeDetector) {
      setCameraMessage("此瀏覽器不支援直接掃描，請改用下方手動輸入 QR token。");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraMessage("此裝置無法取得相機，請改用下方手動輸入 QR token。");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      if (!videoRef.current) return;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setCameraActive(true);
      setCameraMessage("請將會員 QR Code 對準框內。");
      void scanFrame(new window.BarcodeDetector({ formats: ["qr_code"] }));
    } catch {
      setCameraMessage("無法開啟相機，請確認權限後重試，或改用手動輸入。");
      stopCamera();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!qrToken.trim()) return;
    setSubmitting(true);
    setStatus(null);
    try {
      const result = await checkInByQr({ qrToken: qrToken.trim() }, globalThis.crypto.randomUUID());
      setStatus({ kind: "success", message: resultMessage(result.method, result.tokenAmount, result.cashAmount, result.nextBalance) });
      setQrToken("");
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof ApiClientError ? error.message : "報到失敗，請稍後再試。" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page-stack narrow-page">
      <section className="page-heading"><div><span className="eyebrow">ADMIN CHECK-IN</span><h2>掃描 QR Code</h2><p>由 Admin 掃描會員報到碼；若 Token 不足，系統會整筆改記現金。</p></div></section>
      <section className="panel scanner-panel">
        <div className="scanner-frame"><video ref={videoRef} muted playsInline aria-label="QR Code 相機預覽" />{!cameraActive && <button className="scanner-placeholder" type="button" onClick={() => void startCamera()}><span className="scanner-placeholder-icon"><ScanLine aria-hidden="true" size={30} /></span><strong>準備掃描會員 QR</strong><p>{cameraMessage}</p><span className="scanner-placeholder-cta">點擊此處開始掃描</span></button>}{cameraActive && <span className="scanner-corners" aria-hidden="true" />}</div>
        <div className="scanner-actions"><button className="button button-secondary" type="button" onClick={() => { if (cameraActive) stopCamera(); else void startCamera(); }}>{cameraActive ? "停止相機" : "開始掃描"}</button><span className="form-help">相機不可用時，可直接貼上 QR token。</span></div>
      </section>
      <section className="panel scanner-manual-panel">
        <div className="panel-heading"><div><span className="eyebrow">MANUAL FALLBACK</span><h3>手動輸入 QR token</h3></div></div>
        <form className="scanner-form" onSubmit={submit}><label className="form-field"><span>QR token</span><input value={qrToken} onChange={(event) => setQrToken(event.target.value)} placeholder="貼上會員 QR token" autoComplete="off" required /></label><button className="button button-primary" type="submit" disabled={submitting || !qrToken.trim()}>{submitting ? "報到中…" : "確認報到"}</button></form>
        {status && <div className={status.kind === "error" ? "inline-error" : "inline-success"} role={status.kind === "error" ? "alert" : "status"}>{status.message}</div>}
      </section>
    </div>
  );
}
