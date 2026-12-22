# معماری و امنیت WatchRoom

## معماری

- **وب‌اپ Next.js (App Router)**: صفحات عمومی `fa/en` به‌صورت SSR/استاتیک (سئو)، صفحات اتاق پویا و خصوصی (`force-dynamic`, `noindex`). APIها در `src/app/api/` با Runtime نود.
- **سرور Socket.IO مستقل** (`server/socket-server.ts`): در handshake کوکی نشست را می‌خواند و کاربر، اتاق و عضویت `ONLINE` را از دیتابیس بررسی می‌کند. هر رویداد مجدداً از دیتابیس مجوز را می‌سنجد (هرگز به کلاینت اعتماد نمی‌کند).
- **داده**: Prisma + MySQL/MariaDB با migrationهای رسمی در `prisma/migrations/`. مدل‌ها: `User` (نشست مهمان با هش توکن)، `Room` (+ `hostId`, `title`, `status`)، `RoomSettings` (تنظیمات اتاق)، `RoomMember` (`ONLINE/OFFLINE/PENDING`)، `VideoSession` (وضعیت مرجع پخش)، `Message`. ایندکس‌ها: `roomCode` یکتا، `room_members(roomId,status)` و `(roomId,userId)` یکتا، `messages(roomId,createdAt)`، `sessionHash` یکتا (ایندکس تکراری حذف شد).
- **Watcher اتاق‌ها**: هر ثانیه فقط کانال‌های عمومی `room:CODE` (نه کانال‌های خصوصی کاربران) خوانده می‌شوند؛ tickها روی هم نمی‌افتند؛ اعلان بسته‌شدن اتاق فقط یک بار ارسال می‌شود و snapshot غیرفعال نگه داشته می‌شود.
- **همگام‌سازی پخش**: سرور Socket.IO ساعت مرجع دارد؛ کلاینت‌ها با `clock:sync` اختلاف ساعت را می‌گیرند و موقعیت پخش را از `VideoSession` + `lastSyncedAt` محاسبه می‌کنند.
- **تغییرات وب‌اپ → socket**: watcher دوره‌ای (۱ ثانیه) فقط اتاق‌های دارای اتصال را می‌خواند و تغییر میزبان، بستن اتاق، تغییر تنظیمات/نام و تغییر لیست اعضا را broadcast می‌کند.
- **تنظیمات اتاق**: API `POST /api/rooms/:roomId/settings` (فقط میزبان؛ دوباره در DB بررسی می‌شود). رویدادهای پخش/چت/تماس در سرور socket طبق `RoomSettings` محدود می‌شوند: `allowChat`، `allowMic`، `allowCamera`، `allowMemberControl` (بارگذاری لینک همیشه میزبان)، `requireApproval`، `maxMembers`.
- **تأیید ورود**: با `requireApproval`، عضویت جدید `PENDING` می‌شود؛ `POST /api/rooms/:roomId/members/:userId/{approve,reject}` (فقط میزبان) وضعیت را تغییر می‌دهد و watcher لیست اعضا را به‌روز می‌کند. کاربر `PENDING` اجازه اتصال socket ندارد.
- **تماس WebRTC**: سیگنالینگ (offer/answer/ICE) فقط بین شرکت‌کنندگان تماس همان اتاق relay می‌شود؛ وضعیت تماس در حافظه سرور socket است.

## امنیت

### احراز هویت و نشست
- مهمان‌ها توکن تصادفی ۳۲ بایتی می‌گیرند؛ فقط هش SHA-256 در `User.sessionHash` ذخیره می‌شود. کوکی `wr_session` با `HttpOnly`, `SameSite=Lax`, `Path=/` و `Secure` در production.

### CSRF
- همه‌ی مسیرهای `POST` تغییردهنده از `isSameOriginRequest` استفاده می‌کنند: `Sec-Fetch-Site` (در صورت وجود) باید same-origin/none باشد؛ در غیر این صورت `Origin` (یا در نبود آن `Referer`) باید با میزبان/`NEXT_PUBLIC_APP_URL` بخواند. درخواست cross-site و درخواست بدون هیچ‌یک از این هدرها رد می‌شود. Socket.IO فقط مبدأهای `SOCKET_CORS_ORIGIN` را می‌پذیرد.

### کنترل دسترسی (IDOR)
- APIها نقش را از دیتابیس می‌خوانند: `leave/close/settings/approve/reject` میزبان یا عضویت همان اتاق را بررسی می‌کنند؛ `approve/reject` فقط روی عضو همان اتاق اثر دارد.
- Socket: `verifyMember` عضویت `ONLINE` و باز بودن اتاق را در هر رویداد بررسی می‌کند؛ `verifyVideoControl` برای بارگذاری لینک میزبان را الزامی می‌کند و برای کنترل پخش، میزبان یا (در صورت `allowMemberControl`) عضو آنلاین. سیگنالینگ فقط به شرکت‌کننده‌های همان تماس و اعضای آنلاین همان اتاق relay می‌شود.

### XSS و تزریق
- محتوای کاربر فقط به‌صورت متن رندر می‌شود (escape خودکار React)؛ هیچ `dangerouslySetInnerHTML` روی داده کاربر نیست. تنها HTML خام، JSON-LD استاتیک صفحه اصلی است که `<` در آن به `\u003c` تبدیل می‌شود.
- ورودی‌ها با Zod (طول، نوع، الگو، URL فقط `http/https`) در کلاینت و سرور اعتبارسنجی می‌شوند؛ Prisma از کوئری پارامتری استفاده می‌کند (بدون SQL خام).
- پیام‌ها/نام‌های کاربر حداکثر طول دارند؛ URL ویدیو فقط `http/https` است.

### هدرهای امنیتی (`next.config.ts`)
- `Content-Security-Policy`: `default-src 'self'`، `frame-ancestors 'none'`، `object-src 'none'`، `base-uri 'self'`، `form-action 'self'`، `worker-src 'self' blob:`، محدودیت‌های connect/img/media برای socket و ویدیوی خارجی، `frame-src https: http:` برای امبد.
  - **چرا nonce نداریم؟** صفحات عمومی استاتیک تولید می‌شوند تا سئو و سرعت حفظ شود؛ CSP با nonce نیازمند رندر پویا برای هر درخواست است و اسکریپت‌های inline خود Next در صفحات استاتیک را می‌شکند. بنابراین `script-src` شامل `'unsafe-inline'` است و ریسک XSS از طریق عدم تزریق HTML کاربر و اعتبارسنجی سخت‌گیرانه کنترل می‌شود. در حالت توسعه `'unsafe-eval'` هم اضافه می‌شود.
- `X-Frame-Options: DENY`، `X-Content-Type-Options: nosniff`، `Referrer-Policy: strict-origin-when-cross-origin`، `Permissions-Policy` محدود (دوربین/میکروفن/فول‌اسکرین فقط self؛ payment/usb/geolocation خاموش)، `Cross-Origin-Opener-Policy: same-origin`، `X-Permitted-Cross-Domain-Policies: none`.
- `Strict-Transport-Security` فقط در production.
- `X-Robots-Tag: noindex, nofollow` و metadata `robots` برای صفحات اتاق؛ `robots.txt` مسیرهای `/api/`, `/room/`, `/fa/room/`, `/en/room/` را می‌بندد.

### Rate limit
- HTTP (حافظه، بر اساس IP از `x-forwarded-for`): ساخت اتاق ۱۰/۱۰دقیقه، ورود ۲۰/۱۰دقیقه، بررسی اتاق ۶۰/دقیقه، بستن ۱۰/دقیقه، خروج ۳۰/دقیقه، تنظیمات ۲۰/دقیقه، مدیریت اعضا ۳۰/دقیقه، نشست ۱۲۰/دقیقه.
- Socket (بر اساس کاربر/سوکت): چت ۵/۵ثانیه و ۲۰/دقیقه، تاریخچه ۳۰/۱۰ثانیه، تایپ ۱۵/۵ثانیه، تماس join ۱۵/۳۰ثانیه، update ۴۰/۱۰ثانیه، offer/answer ۲۰/۱۰ثانیه، ICE ۱۰۰/۱۰ثانیه، رویدادهای ویدیو ۳۰/۵ثانیه. `maxHttpBufferSize` 64KB و سقف طول SDP/ICE. کلیدهای rate limit مربوط به سوکت هنگام disconnect پاک می‌شوند و ورودی‌های منقضی بر اساس زمان انقضای خود حذف می‌شوند (سقف ۱۰٬۰۰۰ کلید).
- محدودیت‌ها: حافظه‌ی rate limit، حضور، تماس و snapshot در یک پروسه است؛ برای چند نمونه به Redis نیاز است. سرور socket با `SIGTERM`/`SIGINT` تمیز خاموش می‌شود و تایمر watcher مانع خروج پروسه نمی‌شود.

### نشست خطا
- پاسخ‌های خطای API فقط کدهای ثابت (`invalid_input`, `forbidden`, `room_not_found`, ...) برمی‌گردانند؛ جزئیات فقط در لاگ سرور ثبت می‌شود. خطای دیتابیس به `database_unavailable` (503) و خطای ناشناخته به `server_error` (500) تبدیل می‌شود. `Cache-Control: no-store` روی پاسخ‌های API.
- متغیرهای محیطی فقط سمت سرور خوانده می‌شوند (`NEXT_PUBLIC_*` عمداً عمومی‌اند) و `.env` در `.gitignore` است. هیچ راز امضای نشست لازم نیست چون توکن نشست تصادفی ۲۵۶ بیتی است و فقط هش آن ذخیره می‌شود.
- ورود مهمان: رمز اتاق قبل از ساخت کاربر مهمان بررسی می‌شود تا حدس‌های اشتباه رکورد `User` نسازند؛ تأیید میزبان هم سقف اعضای آنلاین را رعایت می‌کند.

### سئو و دسترس‌پذیری
- `metadataBase`, title/description, canonical, hreflang/alternates (`fa`, `en`, `x-default`), Open Graph, Twitter، تصویر OG ایستا (`opengraph-image.tsx`)، `sitemap.xml`, `robots.txt`, JSON-LD (`WebSite` + `WebApplication`) در صفحه اصلی.
- صفحه خطا (`error.tsx`، `global-error.tsx`)، 404، loading اسکلتون، skip-link، focus-visible واضح، aria برای تب‌ها/لیست‌ها/هشدارها و RTL/LTR کامل.
