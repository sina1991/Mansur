import {escape as esc} from "./components.js";
import {table} from "./forms.js";

export function createReportsPage({view, api, translateText, isActive}) {
  function renderReports() {
    return api("/api/report-options").then(function (options) {
      if (!isActive()) return;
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

  function submit(form) {
    var data = Object.fromEntries(new FormData(form));
    if (form.id === "report-form") {
      var [scope, dataset] = data.dataset.split(":");
      var query = new URLSearchParams({scope:scope,dataset:dataset});
      if (data.filter.trim()) query.set("filter",data.filter.trim());
      var download = form.querySelector("#report-download");
      download.hidden = true;
      return api("/api/reports?"+query).then(function (result) {
        if (!form.isConnected) return;
        var content = JSON.stringify(result,null,2);
        view.querySelector("#report-output").innerHTML = reportTable(result);
        download.href = "data:application/json;charset=utf-8,"+encodeURIComponent(content);
        download.download = "mansur-"+dataset+".json";
        download.hidden = false;
      });
    }
  }

  return {mount: renderReports, submit};
}
