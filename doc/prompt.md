# NCU MIS Badminton Membership Platform — GCP Master Development Prompt

你是一名 Senior Full-Stack Engineer + Cloud Architect。

請協助我設計並實作一套「中央大學資管系羽球會員網站」。

這是一套實際會提供中央大學 Portal 使用者使用的會員、羽球場預約、候補排序、QR Check-in、Token Wallet、違規管理、通知、比賽公告與 Admin 管理系統。

請以：

- 可正式部署
- 低維運成本
- 清楚 Domain Boundary
- 可測試
- 可長期維護
- Mobile-first
- GCP-native but not over-engineered

為原則設計。

不要把系統做成單純 Demo，也不要一開始使用 Kubernetes 或 Microservices。

---

# 1. Technology Stack

## Frontend

使用：

- React
- TypeScript
- Vite
- React Router
- TanStack Query
- Zustand
- Tailwind CSS
- Responsive Design
- Mobile-first
- framer motion

使用：

- shadcn/ui
- Lucide Icons

Frontend 部署於：

```text
Firebase Hosting
```

---

# 2. Backend

使用：

- Node.js
- TypeScript
- REST API

Backend Framework：

優先考慮：

```text
Fastify
```

若有充分理由也可以使用：

```text
NestJS
```

Backend 部署於：

```text
Google Cloud Run
```

Backend 負責：

- NCU Portal Authentication
- User Management
- Membership
- Premium Code
- Court Session
- Reservation
- Ranking
- Waitlist
- Booking Group
- QR
- Check-in
- Wallet
- Payment
- Violation
- Penalty
- Competition
- Notification
- Email
- Admin Operations
- Audit Log

所有重要 Business Rule 必須存在 Backend。

Frontend 不得自行決定：

```text
Reservation Ranking
Premium Priority
Penalty
Price
Token Charge
Waitlist
Check-in Validity
No-show
Membership Validity
```

---

# 3. GCP Infrastructure

本專案確定使用：

```text
Google Cloud Platform
```

不要再設計 AWS Alternative。

Infrastructure as Code：

```text
Pulumi Python
```

Infrastructure 放在：

```text
infra/
```

---

# 4. GCP Architecture

整體架構：

```text
User Browser
     │
     ▼
Firebase Hosting
React + Vite
     │
     ▼
Cloud Run
Node.js REST API
     │
     ├── NCU Portal OAuth / OIDC
     │
     ├── Cloud SQL PostgreSQL
     │
     ├── Cloud Storage
     │
     ├── Secret Manager
     │
     ├── Cloud Scheduler
     │
     ├── Cloud Tasks
     │
     └── External Transactional Email Provider
```

GCP Service Mapping：

```text
Frontend
→ Firebase Hosting

Backend
→ Cloud Run

Database
→ Cloud SQL for PostgreSQL

Images / Attachments
→ Cloud Storage

Docker Images
→ Artifact Registry

Secrets
→ Secret Manager

Scheduled Jobs
→ Cloud Scheduler

Async Reliable Jobs
→ Cloud Tasks

Logs
→ Cloud Logging

Metrics / Alerting
→ Cloud Monitoring

CI/CD
→ GitHub Actions + Artifact Registry + Cloud Run
```

---

# 5. Cloud Cost Principle

這是一個低流量校園系隊網站。

優先目標：

```text
Low idle cost
Low maintenance
Serverless where possible
Scale-to-zero where possible
Managed services
```

不要使用：

```text
GKE
Persistent Compute Engine VM
Redis
Kafka
Pub/Sub
Complex distributed systems
```

除非後續真的有明確需求。

Cloud SQL 雖然有固定成本，但因系統高度依賴：

```text
transaction
foreign key
row locking
relational consistency
```

因此仍採 PostgreSQL。

---

# 6. Authentication

網站完全不建立自己的：

```text
Email / Password
```

登入只允許：

```text
NCU Portal Account
```

所有能成功使用中央大學 Portal 驗證的人：

```text
都可以加入
```

不限制：

```text
資管系
管理學院
大學生
研究生
教職員
```

---

# 7. Portal Login Flow

登入流程：

```text
React
↓
GET /auth/login
↓
Cloud Run
↓
Redirect to NCU Portal
↓
User signs in on Portal
↓
Portal redirects to callback
↓
Cloud Run exchanges authorization code
↓
Fetch Portal identity
↓
Create/update local user
↓
Create application session
↓
Set Secure HttpOnly Cookie
↓
Redirect to React
```

優先採：

```text
OAuth 2.0 Authorization Code Flow
```

或：

```text
OpenID Connect
```

依 NCU Portal 正式支援方式實作。

---

# 8. Portal Secrets

所有 Portal Config 都必須由 Secret Manager / environment configuration 管理。

例如：

```text
NCU_PORTAL_CLIENT_ID
NCU_PORTAL_CLIENT_SECRET
NCU_PORTAL_REDIRECT_URI
NCU_PORTAL_AUTH_URL
NCU_PORTAL_TOKEN_URL
NCU_PORTAL_USERINFO_URL
```

禁止：

```text
把 CLIENT_SECRET 放進 Frontend
把 Portal Password 存入本站
把 Secret commit 至 Git
```

---

# 9. Application Session

登入後本站使用：

```text
Secure HttpOnly Cookie
```

Production Cookie：

```text
HttpOnly
Secure
SameSite
```

不要將長效 Authentication Token 放：

```text
localStorage
```

---

# 10. User Role 與 Membership

必須分開。

Role：

```text
MEMBER
ADMIN
```

Membership：

```text
NORMAL
PREMIUM
```

因此：

```text
role = ADMIN
membership = PREMIUM
```

可以同時成立。

但是 Admin Reservation 使用獨立規則。

---

# 11. First Login

第一次 Portal 登入：

```text
Create local user
membership = NORMAL
```

如果已經有帳號：

```text
update Portal-synced information
```

---

# 12. User Profile

Portal 同步資料：

```text
portal_user_id
student_id
name
email
academic_records
degree_type
```

Portal 提供的資料：

```text
不可由會員自行修改
```

本站可修改：

```text
avatar
display_name
```

不收集：

```text
phone_number
personal_bio
```

---

# 13. Avatar

會員可以上傳自訂 Avatar。

未上傳：

```text
Default Avatar
```

圖片使用：

```text
Google Cloud Storage
```

Frontend 不直接無限制 Upload。

推薦流程：

```text
Frontend
↓
Request signed upload URL
↓
Backend validates request
↓
Backend returns signed URL
↓
Frontend uploads directly to Cloud Storage
↓
Backend saves object path
```

驗證：

```text
file size
mime type
extension
allowed image types
```

---

# 14. Degree / Graduation

主要學生類型：

```text
UNDERGRADUATE
MASTER
```

一般推估：

```text
Undergraduate
→ admission year + 4 years

Master
→ admission year + 2 years
```

本平台不自行推估或驗證畢業日。Portal 帳號是否仍存在是會員資格的登入邊界；Portal 畢業後由 Portal 移除帳號。

Membership 規則是：

```text
Premium while Portal account remains valid
```

不是：

```text
Premium fixed graduation date
```

資料：

```text
expected_graduation_at
premium_started_at
premium_expires_at
```

其中 `expected_graduation_at` 僅作為可選的 Portal 相容性資料，Premium 不以它作為有效性判定；Premium 啟用時不設定平台端到期日。

如果 Portal 仍提供學籍／畢業欄位：

```text
expected_graduation_at
```

可同步保存，但不阻擋 Premium 兌換，也不會觸發平台端降級。

---

# 15. Premium Membership

Normal Member：

```text
繳隊費
↓
Admin 提供 Premium Code
↓
Member Redeem
↓
NORMAL → PREMIUM
```

兌換一次高級會員入會碼：

```text
Premium while Portal account remains valid
```

不需每學期重新繳。

---

# 16. Premium Code

Admin 可以：

```text
一次產生多組一次性 Premium Code
```

Admin 不需要預先指定 Code 給哪一個 User。

例如：

```text
NCU-BADM-X7K92Q
NCU-BADM-K2P91M
NCU-BADM-L81Q4N
```

狀態：

```text
UNUSED
REDEEMED
REVOKED
```

一個 Code：

```text
只能成功 Redeem 一次
```

Redeem 後記錄：

```text
redeemed_by
redeemed_at
```

Admin 可以：

```text
Revoke 尚未 Redeem 的 Code
```

---

# 17. Premium Code Concurrency

Premium Code Redemption 必須使用：

```text
database transaction
```

防止同一 Code 被兩人同時兌換。

必須保證：

```text
one code = one successful redemption
```

---

# 18. Navigation

一般會員：

```text
首頁
場租
比賽
錢包
通知
個人
```

Mobile 建議 Bottom Navigation：

```text
Home
Court
Wallet
Notification
Profile
```

Admin 額外：

```text
Admin Dashboard
```

---

# 19. Home Page

首頁至少包含：

```text
下一場預約
最近可預約場次
Token Balance
近期比賽
最新通知
Penalty / Violation warning
```

正常使用者如果沒有違規：

```text
不要一直強調 0 violation
```

---

# 20. Court Session

使用者：

```text
不選 Court A / B / C
```

Admin 只輸入：

```text
date
start_time
end_time
court_count
```

每面場：

```text
8 people
```

所以：

```text
capacity = court_count × 8
```

---

# 21. Session Duration

每個 Court Session：

```text
固定 1 hour
```

例如：

```text
18:00–19:00
19:00–20:00
20:00–21:00
```

全部是獨立 Session。

---

# 22. Admin Batch Create Sessions

Admin 可以輸入：

```text
Date: 2026-09-20
Start: 18:00
End: 22:00
Court Count: 3
```

Backend 自動建立：

```text
18–19
19–20
20–21
21–22
```

建立後 Admin 可以單獨修改：

```text
18–19 → 2 courts
19–20 → 3 courts
20–21 → 3 courts
21–22 → 1 court
```

---

# 23. Capacity

每場：

```text
capacity = court_count × 8
```

例如：

```text
3 courts = 24 people
```

---

# 24. Capacity Change

如果：

```text
3 courts → 2 courts
24 → 16
```

且已有：

```text
22 reservations
```

系統自動重新 Ranking：

```text
Rank 1–16
→ CONFIRMED

Rank 17+
→ WAITLISTED
```

受影響的會員：

```text
收到重要通知
```

如果容量增加：

```text
16 → 24
```

則：

```text
WAITLISTED → CONFIRMED
```

依現有候補順位自動遞補。

Admin 不得人工選擇哪些會員轉正。

---

# 25. Reservation Status

至少：

```text
CONFIRMED
WAITLISTED
CANCELLED
CHECKED_IN
NO_SHOW
SESSION_CANCELLED
```

---

# 26. Multi-session Booking

會員一次可以選：

```text
18–19
19–20
20–21
```

系統建立：

```text
BookingGroup BG001

├ Reservation R001
├ Reservation R002
└ Reservation R003
```

每一小時仍是獨立 Reservation。

---

# 27. Reservation Priority

開打前超過 1 小時：

完整順位：

```text
1 Admin

2 Premium + no active penalty

3 Premium + active penalty

4 Normal + no active penalty

5 Normal + active penalty
```

同群組：

```text
reserved_at ASC
```

---

# 28. Premium Insertion

在：

```text
session_start - now > 1 hour
```

Premium 可以超過 Normal。

例如容量 8：

```text
Normal A
Normal B
Normal C
Normal D
Normal E
Normal F
Normal G
Normal H
```

Premium P 加入：

```text
Premium P
Normal A
Normal B
Normal C
Normal D
Normal E
Normal F
Normal G

Normal H → WAITLIST
```

Normal H 收到通知。

---

# 29. 1-hour Ranking Lock

當：

```text
current_time >= session_start - 1 hour
```

Ranking Lock。

之後：

```text
Premium 不再插隊
Admin 也不再透過 Priority 插隊
```

如果場次滿：

新的 Premium / Admin：

```text
加入候補
```

不可以把 Confirmed 使用者擠掉。

---

# 30. Waitlist Lock

同一時間：

```text
Waitlist order 也鎖定
```

例如 Lock 時：

```text
Waitlist #1 Normal
Waitlist #2 Premium
```

Lock 之後有人取消：

```text
Normal #1 先轉正
```

不可重新套用 Premium Priority。

---

# 31. Auto Promotion

即使距離開打不到一小時：

如果 Confirmed User 取消：

```text
Waitlist #1
→ CONFIRMED
```

仍然自動遞補。

---

# 32. Admin Participation

Admin 可以決定：

```text
參加 / 不參加
```

Admin 參加：

```text
占用 1 capacity
```

Priority：

```text
最高
```

但只在 Ranking Lock 前有效。

Admin：

```text
fee = 0
QR = none
Check-in = none
Wallet payment = none
Violation = none
```

Admin Participation 只是：

```text
算人數
```

---

# 33. Admin Cancellation

Admin 取消自己參加：

```text
release capacity
```

若有候補：

```text
Waitlist #1 auto promoted
```

Admin：

```text
不記 Late Cancel
不記 No-show
不進 Penalty
```

---

# 34. Pricing

```text
Premium
30 Token / hour

Normal
50 Token / hour

Admin
0
```

---

# 35. Token

內部貨幣：

```text
Token
```

定義：

```text
1 Token = NT$1
```

Wallet Balance：

```text
永遠 >= 0
```

禁止負餘額。

---

# 36. Wallet Top-up

會員：

```text
將現金交給 Admin
```

Admin：

```text
Search user
↓
Enter top-up amount
↓
Confirm cash received
↓
Create Wallet Transaction
```

例如：

```text
+500 Token
```

---

# 37. Wallet Ledger

所有 Wallet 變動都必須建立 Ledger。

Transaction Type 至少：

```text
CASH_TOPUP
RESERVATION_PAYMENT
ADMIN_ADJUSTMENT
REFUND
```

保存：

```text
user_id
amount
balance_before
balance_after
transaction_type
related_reservation_id
operator_admin_id
reason
created_at
```

禁止直接修改 balance 而沒有 Transaction。

---

# 38. Wallet Transaction Safety

任何 Balance Change：

```text
必須使用 PostgreSQL Transaction
```

必要時：

```text
SELECT ... FOR UPDATE
```

防止：

```text
Double Charge
Concurrent Check-in
Negative Balance
Lost Update
```

---

# 39. Reservation Does Not Pre-charge

會員預約時：

```text
不檢查 Token Balance
不扣 Token
不 Hold Token
```

Balance = 0：

```text
仍然可以預約
```

---

# 40. Payment Happens at Check-in

流程：

```text
Admin Scan QR
↓
Select reservations
↓
Backend calculates total fee
↓
Check Wallet
↓
Confirm payment method
↓
Check-in + Payment transaction
```

---

# 41. Token Insufficient

例如：

```text
Wallet = 20
Fee = 30
```

禁止：

```text
Wallet = -10
```

也禁止：

```text
20 Token + 10 Cash
```

正確：

```text
Wallet remains 20
Full payment = Cash 30
```

---

# 42. Payment Method

至少：

```text
TOKEN
CASH
ADMIN_EXEMPT
```

---

# 43. Booking Group QR

一次 BookingGroup：

```text
一張 QR
```

不是每小時一張。

例如：

```text
18–19
19–20
20–21

→ One QR
```

---

# 44. QR Security

QR 不可直接包含：

```text
user_id
email
wallet_balance
reservation data
```

使用：

```text
opaque random token
```

或：

```text
signed high-entropy token
```

Backend 查詢 BookingGroup。

Token 必須：

```text
不可猜測
不可修改
不可 enumerate
```

---

# 45. QR Check-in

Admin Scan 後顯示：

```text
User
Membership
Wallet Balance

Today's reservations
```

只顯示：

```text
Today
```

可以包含：

```text
已開始
尚未開始
```

場次。

---

# 46. Multi-session Check-in

例如：

```text
☑ 18–19
☑ 19–20
☐ 20–21
```

Admin 可以只 Check-in 部分 Session。

Premium：

```text
2 selected
× 30
= 60 Token
```

---

# 47. Waitlist Cannot Check-in

Reservation：

```text
WAITLISTED
```

必須：

```text
disable checkbox
```

顯示：

```text
候補第 N 位
```

---

# 48. Idempotent Check-in

如果：

```text
Reservation = CHECKED_IN
```

再次掃 QR：

```text
不得再次扣 Token
不得再次建立 Cash Payment
不得再次建立 Wallet Transaction
```

所有 Check-in Payment API：

```text
必須 idempotent
```

---

# 49. Late Cancel

如果取消時間：

```text
> 1 hour before start
```

則：

```text
normal cancellation
no violation
```

如果：

```text
<= 1 hour before start
```

則：

```text
LATE_CANCEL violation
```

---

# 50. No-show

No-show 只在：

```text
session_end
```

後判定。

條件：

```text
Reservation was confirmed
AND
not cancelled
AND
not checked in
AND
session ended
```

結果：

```text
NO_SHOW
```

候補：

```text
永遠不算 No-show
```

---

# 51. Violation Window

使用：

```text
固定雙月週期
```

週期為當月 1 日至下個月最後一天。

例如：

```text
9/1–10/31
11/1–12/31
```

每個新週期開始時重新計算違規門檻。

歷史紀錄：

```text
永久保留
```

但是超過目前雙月週期：

```text
不影響 Penalty
```

---

# 52. Penalty Trigger

目前雙月週期：

```text
NO_SHOW >= 2
```

或：

```text
LATE_CANCEL >= 4
```

則：

```text
Activate Penalty
```

兩種違規：

```text
分開計算
```

例如：

```text
1 No-show
3 Late Cancel
```

不處罰。

---

# 53. Penalty Duration

Penalty 持續至目前雙月週期的最後一天。

保存：

```text
penalty_start_at
penalty_end_at
```

---

# 54. Penalty Ranking

Penalty 只影響：

```text
同 Membership Tier
```

因此：

```text
Premium normal
Premium penalty
Normal normal
Normal penalty
```

Premium penalty：

```text
仍然高於 Normal normal
```

---

# 55. Reservation Ranking Service

Ranking Logic 不可散落在 SQL / Controller。

必須建立類似：

```text
ReservationRankingService
```

集中處理：

```text
membership priority
penalty
admin participation
reservation timestamp
ranking lock
waitlist
capacity change
```

---

# 56. Re-ranking Trigger

Lock 前以下事件可能重新 Ranking：

```text
new reservation
cancel reservation
court_count change
penalty status change
admin participation
```

Lock 後：

```text
membership / penalty priority 不重新洗牌
```

但 Capacity Change 是特殊情況：

如果 Admin 修改實際場地數量：

```text
仍必須根據容量重新決定 confirmed / waitlisted
```

並發送通知。

---

# 57. Session Cancellation

Admin 可以取消：

```text
單一 1-hour session
```

取消後：

```text
CONFIRMED → SESSION_CANCELLED
WAITLISTED → SESSION_CANCELLED
```

不產生：

```text
Late Cancel
No-show
Penalty
Charge
```

所有受影響 User：

```text
Important Notification
+
Email
```

---

# 58. Admin Cannot Override Ranking

Admin 不可以：

```text
手動改 waitlist position
手動把 waitlist 變 confirmed
手動把 confirmed 變 waitlist
手動指定排名
```

Ranking 必須：

```text
完全由系統規則決定
```

---

# 59. Competition

第一版 Competition：

```text
純資訊公告
```

不做站內報名。

Admin 可以建立：

```text
title
cover_image
start_date
end_date
registration_deadline
location
organizer
description
registration_url
attachments
is_important
status
```

狀態：

```text
DRAFT
PUBLISHED
ARCHIVED
```

若有：

```text
registration_url
```

導向外部報名頁。

---

# 60. Notification

需要：

```text
In-app Notification Center
```

User 可以：

```text
View
Mark as read
```

---

# 61. Admin Notification Audience

至少：

```text
ALL_USERS
PREMIUM_MEMBERS
NORMAL_MEMBERS
SESSION_RESERVERS
```

SESSION_RESERVERS 包含：

```text
CONFIRMED
WAITLISTED
```

---

# 62. Normal Notification

一般公告：

```text
In-app only
```

不寄 Email。

---

# 63. Important Notification

重要通知：

```text
In-app
+
NCU Portal Email
```

Important event 至少：

```text
CONFIRMED → WAITLISTED

WAITLISTED → CONFIRMED

SESSION_CANCELLED

Court Capacity Change
且造成 Reservation Status 改變

Admin manually marks notification important

Important Competition Announcement
```

---

# 64. Email Architecture

GCP 不負責自行架 SMTP Server。

使用 External Transactional Email Provider。

推薦：

```text
Resend
```

或：

```text
SendGrid
```

Email Sending 不要阻塞主要 DB Transaction。

流程：

```text
Database transaction
↓
Notification record committed
↓
Create Cloud Task
↓
Cloud Run worker endpoint
↓
Call Email Provider
```

---

# 65. Cloud Tasks

Cloud Tasks 用於需要可靠非同步執行的工作：

```text
Important email
Bulk notifications
Capacity change notifications
Session cancellation notifications
```

Cloud Tasks target：

```text
Cloud Run internal worker endpoint
```

設計必須 idempotent。

---

# 66. Scheduled Jobs

使用：

```text
Cloud Scheduler
```

不要建立 Persistent Worker VM。

Scheduled jobs 至少：

```text
No-show processing
Penalty expiration
Premium expiration
Optional reservation reminder
```

---

# 67. No-show Scheduled Processing

例如每：

```text
5 minutes
```

Cloud Scheduler：

```text
Cloud Scheduler
↓
Authenticated Cloud Run endpoint
↓
find ended sessions
↓
find unprocessed confirmed reservations
↓
mark NO_SHOW
↓
create violation
↓
evaluate penalty
↓
create notification
```

所有操作必須：

```text
idempotent
```

---

# 68. Database

使用：

```text
Cloud SQL for PostgreSQL
```

需要：

```text
Foreign Keys
Unique Constraints
Indexes
Transactions
Row Locking
```

Cloud Run 使用：

```text
Cloud SQL Connector
```

不要將 Database 直接公開給 Internet。

---

# 69. Suggested Tables

至少考慮：

```text
users
user_profiles
memberships
premium_codes

court_sessions
booking_groups
reservations
admin_participations

wallets
wallet_transactions
payments

violations
penalties

competitions

notifications
notification_recipients

audit_logs
```

---

# 70. Cloud SQL Connection Pool

Cloud Run 可以水平擴展。

因此每個 Instance：

```text
限制 DB connection pool size
```

避免：

```text
too many Cloud Run instances
→ exhaust Cloud SQL connections
```

---

# 71. Object Storage

使用：

```text
Google Cloud Storage
```

存：

```text
avatars
competition covers
competition attachments
```

Database：

```text
只存 object path / metadata
```

---

# 72. Secret Manager

使用：

```text
Google Secret Manager
```

保存：

```text
NCU Portal credentials
DB credentials
Session secret
QR signing secret
Email API key
```

---

# 73. Artifact Registry

Cloud Run Docker Image：

```text
Artifact Registry
```

CI/CD：

```text
GitHub
↓
GitHub Actions
↓
Tests
↓
Build Docker image
↓
Push Artifact Registry
↓
Deploy Cloud Run
```

Frontend：

```text
GitHub Actions
↓
Build React
↓
Deploy Firebase Hosting
```

---

# 74. Environment

至少：

```text
local
staging
production
```

不要讓：

```text
staging / production
```

共用同一組 Database 或 Secret。

---

# 75. Logging

使用：

```text
Cloud Logging
```

Backend 使用 Structured JSON Logs。

至少紀錄：

```text
request_id
user_id when safe
route
status
latency
error_code
```

禁止 Log：

```text
Portal token
password
client secret
session cookie
full premium code
```

---

# 76. Monitoring

使用：

```text
Cloud Monitoring
```

至少監控：

```text
Cloud Run 5xx
Cloud Run latency
Cloud SQL CPU
Cloud SQL connections
Cloud Task failures
Scheduler failures
```

---

# 77. Admin Dashboard

Admin 至少可以：

## Court

```text
Create
Batch Create
Modify Court Count
Cancel Session
View Confirmed
View Waitlist
```

## Participation

```text
Join
Cancel Participation
```

## Premium

```text
Generate Codes
View Code Status
Revoke Unused Code
```

## Wallet

```text
Search User
View Balance
Top-up
View Transactions
Adjustment
```

## Competition

```text
Create
Edit
Publish
Archive
```

## Notification

```text
Create
Select Audience
Mark Important
```

## User

```text
Search
View Membership
Reservations
Violations
Wallet History
```

---

# 78. Court UI

主要依：

```text
Date
```

呈現。

例如：

```text
9/20

18–19
2 courts
12 / 16

19–20
3 courts
24 / 24
Waitlist 3

20–21
2 courts
10 / 16
```

會員不用知道：

```text
Court A
Court B
Court C
```

---

# 79. Reservation Result UI

一次預約多場時：

Backend 可能回：

```text
18–19 CONFIRMED
19–20 WAITLISTED #2
20–21 CONFIRMED
```

Frontend 必須：

```text
逐場呈現
```

不可只顯示：

```text
Booking successful
```

---

# 80. My Reservations

分類：

```text
Upcoming
Past
Cancelled
```

每筆顯示：

```text
date
time
status
waitlist position
fee
payment
check-in
```

---

# 81. QR Page

以：

```text
BookingGroup
```

顯示 QR。

旁邊顯示：

```text
Date
Sessions
Current Reservation Status
```

---

# 82. Wallet UI

顯示：

```text
Token Balance
```

以及：

```text
Token Transaction History
Payment History
```

不要提供：

```text
Credit Card
Online Top-up
```

---

# 83. Profile

顯示：

```text
Avatar
Display Name

Portal Name
NCU Email
Student ID
Degree
Expected Graduation

Membership
Premium Expiry

Wallet Balance

Current two-month cycle:
No-show x / 2
Late Cancel x / 4

Penalty Status
```

---

# 84. Security

至少考慮：

```text
Authentication
Authorization
RBAC
Input validation
SQL injection
XSS
CSRF
Secure Cookie
HTTPS
Rate limiting
Secure upload
QR protection
Secret management
```

Admin endpoint：

```text
Backend 必須檢查 role == ADMIN
```

不能只靠 Frontend。

---

# 85. Audit Log

至少紀錄：

```text
Generate Premium Codes
Revoke Code

Wallet Top-up
Wallet Adjustment

Create Court Session
Change Court Count
Cancel Session

Competition Publish

Important Notification Publish
```

格式：

```text
actor_admin_id
action
entity_type
entity_id
before
after
created_at
```

---

# 86. Error Format

使用統一格式：

```json
{
  "error": {
    "code": "RESERVATION_LOCKED",
    "message": "The reservation ranking has been locked."
  }
}
```

Frontend：

```text
使用 error.code
```

判斷。

不要解析 error message string。

---

# 87. Backend Module Design

採：

```text
domain-oriented modular architecture
```

例如：

```text
auth/
users/
membership/
premium-code/

court-session/
reservation/
ranking/
booking-group/

check-in/
wallet/
payment/

violation/
penalty/

competition/

notification/
email/

admin/
audit/
```

不要全部只分：

```text
controllers/
services/
models/
```

---

# 88. Repository Structure

建議 Monorepo：

```text
/
├── frontend/
│   └── React
│
├── backend/
│   ├── src/              # Node.js / Fastify
│   ├── prisma/
│   └── packages/
│       ├── shared/
│       ├── api-contract/
│       └── config/
│
├── infra/
│   └── Pulumi Python
│
├── doc/
│
├── .github/
│   └── workflows/
│
└── README.md
```

---

# 89. Frontend Structure

```text
frontend/src/

app/

features/
  auth/
  home/
  courts/
  reservations/
  qr/
  wallet/
  competitions/
  notifications/
  profile/
  premium/
  admin/

components/
layouts/
lib/
api/
hooks/
types/
```

---

# 90. API Design

請設計 REST API。

方向例如：

```text
GET    /api/v1/me

GET    /api/v1/court-sessions
POST   /api/v1/bookings

GET    /api/v1/my/reservations
GET    /api/v1/my/booking-groups
DELETE /api/v1/reservations/:id

POST   /api/v1/check-in/scan
POST   /api/v1/check-in/confirm

GET    /api/v1/wallet
GET    /api/v1/wallet/transactions

POST   /api/v1/premium/redeem

GET    /api/v1/competitions

GET    /api/v1/notifications
PATCH  /api/v1/notifications/:id/read
```

Admin：

```text
POST   /api/v1/admin/court-sessions/batch
PATCH  /api/v1/admin/court-sessions/:id
DELETE /api/v1/admin/court-sessions/:id

POST   /api/v1/admin/court-sessions/:id/participation
DELETE /api/v1/admin/court-sessions/:id/participation

POST   /api/v1/admin/premium-codes/batch
PATCH  /api/v1/admin/premium-codes/:id/revoke

POST   /api/v1/admin/wallet/top-up
POST   /api/v1/admin/wallet/adjustment

POST   /api/v1/admin/competitions
PATCH  /api/v1/admin/competitions/:id

POST   /api/v1/admin/notifications
```

請最後根據 Domain Model 定義完整 Contract。

---

# 91. Timezone

Business Timezone：

```text
Asia/Taipei
```

Database：

```text
UTC
```

API：

```text
ISO-8601
```

Frontend：

```text
Asia/Taipei
```

特別注意：

```text
1-hour lock
fixed two-month violation cycle
penalty through cycle end
session end no-show
```

---

# 92. Concurrency Requirements

特別檢查以下 Race Conditions：

```text
多人同時預約最後一個位置

Premium 同時插隊

Court capacity 同時修改

Reservation cancellation + promotion

Double QR Scan

Wallet simultaneous deduction

Premium Code double redeem

Scheduler 重複執行

Cloud Task retry
```

不能依賴 Frontend State 保證一致性。

---

# 93. Idempotency

至少：

```text
Premium Code redemption
Wallet top-up
QR Check-in
Token payment
Session cancellation
Waitlist promotion
No-show scheduled processing
Email task
```

都應考慮 Idempotency。

---

# 94. Testing

包含：

```text
Unit Tests
Integration Tests
API Tests
Critical E2E
```

Business Rule Test 優先於大量 Snapshot UI Test。

---

# 95. Ranking Test

## Premium insertion

```text
Capacity 8
8 Normal confirmed
1 Premium joins

Expected:
Premium confirmed
7 Normal confirmed
1 Normal waitlisted
```

## Lock

```text
< 1 hour before session
Normal confirmed
Premium joins

Expected:
Premium cannot displace Normal
```

## Penalty

```text
Premium normal
Premium penalty
Normal normal

Expected:
Premium normal
Premium penalty
Normal normal
```

---

# 96. Violation Test

```text
cancel > 1 hour
→ no violation

cancel <= 1 hour
→ LATE_CANCEL

confirmed + no check-in + session end
→ NO_SHOW

waitlist + session end
→ never NO_SHOW
```

---

# 97. Penalty Test

```text
2 NO_SHOW in the current two-month cycle
→ penalty until the cycle end
```

```text
4 LATE_CANCEL in the current two-month cycle
→ penalty until the cycle end
```

```text
1 NO_SHOW + 3 LATE_CANCEL
→ no penalty
```

---

# 98. Wallet Test

```text
Balance 100
Fee 30

→ 70
→ TOKEN
```

```text
Balance 20
Fee 30

→ Balance 20
→ CASH
```

Double QR Scan：

```text
→ no duplicate charge
```

---

# 99. V1 Non-goals

不要加入：

```text
Kubernetes
GKE
Microservices
Kafka
Pub/Sub unless truly required

Native Mobile App

LINE Bot
Push Notification

Online Payment Gateway
Credit Card

Internal Competition Registration

Court Assignment

Chat
Social Feed
Friend System
Player Rating
Matchmaking
```

---

# 100. Development Order

## Phase 1 Foundation

```text
Monorepo
TypeScript
PostgreSQL
Migration
Config
Logging
Error Handling
Testing
Docker
```

## Phase 2 GCP Foundation

```text
Pulumi
Artifact Registry
Cloud Run
Cloud SQL
Cloud Storage
Secret Manager
Firebase Hosting
```

## Phase 3 Auth

```text
NCU Portal OAuth/OIDC
User provisioning
Session Cookie
RBAC
```

## Phase 4 Membership

```text
Normal
Premium
Premium Code
Graduation expiry
```

## Phase 5 Court

```text
Session
Batch creation
Capacity
Admin participation
```

## Phase 6 Reservation

```text
Booking Group
Ranking
Premium Priority
Waitlist
Lock
Auto Promotion
```

## Phase 7 Violation

```text
Late Cancel
No-show
two-month cycle
penalty through cycle end
Cloud Scheduler
```

## Phase 8 Wallet

```text
Token
Ledger
Admin Top-up
Payment
```

## Phase 9 QR

```text
Integrated QR
Scanner
Multi-session Check-in
Cash fallback
Idempotency
```

## Phase 10 Notification

```text
In-app
Cloud Tasks
Important Email
```

## Phase 11 Competition

```text
Information
Images
Attachments
External link
```

## Phase 12 Profile

```text
Avatar
Cloud Storage upload
History
```

## Phase 13 Admin

```text
Dashboard integration
```

## Phase 14 CI/CD

```text
GitHub Actions
Test
Build
Artifact Registry
Cloud Run deploy
Firebase deploy
```

## Phase 15 Monitoring

```text
Cloud Logging
Cloud Monitoring
Alerts
Backup
```

---

# 101. Core Product Rules

任何實作都不能違反：

```text
Portal-only authentication

Anyone with valid NCU Portal account can join

Premium lasts while the Portal account remains valid

Admin highest reservation priority before lock

Premium > Normal

Penalty only affects same membership tier

1-hour ranking lock

Waitlist auto promotion remains active after lock

Capacity = court_count × 8

Each session = 1 hour

Integrated BookingGroup QR

Payment only at check-in

Token never negative

Insufficient Token = full cash payment

No-show determined at session end

Fixed two-month violation cycle

2 No-shows → penalty

4 Late Cancels → penalty

Penalty lasts until the current two-month cycle ends

Admin has no QR/payment/violation

Admin cannot manually change reservation ranking

Normal notification = in-app

Important notification = in-app + NCU email

Competition = information only

GCP only
```

如果 Architecture Design 與 Business Rules 衝突：

```text
Business Rules 優先
```

---

# 102. First Task

現在先不要直接大量寫程式。

第一步請根據以上需求輸出：

## A. GCP System Architecture

完整描述：

```text
Firebase Hosting
Cloud Run
Cloud SQL
Cloud Storage
Secret Manager
Cloud Scheduler
Cloud Tasks
Artifact Registry
Cloud Logging
Cloud Monitoring
External Email Provider
NCU Portal
```

並畫出 Mermaid Architecture Diagram。

## B. Domain Model

定義每個 Domain Boundary。

## C. PostgreSQL ERD

列出：

```text
Tables
Columns
PK
FK
Unique Constraints
Indexes
```

並提供 Mermaid ERD。

## D. Reservation State Machine

完整描述：

```text
Confirmed
Waitlisted
Cancelled
Checked-in
No-show
Session Cancelled
```

## E. Ranking Algorithm

使用 pseudocode 清楚描述：

```text
Admin priority
Premium priority
Penalty
1-hour lock
Waitlist order
Auto promotion
Capacity changes
```

## F. Transaction Strategy

說明：

```text
Reservation concurrency
Wallet locking
QR check-in
Premium Code redemption
Waitlist promotion
```

如何避免 race condition。

## G. Notification Architecture

說明：

```text
In-app notification
Cloud Tasks
Email
Retry
Idempotency
```

## H. Cloud Scheduler Jobs

列出：

```text
Job
Frequency
Target
Idempotency strategy
```

## I. GCP Cost-conscious Design

指出：

```text
哪些服務會有 idle cost
哪些能 scale-to-zero
最主要固定成本來源
如何降低 Cloud SQL 成本
```

## J. Repository Structure

產出完整 Monorepo Structure。

## K. API Contract

列出：

```text
Method
Path
Auth
Request
Response
Error Code
```

## L. Implementation Plan

拆成：

```text
可單獨完成
可測試
可 Commit
```

的小型 Tasks。

在以上 Architecture / Design 完成前，不要直接生成整個系統。
