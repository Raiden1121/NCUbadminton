import { useCurrentUser } from "../lib/current-user.js";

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
      </section>
    </div>
  );
}
