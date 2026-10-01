import { useState } from "react";
import { BookOpen } from "lucide-react";
import { getPortalLoginUrl } from "../lib/api-client.js";
import { UserGuideDialog } from "../components/UserGuideDialog.js";

export function LoginPage() {
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  function startPortalLogin() {
    window.location.assign(getPortalLoginUrl());
  }

  return (
    <main className="login-page">
      <section className="login-visual" aria-label="羽球社品牌介紹">
        <div className="login-visual-grid" />
        <div className="login-visual-content">
          <span className="brand-overline">NCU MIS BADMINTON CLUB</span>
          <h1>
            中央大學
            <br />
            <em> 資訊管理</em>
            <br />
            羽球隊
          </h1>

          <div className="court-lines" aria-hidden="true">
            <span className="court-net" />
            <span className="court-shuttle">●</span>
          </div>
        </div>
      </section>

      <section className="login-panel">
        <button
          className="user-guide-trigger login-guide-trigger"
          type="button"
          onClick={() => setIsGuideOpen(true)}
          aria-label="開啟會員使用規範"
        >
          <BookOpen aria-hidden="true" size={17} strokeWidth={1.8} />
          <span>會員使用規範</span>
        </button>

        <div className="login-panel-inner">
          <h2>歡迎回來</h2>
          <p className="login-description">
            使用中央大學 Portal 帳號登入會員平台。
          </p>

          <button
            className="button button-primary button-wide login-button"
            type="button"
            onClick={startPortalLogin}
          >
            <span>使用 NCU Portal 登入</span>
            <span aria-hidden="true">→</span>
          </button>

          <p className="login-help">
            尚未加入羽球系隊？請洽系羽管理員開通資格。
          </p>
        </div>
        <footer className="login-footer">© 2026 NCU MIS Badminton Club</footer>
      </section>

      {isGuideOpen && <UserGuideDialog onClose={() => setIsGuideOpen(false)} />}
    </main>
  );
}
