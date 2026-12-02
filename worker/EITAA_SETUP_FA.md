# ورود یکپارچه ایتا در آرکید — راهنمای راه‌اندازی و انتشار

این سند وضعیت واقعی پیاده‌سازی را توضیح می‌دهد: چه چیزهایی در کد آماده است،
چه چیزهایی باید دستی در Cloudflare / Supabase / پنل برنامک ایتا تنظیم شود،
و چه چیزهایی با تست خودکار یا دستی تأیید شده است.

## معماری

```
Eitaa WebView
  └─ cloud/eitaa-auth.js                 initData را فقط به Worker می‌فرستد
       └─ POST /v1/eitaa/login           (worker/src/index.js)
            ├─ validateInitData()        (worker/src/eitaa.js)
            │    HMAC-SHA256("WebAppData", bot_token) + auth_date
            ├─ eitaa_accounts (RLS, بدون دسترسی کلاینت)
            └─ /auth/v1/admin/generate_link → token_hash
       └─ supabase.auth.verifyOtp({type:'magiclink', token_hash})
```

* توکن ربات، کلید service-role و خودِ فرایند تأیید `hash` هیچ‌وقت وارد مرورگر
  نمی‌شوند. مرورگر فقط رشتهٔ امضاشدهٔ `initData` را به Worker می‌دهد.
* حساب جدید در Supabase به شکل `eitaa-<id>@users.arkid.app` ساخته می‌شود
  (`app_metadata.provider = "eitaa"`)؛ حساب‌های ایمیل/رمز موجود دست نمی‌خورند.
* `POST /v1/eitaa/link` فقط با Bearer یک نشست معتبر Supabase کار می‌کند و
  هویت ایتا را به همان حساب وصل می‌کند. اگر آن هویت قبلاً یک حساب خودکار
  ایتا داشته باشد، فقط وقتی داده‌ها به حساب مقصد **خالی** منتقل می‌شوند و
  سپس ردیف با CAS جابه‌جا می‌شود؛ در غیر این صورت `409 linked_to_another_account`.
* پیام خوش‌آمد فقط در اولین ورود و فقط وقتی `allows_write_to_pm` درست باشد
  با `sendMessage` فرستاده می‌شود؛ موفقیت در `welcome_sent_at` ثبت می‌شود.

## کارهای دستی (بدون این‌ها ورود ایتا کار نمی‌کند)

1. **Supabase** — مهاجرت `supabase/migrations/006_eitaa_accounts.sql` روی پروژه
   اعمال شده است (`eitaa_accounts_link`). برای محیط جدید دوباره اجرا شود.
2. **Cloudflare Secrets** (هیچ‌کدام در مخزن نیستند):

   ```bash
   cd worker
   npx wrangler secret put EITAA_BOT_TOKEN            # از پنل برنامک ایتا
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY  # فقط سمت سرور
   # optional:
   npx wrangler secret put EITAA_WELCOME_TEXT
   npx wrangler secret put EITAA_SEND_MESSAGE_URL
   npx wrangler deploy
   ```

3. **تنظیمات برنامک در ایتا** (`eitaa.com/myminiapp_app`): آدرس HTTPS همان
   GitHub Pages، آیکون/تصاویر، توضیح و دسته‌بندی. آدرس باید با
   `ALLOWED_ORIGINS` هم‌خوان باشد؛ اگر دامنه/مسیر عوض شد، هم Worker و هم
   پنل به‌روزرسانی شوند.
4. **دامنهٔ بازگشت Supabase**: نیازی به Redirect URL جدید نیست، چون ورود با
   `token_hash` + `verifyOtp` انجام می‌شود و از هیچ callback مرورگری استفاده
   نمی‌شود.
5. انتشار نسخهٔ فرانت: پس از merge، کش سرویس‌ورکر (`arcade-2026-11-v33`) باید
   فعال شود؛ برای اطمینان یک‌بار Close/Open یا `sw.js` را چک کنید.

## الزامات انتشار ایتا — بند به بند

| بند | وضعیت در آرکید |
| --- | --- |
| ورود فقط با `initData` و اعتبارسنجی سمت سرور | انجام‌شده |
| استفاده نکردن از `initDataUnsafe` برای احراز هویت | انجام‌شده (هیچ‌جا استفاده نمی‌شود) |
| پیام خوش‌آمد در اولین ورود | انجام‌شده، فقط با مجوز ارسال |
| BackButton در صفحات داخلی و مخفی در خانه | از PR قبل؛ `eitaa-backbutton.js` بدون تغییر |
| درخواست Contact/شماره تلفن فقط در صورت نیاز واقعی | آرکید اصلاً درخواست نمی‌کند |
| پرداخت/درگاه (e-nemad، کد تخفیف) | آرکید فروش و پرداخت ندارد؛ بندی لازم نیست |
| HTTPS | GitHub Pages و Worker هر دو HTTPS |
| تست روی اندروید/دسکتاپ/وب ایتا | نیازمند تست دستی روی دستگاه واقعی |
| کاربردی/سرگرم‌کننده بودن | بازی‌های کلاسیک + رکورد + همگام‌سازی ابری |

## محدودیت‌های شناخته‌شده

* `https://eitaayar.ir/api/app/verify` (ValidateHash) یک‌بارمصرف و کمتر از ۶۰
  ثانیه معتبر است؛ برای ورود تکراری قابل استفاده نیست و پیاده نشده. تأیید
  امضا + `auth_date` (پیش‌فرض ۲۴ ساعت) انجام می‌شود.
* محدودیت نرخ درخواست در Worker وجود ندارد؛ برای بار سنگین می‌توان از
  Cloudflare Rate Limiting یا WAF استفاده کرد.
* ورود خودکار فقط وقتی رخ می‌دهد که نشست Supabase از قبل وجود نداشته باشد؛
  اگر کاربر با ایمیل وارد شده باشد، دکمهٔ «اتصال به حساب ایتا» به‌صورت
  دستی نمایش داده می‌شود.
* `EITAA_WELCOME_TEXT` فعلاً با `chat_id = eitaa_user_id` ارسال می‌شود؛ اگر
  ربات نتواند به کاربر پیام دهد (کاربر ربات را استارت نکرده باشد)، پیام
  ناموفق تلقی و دوباره در ورود بعدی تلاش می‌شود.

## تست

```bash
npm test                       # کل تست‌ها
node --test worker/test/eitaa.test.js
node --test tests/eitaa-sso.test.mjs
```

پوشش: اولین ورود، ورود مجدد، امضای نامعتبر، `auth_date` منقضی/آینده، نبود
توکن → ۵۰۳، CORS، محدودیت حجم، پیوند بدون مجوز، پیوند متعلق به حساب دیگر،
merge با کپی snapshot، پیوند هویت جدید، عدم ارسال پیام بدون مجوز، و
نبود راز در فایل‌های فرانت.
