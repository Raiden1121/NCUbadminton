import { useEffect, useRef, useState, type FormEvent } from "react";
import { ScanLine } from "lucide-react";
import { ApiClientError, checkInByQr } from "../lib/api-client.js";
import { createQrScanner, type QrScanner } from "../lib/qr-scanner.js";

function resultMessage(
  method: "TOKEN" | "CASH" | "ADMIN_EXEMPT",
  tokenAmount: number,
  cashAmount: number,
  nextBalance: number,
): string {
  if (method === "ADMIN_EXEMPT") return "管理員報到完成。";
  if (method === "CASH")
    return `報到完成，現金 ${cashAmount} 元；會員 Token 餘額維持 ${nextBalance}。`;
  return `報到完成，扣除 ${tokenAmount} Token；剩餘 ${nextBalance} Token。`;
}

export function CheckInPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<QrScanner | null>(null);
  const scanSessionRef = useRef(0);
  const startingRef = useRef(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraMessage, setCameraMessage] = useState(
    "按下開始掃描後，允許瀏覽器使用手機相機。",
  );
  const [qrToken, setQrToken] = useState("");
  const [status, setStatus] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function stopCamera() {
    scanSessionRef.current += 1;
    startingRef.current = false;
    scannerRef.current?.stop();
    const video = videoRef.current;
    video?.pause();
    if (video) video.srcObject = null;
    setCameraActive(false);
  }

  useEffect(() => () => stopCamera(), []);

  async function startCamera() {
    setStatus(null);
    if (startingRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraMessage("此裝置無法取得相機，請改用下方手動輸入 QR token。");
      return;
    }
    const video = videoRef.current;
    if (!video) {
      setCameraMessage("找不到相機預覽元件，請重新整理後再試。");
      return;
    }
    const session = scanSessionRef.current + 1;
    scanSessionRef.current = session;
    startingRef.current = true;
    setCameraMessage("正在開啟相機…");
    try {
      const scanner = (scannerRef.current ??= createQrScanner());
      await scanner.start(
        video,
        (value) => {
          if (scanSessionRef.current !== session) return;
          setQrToken(value);
          setCameraMessage("已讀取 QR Code，請確認後按下報到。");
          stopCamera();
        },
        () => {
          if (scanSessionRef.current !== session) return;
          setCameraMessage("相機讀取失敗，請改用下方手動輸入。");
          stopCamera();
        },
      );
      if (scanSessionRef.current !== session) {
        return;
      }
      setCameraActive(true);
      setCameraMessage("請將會員 QR Code 對準框內。");
    } catch {
      if (scanSessionRef.current !== session) return;
      setCameraMessage("無法開啟相機，請確認權限後重試，或改用手動輸入。");
      stopCamera();
    } finally {
      if (scanSessionRef.current === session) startingRef.current = false;
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!qrToken.trim()) return;
    setSubmitting(true);
    setStatus(null);
    try {
      const result = await checkInByQr(
        { qrToken: qrToken.trim() },
        globalThis.crypto.randomUUID(),
      );
      setStatus({
        kind: "success",
        message: resultMessage(
          result.method,
          result.tokenAmount,
          result.cashAmount,
          result.nextBalance,
        ),
      });
      setQrToken("");
    } catch (error) {
      setStatus({
        kind: "error",
        message:
          error instanceof ApiClientError
            ? error.message
            : "報到失敗，請稍後再試。",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page-stack narrow-page">
      <section className="page-heading">
        <div>
          <span className="eyebrow">ADMIN CHECK-IN</span>
          <h2>掃描 QR Code</h2>
          <p>由 Admin 掃描會員報到碼；若 Token 不足，系統會整筆改記現金。</p>
        </div>
      </section>
      <section className="panel scanner-panel">
        <div className="scanner-frame">
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="QR Code 相機預覽"
          />
          {!cameraActive && (
            <button
              className="scanner-placeholder"
              type="button"
              onClick={() => void startCamera()}
            >
              <span className="scanner-placeholder-icon">
                <ScanLine aria-hidden="true" size={30} />
              </span>
              <strong>準備掃描會員 QR</strong>
              <p>{cameraMessage}</p>
              <span className="scanner-placeholder-cta">點擊此處開始掃描</span>
            </button>
          )}
          {cameraActive && (
            <span className="scanner-corners" aria-hidden="true" />
          )}
        </div>
        <div className="scanner-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={() => {
              if (cameraActive) stopCamera();
              else void startCamera();
            }}
          >
            {cameraActive ? "停止相機" : "開始掃描"}
          </button>
          <span className="form-help">相機不可用時，可直接貼上 QR token。</span>
        </div>
      </section>
      <section className="panel scanner-manual-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">MANUAL FALLBACK</span>
            <h3>手動輸入 QR token</h3>
          </div>
        </div>
        <form className="scanner-form" onSubmit={submit}>
          <label className="form-field">
            <span>QR token</span>
            <input
              value={qrToken}
              onChange={(event) => setQrToken(event.target.value)}
              placeholder="貼上會員 QR token"
              autoComplete="off"
              required
            />
          </label>
          <button
            className="button button-primary"
            type="submit"
            disabled={submitting || !qrToken.trim()}
          >
            {submitting ? "報到中…" : "確認報到"}
          </button>
        </form>
        {status && (
          <div
            className={
              status.kind === "error" ? "inline-error" : "inline-success"
            }
            role={status.kind === "error" ? "alert" : "status"}
          >
            {status.message}
          </div>
        )}
      </section>
    </div>
  );
}
