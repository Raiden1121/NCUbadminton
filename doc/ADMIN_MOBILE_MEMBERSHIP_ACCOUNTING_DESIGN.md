# Admin、會員碼、記帳與手機導覽設計

## 目標

本次變更將 NCU MIS 羽球會員平台調整為手機優先的管理流程，並加入分級入會碼、Portal 畢業資格同步、現金記帳與 Admin QR 報到入口。

## 已確認規則

- 目前工作繼續在同一個 branch，保留未提交狀態。
- NCU Portal 是唯一登入來源；平台不新增本地登入密碼。
- 會員端的「會員密碼」改稱「入會碼」，避免與 Portal 密碼混淆。
- 入會碼建立後 7 天內有效，且每組只能兌換一次。
- 入會碼後端保存 hash 與加密顯示副本；明碼只在必要的管理員回應或 Email worker 記憶體中短暫使用，不寫入通知內容、稽核或 log。
- 高級會員入會碼可指定一般會員；每位指定會員各產生一組獨立代碼，只能由該會員兌換。
- 指定會員有 Portal Email 時建立 `PENDING` delivery，代表等待 Gmail SMTP worker 寄送；沒有 Email 時為 `SKIPPED_NO_EMAIL`，管理員可複製或手動分享。
- 113403537 是第一位 SUPER_ADMIN。
- SUPER_ADMIN 可以產生 SUPER_ADMIN、ADMIN、高級會員入會碼。
- ADMIN 只能產生高級會員入會碼。
- 高級會員資格透過高級會員入會碼取得，不透過現金購買。
- Premium 由高級會員入會碼啟用；Portal 帳號仍可登入期間有效。Portal 畢業後若帳號由 Portal 移除，平台不自行以畢業日期判定資格。
- 現金加值是增加會員 Token 餘額，不是購買 Premium 資格。
- 買球、場租與其他社團支出只寫入現金帳，不扣會員 Token。
- 管理記帳只整合在管理操作與管理總覽，不建立額外記帳頁。
- 手機底部導覽不顯示比賽公告；會員端第一項是首頁。
- Admin 手機底部導覽固定為管理總覽、管理操作、掃描 QR Code、個人資料。
- Portal Identifier 只留在後端識別與管理搜尋流程，不呈現在前端畫面。

## 權限模型

UserRole 擴充為 MEMBER、ADMIN、SUPER_ADMIN。所有需要管理員的既有流程都接受 ADMIN 與 SUPER_ADMIN；只有 SUPER_ADMIN 可以：

- 產生 ADMIN 或 SUPER_ADMIN 入會碼
- 變更其他帳號的管理員角色
- 執行涉及管理員授權的高風險操作

ADMIN 可以產生高級會員入會碼與執行既有管理操作，但不能產生或授予管理員角色。

## Portal 畢業資格

Portal identity sync 仍可從 academy-records 與 faculty-records 保存可辨識的 expectedGraduationAt，作為相容性資料；解析器支援 API 回傳的 ISO、斜線日期與民國年日期，無法辨識時保存 null，不阻止登入。

Premium 的有效資格不再取決於 expectedGraduationAt 或既有本地到期日。每次 Portal callback 與 GET /api/v1/me 都以會員 tier 回傳 Premium；Portal 帳號本身是登入邊界。沒有可辨識畢業日期時仍可兌換 Premium，前端顯示「依 Portal 會員資格有效」。

## 入會碼資料流

現有 PremiumCode 表擴充 grant type：

- PREMIUM_MEMBERSHIP
- ADMIN_ROLE
- SUPER_ADMIN_ROLE

建立時由伺服器固定設定 expiresAt = createdAt + 7 days。兌換 transaction 會鎖定 code、確認 UNUSED 與未過期、鎖定使用者與 Membership，接著：

- PREMIUM_MEMBERSHIP：將會員設為 Premium，不設定平台端畢業到期日。
- ADMIN_ROLE：將 User role 設為 ADMIN。
- SUPER_ADMIN_ROLE：將 User role 設為 SUPER_ADMIN。

所有建立、兌換、撤銷與角色變更寫入 AuditLog。

## 現金記帳

新增現金帳模型，欄位包含方向、類型、金額、會員、項目、備註、發生時間、操作者與冪等鍵。

- TOKEN_TOPUP：會員以現金向 Admin 加值，Wallet 與現金帳在同一 transaction 更新。
- TOKEN_REFUND：Admin 退現金給會員，先鎖定錢包並確認餘額足夠，再以負向 WalletTransaction 扣除 Token，同一 transaction 寫入現金支出與 AuditLog；批次中任一會員失敗時全部回滾。
- BALL_PURCHASE：買球支出，只寫現金帳。
- COURT_RENTAL：場租支出，只寫現金帳。
- OTHER_INCOME、OTHER_EXPENSE：其他現金收入／支出。

每筆金額為正整數，方向由類型決定。Wallet top-up／refund 仍建立不可變更的 WalletTransaction；一般現金記帳表單不接受這兩種由錢包流程保留的類型。所有記帳操作都有 AuditLog 與 idempotency 防重複，作廢或更正時會以反向 WalletTransaction 維持錢包一致性。

Admin dashboard 的「隊費與現金」顯示所有期間收入、支出與結餘；「最近記帳」可切換最近 7 天、最近 1 個月、最近 1 年與所有期間，並同時提供近期場次與最新公告。

- 管理總覽只顯示未開始且狀態為 OPEN 的近期場次；待處理工作數仍可由 API 提供，但不在頁面顯示卡片。
- 場次建立使用日期與整點時間；每面場地固定 8 人，預設建立 2 面場地時容量為 16 人。Admin 免費、Premium 每小時 NT$30、一般會員每小時 NT$60，預約會保存費用快照。
- 比賽公告只輸入與呈現比賽日期，不顯示小時與分鐘；後端以該日期的當地日終作為清理邊界。

## 手機優先 UI

- Member mobile bar：首頁、場地預約、錢包、個人資料。
- Admin mobile bar：管理總覽、管理操作、掃描 QR Code、個人資料。
- 通知維持右上角鈴鐺入口。
- 比賽公告保留首頁／桌面導覽入口，但不佔手機底部 bar。
- Admin Operations 內含入會碼產生、場次、比賽、會員 Token 現金加值、現金支出與通知。
- 會員 Token 加值獨立於管理記帳區塊，可一次選取多位會員；每位會員各增加相同數量 Token，並各自新增一筆現金收入記帳，整批操作必須 atomic。
- 入會碼產生後會保留在後台清單；清除當次畫面只清除前端暫存與成功提示，不刪除後端資料。未兌換／已撤銷碼可永久刪除，已兌換碼保留以維護歷史關聯。
- Profile 的會員資格區只對一般／Premium 會員顯示入會碼兌換輸入框；Admin／Super Admin 不顯示會員資格區。
- QR 掃描頁使用手機相機並保留手動 token 輸入 fallback。
- 點擊「準備掃描會員 QR」區塊即可啟動相機。
- 通知頁支援全部已讀、全部刪除與單筆刪除。
- 登入頁、品牌列與 favicon 使用 `frontend/public/badmin.png`。
- 所有表單在 320px 至 430px 寬度採單欄，主要按鈕至少 44px 觸控高度，底部 bar 不遮擋內容。

## API 變更

- GET /api/v1/me 回傳 SUPER_ADMIN，Premium membership 不再套用 Portal 畢業日期限制。
- POST /api/v1/membership/premium-codes/redeem 支援三種入會碼。
- POST /api/v1/admin/premium-codes 接受 grant type，伺服器固定七日 expiry。
- 新增 Admin 現金帳建立與列表／摘要 API。
- 既有 Admin wallet top-up 加入現金帳 transaction。
- 新增 Admin dashboard accounting、recent sessions、recent competitions view。
- 新增 frontend QR check-in client 對接既有 POST /api/v1/admin/check-ins。

## 驗收

- 角色授權：SUPER_ADMIN、ADMIN、MEMBER 的產碼與管理路由權限正確。
- 會員碼：七日 expiry、一次性兌換、重播與跨類型錯誤受阻。
- 畢業：不由平台驗證或推算；Portal 帳號移除後，使用者無法再建立新的平台登入 session。
- 記帳：Token 加值鎖定 wallet 且不可重複；買球／場租只入現金帳。
- Admin dashboard 顯示近期場次、公告、隊費摘要。
- mobile bar 符合兩種角色，無比賽公告底部項目。
- QR 相機成功、權限拒絕與手動 fallback 都有可理解的狀態。
- npm test、typecheck、build 與 Playwright mobile smoke test 通過。
