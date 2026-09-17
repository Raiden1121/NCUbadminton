import { useEffect, useState } from "react";
import { QrCode, X } from "lucide-react";
import QRCode from "qrcode";
import type { Reservation } from "@ncu-mis-badminton/api-contract";

export function ReservationQrDialog({ reservation, onClose }: { reservation: Reservation; onClose: () => void }) {
  const [imageUrl, setImageUrl] = useState<string>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setImageUrl(undefined);
    setError(false);
    if (!reservation.qrToken) {
      setError(true);
      return () => { active = false; };
    }
    void QRCode.toDataURL(reservation.qrToken, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#00193c", light: "#ffffff" },
    }).then((url) => {
      if (active) setImageUrl(url);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => { active = false; };
  }, [reservation.qrToken]);

  const paymentLabel = reservation.paymentPreference === "CASH" ? "預約選擇：現金" : "預約選擇：Token";

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="reservation-dialog qr-dialog" role="dialog" aria-modal="true" aria-labelledby="reservation-qr-title">
        <div className="reservation-dialog-heading">
          <div className="dialog-icon dialog-icon-blue" aria-hidden="true"><QrCode size={22} /></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="關閉 QR Code"><X size={20} /></button>
        </div>
        <span className="eyebrow">CHECK-IN QR</span>
        <h3 id="reservation-qr-title">預約報到 QR Code</h3>
        <p className="reservation-dialog-copy">請於當天出示給管理員掃描。這組 QR 只包含不具識別性的報到代碼。</p>
        <div className="qr-code-frame" aria-live="polite">
          {imageUrl && <img src={imageUrl} alt="預約報到 QR Code" />}
          {!imageUrl && !error && <span>QR Code 產生中…</span>}
          {error && <span className="inline-error">目前無法產生 QR Code，請重新整理後再試。</span>}
        </div>
        <div className="qr-dialog-meta"><span>{paymentLabel}</span><span>{reservation.status === "WAITLISTED" ? "候補中，確認後即可報到" : "已確認"}</span></div>
      </section>
    </div>
  );
}
