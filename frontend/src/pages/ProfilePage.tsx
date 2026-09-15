import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useCurrentUser } from "../lib/current-user.js";
import type { AuthenticatedOutletContext } from "../lib/auth-context.js";

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="profile-field">
      <span>{label}</span>
      <strong>{value || "尚未提供"}</strong>
    </div>
  );
}

export function ProfilePage() {
  const { data: me } = useCurrentUser();
  const { onLogout } = useOutletContext<AuthenticatedOutletContext>();
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const displayName = me?.portal.chineseName || me?.portal.identifier || "會員";

  return (
    <div className="page-stack narrow-page">
      <section className="page-heading">
        <div><span className="eyebrow">ACCOUNT</span><h2>個人資料</h2><p>資料由 NCU Portal 同步，選填欄位可保持空白。</p></div>
      </section>
      <section className="profile-card panel">
        <div className="profile-hero"><div className="profile-avatar">{displayName.slice(0, 1)}</div><div><span className="eyebrow">PORTAL IDENTITY</span><h3>{displayName}</h3><p>{me?.portal.identifier || "NCU Portal 會員"}</p></div><span className={`role-badge ${me?.role === "ADMIN" ? "role-admin" : ""}`}>{me?.role === "ADMIN" ? "ADMIN" : "MEMBER"}</span></div>
        <div className="profile-section"><span className="section-label">基本資料</span><div className="profile-fields"><Field label="中文姓名" value={me?.portal.chineseName ?? null} /><Field label="Portal Identifier" value={me?.portal.identifier ?? null} /><Field label="學號" value={me?.portal.studentId ?? null} /><Field label="Email" value={me?.portal.email ?? null} /></div></div>
        <div className="profile-section"><span className="section-label">會員資格</span><div className="membership-detail"><span className="membership-dot" /><div><strong>{me?.membership.tier === "PREMIUM" ? "Premium 會員" : "一般會員"}</strong><p>{me?.membership.expiresAt ? `有效至 ${new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium" }).format(new Date(me.membership.expiresAt))}` : "無設定到期日"}</p></div></div></div>
        <div className="profile-section profile-actions">
          <div><span className="section-label">帳號操作</span><p>結束目前的 NCU Portal 登入工作階段。</p></div>
          <button className="button button-quiet profile-logout-button" type="button" onClick={() => setLogoutDialogOpen(true)}>登出帳號</button>
        </div>
      </section>

      {logoutDialogOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setLogoutDialogOpen(false); }}>
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="logout-dialog-title">
            <span className="dialog-icon" aria-hidden="true">↪</span>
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
