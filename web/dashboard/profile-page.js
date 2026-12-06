import {escape as esc} from "./components.js";
import {formatPlate, table} from "./forms.js";

export function createProfilePage({view, api, translateText, isActive}) {
  function renderProfile() {
    return api("/api/profile").then(function (data) {
      if (!isActive()) return;
      var unit=data.unit;
      var rows=data.jobs.map(function (item) { return '<tr><td>J-'+item.id+'</td><td>'+esc(item.customer)+'</td><td>'+esc(item.site)+'</td><td>'+item.tons+' تن</td><td>'+esc(translateText(item.state))+'</td><td>'+esc(item.assigned_at||"—")+'</td></tr>'; }).join("");
      var events=data.execution.map(function (item) { return '<tr><td>J-'+item.job_id+'</td><td>'+esc(item.event)+'</td><td>'+esc(item.note)+'</td><td>'+esc(item.created_at)+'</td></tr>'; }).join("");
      var finance=data.finance.map(function (item) { return '<tr><td>J-'+item.job_id+'</td><td>'+Number(item.amount_irr).toLocaleString()+' ریال</td><td>'+esc(item.posted_at)+'</td></tr>'; }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Your profile and work history</h2><p>شماره پروفایل: U-'+unit.id+' · داده‌های این صفحه فقط به همین پروفایل محدود است.</p></div></div><div class="profile-grid"><div><small>نام</small><strong>'+esc(unit.manager)+'</strong></div><div><small>موبایل</small><strong>'+esc(unit.mobile)+'</strong></div><div><small>ظرفیت</small><strong>'+unit.tons+' تن</strong></div><div><small>پلاک</small><strong>'+esc(formatPlate(unit.plate))+'</strong></div><div><small>نوع جرثقیل</small><strong>'+esc(unit.kind)+'</strong></div><div><small>وضعیت</small><strong>'+esc(translateText(unit.status))+'</strong></div></div></section>'+
        '<section class="card"><div class="card-heading"><div><h2>سوابق مأموریت‌های من</h2></div></div>'+table(["مأموریت","مشتری","محل","ظرفیت","وضعیت","تاریخ تخصیص"],rows,"هنوز مأموریتی به شما تخصیص نیافته است.")+'</section>'+
        '<section class="card"><div class="card-heading"><div><h2>گزارش‌های اجرای من</h2></div></div>'+table(["مأموریت","رویداد","گزارش","زمان"],events,"هنوز گزارشی ثبت نشده است.")+'</section>'+
        '<section class="card"><div class="card-heading"><div><h2>سوابق مالی من</h2></div></div>'+table(["مأموریت","مبلغ","تاریخ ثبت"],finance,"هنوز سابقهٔ مالی ندارید.")+'</section>';
    });
  }

  return {mount: renderProfile};
}
