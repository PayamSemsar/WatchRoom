# WatchRoom

اتاق‌های خصوصی تماشای همگام ویدیو: پخش هم‌زمان، چت زنده، تماس صوتی/تصویری (WebRTC) و تنظیمات کامل اتاق — دو زبانه (فارسی/انگلیسی) و بدون نیاز به ثبت‌نام.

## استک

- Next.js 15.5 (App Router) + TypeScript سخت‌گیرانه (بدون `any`) + Tailwind CSS + کامپوننت‌های shadcn/ui + Lucide
- Prisma 6 + MySQL/MariaDB
- Socket.IO (سرور جداگانه در `server/socket-server.ts`) برای همگام‌سازی، چت و سیگنالینگ WebRTC
- Zod + React Hook Form برای اعتبارسنجی سمت کلاینت و سرور

## پیش‌نیازها

- Node.js 20+ و npm
- MySQL 8 یا MariaDB 11 (پورت پیش‌فرض 3306)

## نصب و راه‌اندازی

```bash
npm install
cp .env.example .env        # مقادیر را ویرایش کنید (DATABASE_URL و آدرس‌ها)
npx prisma migrate deploy   # ساخت/به‌روزرسانی جدول‌ها با migrationهای رسمی
npx prisma generate
npm run build
npm run start               # وب‌اپ روی http://localhost:3000
npm run socket              # سرور Socket.IO روی پورت SOCKET_PORT (پیش‌فرض 3001)
```

برای توسعه:

```bash
npm run dev
npm run socket:dev
```

بررسی کد: `npx tsc --noEmit` و `npm run lint`.

## متغیرها (.env)

| متغیر | توضیح |
| --- | --- |
| `DATABASE_URL` | رشته اتصال MySQL برای وب‌اپ و سرور socket |
| `NEXT_PUBLIC_APP_URL` | آدرس عمومی برنامه (لینک‌ها، CSRF، canonical، sitemap) |
| `SOCKET_URL` | آدرس سرور Socket.IO که صفحه اتاق از آن استفاده می‌کند |
| `SOCKET_PORT` | پورت سرور Socket.IO (پیش‌فرض 3001) |
| `SOCKET_CORS_ORIGIN` | مبدأهای مجاز مرورگر برای اتصال socket (با کاما جدا شوند) |
| `SESSION_COOKIE_DOMAIN` | اختیاری؛ برای اشتراک کوکی بین زیردامنه‌ها |
| `NEXT_PUBLIC_STUN_SERVER` | STUN برای WebRTC (پیش‌فرض STUN عمومی گوگل) |
| `NEXT_PUBLIC_TURN_URL/USERNAME/CREDENTIAL` | TURN اختیاری برای NAT سخت |
| `MAX_CALL_PARTICIPANTS` | سقف شرکت‌کننده تماس گروهی (۲ تا ۸، پیش‌فرض ۴؛ فقط سمت سرور) |

> `NEXT_PUBLIC_*` هنگام build داخل باندل کلاینت قرار می‌گیرد؛ بعد از تغییر، دوباره build کنید.
> هیچ‌وقت فایل `.env` را commit نکنید؛ فقط `.env.example` در گیت است.

## امکانات

- **ساخت/ورود به اتاق**: نام اتاق، رمز اختیاری، نام نمایشی مهمان، کد ۸ کاراکتری.
- **تماشای همگام**: میزبان لینک ویدیو (mp4/webm و... با URL مستقیم `http/https`) را بارگذاری می‌کند؛ پخش/توقف/جابه‌جایی با ساعت تصحیح‌شده سرور همگام می‌شود.
- **تنظیمات اتاق (فقط میزبان)**: تغییر نام اتاق، کنترل همگام (فقط میزبان / همه اعضا؛ بارگذاری لینک همیشه میزبان)، اجازه چت، اجازه میکروفن، اجازه دوربین، تأیید ورود مهمان‌ها، سقف اعضای آنلاین (۲ تا ۲۰). تغییرات سمت سرور اعمال و از طریق socket به همه پخش می‌شود.
- **تأیید مهمان**: در صورت فعال بودن، عضویت جدید `PENDING` می‌شود تا میزبان از پنل اعضا تأیید یا رد کند.
- **چت زنده**: تاریخچه صفحه‌بندی‌شده، نشانگر تایپ، پیام‌های سیستمی، محدودیت نرخ.
- **تماس**: صوتی/تصویری mesh برای حداکثر `MAX_CALL_PARTICIPANTS` نفر با میکروفن/دوربین قابل کنترل و محدودیت‌های اتاق.
- **نقش‌ها**: میزبان (سازنده؛ با خروج او نقش به قدیمی‌ترین عضو آنلاین منتقل می‌شود) و اعضا.

## ساختار پروژه

```
prisma/schema.prisma         مدل‌ها: User, Room, RoomSettings, RoomMember, VideoSession, Message
server/socket-server.ts      سرور Socket.IO (احراز هویت نشست، کنترل دسترسی، همگام‌سازی، چت، تماس)
src/app/[locale]/            صفحات fa/en: خانه، ساخت اتاق، ورود به اتاق، اتاق
src/app/api/                 APIها: rooms (ساخت/بررسی/ورود/خروج/بستن/تنظیمات/تأیید اعضا)، auth/session
src/app/sitemap.ts, robots.ts, [locale]/opengraph-image.tsx
src/components/room/         پلیر، چت، اعضا، تماس، تنظیمات اتاق
src/hooks/                   use-room-realtime (socket + state)، use-room-call (WebRTC)
src/lib/                     prisma، session، security، rate-limit، validation، socket-types، seo، i18n
messages/fa.json, en.json    رشته‌های دو زبان
docs/ARCHITECTURE-SECURITY.md سند کوتاه معماری و امنیت
```

## امنیت (خلاصه)

- هدرهای امنیتی در `next.config.ts`: CSP، X-Frame-Options، nosniff، Referrer-Policy، Permissions-Policy، COOP؛ HSTS فقط در production.
- بررسی CSRF (هم‌مبدأ بودن) روی همه‌ی درخواست‌های تغییردهنده، کوکی نشست `HttpOnly` و `Secure` در production.
- اعتبارسنجی Zod در کلاینت و سرور؛ کوئری‌های پارامتری Prisma؛ escape پیش‌فرض React و پاک‌سازی ورودی‌ها.
- کنترل دسترسی سمت سرور در همه‌ی APIها و رویدادهای socket (میزبان/عضو آنلاین/عضویت در همان اتاق) و rate limit در حافظه.
- جزئیات در [docs/ARCHITECTURE-SECURITY.md](docs/ARCHITECTURE-SECURITY.md).

## دیتابیس، migration و پشتیبان‌گیری

- migrationهای رسمی در `prisma/migrations/` هستند:
  - `20261219000000_init` — اسکیمای پایه
  - `20261219010000_room_settings_control_and_pending` — `allowMemberControl` و وضعیت `PENDING`
  - `20261219020000_audit_index_cleanup` — حذف ایندکس تکراری `users.sessionHash`
- روی دیتابیس خالی: `npx prisma migrate deploy`.
- روی دیتابیسی که قبلاً با `prisma db push` ساخته شده: یک بار `npx prisma db push` و سپس `npx prisma migrate resolve --applied <name>` برای هر سه migration (جزئیات در [docs/DEPLOY-SHARED-HOSTING.md](docs/DEPLOY-SHARED-HOSTING.md)).
- تغییر اسکیما در توسعه: `npx prisma migrate dev --name change_name`.

پشتیبان‌گیری و بازگردانی:

```bash
mysqldump --single-transaction -h 127.0.0.1 -u USER -p DBNAME > backup.sql
mysql -h 127.0.0.1 -u USER -p DBNAME < backup.sql
```

## مستندات

- [docs/ARCHITECTURE-SECURITY.md](docs/ARCHITECTURE-SECURITY.md) — معماری و امنیت
- [docs/DEPLOY-SHARED-HOSTING.md](docs/DEPLOY-SHARED-HOSTING.md) — استقرار روی هاست اشتراکی Node.js
- [CHANGELOG.md](CHANGELOG.md) — تغییرات نسخه‌ها
- [CONTRIBUTING.md](CONTRIBUTING.md) — قواعد مشارکت
- [LICENSE](LICENSE) — مجوز MIT

## محدودیت‌های شناخته‌شده

- URL ویدیو باید مستقیم و قابل پخش در مرورگر (`http/https`) باشد؛ سرویس‌های DRM/پلتفرم‌های دارای لینک اختصاصی پشتیبانی نمی‌شوند.
- تماس به‌صورت mesh است و برای تعداد کم شرکت‌کننده طراحی شده؛ بدون TURN ممکن است پشت NAT سخت وصل نشود.
- rate limit و وضعیت تماس در حافظه‌ی هر پروسه است (تک‌نمونه‌ای)؛ برای چند نمونه به Redis نیاز است که در استک فعلی نیست.
- CSP برای اسکریپت‌ها `'unsafe-inline'` دارد چون صفحات عمومی استاتیک‌اند (توضیح در سند امنیت).
- هاست باید دو پروسه‌ی Node (وب‌اپ و socket) و پورت عمومی برای socket بدهد؛ جزئیات در سند استقرار.
- OAuth/ورود واقعی وجود ندارد؛ همه‌ی کاربران مهمان هستند.
- پاک‌سازی خودکار داده‌های قدیمی (اتاق‌های بسته، پیام‌ها، مهمان‌های بدون استفاده) پیاده نشده است.
