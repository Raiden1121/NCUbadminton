import { CreditCard, X } from "lucide-react";
import type { ReservationPaymentPreference } from "../lib/api-client.js";

export function ReservationPaymentDialog({
  pending,
  onConfirm,
  onClose,
}: {
  pending: boolean;
  onConfirm: (paymentPreference: ReservationPaymentPreference) => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="reservation-dialog" role="dialog" aria-modal="true" aria-labelledby="reservation-payment-title">
        <div className="reservation-dialog-heading">
          <div className="dialog-icon dialog-icon-blue" aria-hidden="true"><CreditCard size={22} /></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="關閉付款方式"><X size={20} /></button>
        </div>
        <span className="eyebrow">PAYMENT PREFERENCE</span>
        <h3 id="reservation-payment-title">選擇報到付款方式</h3>
        <p className="reservation-dialog-copy">預約時只記錄你的選擇，報到時才會收費。若選擇 Token 但餘額不足，將整筆改收現金。</p>
        <div className="payment-choice-list">
          <button className="payment-choice" type="button" onClick={() => onConfirm("TOKEN")} disabled={pending}>
            <span className="payment-choice-mark" aria-hidden="true">T</span>
            <span><strong>使用 Token</strong><small>報到時從社團錢包扣款</small></span>
          </button>
          <button className="payment-choice" type="button" onClick={() => onConfirm("CASH")} disabled={pending}>
            <span className="payment-choice-mark payment-choice-mark-cash" aria-hidden="true">$</span>
            <span><strong>現金付款</strong><small>報到時直接交現金給管理員</small></span>
          </button>
        </div>
        {pending && <p className="form-help">預約送出中…</p>}
      </section>
    </div>
  );
}
