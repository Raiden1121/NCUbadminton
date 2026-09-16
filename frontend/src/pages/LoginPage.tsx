import { getPortalLoginUrl } from "../lib/api-client.js";

export function LoginPage() {
  function startPortalLogin() {
    window.location.assign(getPortalLoginUrl());
  }

  return (
    <main className="login-page">
      <section className="login-visual" aria-label="羽球社品牌介紹">
        <div className="login-visual-grid" />
        <div className="login-visual-content">
          <span className="brand-overline">NCU MIS BADMINTON CLUB</span>
          <h1>把每一次<br /><em>揮拍</em>，都留在場上。</h1>
          <p>中央大學資管系羽球社會員平台，從登入、預約到報到，讓每一場球都更簡單。</p>
          <div className="court-lines" aria-hidden="true">
            <span className="court-net" />
            <span className="court-shuttle">●</span>
          </div>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-panel-inner">
          <div className="login-logo"><img src="/badmin.png" alt="NCU MIS 羽球社 Logo" /></div>
          <span className="eyebrow">MEMBER PORTAL</span>
          <h2>歡迎回來</h2>
          <p className="login-description">使用中央大學 Portal 帳號登入會員平台。</p>

          <button className="button button-primary button-wide login-button" type="button" onClick={startPortalLogin}>
            <span>使用 NCU Portal 登入</span>
            <span aria-hidden="true">→</span>
          </button>

          <div className="login-divider"><span>SECURE ACCESS</span></div>
          <ul className="login-assurances">
            <li><span aria-hidden="true">✓</span>不在瀏覽器儲存登入 Token</li>
            <li><span aria-hidden="true">✓</span>Portal 後端安全驗證</li>
            <li><span aria-hidden="true">✓</span>登入後可管理會員服務</li>
          </ul>
          <p className="login-help">尚未加入羽球社？請洽社團管理員開通資格。</p>
        </div>
        <footer className="login-footer">© 2026 NCU MIS Badminton Club · Privacy &amp; Security</footer>
      </section>
    </main>
  );
}
