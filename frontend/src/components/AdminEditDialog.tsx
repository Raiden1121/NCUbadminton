import { useState, type FormEvent, type ReactNode } from "react";
import type { CashLedgerEntry, Competition, CourtSession } from "@ncu-mis-badminton/api-contract";
import type { AdminCashCorrectionInput, AdminCompetitionInput, AdminCourtSessionInput } from "../lib/api-client.js";
import { toIsoDate, toIsoDateHour, toIsoDateTime } from "../lib/admin-operations.js";

const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));

function localDate(value: string): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function localHour(value: string): string {
  return String(new Date(value).getHours()).padStart(2, "0");
}

function localDateTime(value: string): string {
  const date = new Date(value);
  return `${localDate(value)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function DialogShell({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="admin-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-edit-title"><div className="panel-heading"><div><span className="eyebrow">EDIT RECORD</span><h3 id="admin-edit-title">{title}</h3></div><button className="icon-button" type="button" onClick={onClose} aria-label="關閉編輯">×</button></div>{children}</section></div>;
}

export function EditSessionDialog({ session, pending, onSave, onClose }: { session: CourtSession; pending: boolean; onSave: (input: AdminCourtSessionInput) => void; onClose: () => void }) {
  const [startsDate, setStartsDate] = useState(localDate(session.startsAt));
  const [startsHour, setStartsHour] = useState(localHour(session.startsAt));
  const [endsDate, setEndsDate] = useState(localDate(session.endsAt));
  const [endsHour, setEndsHour] = useState(localHour(session.endsAt));
  const [courtCount, setCourtCount] = useState(String(session.courtCount));
  function submit(event: FormEvent) { event.preventDefault(); onSave({ startsAt: toIsoDateHour(startsDate, startsHour), endsAt: toIsoDateHour(endsDate, endsHour), courtCount: Number(courtCount) }); }
  return <DialogShell title="編輯場次" onClose={onClose}><form className="dialog-form" onSubmit={submit}><div className="form-grid"><label className="form-field"><span>開始日期</span><input type="date" value={startsDate} onChange={(event) => setStartsDate(event.target.value)} required /></label><label className="form-field"><span>開始整點</span><select value={startsHour} onChange={(event) => setStartsHour(event.target.value)}>{hours.map((hour) => <option key={hour}>{hour}</option>)}</select></label><label className="form-field"><span>結束日期</span><input type="date" value={endsDate} onChange={(event) => setEndsDate(event.target.value)} required /></label><label className="form-field"><span>結束整點</span><select value={endsHour} onChange={(event) => setEndsHour(event.target.value)}>{hours.map((hour) => <option key={hour}>{hour}</option>)}</select></label><label className="form-field"><span>球場數</span><input type="number" min="1" max="100" value={courtCount} onChange={(event) => setCourtCount(event.target.value)} required /></label></div><p className="form-help">單一場次固定 1 小時；容量會依球場數自動計算，每面固定 8 人。要建立 2 小時，請從新增場次填寫完整區間。</p><div className="dialog-actions"><button className="button button-secondary" type="button" onClick={onClose}>取消</button><button className="button button-primary" type="submit" disabled={pending}>{pending ? "儲存中…" : "儲存場次"}</button></div></form></DialogShell>;
}

export function EditCompetitionDialog({ competition, pending, onSave, onClose }: { competition: Competition; pending: boolean; onSave: (input: AdminCompetitionInput) => void; onClose: () => void }) {
  const [form, setForm] = useState({ title: competition.title, category: competition.category, description: competition.description, startsAt: localDate(competition.startsAt), location: competition.location ?? "", registrationUrl: competition.registrationUrl ?? "", publish: Boolean(competition.publishedAt) });
  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) { setForm((current) => ({ ...current, [key]: value })); }
  function submit(event: FormEvent) { event.preventDefault(); onSave({ title: form.title.trim(), category: form.category.trim(), description: form.description.trim(), startsAt: toIsoDate(form.startsAt), publish: form.publish, ...(form.location.trim() ? { location: form.location.trim() } : {}), ...(form.registrationUrl.trim() ? { registrationUrl: form.registrationUrl.trim() } : {}) }); }
  return <DialogShell title="編輯比賽公告" onClose={onClose}><form className="dialog-form" onSubmit={submit}><div className="form-grid"><label className="form-field form-field-wide"><span>比賽名稱</span><input value={form.title} onChange={(event) => update("title", event.target.value)} required /></label><label className="form-field"><span>分類</span><input value={form.category} onChange={(event) => update("category", event.target.value)} required /></label><label className="form-field"><span>比賽日期</span><input type="date" value={form.startsAt} onChange={(event) => update("startsAt", event.target.value)} required /></label><label className="form-field"><span>地點</span><input value={form.location} onChange={(event) => update("location", event.target.value)} /></label><label className="form-field"><span>報名連結</span><input type="url" value={form.registrationUrl} onChange={(event) => update("registrationUrl", event.target.value)} /></label><label className="form-field form-field-wide"><span>比賽說明</span><textarea rows={4} value={form.description} onChange={(event) => update("description", event.target.value)} required /></label></div><label className="checkbox-field"><input type="checkbox" checked={form.publish} onChange={(event) => update("publish", event.target.checked)} /><span>發布公告</span></label><div className="dialog-actions"><button className="button button-secondary" type="button" onClick={onClose}>取消</button><button className="button button-primary" type="submit" disabled={pending}>{pending ? "儲存中…" : "儲存公告"}</button></div></form></DialogShell>;
}

export function EditCashDialog({ entry, pending, onSave, onClose }: { entry: CashLedgerEntry; pending: boolean; onSave: (input: AdminCashCorrectionInput) => void; onClose: () => void }) {
  const [form, setForm] = useState({ kind: entry.kind, amount: String(entry.amount), description: entry.description ?? "", occurredAt: localDateTime(entry.occurredAt), reason: "" });
  function submit(event: FormEvent) { event.preventDefault(); onSave({ kind: form.kind, amount: Number(form.amount), ...(entry.userId ? { userId: entry.userId } : {}), ...(form.description.trim() ? { description: form.description.trim() } : {}), occurredAt: toIsoDateTime(form.occurredAt), reason: form.reason.trim() }); }
  return <DialogShell title="更正現金帳" onClose={onClose}><form className="dialog-form" onSubmit={submit}><p className="form-help">原帳會保留並標記作廢，再建立一筆更正帳；這樣付款與稽核紀錄仍可追蹤。</p><div className="form-grid"><label className="form-field"><span>帳務項目</span><select value={form.kind} onChange={(event) => setForm((current) => ({ ...current, kind: event.target.value as typeof current.kind }))}><option value="TOKEN_TOPUP">會員 Token 加值</option><option value="BALL_PURCHASE">買球</option><option value="COURT_RENTAL">場租</option><option value="OTHER_INCOME">其他收入</option><option value="OTHER_EXPENSE">其他支出</option></select></label><label className="form-field"><span>金額</span><input type="number" min="1" value={form.amount} onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))} required /></label><label className="form-field"><span>發生時間</span><input type="datetime-local" value={form.occurredAt} onChange={(event) => setForm((current) => ({ ...current, occurredAt: event.target.value }))} required /></label><label className="form-field form-field-wide"><span>備註</span><input value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></label><label className="form-field form-field-wide"><span>更正原因</span><input value={form.reason} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} required /></label></div><div className="dialog-actions"><button className="button button-secondary" type="button" onClick={onClose}>取消</button><button className="button button-primary" type="submit" disabled={pending || !form.reason.trim()}>{pending ? "更正中…" : "建立更正帳"}</button></div></form></DialogShell>;
}
