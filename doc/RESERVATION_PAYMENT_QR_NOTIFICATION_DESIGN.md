# 預約付款、QR 報到與候補通知設計

## 目標

讓會員在預約時選擇 Token 或現金付款方式，預約成功後立即取得可供 Admin 掃描的 QR Code，並修正候補狀態通知只在真正發生狀態轉換時寄送。

## 已確認行為

- 預約時只記錄付款偏好，不立即扣 Token，也不立即建立現金帳。
- 報到時由 Admin 掃描會員 QR 完成付款與報到。
- 付款偏好為 Token 且餘額不足時，整筆改收現金，不允許負餘額或部分扣款。
- 付款偏好為現金時，即使 Token 足夠也記為現金付款。
- 新預約直接成為已確認或初始候補時，不寄送狀態異動通知。
- 已確認預約被擠成候補時，寄送「已成為候補」通知。
- 已候補預約遞補成已確認時，寄送「候補已遞補」通知。
- QR token 為 opaque token，不包含姓名、學號、付款方式或其他個資。
- 預約成功時產生 QR token；只有該會員登入後才能取得自己的 QR。
- 場次列表過多時，在「可預約場次」區塊內部滾動，不能推動整個頁面無限制變長。
- 通知頁提供返回上一頁按鈕。

## 資料與安全設計

目前 `BookingGroup` 只保存 QR token hash。為了讓會員在重新整理或重新登入後仍能顯示同一張 QR，新增 `qrTokenCiphertext`，使用現有 QR secret 的 AES-256-GCM 加密；掃描驗證仍使用既有 hash，不會把明碼寫入 log。

`BookingGroup` 新增 `paymentPreference`，值為 `TOKEN` 或 `CASH`。實際付款方式仍由 `Payment.method` 保存，兩者分工如下：

- `paymentPreference`：會員預約時的選擇。
- `Payment.method`：Admin 報到時實際採用的付款結果。

既有沒有加密 QR token 的資料，在會員首次取得 QR 時由後端交易內產生新 token、更新 hash 與加密欄位；新 QR 會取代未曾由前端展示的舊 token。

## API 契約

預約請求改為接受：

```json
{
  "paymentPreference": "TOKEN"
}
```

`GET /api/v1/me/reservations` 對目前登入會員自己的有效預約回傳 `qrToken` 與 `paymentPreference`。其他會員、管理員明細與公開場次 API 不回傳 QR token。

現有 Admin check-in endpoint 維持 QR token 輸入契約；check-in store 讀取 BookingGroup 的付款偏好後呼叫付款決策：

- `CASH` 偏好直接使用現金。
- `TOKEN` 偏好且餘額足夠使用 Token。
- `TOKEN` 偏好但餘額不足使用現金。
- Admin 免費規則維持不變。

## 前端互動

會員按「加入預約」後先開啟付款方式選擇視窗，確認後才送出預約。預約成功後，在「我的預約」列提供「顯示報到 QR」按鈕，以 modal 顯示 QR 圖與付款偏好；候補預約顯示等待狀態，遞補後才能報到。

QR 圖只編碼 opaque token；Admin 使用既有「掃描 QR」頁面掃描會員手機畫面。QR 顯示元件不把 token 放在 URL、頁面文字或 console log。

通知頁 heading 增加返回按鈕，使用 router history 返回，沒有 history 時回到首頁。可預約場次清單設定手機與桌面一致的固定最大高度及 `overflow-y: auto`，列表內容在區塊內滾動。

## 錯誤與冪等

- 未選付款偏好不得建立預約。
- QR 無效或不屬於目前有效 BookingGroup 時沿用 `QR_NOT_FOUND`。
- Token 不足時付款決策是整筆 CASH，交易中不建立 Token 負餘額。
- QR check-in 仍使用既有 `Idempotency-Key`；重試回傳第一次結果，不重複扣款或報到。
- 狀態通知只在資料庫中既有的 reservation 發生狀態變更時建立，避免新建 reservation 被誤發「候補已遞補」。

## 驗收

- 預約表單可選 Token／現金，請求包含 `paymentPreference`。
- 預約成功立即可在「我的預約」看到 QR；重新整理後仍可取得同一 QR。
- Admin 掃描 QR 後依偏好與餘額完成 TOKEN、CASH 或 ADMIN_EXEMPT 付款。
- 重複掃描不重複扣款。
- 初始順位 1 不收到候補遞補通知。
- 已確認被擠成候補會收到候補通知；候補遞補才收到遞補通知。
- 通知頁有返回按鈕。
- 場次過多時只有可預約場次區塊內部滾動。
