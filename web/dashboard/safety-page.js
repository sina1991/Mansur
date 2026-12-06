import {escape as esc} from "./components.js";
import {table} from "./forms.js";

export function createSafetyPage({view, api, notify, isActive}) {
  function renderSafety() {
    return api("/api/safety").then(function (records) {
      if (!isActive()) return;
      var rows=records.map(function (record) {
        var body={}; try { body=JSON.parse(record.body||"{}"); } catch (_) {}
        var checklist=(body.checklist||[]).map(function (item) { return esc(item.item)+" · "+esc(item.status); }).join("<br>");
        return '<tr><td>J-'+record.job_id+'</td><td>'+esc(record.customer)+'</td><td>'+esc(record.site)+'</td><td>'+esc(checklist||"—")+'</td><td><select data-safety-status="'+record.job_id+'"><option value="pending" '+(body.status==="pending"?"selected":"")+'>در انتظار بررسی</option><option value="reviewed" '+(body.status==="reviewed"?"selected":"")+'>بررسی شد</option><option value="needs_attention" '+(body.status==="needs_attention"?"selected":"")+'>نیازمند پیگیری</option></select></td><td><input data-safety-note="'+record.job_id+'" value="'+esc(body.review_note||"")+'"></td><td><button class="small-action" data-safety-save="'+record.job_id+'">ذخیره</button></td></tr>';
      }).join("");
      view.innerHTML='<section class="card"><div class="card-heading"><div><h2>ایمنی و اسناد مأموریت</h2><p>چک‌لیست‌های پیش‌فرض نمایشی هستند و جای بررسی ایمنی واقعی را نمی‌گیرند.</p></div></div>'+table(["مأموریت","مشتری","محل","موارد بررسی","وضعیت","یادداشت","عملیات"],rows,"برای مأموریت ابلاغ‌شده‌ای برگهٔ بررسی ساخته نشده است.")+'</section>';
    });
  }

  function click(button) {
    if (button.dataset.safetySave) {
      var safetyId=button.dataset.safetySave;
      return api("/api/safety",{method:"POST",body:JSON.stringify({job_id:Number(safetyId),status:view.querySelector('[data-safety-status="'+safetyId+'"]').value,note:view.querySelector('[data-safety-note="'+safetyId+'"]').value})})
        .then(function () { notify("وضعیت برگهٔ نمونه ذخیره شد."); return renderSafety(); });
    }
  }

  return {mount: renderSafety, click};
}
