# Mansur

نمونهٔ ترمینالی مدیریت مأموریت جرثقیل با Python 3.10+ و SQLite. از داخل پوشهٔ مخزن:

```bash
clear
export PATH="$PWD:$PATH"
export MANSUR_DB="$(mktemp -d)/demo.sqlite3"
mansur -job -show
mansur -unit -add --manager 'رضا' --mobile 09120000001 --plate '۱۲ الف ۳۴۵ ایران ۶۷' --kind telescopic --tons 50 --color 'زرد' --notes 'فقط شیفت صبح'
mansur -job -add --customer 'مشتری نمونه' --site 'کارگاه' --kind telescopic --tons 40 --scope 'جابجایی قطعه' --priority 4
mansur -job -issue --job-id 1
mansur -schedule -queue
mansur -schedule -propose --job-id 1
mansur -schedule -assign --job-id 1 --unit-id 1
mansur -execution -start --job-id 1
mansur -execution -update --job-id 1 --note 'کار شروع شد'
mansur -execution -status --job-id 1
mansur -execution -finish --job-id 1 --minutes 120 --amount-irr 5000000 --note 'کار تکمیل شد'
mansur -finance -statement --unit-id 1
```

مسیر پیش‌فرض داده `~/.local/share/mansur/units.sqlite3` است. گزینهٔ سراسری `--db` باید پیش از گروه فرمان بیاید. پایگاه دادهٔ SQLite نمونهٔ قدیمی با جدول‌های جداگانهٔ اپراتور و جرثقیل، پلاک قابل انتقال ندارد. این نسخه از فایل تازه استفاده می‌کند و اگر مستقیماً به فایل نمونهٔ قدیمی اشاره شود، خطا می‌دهد و آن را حفظ می‌کند.

## پروفایل و تاریخچهٔ پلاک

```bash
clear
mansur -unit -edit --id 1 --notes 'شنبه تا چهارشنبه از ۷ تا ۱۲'
mansur -unit -deactivate --id 1 --reason 'پایان همکاری'
mansur -unit -add --manager 'علی' --mobile 09120000002 --plate '12 الف 345 ایران 67' --kind telescopic --tons 50 --color 'زرد'
mansur -unit -show
mansur -unit -history --plate '۱۲ الف ۳۴۵ ایران ۶۷'
```

هر واحد یک شناسه دارد و حساب آن از گردش مالی همان شناسه محاسبه می‌شود. SQLite برای هر پلاک نرمال‌شده فقط یک پروفایل فعال می‌پذیرد. واحد غیرفعال از پیشنهاد و تخصیص جدید کنار می‌رود. تخصیص‌های باز به همان شناسه ادامه پیدا می‌کنند و تا تکمیل، پلاک را برای تخصیص دوباره مسدود می‌کنند. اسناد و گزارش مالی از تصویر ثبت‌شدهٔ پلاک و مدیر هنگام تخصیص استفاده می‌کنند. توضیحات خاص متن آزاد است و در پیشنهاد نوبت‌دهی نمایش داده می‌شود. ارزیابی خودکار ساعت کاری به این فیلد وابسته نیست.

## فیلتر و گزارش

```bash
clear
mansur -unit -search --status active --min-tons 50 --filter 'notes~صبح'
mansur -report -show --dataset jobs --filter 'state=completed' --filter 'tons>=40'
mansur -report -show --dataset documents --filter 'body.work_minutes>=60'
mansur -report -show --dataset finance --filter 'amount_irr>=1000000'
mansur -unit -history --plate '۱۲ الف ۳۴۵ ایران ۶۷' --from 2026-11-01 --to 2026-11-30
```

گزارش‌ها شامل `units`، `unit-changes`، `jobs`، `assignments`، `documents`، `execution` و `finance` هستند. نام فیلدهای خروجی برای فیلتر قابل استفاده است. فیلترها با AND ترکیب می‌شوند. عملگرها `=`، `!=`، `>=`، `<=`، `>`، `<` و `~` برای جست‌وجوی بخشی از متن هستند. عبارت‌ها را در shell داخل کوتیشن بگذارید. زمان‌ها UTC هستند. تاریخ بدون ساعت در دو انتهای بازه شامل تمام روز است.

## ماژول‌ها

CLI ورودی و خروجی JSON را مدیریت می‌کند. سرویس‌های `units`، `job`، `scheduling`، `execution` و `finance` قواعد عملیاتی را در تراکنش اجرا می‌کنند. `reports` گزارش‌ها را از داده‌های SQLite می‌خواند و `storage` اتصال، نسخهٔ schema و تراکنش را مدیریت می‌کند. هر مأموریت سه سند مأموریت، ابلاغ و پایان کار دارد. مبلغ به ریال و مدت کار به دقیقه ثبت می‌شود. پایان کار و ثبت مبلغ در یک تراکنش انجام می‌شوند. `finance post` برای همان مأموریت همان رکورد قبلی را برمی‌گرداند.

تست سرتاسری با `python3 -m unittest discover -s tests -v` اجرا می‌شود.

## داشبورد وب و حساب کاربری

سرور وب روی پورت `45678` گوش می‌دهد و به‌طور پیش‌فرض فقط روی `127.0.0.1` bind می‌شود. برای اجرای محلی:

```bash
clear
./mansur-web --port 45678 --insecure-http
```

برای سرور عمومی، برنامه را با cookie امن اجرا کنید و دامنه را با HTTPS از Nginx به `127.0.0.1:45678` متصل کنید:

```bash
./mansur-web --host 127.0.0.1 --port 45678 --base-path /mansur
```

برای نمونه، می‌توان آن را روی `https://x.30na.top/mansur/` منتشر کرد تا مسیر اصلی دامنه برای داشبورد موجود بماند. Nginx باید مسیر `/mansur/` را با حفظ URI به `127.0.0.1:45678` proxy کند. Nginx باید هدرهای `Host`، `X-Forwarded-For` و `X-Forwarded-Proto` را به برنامه بفرستد. پورت 45678 به‌صورت پیش‌فرض در اینترنت باز نمی‌شود. قبل از استفاده روی VPS، آزاد بودنش را بررسی کنید:

```bash
sudo ss -lntp | grep ':45678'
```

اگر خروجی نداشت، پورت در آن لحظه آزاد است. HTTPS را روی Nginx تنظیم کنید و فقط 80/443 را عمومی کنید. سرور برنامه را به loopback محدود نگه دارید. در صورت اشغال پورت، مقدار دیگری با `--port` انتخاب کنید.

ثبت‌نام نام، ایمیل، موبایل و گذرواژهٔ حداقل ۱۲ نویسه می‌گیرد. ورود با ایمیل یا موبایل و گذرواژه انجام می‌شود. شمارهٔ ایرانی به قالب `+98` تبدیل می‌شود. گذرواژه با PBKDF2-HMAC-SHA256 و salt یکتا ذخیره می‌شود. نشست‌ها در SQLite نگه‌داری، پس از ۱۲ ساعت منقضی و هنگام خروج باطل می‌شوند. محافظت CSRF، کوکی `HttpOnly` و `SameSite=Strict` فعال است و کوکی نشست در حالت پیش‌فرض `Secure` است. برای ثبت‌نام هنوز ارسال کد تأیید ایمیل یا پیامک پیکربندی نشده است. ایمیل و موبایل فعلاً ثبت و برای ورود استفاده می‌شوند.

این مرحله صفحهٔ ورود و ایجاد حساب را فراهم می‌کند. حساب فعلاً به داشبورد عملیاتی مأموریت‌ها وصل نشده است. اجرای `mansur-web` هم از همان فایل SQLite استفاده می‌کند که با `MANSUR_DB` یا `--db` تعیین می‌شود.


## داشبورد عملیاتی

پس از ورود، داشبورد در همان URL زیرمسیر تنظیم‌شده باز می‌شود. پنل سمت راست این بخش‌ها را دارد:

- **Overview** شمار واحدهای فعال، مأموریت‌های باز، اجراهای جاری و مجموع مبالغ ثبت‌شده را نشان می‌دهد.
- **Units** پروفایل واحد جدید می‌سازد، فهرست فعال و غیرفعال را نشان می‌دهد و وضعیت را فعال یا غیرفعال می‌کند. فیلد توضیحات خاص در فهرست و پیشنهاد نوبت‌دهی دیده می‌شود.
- **Jobs** درخواست مشتری را می‌سازد و سند مأموریت را صادر می‌کند.
- **Scheduling** صف مأموریت‌ها را نشان می‌دهد، واحدهای واجد شرایط را پیشنهاد می‌کند و با انتخاب کاربر سند ابلاغ می‌سازد.
- **Execution** شروع، گزارش پیشرفت و پایان مأموریت را ثبت می‌کند. پایان مأموریت مبلغ را به گردش مالی همان واحد اضافه می‌کند.
- **Finance** گردش مالی را بر اساس مأموریت و شناسهٔ واحد نمایش می‌دهد.
- **Reports** فیلترهای گزارش‌های پایگاه داده را اجرا می‌کند.

این نسخه یک فضای دادهٔ مشترک برای همان نصب دارد و فقط اولین حساب را می‌پذیرد تا ثبت‌نام عمومی نتواند حسابی برای دسترسی به داده‌ها بسازد. سامانهٔ دعوت اعضا و نقش‌های دسترسی هنوز پیاده نشده است. تأیید ایمیل و موبایل نیز باید پیش از استفادهٔ سازمانی متصل شود.

## Importing the 50-ton workbook profiles

Run this once on the VPS after pulling the latest code:

```bash
clear
cd ~/Mansur
sudo fuser -k 45678/tcp 2>/dev/null || true
git pull
./mansur -unit -import-source
nohup ./mansur-web --host 127.0.0.1 --port 45678 --base-path /mansur >> /var/log/mansur-web.log 2>&1 &
```

The import adds 34 review drafts to the same SQLite database used by the dashboard. Re-running the import skips rows already added. Drafts appear in **Units → Imported profile drafts** and are excluded from scheduling until a manager completes the required fields. The imported source specification remains a review field. It is not assumed to be the license plate. The source contains two profile rows with matching specifications after whitespace normalization. The dashboard flags this pair for review.

Manager, mobile, plate, equipment type, capacity, and color can be entered in **Complete a draft profile**. The source capacity is prefilled where the name includes it. One row has no capacity in its name and stays blank. Completion creates the operational unit profile. It does not convert the free-text round entries into mission records because the workbook does not provide a consistent date or mission structure.

The unit list uses vector crane icons labeled 50t, 70t, and 80t. Profiles with unknown capacity use a generic icon.
