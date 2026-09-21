# 系羽目前生效規則

> 更新日期：2026-09-20
>
> 本文件整理目前 Backend、Frontend 與資料庫實作中實際生效的系羽規則。若本文件與 `doc/prompt.md` 不一致，以目前 Backend 規則、測試與正式部署版本為準。

## 1. 帳號與登入

### 登入方式

- 只使用 NCU Portal 登入。
- 不建立本站 Email／Password 登入。
- Portal 登入成功後，系統會建立或更新本地系羽帳號。
- Portal 提供的姓名、學號、系所與 Email 由系統同步，會員不能自行修改。

### 第一次登入

第一次登入的帳號預設為：

```text
Role：MEMBER
Membership：NORMAL
```

Portal 登入本身不會自動授予 `ADMIN` 或 `SUPER_ADMIN`。

## 2. Role 與 Membership

Role 與 Membership 是兩個獨立概念。

### Role

```text
MEMBER
ADMIN
SUPER_ADMIN
```

### Membership

```text
NORMAL
PREMIUM
```

因此以下組合可以同時成立：

```text
MEMBER + PREMIUM
SUPER_ADMIN + PREMIUM
```

### 有效會員資格

- `MEMBER + NORMAL`：一般會員。
- `MEMBER + PREMIUM`：Premium 會員。
- `ADMIN`：自動視為 Premium。
- `SUPER_ADMIN`：自動視為 Premium。
- 管理員的 Premium 資格不需要另外兌換 Premium 入會碼。
- 目前不以畢業日期自動停用 Premium。
- Portal 帳號仍有效時，Premium 資格維持有效。

## 3. 會員入會碼

### Premium 入會碼

- 一般 `ADMIN` 可以建立 Premium 入會碼。
- `SUPER_ADMIN` 也可以建立 Premium 入會碼。
- 入會碼建立後 7 天內有效。
- 每組入會碼只能成功兌換一次。
- 兌換後會保留兌換紀錄與稽核紀錄。
- 已經是有效 Premium 的會員不能重複兌換 Premium 入會碼。

### 管理員角色入會碼

- `ADMIN` 不能建立 `ADMIN_ROLE` 或 `SUPER_ADMIN_ROLE`。
- 只有 `SUPER_ADMIN` 可以建立管理員角色入會碼。
- 管理員角色入會碼必須指定特定會員。
- 只有被指定的 Portal 帳號可以兌換。
- 未指定會員的管理員角色入會碼會被拒絕。
- 一般 `ADMIN` 只能查看 Premium 入會碼。
- `SUPER_ADMIN` 才能查看與管理所有類型的入會碼。

## 4. 管理員權限

### ADMIN

一般 `ADMIN` 可以：

- 查看管理總覽。
- 建立、編輯、鎖定與取消場次。
- 建立 Premium 入會碼。
- 查看會員與預約名單。
- 管理會員 Token 加值與退款。
- 執行 QR 報到。
- 管理現金帳與系羽隊費。
- 建立或管理公告、比賽資訊。
- 重置有效 Penalty；重置時必須填寫原因。

一般 `ADMIN` 不可以：

- 建立管理員角色入會碼。
- 查看管理員角色入會碼。
- 調整會員的 `ADMIN`／`SUPER_ADMIN` 角色。

### SUPER_ADMIN

`SUPER_ADMIN` 除了具備一般管理員功能外，還可以：

- 建立 `ADMIN_ROLE` 入會碼。
- 建立 `SUPER_ADMIN_ROLE` 入會碼。
- 查看與管理所有入會碼。
- 調整會員的 `MEMBER`、`ADMIN`、`SUPER_ADMIN` 角色。
- 執行最高管理員相關管理操作。

角色調整與重要管理操作會寫入 Audit Log。

## 5. 管理總覽統計

目前管理總覽的統計口徑如下：

```text
會員總數 = 所有 User
管理員 = ADMIN + SUPER_ADMIN
Premium = ADMIN + SUPER_ADMIN + membership.tier = PREMIUM
```

因此管理員會同時被計入：

- 會員總數
- 管理員數
- Premium 數

例如：

```text
會員總數：2
管理員：1
Premium：1
```

代表兩個系統帳號中有一位管理員；該管理員因為自動享有 Premium 資格，所以 Premium 顯示為 1，不代表一般會員被錯誤升級。

## 6. 場次規則

- 管理員建立場次時輸入日期、開始時間、結束時間與場地數量。
- 開始與結束時間必須是整點。
- 多小時時段會自動切成多個一小時場次。
- 每面場地固定 8 人。

```text
場次容量 = 場地數量 × 8
```

例如：

```text
2 面場地 = 16 人
```

- 已有會員或管理員加入的場次不能任意編輯。
- 排名鎖定後不能修改場次內容。
- 已過開始時間的場次不會出現在會員的可預約場次。
- 已結束的場次會由背景工作處理為結束狀態。

## 7. 預約規則

### 一般會員

- 可以預約開放中的場次。
- 同一會員不能重複預約同一場次。
- 管理員不能透過一般會員預約流程建立預約。
- 預約時選擇付款方式：

```text
TOKEN
CASH
```

- 預約建立時不扣 Token，也不先收現金。
- 實際付款在管理員掃描 QR 報到時才發生。

### 管理員參與

- 管理員使用「管理員參與」功能加入場次。
- 管理員參與會占用場次容量。
- 管理員參與不需要 QR 報到。
- 管理員參與費用為 0。
- 管理員不會被計算 No-show、Late Cancel 或 Penalty。

## 8. 場地費用

目前程式、前端與測試使用以下費用：

```text
一般會員：NT$60／小時
Premium：NT$30／小時
管理員：免費
```

多小時預約會依每一小時場次計算費用。

## 9. 預約排序

排名鎖定前，會員順位由以下優先順序決定：

```text
1. Premium 且沒有有效 Penalty
2. Premium 且有有效 Penalty
3. 一般會員且沒有有效 Penalty
4. 一般會員且有有效 Penalty
```

同一類別中，預約時間越早者順位越前；若時間相同，再以系統識別值排序。

### 一小時前排名鎖定

當距離場次開始時間小於等於一小時：

- 排名會鎖定。
- Premium 不再插隊。
- 新加入者不能取代既有已確認會員。
- 候補順序也會鎖定。

### 候補遞補

- 超過場次容量的會員會進入候補。
- 已確認會員取消後，候補第一順位會自動遞補。
- 排名鎖定後的遞補仍依原候補順序，不會重新套用 Premium 優先權。
- 候補會員不會被判定為 No-show。

## 10. 預約名單

- 已登入會員可以查看開放中且尚未開始場次的預約名單。
- 一般會員與管理員都可以查看名單。
- 顯示姓名、已確認／候補狀態與順位。
- 不顯示 Email、學號或其他聯絡資料。
- 過去場次與已取消場次不能透過公開名單 API 查看。

## 11. QR 與報到付款

### QR

- 預約建立時，後端會產生並保存 QR Token。
- 前端不會在預約完成後立即跳出 QR。
- 會員按下「顯示 QR」後才開啟 QR 視窗。
- QR 只包含加密識別 Token，不包含姓名、Email 或付款資料。
- 報到成功後，預約狀態會變成 `CHECKED_IN`，前端顯示「已完成」。

### 報到時付款

會員選擇 Token 付款時：

- Token 足夠：整筆扣 Token。
- Token 不足：整筆改收現金。
- 不會部分扣 Token、部分收現金。
- 不會產生負 Token。

會員選擇現金付款時：

- 整筆使用現金付款。

同一張 QR 重複掃描不會重複扣款或重複建立報到紀錄。

## 12. 預約取消

- 只有 `CONFIRMED` 或 `WAITLISTED` 預約可以取消。
- 開場前超過一小時取消：正常取消，不記違規。
- 開場前一小時內取消：仍然可以取消，但記錄一次 Late Cancel。
- Late Cancel 會立即產生重要通知。
- 會員取消原因目前不是必填。
- 管理員取消自己的參與不記 Late Cancel。

## 13. 預約歷史紀錄

會員頁面會顯示：

- 目前有效預約。
- 最近 7 天內的歷史預約。

預約狀態包括：

```text
CONFIRMED
WAITLISTED
CANCELLED
CHECKED_IN
NO_SHOW
SESSION_CANCELLED
```

「刪除紀錄」是軟刪除：

- 只從會員自己的頁面隱藏。
- 不會刪除付款資料。
- 不會刪除違規資料。
- 管理員與 Audit Log 仍然保留完整紀錄。

## 14. 違規規則

### Late Cancel

會員在開場前一小時內取消：

```text
Late Cancel +1
```

### No-show

以下條件同時成立時，會判定 No-show：

- 會員是 `CONFIRMED`。
- 沒有取消預約。
- 沒有完成報到。
- 場次結束後經過 30 分鐘寬限期。

結果：

```text
預約狀態 → NO_SHOW
No-show +1
```

管理員與候補不會被判定 No-show。

## 15. Penalty 規則

### 計算週期

使用固定兩個月週期：

```text
1/1–2/月底
3/1–4/月底
5/1–6/月底
7/1–8/月底
9/1–10/31
11/1–12/31
```

No-show 與 Late Cancel 分開計算，不會互相合併。

### 啟用門檻

```text
No-show ≥ 2 次
或
Late Cancel ≥ 4 次
```

例如：

```text
No-show 1 次 + Late Cancel 3 次
```

不會啟用 Penalty，因為兩種違規分開計算。

### Penalty 期間與排序

- Penalty 持續至目前雙月週期的最後一天。
- 違規歷史紀錄會永久保留。
- 週期結束後，舊週期違規不再影響新的 Penalty 計算。
- Penalty 只影響同一 Membership Tier 內的預約排序。
- Premium + Penalty 仍然優先於一般會員 + 無 Penalty。

### 重置 Penalty

管理員可以重置目前有效的 Penalty：

- 必須填寫重置原因。
- 立即結束目前處分。
- No-show 與 Late Cancel 次數不會清零。
- 會保留 Audit Log。

## 16. Token 錢包

- Token 餘額不能低於 0。
- Token 加值只能由管理員操作。
- Token 退款只能由管理員操作。
- 加值、退款與消費都會保留交易紀錄。
- 記帳資料包含會員、金額、原因、操作人與時間。
- 作廢記帳必須填寫作廢原因。
- 作廢採軟刪除，不會硬刪除原始帳務與稽核紀錄。

## 17. 通知

目前會產生重要通知的情況包括：

- Late Cancel 違規。
- 達到 Penalty 門檻。
- 場次取消。
- 已確認預約變成候補。
- 候補遞補成已確認。
- 管理員建立 Premium 或角色入會碼。
- Email 寄送工作排入佇列。

新建立預約本身不會額外寄送狀態變更通知。

## 18. 與舊版 `prompt.md` 的差異

目前應以程式與測試為準，以下內容在 `doc/prompt.md` 中已經過時：

| 項目 | `prompt.md` 舊內容 | 目前實際規則 |
| --- | --- | --- |
| 一般會員費用 | NT$50／小時 | NT$60／小時 |
| Role 列表 | 只有 MEMBER、ADMIN | MEMBER、ADMIN、SUPER_ADMIN |
| Premium 到期 | 可能依日期判定 | 目前不以畢業日停用 |
| 管理員 Premium | 未完整描述 | ADMIN／SUPER_ADMIN 自動視為 Premium |

## 19. 主要實作位置

- Role 權限：[backend/src/modules/auth/domain/roles.ts](../backend/src/modules/auth/domain/roles.ts)
- Portal 帳號建立：[backend/src/modules/auth/application/provision-user.ts](../backend/src/modules/auth/application/provision-user.ts)
- Membership 判定：[backend/src/modules/membership/domain/graduation.ts](../backend/src/modules/membership/domain/graduation.ts)
- Premium Code：[backend/src/modules/membership/domain/premium-code.ts](../backend/src/modules/membership/domain/premium-code.ts)
- 場次價格與容量：[backend/src/modules/reservations/domain/pricing.ts](../backend/src/modules/reservations/domain/pricing.ts)
- 預約排序：[backend/src/modules/reservations/domain/ranking.ts](../backend/src/modules/reservations/domain/ranking.ts)
- 違規與 Penalty：[backend/src/modules/violations/domain/penalty.ts](../backend/src/modules/violations/domain/penalty.ts)
- 管理總覽統計：[backend/src/modules/admin/infrastructure/prisma-admin-store.ts](../backend/src/modules/admin/infrastructure/prisma-admin-store.ts)
