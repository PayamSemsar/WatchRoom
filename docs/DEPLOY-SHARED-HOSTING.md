# راهنمای استقرار روی هاست اشتراکی Node.js

WatchRoom از **دو پروسه‌ی Node.js** تشکیل می‌شود که هر دو روی یک هاست Node.js (cPanel/Passenger/Plesk/CloudLinux یا هر هاستی که `npm run start` و پورت اختصاصی می‌دهد) قابل اجرا هستند:

1. وب‌اپ Next.js (`npm run start` → پورت 3000 به‌صورت پیش‌فرض)
2. سرور Socket.IO (`npm run socket` → پورت `SOCKET_PORT`، پیش‌فرض 3001)

اگر هاست فقط **یک** پروسه‌ی Node می‌دهد، باید سرور socket را روی یک اپ/پورت دیگر همان هاست اجرا کنید یا از VPS استفاده کنید (توضیح در بخش محدودیت‌ها).

## ۱. پیش‌نیازها

- Node.js **20 یا بالاتر** (طبق `engines` در `package.json`)
- MySQL 8 یا MariaDB 11 با یک دیتابیس خالی و کاربر مخصوص
- دسترسی به پورت‌های 3000 و 3001 (یا هر دو پورتی که هاست پشتیبانی می‌کند) از بیرون
- HTTPS (برای کوکی `Secure`، HSTS و دوربین/میکروفن در مرورگر). اگر هاست SSL نمی‌دهد، پروکسی معکوس Cloudflare/هاست را فعال کنید.

## ۲. متغیرهای محیطی

در پنل هاست (Environment Variables) یا فایل `.env` روی سرور — هرگز داخل گیت نگذارید:

| متغیر | مقدار در هاست | الزامی |
| --- | --- | --- |
| `DATABASE_URL` | `mysql://USER:PASS@127.0.0.1:3306/DBNAME` | بله |
| `NEXT_PUBLIC_APP_URL` | `https://watch.example.com` (بدون `/` آخر) | بله |
| `SOCKET_URL` | `https://socket.example.com` یا آدرس مستقیم پورت socket؛ باید از مرورگر قابل دسترسی باشد | بله |
| `SOCKET_PORT` | پورت سرور socket (پیش‌فرض `3001`) | خیر |
| `SOCKET_CORS_ORIGIN` | `https://watch.example.com` (می‌توان چند مقدار با کاما داد) | بله در production |
| `SESSION_COOKIE_DOMAIN` | فقط اگر وب‌اپ و socket روی زیردامنه‌های یک دامنه‌اند: `.example.com` | خیر |
| `NEXT_PUBLIC_STUN_SERVER` | `stun:stun.l.google.com:19302` یا STUN خودتان | توصیه‌شده |
| `NEXT_PUBLIC_TURN_URL` / `NEXT_PUBLIC_TURN_USERNAME` / `NEXT_PUBLIC_TURN_CREDENTIAL` | اگر TURN دارید | اختیاری |
| `MAX_CALL_PARTICIPANTS` | ۲ تا ۸ (پیش‌فرض ۴) — فقط سرور socket | خیر |
| `NODE_ENV` | `production` (دستور `next start` خودش تنظیم می‌کند) | خودکار |

> `NEXT_PUBLIC_*` هنگام `npm run build` داخل فایل‌های کلاینت قرار می‌گیرد؛ بعد از تغییر این مقادیر باید دوباره build کنید.

## ۳. نصب و build

```bash
npm ci                      # نصب دقیق از lockfile (شامل tsx که در dependencies است)
npx prisma migrate deploy   # اجرای migrationها
npx prisma generate         # ساخت Prisma Client (در npm run build هم انجام می‌شود)
npm run build
```

نکته‌ها:
- اگر هاست فقط dependencyهای production را نصب می‌کند (`npm ci --omit=dev`)، دستور `prisma` CLI را جدا با `npx prisma@6.19.3 migrate deploy` اجرا کنید یا ابتدا با devDependencies نصب کنید و بعد `npm ci --omit=dev` بزنید.
- اگر روی همین هاست قبلاً دیتابیس را با `prisma db push` ساخته‌اید (نسخه‌های قبل از migrationها)، یک بار این سه دستور را بزنید تا تاریخچه migration همگام شود:
  ```bash
  npx prisma db push                 # فقط اگر تغییر schema دارید
  npx prisma migrate resolve --applied 20261219000000_init
  npx prisma migrate resolve --applied 20261219010000_room_settings_control_and_pending
  npx prisma migrate resolve --applied 20261219020000_audit_index_cleanup
  npx prisma migrate status
  ```
- برای دیتابیس خالی جدید فقط `npx prisma migrate deploy` کافی است.

## ۴. اجرا

روش رایج در هاست‌های اشتراکی (cPanel → Setup Node.js App / Passenger): یک اپ Node با startup file که `npm run start` را اجرا کند، و یک اپ Node دوم (یا دیمن/systemd) برای `npm run socket`.

نمونه‌ی اجرای دستی/دیمن:

```bash
# وب‌اپ
NODE_ENV=production npm run start -- -p 3000

# سرور socket (پروسه جدا)
npm run socket
```

بررسی سلامت:
- `GET https://watch.example.com/fa` → 200
- `GET http://127.0.0.1:3001/` → `{"ok":true,"service":"watchroom-socket"}`
- در مرورگر، صفحه‌ی اتاق باید نشان «متصل» (socket connected) را نشان دهد.

### نکات Reverse Proxy
- اگر پشت nginx/Cloudflare هستید، مسیر `/socket.io/` (WebSocket) باید به پورت `SOCKET_PORT` با هدرهای `Upgrade` و `Connection` منتقل شود، یا یک زیردامنه‌ی جدا (مثلاً `socket.example.com`) به آن پورت داده شود. سپس `SOCKET_URL` را همان آدرس عمومی بگذارید.
- `NEXT_PUBLIC_APP_URL` باید دقیقاً مبدأ مرورگر باشد (https و بدون اسلش آخر) تا بررسی CSRF و لینک‌ها درست کار کند.
- ترجیحاً هدر `X-Forwarded-For` توسط پروکسی تنظیم شود؛ rate limit بر اساس آن کار می‌کند.

## ۵. پشتیبان‌گیری و بازگردانی

پشتیبان ساده از دیتابیس (MariaDB/MySQL):

```bash
mysqldump --single-transaction --routines --triggers \
  -h 127.0.0.1 -u USER -p DBNAME > backup-$(date +%F).sql
```

بازگردانی:

```bash
mysql -h 127.0.0.1 -u USER -p DBNAME < backup-2026-12-19.sql
npx prisma migrate deploy   # اگر نسخه‌ی کد جدید migration تازه دارد
```

- پشتیبان را خارج از پوشه‌ی پروژه و خارج از گیت نگه دارید.
- چیز مهم دیگری برای پشتیبان‌گیری در سرور نیست: فایل‌های ویدیو روی سرور ذخیره نمی‌شوند و نشست‌ها در دیتابیس‌اند.

## ۶. به‌روزرسانی نسخه

```bash
git pull                # یا آپلود فایل‌های جدید (بدون .env)
npm ci
npx prisma migrate deploy
npm run build
# ری‌استارت هر دو پروسه (وب‌اپ و socket) از پنل هاست
```

## ۷. محدودیت‌های هاست اشتراکی

- **دو پروسه لازم است**: وب‌اپ و سرور socket. اگر هاست فقط یک پروسه می‌دهد، سرور socket را روی سرور دیگری اجرا کنید و `SOCKET_URL` را به آن بدهید (کوکی نشست باید با `SESSION_COOKIE_DOMAIN` مشترک باشد یا از زیردامنه‌ی مشترک استفاده شود).
- **تک‌نمونه‌ای**: rate limit، حضور آنلاین، وضعیت تماس و watcher در حافظه‌ی پروسه‌ی socket هستند. Horizontal scaling (چند پروسه socket پشت load balancer) بدون Redis پشتیبانی نمی‌شود.
- **CPU/RAM**: هر تماس mesh برای هر شرکت‌کننده یک اتصال WebRTC می‌سازد؛ برای هاست‌های کم‌منبع `MAX_CALL_PARTICIPANTS` را کم بگذارید.
- **پورت‌ها**: بسیاری از هاست‌های اشتراکی فقط یک پورت Node می‌دهند؛ در این حالت به VPS، PaaS یا زیردامنه با پورت جدا نیاز دارید.
- **کرون/تایمر**: پروسه‌ی socket باید همیشه در حال اجرا باشد (دیمن/Passenger)، وگرنه همگام‌سازی، چت و تماس قطع می‌شوند.
- **دسترسی فایل**: پوشه‌ی `.next` باید قابل خواندن باشد؛ نیازی به نوشتن در فایل‌سیستم نیست.
- **بک‌گراند**: بدون ذخیره‌سازی فایل؛ پاک‌سازی داده‌های قدیمی (اتاق‌های بسته، پیام‌ها، کاربران مهمان بدون استفاده) فعلاً خودکار نیست و در صورت نیاز باید دستی/با cron انجام شود.
