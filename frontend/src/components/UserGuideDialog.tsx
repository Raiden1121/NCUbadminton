import { useEffect, useRef } from "react";

interface UserGuideDialogProps {
  onClose: () => void;
}

export function UserGuideDialog({ onClose }: UserGuideDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousActiveElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousActiveElement?.focus();
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop user-guide-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="user-guide-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-guide-title"
        aria-describedby="user-guide-intro"
      >
        <header className="user-guide-dialog-heading">
          <div>
            <span className="eyebrow">MEMBER GUIDE</span>
            <h2 id="user-guide-title">系羽會員使用規範</h2>
            <p>更新日期：2026-10-01</p>
          </div>
          <button
            ref={closeButtonRef}
            className="icon-button"
            type="button"
            onClick={onClose}
            aria-label="關閉使用規範"
          >
            ×
          </button>
        </header>

        <div className="user-guide-dialog-content">
          <p id="user-guide-intro" className="user-guide-intro">
            這份文件提供會員使用系羽系統時需要知道的費用、預約、付款、取消與聯絡方式。
          </p>

          <section className="user-guide-section">
            <h3>一、登入與會員資格</h3>
            <ul>
              <li>使用 NCU Portal 登入，不需要另外註冊本站帳號或密碼。</li>
              <li>第一次登入預設為一般會員。</li>
              <li>Premium 會員需要兌換系羽提供的 Premium 入會碼。</li>
              <li>每組入會碼建立後 7 天內有效，且只能成功兌換一次。</li>
              <li>已經是有效 Premium 的帳號不能重複兌換 Premium 入會碼。</li>
            </ul>
            <p>
              如果尚未加入系羽，請聯絡系羽管理員協助開通資格。
              <br />
              FB: 曾培宸
            </p>
          </section>

          <section className="user-guide-section">
            <h3>二、場地費用</h3>
            <div className="user-guide-table-scroll">
              <table className="user-guide-table">
                <thead>
                  <tr>
                    <th>會員類型</th>
                    <th>場地費</th>
                    <th>計費方式</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>一般會員</td>
                    <td>NT$60</td>
                    <td>每人每小時</td>
                  </tr>
                  <tr>
                    <td>Premium 會員</td>
                    <td>NT$30</td>
                    <td>每人每小時</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ul>
              <li>
                每面場地最多 8 人；若同一場次開放 2 面場地，最多可容納 16 人。
              </li>
              <li>預約以 1 小時為單位。連續多小時會分成不同場次顯示與計算。</li>
            </ul>
          </section>

          <section className="user-guide-section">
            <h3>三、如何預約</h3>
            <ol>
              <li>使用 NCU Portal 登入。</li>
              <li>開啟「場地預約」，選擇尚未開始的開放場次。</li>
              <li>按下預約後，系統會加入已確認名單或候補名單。</li>
            </ol>
            <h4>預約排序</h4>
            <p>在開場前 1 小時以前，系統依下列順序安排名單：</p>
            <ol>
              <li>沒有有效 Penalty 的 Premium 會員</li>
              <li>有有效 Penalty 的 Premium 會員</li>
              <li>沒有有效 Penalty 的一般會員</li>
              <li>有有效 Penalty 的一般會員</li>
            </ol>
            <p>
              同一類別內，以完成預約的時間先後排序。開場前 1
              小時會固定當下順序，之後的新預約會接在現有名單後面。如果已確認名單有人取消，候補名單會依原本順序自動遞補。
            </p>
          </section>

          <section className="user-guide-section">
            <h3>四、付款與報到</h3>
            <p>
              預約時可以選擇使用 Token 或現金付款。費用會在管理員掃描 QR Code
              完成報到時確認。
            </p>
            <ul>
              <li>Token 足夠：使用 Token 扣款。</li>
              <li>
                Token 不足：整筆改以現金支付，不會部分扣 Token，也不會讓 Token
                變成負數。
              </li>
              <li>現金付款：報到時直接交給系羽管理員。</li>
              <li>管理員掃描成功後，預約狀態會顯示為「已完成」。</li>
            </ul>
            <p>請在報到時準備好 QR Code，並依管理員指示完成付款。</p>
          </section>

          <section className="user-guide-section">
            <h3>五、取消預約</h3>
            <ul>
              <li>開場前超過 1 小時取消：不記 Late cancel 違規。</li>
              <li>
                開場前 1 小時內取消：仍然可以取消，但會記錄 1 次 Late
                cancel，並在系統通知中提醒。
              </li>
              <li>取消後，若有候補名單，系統會依序遞補。</li>
            </ul>
          </section>

          <section className="user-guide-section">
            <h3>六、違規與 Penalty</h3>
            <p>違規分成兩類，次數分開計算：</p>
            <ul>
              <li>
                <strong>No-show</strong>：已確認預約但沒有完成報到；場次結束後
                30 分鐘仍未報到時記錄。
              </li>
              <li>
                <strong>Late cancel</strong>：在開場前 1 小時內取消預約。
              </li>
            </ul>
            <h4>計算期間</h4>
            <p>Penalty 每兩個月重新計算一次：</p>
            <ul>
              <li>1 月 1 日至 2 月最後一天</li>
              <li>3 月 1 日至 4 月 30 日</li>
              <li>5 月 1 日至 6 月 30 日</li>
              <li>7 月 1 日至 8 月 31 日</li>
              <li>9 月 1 日至 10 月 31 日</li>
              <li>11 月 1 日至 12 月 31 日</li>
            </ul>
            <p>
              每個期間結束後，下一個期間會重新計算該期間的違規次數；歷史紀錄仍會保留。
            </p>
            <h4>何時會產生 Penalty</h4>
            <ul>
              <li>同一計算期間內 No-show 達 2 次，會產生 Penalty。</li>
              <li>同一計算期間內 Late cancel 達 4 次，會產生 Penalty。</li>
              <li>
                Penalty 有效至目前兩個月期間的最後一天，例如 9 月至 10
                月期間會有效至 10 月 31 日。
              </li>
              <li>No-show 與 Late cancel 會在個人資料中分開顯示。</li>
              <li>
                有效 Penalty 會影響預約排序，但不會刪除既有預約或歷史紀錄。
              </li>
            </ul>
            <p>
              如有特殊情況，請聯絡系羽管理員說明。管理員可以依個案重置有效
              Penalty，但會保留原本的違規紀錄。
            </p>
          </section>

          <section className="user-guide-section">
            <h3>七、Token 與記帳</h3>
            <ul>
              <li>Token 可用於支付場地費。</li>
              <li>Token 餘額不會低於 0。</li>
              <li>管理員可以替會員加值或辦理退款。</li>
              <li>Token 加值、退款與其他記帳紀錄會保留，方便查詢。</li>
              <li>
                如發現餘額或扣款不正確，請提供會員姓名、發生日期與場次資訊給系羽管理員。
              </li>
            </ul>
          </section>

          <section className="user-guide-section">
            <h3>八、聯絡系羽</h3>
            <p>
              系羽聯絡信箱：
              <a
                className="text-link"
                href="mailto:ncu.mis.badminton@gmail.com"
              >
                ncu.mis.badminton@gmail.com
              </a>
            </p>
            <p>聯絡時請盡量提供：</p>
            <ul>
              <li>姓名</li>
              <li>NCU Portal 帳號</li>
              <li>發生問題的日期與時間</li>
              <li>場次、付款方式或畫面錯誤訊息</li>
            </ul>
            <h4>登入問題</h4>
            <p>
              如果是登入問題，請先確認使用的是 NCU Portal
              帳號，並嘗試重新登入；仍無法使用時，再寄信給系羽管理員。
            </p>
          </section>

          <section className="user-guide-section user-guide-faq">
            <h3>常見問題</h3>
            <details>
              <summary>我已經是 Premium，為什麼還看到入會碼欄位？</summary>
              <p>
                入會碼欄位是提供一般會員使用的。有效 Premium
                帳號不能重複兌換，請以首頁或個人資料顯示的 Premium 狀態為準。
              </p>
            </details>
            <details>
              <summary>Token 不足可以先扣一部分嗎？</summary>
              <p>不行。Token 不足時，該筆費用會整筆改用現金支付。</p>
            </details>
            <details>
              <summary>我在開場前 20 分鐘取消，為什麼還有提醒？</summary>
              <p>
                開場前 1 小時內取消仍可操作，但會記錄 1 次 Late
                cancel，這是為了維持候補遞補與預約排序公平。
              </p>
            </details>
            <details>
              <summary>我預約成功後沒有看到 QR Code？</summary>
              <p>
                請在「我的預約」按下「顯示 QR」。預約成功後不會自動開啟 QR
                Code。
              </p>
            </details>
            <details>
              <summary>報到後還能看到預約嗎？</summary>
              <p>
                可以。報到完成後狀態會顯示為「已完成」，並可從紀錄中隱藏；隱藏不會刪除系羽的付款與管理紀錄。
              </p>
            </details>
          </section>
        </div>
      </section>
    </div>
  );
}
