Warning: truncated output (original token count: 17431)
Total output lines: 712

(function () {
  var prefix = location.pathname.replace(/\/$/, "");
  var csrf = document.querySelector('meta[name="csrf-token"]').content;
  var view = document.querySelector("#view");
  var toast = document.querySelector("#toast");
  var units = [];
  var jobs = [];
  var selectedUnitId = null;
  var titles = {overview:"Overview",chat:"Chat simulation",units:"Units",jobs:"Jobs",schedule:"Scheduling",safety:"Safety & documents",marketplace:"Open missions",profile:"My profile",execution:"Execution",finance:"Finance",reports:"Reports"};
  var currentPage = "overview";
  var marketplaceSignature = "";
  var role = document.body.dataset.role || "operator";
  var grants = JSON.parse(document.body.dataset.access || "[]");
  var operator = role === "operator";
  titles.users = "Users";
  var lang = localStorage.getItem("mansur-language") === "en" ? "en" : "fa";
  var fa = {
    "View execution":"مشاهدهٔ اجرا","Previous two missions":"دو مأموریت قبلی","No finished missions yet.":"هنوز مأموریت پایان‌یافته‌ای وجود ندارد.",
    "Operator name":"نام اپراتور","Unit contact number":"شمارهٔ تماس یونیت","Edit my unit ·":"ویرایش یونیت من ·",
    "Crane type":"نوع جرثقیل","Notes":"توضیحات","Save unit profile":"ذخیرهٔ اطلاعات یونیت",
    "User permissions":"دسترسی کاربران","Changes are saved immediately. Enable both Jobs and Issue mission document to allow issuing.":"تغییر هر گزینه فوراً ذخیره می‌شود. برای صدور سند، هر دو گزینهٔ «ماموریت‌ها» و «صدور سند مأموریت» را فعال کنید.",
    "From customer request to dispatch":"از درخواست مشتری تا انتشار مأموریت","Hello! Enter the customer request. The sample values are ready to use.":"سلام! درخواست مشتری را وارد کنید؛ مقدارهای پیش‌فرض برای اجرای سریع آماده‌اند.",
    "Project site":"محل پروژه","Create and publish":"ثبت و انتشار در صف اپراتورها","Prepare sample accounts and records":"آماده‌سازی حساب‌ها و رکوردهای نمونه",
    "Only missions matching your crane capacity are shown.":"فقط مأموریت‌هایی نمایش داده می‌شوند که با ظرفیت پروفایل شما سازگارند.",
    "Name":"نام","Capacity":"ظرفیت","Location":"محل","Assigned on":"تاریخ تخصیص","My mission history":"سوابق مأموریت‌های من",
    "My execution reports":"گزارش‌های اجرای من","My financial history":"سوابق مالی من","No missions assigned to you yet.":"هنوز مأموریتی به شما تخصیص نیافته است.",
    "No reports filed yet.":"هنوز گزارشی ثبت نشده است.","No financial history yet.":"هنوز سابقهٔ مالی ندارید.",
    "Pending review":"در انتظار بررسی","Reviewed":"بررسی شد","Needs attention":"نیازمند پیگیری","Save":"ذخیره",
    "Mission safety and documents":"ایمنی و اسناد مأموریت","Checklist items":"موارد بررسی","Note":"یادداشت",
    "The default checklists are for the demo. Complete the required safety checks before actual work.":"چک‌لیست‌های پیش‌فرض نمایشی هستند و جای بررسی ایمنی واقعی را نمی‌گیرند.",
    "No review form for issued missions yet.":"برای مأموریت ابلاغ‌شده‌ای برگهٔ بررسی ساخته نشده است.",
    "Register a unit":"ثبت یونیت جدید","Manager / operator":"مدیر / اپراتور","Sample values are provided and can be edited.":"برای اطلاعات تکمیل‌نشده مقدار نمونه و قابل ویرایش آماده است.",
    "Save new unit profile":"ثبت پروفایل یونیت","Report type":"نوع گزارش","Optional filter":"فیلتر اختیاری","Download JSON":"دانلود JSON",
    "No reports are enabled for your role.":"گزارشی برای دسترسی فعلی شما فعال نیست.","Choose a report type.":"نوع گزارش را انتخاب کنید.",
    "No matching report records.":"رکوردی برای این گزارش پیدا نشد.","View":"مشاهده","Result":"نتیجه",
    "Scheduled assignments":"تخصیص‌ها","Unit drafts":"پیش‌نویس یونیت‌ها","Unit changes":"تغییرات یونیت","Job changes":"تغییرات مأموریت",
    "Mission documents":"اسناد مأموریت","Execution report":"گزارش اجرا","Financial records":"سوابق مالی",
    "Personal records":"سوابق من","All reports":"گزارش‌های سراسری",
    "Unit information saved.":"اطلاعات یونیت ذخیره شد.","Permissions saved.":"دسترسی ذخیره شد.",
    "Demo checklist saved.":"وضعیت برگهٔ نمونه ذخیره شد.","Mission accepted.":"مأموریت پذیرفته شد.",
    "Completed":"تکمیل‌شده","Mission":"مأموریت","ID":"شناسه","Theme":"ظاهر","Industrial dark":"تیرهٔ صنعتی","Light":"روشن","High contrast":"کنتراست بالا",
    "Select on map":"انتخاب روی نقشه","Remove location":"حذف نقطه",
    "Mission map":"نقشهٔ مأموریت‌ها","Active missions":"مأموریت‌های فعال","Completed missions":"تکمیل‌شده‌ها",
    "Waiting for acceptance":"در انتظار پذیرش","Accepted":"پذیرفته‌شده","En route to site":"در مسیر محل کار",
    "At work":"در حال اجرا","Ready to return":"آمادهٔ بازگشت","Returning to garage":"در مسیر گاراژ",
    "Accept mission":"پذیرش مأموریت","Depart from garage":"شروع حرکت از گاراژ",
    "Arrive and start work":"رسیدن به محل و آغاز عملیات","Finish work":"پایان عملیات",
    "Begin return":"شروع بازگشت","Arrive at garage and finish":"رسیدن به گاراژ و پایان مأموریت",
    "No active missions.":"مأموریت فعالی وجود ندارد.","No completed missions.":"مأموریتی تکمیل نشده است.",
    "Local map unavailable or still loading.":"نقشهٔ محلی در دسترس نیست یا هنوز در حال بارگذاری است.",
    "Field reports":"گزارش‌های میدانی","Mission milestones":"زمان مراحل مأموریت","Save report":"ثبت گزارش",
    "No reports yet.":"گزارشی ثبت نشده است.","Phone tracking demo":"ردیابی نمایشی با گوشی",
    "Scan the QR code with your phone and allow location sharing.":"با گوشی QR را اسکن کنید و اجازهٔ ارسال موقعیت بدهید.",
    "Open location sharing link":"بازکردن لینک ارسال موقعیت","Save URL":"ذخیرهٔ آدرس",
    "GPS source URL":"آدرس منبع GPS","For future hardware GPS integration.":"برای اتصال سرویس GPS دستگاه در آینده.",
    "Stop session and issue fresh QR":"قطع نشست و صدور QR جدید","Issue fresh QR":"صدور QR جدید",
    "Phone sharing is connected.":"نشست ارسال موقعیت گوشی برقرار است.",
    "Issue a fresh QR to connect a phone.":"برای اتصال گوشی، QR تازه بسازید.",
    "Mission completion document":"سند پایان مأموریت","Work duration":"مدت عملیات","Total mission duration":"مدت کل مأموریت",
    "Final amount":"مبلغ نهایی","Final amount (IRR)":"مبلغ نهایی (ریال)","Completion summary":"خلاصهٔ پایان مأموریت",
    "Field report":"گزارش میدانی","Change saved.":"تغییر ثبت شد.",

    "Users":"مدیریت کاربران","Issue mission document":"صدور سند مأموریت","My unit":"یونیت من",
    "Overview":"نمای کلی","Chat simulation":"شبیه‌ساز گفت‌وگو","Units":"یونیت‌ها","Jobs":"ماموریت‌ها","Scheduling":"زمان‌بندی","Safety & documents":"ایمنی و اسناد","Open missions":"ماموریت‌های قابل انتخاب","My profile":"پروفایل من","Execution":"اجرای مأموریت","Finance":"مالی","Reports":"گزارش‌ها",
    "FLEET OPERATIONS":"مدیریت ناوگان","WORKSPACE":"بخش‌ها","OPERATIONS":"عملیات","SYSTEM ONLINE":"سامانه فعال","Pilot · v0.1":"پایلوت · نسخهٔ ۰٫۱","Fleet management workspace":"محیط مدیریت ناوگان","Sign out":"خروج",
    "Active units":"یونیت‌های فعال","Available profiles":"پروفایل‌های موجود","Open jobs":"ماموریت‌های باز","In the workflow":"در جریان کار","In execution":"در حال اجرا","Currently underway":"در حال انجام","Recorded amounts":"مبالغ ثبت‌شده","IRR · ledger total":"ریال · مجموع دفتر مالی",
    "Recent jobs":"ماموریت‌های اخیر","Latest requests and current status":"آخرین درخواست‌ها و وضعیت فعلی","View jobs →":"مشاهده ماموریت‌ها ←","Job":"ماموریت","Customer":"مشتری","Site":"محل اجرا","Manager":"مدیر","Status":"وضعیت","Priority":"اولویت","No jobs have been created":"هنوز ماموریتی ثبت نشده","No records yet":"هنوز رکوردی وجود ندارد",
    "Imported profile drafts":"پیش‌نویس پروفایل‌های واردشده","profiles require manager review before they can be assigned":"پروفایل نیازمند بررسی مدیر پیش از تخصیص است","No pending drafts":"پیش‌نویسی در انتظار بررسی نیست","Source specification":"مشخصات ثبت‌شده","Capacity from source":"ظرفیت ثبت‌شده","Missing":"نامشخص","Possible duplicate specification":"مشخصات احتمالاً تکراری است","Import the extracted workbook rows from the terminal with mansur -unit -import-source. Drafts stay out of scheduling until completed.":"ردیف‌های فایل اکسل را از ترمینال وارد کنید. پیش‌نویس‌ها تا زمان تکمیل در نوبت‌دهی استفاده نمی‌شوند.",
    "Complete a draft profile":"تکمیل پیش‌نویس پروفایل","Confirm the source details and supply missing contact and equipment fields":"اطلاعات منبع را تأیید و فیلدهای تماس و دستگاه را تکمیل کنید","Draft profile":"پیش‌نویس پروفایل","Select a draft":"انتخاب پیش‌نویس","Mobile":"موبایل","Plate":"پلاک","Equipment type":"نوع دستگاه","Capacity (tons)":"ظرفیت (تن)","Color":"رنگ","Special notes":"توضیحات ویژه","Complete profile":"تکمیل پروفایل",
    "Completed unit profiles":"پروفایل‌های تکمیل‌شده یونیت","Unit":"یونیت","No completed unit profiles yet":"هنوز پروفایل تکمیل‌شده‌ای ثبت نشده",
    "Edit existing unit":"ویرایش یونیت موجود","Select a unit and load its current profile":"یونیت را انتخاب کنید و اطلاعات فعلی آن را بارگذاری کنید","Select a unit":"انتخاب یونیت","Load selected unit":"بارگذاری یونیت انتخاب‌شده","Save unit changes":"ذخیره تغییرات یونیت","Cancel edit":"لغو ویرایش","Edit":"ویرایش","Call":"تماس","Hide number":"پنهان‌کردن شماره","Reason for deactivation":"دلیل غیرفعال‌سازی",
    "New mission request":"درخواست ماموریت جدید","Customer requirements and priority":"نیاز مشتری و اولویت","Required capacity (tons)":"ظرفیت موردنیاز (تن)","Normal":"عادی","High":"زیاد","Urgent":"فوری","Low":"کم","Lowest":"کمترین","Work scope":"شرح کار","Create request":"ثبت درخواست","Requests, issued missions, and completed work":"درخواست‌ها، ماموریت‌های ابلاغ‌شده و کارهای انجام‌شده","Issue mission":"ابلاغ ماموریت","No jobs yet":"هنوز ماموریتی وجود ندارد",
    "Issued mission queue":"صف ماموریت‌های ابلاغ‌شده","Priority 5 appears first. Select a suitable active unit.":"اولویت ۵ در صدر است. یونیت فعال و مناسب را انتخاب کنید.","Requirement":"نیازمندی","Candidates":"گزینه‌ها","No issued jobs in the queue":"ماموریت ابلاغ‌شده‌ای در صف نیست","Unit suggestions":"پیشنهاد یونیت","Review unit notes before assignment":"پیش از تخصیص، توضیحات یونیت را بررسی کنید","Choose Find units on a mission.":"برای ماموریت، «یافتن یونیت» را انتخاب کنید.","Find units":"یافتن یونیت","No suitable active unit is available":"یونیت فعال و مناسبی در دسترس نیست","Suitable active units":"یونیت‌های فعال و مناسب","Review notes before assigning":"پیش از تخصیص توضیحات را بررسی کنید","Assign":"تخصیص",
    "Update mission":"به‌روزرسانی ماموریت","Start, report progress, or finish":"شروع، ثبت پیشرفت یا پایان کار","Mission":"ماموریت","Action":"عملیات","Start work":"شروع کار","Progress update":"گزارش پیشرفت","Finish and post finance":"پایان و ثبت مالی","Work minutes":"مدت کار (دقیقه)","Amount (IRR)":"مبلغ (ریال)","Report / notes":"گزارش / توضیحات","Save update":"ذخیره گزارش","Execution log":"گزارش اجرای ماموریت","Time-stamped field reports":"گزارش‌های میدانی زمان‌دار","Event":"رویداد","Report":"گزارش","Time":"زمان",
    "Financial ledger":"دفتر مالی","Amounts posted to the unit profile assigned to each mission":"مبالغ ثبت‌شده برای یونیت تخصیص‌یافته به هر ماموریت","Amount":"مبلغ","Posted":"تاریخ ثبت","No financial entries yet":"هنوز رکورد مالی وجود ندارد",
    "Two-digit code":"کد دو رقمی","Enter the four plate parts: two-digit code, letter, three-digit code, and Iran code.":"چهار بخش پلاک را به‌ترتیب کد دو رقمی، حرف، کد سه رقمی و کد ایران وارد کنید.","Letter":"حرف پلاک","Three-digit code":"کد سه رقمی","Iran code":"کد ایران",
    "Edit existing unit":"ویرایش یونیت موجود","Select a unit and load its current profile":"یونیت را انتخاب کنید و اطلاعات فعلی آن را بارگذاری کنید","Select a unit":"انتخاب یونیت","Load selected unit":"بارگذاری یونیت انتخاب‌شده","Save unit changes":"ذخیره تغییرات یونیت","Cancel edit":"لغو ویرایش",
    "Save mission changes":"ذخیره تغییرات ماموریت","Mission request updated.":"درخواست ماموریت ویرایش شد.","Mission request updated.":"درخواست ماموریت ویرایش شد.","Load statement":"بارگذاری صورت‌حساب","Choose a unit to load its financial statement.":"برای مشاهده صورت‌حساب، یونیت را انتخاب کنید.","Loading statement…":"در حال بارگذاری صورت‌حساب…","No financial entries for this unit":"برای این یونیت رکورد مالی وجود ندارد",
    "Data explorer":"جست‌وجوی داده‌ها","Filter records from the Mansur database":"فیلتر رکوردهای پایگاه داده منصور","Dataset":"مجموعه‌داده","Filter expression":"عبارت فیلتر","status=active · tons>=50 · manager~Ali":"status=active · tons>=50 · manager~Ali","Run report":"اجرای گزارش","Results":"نتایج","Matching SQLite records":"رکوردهای منطبق در SQLite","Choose a dataset and run a report.":"یک مجموعه‌داده انتخاب و گزارش را اجرا کنید.",
    "Could not load this section":"بارگذاری این بخش انجام نشد","Request failed":"درخواست ناموفق بود","Draft completed and added to the active unit list.":"پیش‌نویس تکمیل و به فهرست یونیت‌های فعال افزوده شد.","Unit profile created.":"پروفایل یونیت ثبت شد.","Unit profile updated.":"پروفایل یونیت ویرایش شد.","Unit status updated.":"وضعیت یونیت به‌روزرسانی شد.","Mission request created.":"درخواست ماموریت ثبت شد.","Mission document issued.":"سند ماموریت ابلاغ شد.","Execution update saved.":"گزارش اجرا ذخیره شد.","Unit assigned and dispatch document created.":"یونیت تخصیص یافت و سند ابلاغ ساخته شد.",
    "requested":"درخواست‌شده","issued":"ابلاغ‌شده","assigned":"تخصیص‌یافته","in_progress":"درحال‌اجرا","completed":"تکمیل‌شده","active":"فعال","inactive":"غیرفعال","Draft":"پیش‌نویس","Added":"افزوده شد","Edited":"ویرایش شد","Activated":"فعال شد","Deactivated":"غیرفعال شد",
    "Pilot chat":"گفت‌وگوی پایلوت","Create a mission through a guided conversation":"ثبت مأموریت با گفت‌وگوی راهنما","The example values are editable and clearly marked as demo data.":"مقادیر نمونه قابل ویرایش هستند و به‌عنوان دادهٔ آزمایشی مشخص شده‌اند.","Create and publish a sample mission":"ساخت و انتشار مأموریت نمونه","Open the operator marketplace":"رفتن به فهرست اپراتور","Mission published":"مأموریت منتشر شد","This mission is now visible to eligible operators.":"این مأموریت برای اپراتورهای واجد شرایط قابل مشاهده است.","Available missions":"ماموریت‌های موجود","Accept mission":"پذیرش مأموریت","Your profile and work history":"پروفایل و سوابق کاری شما","No eligible missions are available right now.":"در حال حاضر مأموریت واجد شرایطی وجود ندارد.","Demo accounts":"حساب‌های نمایشی","Password":"گذرواژه","Admin":"مدیر سیستم","Job manager":"مدیر مأموریت","Operator":"اپراتور","admin":"مدیر سیستم","job_manager":"مدیر مأموریت","operator":"اپراتور","Sample data":"اطلاعات نمونه","Demo data seeded":"داده‌های آزمایشی آماده شد"
  };
  function translateText(value) {
    if (lang !== "fa") return english[value] || value;
    if (fa[value]) return fa[value];
    var match = value.match(/^(\d+) profiles require manager review before they can be assigned$/);
    if (match) return "پروفایل " + match[1] + " موردنیاز بررسی مدیر پیش از تخصیص";
    match = value.match(/^(\d+) profiles$/);
    if (match) return match[1] + " پروفایل";
    return value;
  }
  var english = Object.create(null);
  Object.entries(fa).forEach(function ([key, value]) { english[value] = key; });
  function localize(root) {
    root.querySelectorAll("[data-i18n]").forEach(function (node) {
      var label = translateText(node.dataset.i18n);
      if (node.textContent !== label) node.textContent = label;
    });
    root.querySelectorAll("optgroup").forEach(function (node) { node.label = translateText(node.label); });
    root.querySelectorAll("[placeholder]").forEach(function (node) {
      node.dataset.enPlaceholder = node.dataset.enPlaceholder || node.placeholder;
      node.placeholder = translateText(node.dataset.enPlaceholder);
    });
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      if (!node.parentElement || node.parentElement.closest(".regional-map,[data-i18n]")) continue;
      var value = node.nodeValue.trim();
      var label = lang === "fa" ? translateText(value) : (english[value] || value);
      if (value && label !== value) node.nodeValue = node.nodeValue.replace(value, label);
    }
    root.querySelectorAll("table").forEach(function (table) {
      var labels = Array.from(table.querySelectorAll("thead th"), function (cell) { return cell.textContent; });
      table.querySelectorAll("tbody tr").forEach(function (row) {
        Array.from(row.cells).forEach(function (cell, index) {
          if (cell.colSpan === 1 && labels[index]) cell.dataset.label = labels[index];
        });
      });
    });
  }
  function applyLanguage() {
    document.documentElement.lang = lang;
    document.querySelector("#language-toggle").textContent = lang === "fa" ? "English" : "فارسی";
    document.querySelectorAll("[data-i18n]").forEach(function (node) { node.textContent = lang === "fa" ? translateText(node.dataset.i18n) : node.dataset.i18n; });
    document.querySelectorAll(".nav-item").forEach(function (node) {
      var textNode = Array.from(node.childNodes).find(function (child) { return child.nodeType === Node.TEXT_NODE && child.nodeValue.trim(); });
      if (!textNode) return;
      node.dataset.enText = node.dataset.enText || textNode.nodeValue.trim();
      textNode.nodeValue = " " + translateText(node.dataset.enText);
    });
    document.querySelector("#page-title").textContent = translateText(titles[currentPage]);
    localize(view);
  }
  new MutationObserver(function () { localize(view); }).observe(view, {childList:true,subtree:true,characterData:true});

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char];
    });
  }
  function normalizedPlateDigits(value) {
    var map = {"۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9","٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9"};
    return String(value || "").replace(/[۰-۹٠-٩]/g, function (digit) { return map[digit]; });
  }
  function plateParts(value) {
    var normalized = normalizedPlateDigits(value).replace(/\s+/g, " ").trim();
    var match = normalized.match(/^(\d{3})\s*([^\d\s])\s*(\d{2})\s*(?:ایران\s*)?(\d{2})$/u);
    return match ? {three:match[1],letter:match[2],two:match[3],region:match[4]} : null;
  }
  function formatPlate(value) {
    var parts = plateParts(value);
    return parts ? parts.three + " " + parts.letter + " " + parts.two + " ایران" + parts.region : value;
  }
  function plateBadge(value) {
    var parts = plateParts(value);
    if (!parts) return '<bdi dir="ltr" class="plate-value">'+esc(value)+'</bdi>';
    return '<span class="plate-badge" dir="ltr"><span class="plate-main">'+parts.three+' '+parts.letter+' '+parts.two+'</span><span class="plate-region"><small>ایران</small><strong>'+parts.region+'</strong></span></span>';
  }
  function composePlate(form) {
    var two = normalizedPlateDigits(form.elements.plate_two.value).trim();
    var letter = (form.elements.plate_letter.value || "ع").trim();
    var three = normalizedPlateDigits(form.elements.plate_three.value).trim();
    var region = normalizedPlateDigits(form.elements.plate_region.value).trim();
    if (!/^\d{2}$/.test(two) || !/^\d{3}$/.test(three) || !/^\d{2}$/.test(region) || !letter) {…5431 tokens truncated…tons" type="number" min="1" value="50" required></label><label>رنگ<input name="color" value="زرد" required></label><label class="wide">توضیحات<input name="notes" value="پروفایل نمونه" ></label><button class="primary-button">ثبت پروفایل یونیت</button></form></section>'+
        '<section class="card"><div class="card-heading"><div><h2>Edit existing unit</h2><p>Select a unit and load its current profile</p></div></div>'+
        '<form class="form-grid" id="unit-edit-form"><label class="wide">Select a unit<select name="unit_id" required><option value="">Select a unit</option>'+unitOptions+'</select></label>'+
        '<label>Manager<input name="manager" required></label><label>Mobile<input name="mobile" required></label>'+plateFieldsMarkup()+
        '<label>Equipment type<input name="kind" required></label><label>Capacity (tons)<input name="tons" type="number" min="1" required></label>'+
        '<label>Color<input name="color" required></label><label class="wide">Special notes<input name="notes"></label>'+
        '<button class="small-action" type="button" data-load-unit>Load selected unit</button><button class="primary-button">Save unit changes</button></form></section>'+
        '<section class="card"><div class="card-heading"><div><h2>Completed unit profiles</h2><p>'+units.length+' profiles</p></div></div>'+
        table(["Unit","Manager","Plate","Equipment","Special notes","Status","Action"],unitRows,"No completed unit profiles yet")+'</section>';
    });
  }
  function renderJobs() {
    return api("/api/jobs").then(function (data) {
      jobs = data;
      var rows = jobs.map(function (j) {
        return '<tr><td>J-'+j.id+'</td><td>'+esc(j.customer)+'</td><td>'+esc(j.site)+'</td><td>'+esc(j.kind)+' · '+j.tons+' t</td>'+
          '<td>'+j.priority+'/5</td><td><span class="state '+j.state+'">'+j.state+'</span></td><td>'+
          (j.state === "requested" ? '<button class="small-action" data-edit-job="'+j.id+'">Edit</button>' +
            (grants.includes("issue") ? ' <button class="small-action" data-issue="'+j.id+'">Issue mission</button>' : "") : "—")+"</td></tr>";
      }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>New mission request</h2><p>Customer requirements and priority</p></div></div>'+
        '<form class="form-grid" id="job-form"><label>Customer<input name="customer" value="شرکت نمونه" required></label><div class="site-field"><label>Site<input name="site" value="پروژهٔ نمونه" required></label>'+
        '<input type="hidden" name="site_latitude"><input type="hidden" name="site_longitude">'+
        '<div class="site-actions"><button class="small-action" type="button" data-pick-location>Select on map</button>'+
        '<button class="small-action" type="button" data-clear-location hidden>Remove location</button>'+
        '<bdi data-site-coordinates></bdi></div></div>'+
        '<label>Equipment type<input name="kind" value="telescopic" required></label><label>Required capacity (tons)<input name="tons" type="number" min="1" value="50" required></label>'+
        '<label>Priority<select name="priority"><option value="3">3 · Normal</option><option value="4">4 · High</option><option value="5">5 · Urgent</option><option value="2">2 · Low</option><option value="1">1 · Lowest</option></select></label>'+
        '<label class="wide">Work scope<input name="scope" value="جابجایی تجهیزات نمونه" required></label><button class="primary-button" id="job-submit">Create request</button><button class="small-action" type="button" id="cancel-job-edit" hidden>Cancel edit</button></form></section>'+
        '<section class="card"><div class="card-heading"><div><h2>Jobs</h2><p>Requests, issued missions, and completed work</p></div></div>'+
        table(["ID","Customer","Site","Requirement","Priority","Status","Action"],rows,"No jobs yet")+"</section>";
    });
  }
  function renderSchedule() {
    return api("/api/schedule").then(function (data) {
      var rows = data.map(function (j) {
        return '<tr><td>J-'+j.id+'</td><td>'+esc(j.customer)+'</td><td>'+esc(j.site)+'</td><td>'+esc(j.kind)+' · '+j.tons+' t</td>'+
          '<td>'+j.priority+'/5</td><td><button class="small-action" data-propose="'+j.id+'">Find units</button></td></tr>';
      }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Issued mission queue</h2><p>Priority 5 appears first. Select a suitable active unit.</p></div></div>'+
        table(["ID","Customer","Site","Requirement","Priority","Candidates"],rows,"No issued jobs in the queue")+
        '</section><section class="card" id="candidates"><div class="card-heading"><div><h2>Unit suggestions</h2><p>Review unit notes before assignment</p></div></div><p class="muted">Choose Find units on a mission.</p></section>';
    });
  }
  function renderFinance(unitId) {
    var globalLedger = grants.includes("finance");
    return Promise.all([api("/api/finance"),globalLedger ? api("/api/finance-units") : []]).then(function (data) {
      var rows = data[0].map(function (x) {
        return '<tr><td>J-'+x.job_id+'</td><td>U-'+x.unit_id+'</td><td>'+esc(x.manager)+'</td><td>'+plateBadge(x.plate)+'</td>'+
          '<td>'+Number(x.amount_irr).toLocaleString()+' IRR</td><td>'+esc(x.posted_at)+'</td></tr>';
      }).join("");
      var options = data[1].map(function (u) { return '<option value="'+u.id+'" '+(Number(unitId)===Number(u.id)?"selected":"")+'>U-'+u.id+' · '+esc(u.manager)+' · '+esc(formatPlate(u.plate))+'</option>'; }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Financial ledger</h2><p>Amounts posted to the unit profile assigned to each mission</p></div></div>'+
        (globalLedger ? '<form class="form-grid" id="finance-unit-form"><label class="wide">Select a unit<select name="unit_id" required><option value="">Select a unit</option>'+options+'</select></label><button class="primary-button" type="button" data-load-finance>Load statement</button></form>'+
        '<div id="unit-statement" class="unit-statement">'+(unitId?"Loading statement…":"Choose a unit to load its financial statement.")+'</div>' : "")+
        table(["Job","Unit","Manager","Plate","Amount","Posted"],rows,"No financial entries yet")+"</section>";
      if (unitId) return api("/api/finance?unit_id="+encodeURIComponent(unitId)).then(function (statement) {
        var entries = statement.entries.map(function (x) { return '<tr><td>J-'+x.job_id+'</td><td>'+Number(x.amount_irr).toLocaleString()+' IRR</td><td>'+esc(x.posted_at)+'</td></tr>'; }).join("");
        document.querySelector("#unit-statement").innerHTML = '<p><strong>'+esc(statement.manager)+'</strong> · '+Number(statement.balance_irr).toLocaleString()+' IRR</p>'+
          table(["Job","Amount","Posted"],entries,"No financial entries for this unit");
      });
    });
  }
  function renderReports() {
    return api("/api/report-options").then(function (options) {
      if (currentPage !== "reports") return;
      var labels = {units:"یونیت‌ها","unit-drafts":"پیش‌نویس یونیت‌ها","unit-changes":"تغییرات یونیت",
        jobs:"مأموریت‌ها","job-changes":"تغییرات مأموریت",assignments:"تخصیص‌ها",documents:"اسناد مأموریت",
        execution:"گزارش اجرا",finance:"سوابق مالی"};
      var choices = Object.entries(options).map(function ([scope, datasets]) {
        if (!datasets.length) return "";
        return '<optgroup label="'+(scope === "own" ? "سوابق من" : "گزارش‌های سراسری")+'">'+datasets.map(function (dataset) {
          return '<option value="'+scope+':'+dataset+'">'+labels[dataset]+'</option>';
        }).join("")+'</optgroup>';
      }).join("");
      view.innerHTML = '<section class="card"><h2>گزارش‌ها</h2>'+
        (choices ? '<form class="form-grid" id="report-form"><label>نوع گزارش<select name="dataset">'+choices+'</select></label>'+
        '<label>فیلتر اختیاری<input name="filter" placeholder="state=completed"></label>'+
        '<button class="primary-button">دریافت گزارش</button><a class="small-action" id="report-download" hidden>دانلود JSON</a></form>' :
        '<p class="muted">گزارشی برای دسترسی فعلی شما فعال نیست.</p>')+'</section>'+
        (choices ? '<section class="card"><h2>نتیجه</h2><div id="report-output">نوع گزارش را انتخاب کنید.</div></section>' : "");
    });
  }

  function reportTable(result) {
    if (!result.length) return '<p class="muted">رکوردی برای این گزارش پیدا نشد.</p>';
    var labels = {id:"شناسه",job_id:"مأموریت",unit_id:"یونیت",manager:"اپراتور",mobile:"موبایل",
      plate:"پلاک",customer:"مشتری",site:"محل",state:"وضعیت",event:"رویداد",action:"عملیات",
      kind:"نوع",tons:"ظرفیت",amount_irr:"مبلغ (ریال)",balance_irr:"مانده (ریال)",note:"یادداشت",
      created_at:"زمان ثبت",posted_at:"زمان ثبت مالی",changed_at:"زمان تغییر",
      assigned_at:"زمان تخصیص",body:"سند",snapshot:"جزئیات تغییر"};
    var fields = Object.keys(labels).filter(function (key) { return Object.hasOwn(result[0], key); });
    var body = result.map(function (record) {
      return "<tr>"+fields.map(function (key) {
        var value = record[key];
        if (value && typeof value === "object") {
          return '<td><details><summary>مشاهده</summary><pre>'+esc(JSON.stringify(value, null, 2))+'</pre></details></td>';
        }
        return "<td>"+esc(value == null ? "—" : translateText(String(value)))+"</td>";
      }).join("")+"</tr>";
    }).join("");
    return table(fields.map(function (key) { return labels[key]; }), body);
  }

  view.addEventListener("submit", function (event) {
    event.preventDefault();
    var form = event.target;
    var data = Object.fromEntries(new FormData(form));
    var task;
    if (form.id === "simulation-form") {
      data.tons=Number(data.tons); data.priority=Number(data.priority);
      appendChat("user", "برای "+data.customer+" در "+data.site+" جرثقیل "+data.tons+" تنی برای "+data.scope+" لازم است.");
      task = api("/api/jobs",{method:"POST",body:JSON.stringify({action:"add",...data})})
        .then(function (created) { return api("/api/jobs",{method:"POST",body:JSON.stringify({action:"issue",job_id:created.id})}).then(function () { return created; }); })
        .then(function (created) { appendChat("assistant", "درخواست ثبت و سند مأموریت J-"+created.id+" صادر شد. مأموریت اکنون در صف اپراتورها قرار دارد."); notify("Mission published"); });
    } else if (form.id === "draft-form") {
      data.draft_id = Number(data.draft_id);
      data.tons = Number(data.tons);
      try { data.plate = composePlate(form); } catch (error) { notify(error.message, true); return; }
      ["plate_two","plate_letter","plate_three","plate_region"].forEach(function (field) { delete data[field]; });
      data.action = "complete";
      task = api("/api/unit-drafts",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Draft completed and added to the active unit list."); return renderUnits(); });
    } else if (form.id === "unit-form") {
      data.tons = Number(data.tons);
      try { data.plate = composePlate(form); } catch (error) { notify(error.message, true); return; }
      ["plate_two","plate_letter","plate_three","plate_region"].forEach(function (field) { delete data[field]; });
      task = api("/api/units",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Unit profile created."); return renderUnits(); });
    } else if (form.id === "own-unit-form") {
      data.tons = Number(data.tons);
      task = api("/api/profile",{method:"POST",body:JSON.stringify(data)}).then(function () {
        notify("اطلاعات یونیت ذخیره شد.");
        if (currentPage === "units") return renderOwnUnit();
      });
    } else if (form.id === "unit-edit-form") {
      data.action = "edit";
      data.unit_id = Number(data.unit_id);
      try { data.plate = composePlate(form); } catch (error) { notify(error.message, true); return; }
      ["plate_two","plate_letter","plate_three","plate_region"].forEach(function (field) { delete data[field]; });
      data.tons = Number(data.tons);
      task = api("/api/units",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Unit profile updated."); return renderUnits(); });
    } else if (form.id === "job-form") {
      data.tons = Number(data.tons); data.priority = Number(data.priority);
      data.site_latitude = data.site_latitude === "" ? null : Number(data.site_latitude);
      data.site_longitude = data.site_longitude === "" ? null : Number(data.site_longitude);
      if (form.dataset.jobId) {
        data.action = "edit"; data.job_id = Number(form.dataset.jobId);
        task = api("/api/jobs",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Mission request updated."); return renderJobs(); });
      } else {
        task = api("/api/jobs",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Mission request created."); return renderJobs(); });
      }
    } else if (form.id === "report-form") {
      var [scope, dataset] = data.dataset.split(":");
      var query = new URLSearchParams({scope:scope,dataset:dataset});
      if (data.filter.trim()) query.set("filter",data.filter.trim());
      var download = form.querySelector("#report-download");
      download.hidden = true;
      task = api("/api/reports?"+query).then(function (result) {
        if (!form.isConnected) return;
        var content = JSON.stringify(result,null,2);
        view.querySelector("#report-output").innerHTML = reportTable(result);
        download.href = "data:application/json;charset=utf-8,"+encodeURIComponent(content);
        download.download = "mansur-"+dataset+".json";
        download.hidden = false;
      });
    }
    if (task) task.catch(function (error) { notify(error.message,true); });
  });

  view.addEventListener("change", function (event) {
    if (event.target.dataset.permission) {
      var checkbox = event.target;
      var enabled = checkbox.checked;
      checkbox.disabled = true;
      api("/api/users",{method:"POST",body:JSON.stringify({
        permission:checkbox.dataset.permission, user_id:Number(checkbox.dataset.userId), enabled:enabled
      })}).then(function () { notify("دسترسی ذخیره شد."); }).catch(function (error) {
        checkbox.checked = !enabled;
        notify(error.message,true);
      }).finally(function () { checkbox.disabled = false; });
      return;
    }
    if (event.target.name === "draft_id") {
      var option = event.target.selectedOptions[0];
      var form = document.querySelector("#draft-form");
      if (option && option.value && form) {
        form.elements.manager.value = option.dataset.manager || "";
        var draftId=Number(option.value);
        form.elements.mobile.value="09130000"+String(100+draftId).slice(-3);
        form.elements.kind.value="telescopic";
        form.elements.tons.value=option.dataset.tons||"50";
        form.elements.color.value="زرد";
        form.elements.notes.value="اطلاعات فرضی؛ پیش از استفاده قابل ویرایش";
        var two=String(10+(draftId%89)).padStart(2,"0");
        var three=String(100+(draftId%899)).padStart(3,"0");
        setPlate(form,three+" ع "+two+" ایران42");
      }
    }
  });
  view.addEventListener("click", function (event) {
    var button = event.target.closest("button");
    if (!button) return;
    var task;
    if (button.dataset.go) {
      if (button.dataset.openMission) executionView.prepare(Number(button.dataset.openMission));
      return render(button.dataset.go);
    }
    if (button.dataset.safetySave) {
      var safetyId=button.dataset.safetySave;
      task=api("/api/safety",{method:"POST",body:JSON.stringify({job_id:Number(safetyId),status:view.querySelector('[data-safety-status="'+safetyId+'"]').value,note:view.querySelector('[data-safety-note="'+safetyId+'"]').value})})
        .then(function () { notify("وضعیت برگهٔ نمونه ذخیره شد."); return renderSafety(); });
    } else if (button.dataset.demoSeed !== undefined) {
      task = api("/api/demo/seed",{method:"POST",body:JSON.stringify({})}).then(function (result) {
        var lines=result.sample_accounts.map(function (account) { return account.role+" · "+account.mobile+" · "+account.password; });
        appendChat("assistant", lines.length ? "حساب‌های نمونهٔ تازه ساخته‌شده (گذرواژه 1234):\n"+lines.join("\n") : "حساب‌های نمونه از قبل وجود دارند؛ گذرواژه‌های قبلی تغییر نکرده‌اند."); notify("Demo data seeded");
      });
    } else if (button.dataset.claim) {
      button.disabled = true;
      task = api("/api/claim",{method:"POST",body:JSON.stringify({job_id:Number(button.dataset.claim)})})
        .then(function () { notify("مأموریت پذیرفته شد."); executionView.prepare(Number(button.dataset.claim)); render("execution"); })
        .finally(function () { button.disabled = false; });
    } else if (button.dataset.loadFinance) {
      var selectedUnit = document.querySelector('#finance-unit-form [name="unit_id"]').value;
      if (!selectedUnit) { notify("Select a unit", true); return; }
      renderFinance(Number(selectedUnit)); return;
    }
    if (button.hasAttribute("data-pick-location")) {
      mansurMap.pick(button.form); return;
    }
    if (button.hasAttribute("data-clear-location")) {
      button.form.elements.site_latitude.value = button.form.elements.site_longitude.value = "";
      mansurMap.showCoordinates(button.form); return;
    }
    if (button.id === "cancel-job-edit") {
      var jobForm = document.querySelector("#job-form");
      jobForm.reset(); delete jobForm.dataset.jobId;
      mansurMap.showCoordinates(jobForm);
      document.querySelector("#job-submit").textContent = translateText("Create request");
      button.hidden = true; return;
    }
    if (button.dataset.editJob) {
      var selectedJob = jobs.find(function (item) { return Number(item.id) === Number(button.dataset.editJob); });
      if (!selectedJob || selectedJob.state !== "requested") return;
      var jobForm = document.querySelector("#job-form");
      ["customer","site","kind","tons","priority","scope","site_latitude","site_longitude"].forEach(function (field) {
        jobForm.elements[field].value = selectedJob[field] ?? "";
      });
      mansurMap.showCoordinates(jobForm);
      jobForm.dataset.jobId = selectedJob.id;
      document.querySelector("#job-submit").textContent = translateText("Save mission changes");
      document.querySelector("#cancel-job-edit").hidden = false;
      jobForm.scrollIntoView({behavior:"smooth",block:"center"}); return;
    }
    if (button.dataset.loadUnit) {
      var editForm = document.querySelector("#unit-edit-form");
      var selected = units.find(function (u) { return Number(u.id) === Number(editForm.elements.unit_id.value); });
      if (!selected) { notify("Select a unit", true); return; }
      ["manager","mobile","kind","tons","color","notes"].forEach(function (field) { editForm.elements[field].value = selected[field] == null ? "" : selected[field]; });
      setPlate(editForm, selected.plate);
      return;
    }
    if (button.dataset.contact) {
      var number = document.querySelector("#contact-" + button.dataset.contact);
      if (number) {
        number.hidden = !number.hidden;
        button.textContent = translateText(number.hidden ? "Call" : "Hide number");
      }
      return;
    }
    if (button.dataset.editUnit) {
      var select = document.querySelector("#unit-edit-form select[name=unit_id]");
      select.value = button.dataset.editUnit;
      var loadButton = document.querySelector("#unit-edit-form [data-load-unit]");
      loadButton.click();
      document.querySelector("#unit-edit-form").scrollIntoView({behavior:"smooth",block:"center"});
      return;
    }
    if (button.dataset.issue) {
      task = api("/api/jobs",{method:"POST",body:JSON.stringify({action:"issue",job_id:Number(button.dataset.issue)})})
        .then(function () { notify("Mission document issued."); return renderJobs(); });
    } else if (button.dataset.activate || button.dataset.deactivate) {
      var unitId = Number(button.dataset.activate || button.dataset.deactivate);
      var payload = {unit_id:unitId,action:button.dataset.activate?"activate":"deactivate"};
      if (payload.action === "deactivate") { payload.reason=prompt("Reason for deactivation"); if (!payload.reason) return; }
      task = api("/api/units",{method:"POST",body:JSON.stringify(payload)}).then(function () { notify("Unit status updated."); return renderUnits(); });
    } else if (button.dataset.propose) {
      task = api("/api/proposals?job_id="+button.dataset.propose).then(function (list) {
        var target = document.querySelector("#candidates");
        if (!list.length) { target.innerHTML='<div class="empty-state"><strong>No suitable active unit is available</strong></div>'; return; }
        var rows = list.map(function (u) { return '<tr><td>U-'+u.unit_id+'</td><td>'+esc(u.manager)+'</td><td>'+plateBadge(u.plate)+'</td>'+
          '<td>'+u.tons+' t · '+esc(u.kind)+'</td><td>'+esc(u.notes||"—")+'</td><td><button class="small-action" data-assign-job="'+button.dataset.propose+'" data-assign-unit="'+u.unit_id+'">Assign</button></td></tr>'; }).join("");
        target.innerHTML='<div class="card-heading"><div><h2>Suitable active units</h2><p>Review notes before assigning</p></div></div>'+table(["ID","Manager","Plate","Equipment","Special notes","Action"],rows);
      });
    } else if (button.dataset.assignJob) {
      task = api("/api/schedule",{method:"POST",body:JSON.stringify({action:"assign",job_id:Number(button.dataset.assignJob),unit_id:Number(button.dataset.assignUnit)})})
        .then(function () { notify("Unit assigned and dispatch document created."); return renderSchedule(); });
    }
    if (task) task.catch(function (error) { notify(error.message,true); });
  });
  document.querySelector("#navigation").addEventListener("click", function (event) {
    var button=event.target.closest("[data-page]"); if (button) render(button.dataset.page);
  });
  document.querySelector("#language-toggle").addEventListener("click", function () {
    lang = lang === "en" ? "fa" : "en";
    localStorage.setItem("mansur-language", lang);
    applyLanguage();
    executionView.languageChanged();
  });
  var themeControl = document.querySelector("#theme-select");
  function setTheme(theme) {
    if (!["dark", "light", "contrast"].includes(theme)) theme = "dark";
    document.documentElement.dataset.theme = theme;
    themeControl.value = theme;
  }
  themeControl.addEventListener("change", function () {
    setTheme(themeControl.value);
    localStorage.setItem("mansur-theme", themeControl.value);
  });
  setTheme(localStorage.getItem("mansur-theme"));
  applyLanguage();
  render("overview");
  if (role === "operator") setInterval(function () {
    if (!["overview","marketplace"].includes(currentPage)) return;
    api("/api/marketplace").then(function (offers) {
      var signature=offers.map(function (item) { return item.id; }).join(",");
      if (signature === marketplaceSignature) return;
      if (currentPage === "overview") return renderOverview();
      if (currentPage === "marketplace") return renderMarketplace();
    }).catch(function () {});
  }, 10000);
})();
