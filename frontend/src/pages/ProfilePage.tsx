import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { LogOut } from "lucide-react";
import { useCurrentUser } from "../lib/current-user.js";
import type { AuthenticatedOutletContext } from "../lib/auth-context.js";
import { isAdminRole } from "../lib/roles.js";
import { ApiClientError, redeemMembershipCode } from "../lib/api-client.js";
import { violationCyclePeriodLabel } from "../lib/violation-period.js";

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="profile-field">
      <span>{label}</span>
      <strong>{value || "尚未提供"}</strong>
    </div>
  );
}

function ViolationMetric({ label, count, limit }: { label: string; count: number; limit: number }) {
  const filledCount = Math.min(Math.max(count, 0), limit);
  return (
    <div className="violation-metric">
      <div className="violation-metric-heading">
        <span>{label}</span>
        <strong>{count} 次</strong>
      </div>
      <div className="violation-dots" role="img" aria-label={`${label} ${count} 次，共 ${limit} 次門檻`}>
        {Array.from({ length: limit }, (_, index) => <span className={`violation-dot ${index < filledCount ? "is-filled" : ""}`} key={`${label}-${index}`} aria-hidden="true" />)}
      </div>
    </div>
  );
}

function MembershipCodeForm() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const mutation = useMutation({
    mutationFn: () => redeemMembershipCode(code.trim()),
    onSuccess: async (result) => {
      setCode("");
      setMessage({ kind: "success", text: result.tier === "PREMIUM" ? "高級會員已啟用，依 Portal 會員資格有效。" : "入會碼已兌換。" });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({ queryKey: ["membership"] });
    },
    onError: (error) => setMessage({ kind: "error", text: error instanceof ApiClientError ? error.message : "入會碼兌換失敗，請稍後再試。" }),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    mutation.mutate();
  }

  return (
    <div className="membership-code-box">
      <span className="form-field-label">兌換入會碼</span>
      <p className="form-help">入會碼建立後 7 天內有效，每組只能兌換一次。這不是 NCU Portal 密碼。</p>
      <form className="membership-code-form" onSubmit={submit}>
        <input aria-label="入會碼" value={code} onChange={(event) => setCode(event.target.value)} placeholder="例如 NCU-BADM-XXXX" maxLength={128} required />
        <button className="button button-secondary" type="submit" disabled={mutation.isPending || !code.trim()}>{mutation.isPending ? "兌換中…" : "兌換"}</button>
      </form>
      {message && <p className={message.kind === "error" ? "form-help form-help-error" : "form-help form-help-success"} role={message.kind === "error" ? "alert" : "status"}>{message.text}</p>}
    </div>
  );
}

export function ProfilePage() {
  const { data: me } = useCurrentUser();
  const { onLogout } = useOutletContext<AuthenticatedOutletContext>();
  const queryClient = useQueryClient();
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const displayName = me?.portal.chineseName || "會員";
  const isAdmin = isAdminRole(me?.role);
  const isPremiumMember = !isAdmin && me?.membership.tier === "PREMIUM";
  const roleBadgeClass = isAdmin ? "role-admin" : isPremiumMember ? "role-premium" : "";
  const roleBadgeLabel = me?.role === "SUPER_ADMIN" ? "SUPER_ADMIN" : me?.role === "ADMIN" ? "ADMIN" : isPremiumMember ? "PREMIUM" : "MEMBER";
  const violationSummary = me?.violationSummary;
  const currentViolationPeriodLabel = violationCyclePeriodLabel();

  return (
    <div className="page-stack narrow-page">
      <section className="page-heading">
        <div><span className="eyebrow">ACCOUNT</span><h2>個人資料</h2><p>資料由 NCU Portal 同步，選填欄位可保持空白。</p></div>
      </section>
      <section className="profile-card panel">
        <div className="profile-hero">
          <div className="profile-identity">
            <span className="eyebrow">PORTAL IDENTITY</span>
            <h3>{displayName}</h3>
            <p>NCU Portal 會員</p>
          </div>
          <span className={`role-badge ${roleBadgeClass}`}>{roleBadgeLabel}</span>
        </div>
         <div className="profile-section"><span className="section-label">基本資料</span><div className="profile-fields"><Field label="中文姓名" value={me?.portal.chineseName ?? null} /><Field label="Email" value={me?.portal.email ?? null} /><Field label="科系" value={me?.portal.department ?? null} /></div></div>
         <div className="profile-section"><span className="section-label">違規次數</span><div className="violation-summary-grid"><ViolationMetric label="No-show" count={violationSummary?.noShowCount ?? 0} limit={2} /><ViolationMetric label="Late cancel" count={violationSummary?.lateCancelCount ?? 0} limit={4} /><div className="violation-penalty-field"><Field label="Penalty 期間" value={currentViolationPeriodLabel} /></div></div></div>
         {!isAdmin && <div className="profile-section"><span className="section-label">會員資格</span><div className={`membership-detail ${isPremiumMember ? "membership-detail-premium" : ""}`}><span className={`membership-dot ${isPremiumMember ? "membership-dot-premium" : ""}`} /><div><strong>{me?.membership.tier === "PREMIUM" ? "Premium 會員" : "一般會員"}</strong><p>{me?.membership.tier === "PREMIUM" ? (me.membership.expiresAt ? `有效至 ${new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium" }).format(new Date(me.membership.expiresAt))}` : "依 Portal 會員資格有效") : "尚未設定 Premium 資格"}</p></div></div>{me?.membership.tier === "NORMAL" && <MembershipCodeForm />}</div>}
        <div className="profile-section profile-actions">
          <div><span className="section-label">帳號操作</span><p>結束目前的 NCU Portal 登入工作階段。</p></div>
          <button className="button button-quiet profile-logout-button" type="button" onClick={() => setLogoutDialogOpen(true)}>登出帳號</button>
        </div>
      </section>

      {logoutDialogOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setLogoutDialogOpen(false); }}>
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="logout-dialog-title">
            <span className="dialog-icon" aria-hidden="true"><LogOut size={23} /></span>
            <h3 id="logout-dialog-title">確定要登出嗎？</h3>
            <p>登出後需要重新使用 NCU Portal 登入才能回到會員平台。</p>
            <div className="dialog-actions">
              <button className="button button-secondary" type="button" onClick={() => setLogoutDialogOpen(false)}>取消</button>
              <button className="button button-danger" type="button" onClick={onLogout}>確認登出</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
