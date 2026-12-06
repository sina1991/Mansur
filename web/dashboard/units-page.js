import {escape as esc} from "./components.js";
import {composePlate, plateBadge, plateFieldsMarkup, setPlate, table} from "./forms.js";

export function createUnitsPage({view, api, notify, translateText, hasGrant, prefix, isActive}) {
  let units = [];

  function renderOwnUnit() {
    return api("/api/profile").then(function (profile) {
      if (!isActive()) return;
      var unit = profile.unit;
      view.innerHTML = '<section class="card"><h2>ویرایش یونیت من · <bdi>U-'+unit.id+'</bdi></h2>'+
        '<form class="form-grid" id="own-unit-form"><label>نام اپراتور<input name="manager" value="'+esc(unit.manager)+'" required></label>'+
        '<label>شمارهٔ تماس یونیت<input name="mobile" type="tel" value="'+esc(unit.mobile)+'" required></label>'+
        '<label>پلاک<input name="plate" value="'+esc(unit.plate)+'" required></label>'+
        '<label>نوع جرثقیل<input name="kind" value="'+esc(unit.kind)+'" required></label>'+
        '<label>ظرفیت (تن)<input name="tons" type="number" min="1" value="'+unit.tons+'" required></label>'+
        '<label>رنگ<input name="color" value="'+esc(unit.color)+'" required></label>'+
        '<label class="wide">توضیحات<input name="notes" value="'+esc(unit.notes)+'"></label>'+
        '<button class="primary-button">ذخیرهٔ اطلاعات یونیت</button></form></section>';
    });
  }

  function renderUnits() {
    return Promise.all([api("/api/units"),api("/api/unit-drafts")]).then(function (data) {
      if (!isActive()) return;
      units = data[0];
      var drafts = data[1].filter(function (d) { return d.status === "draft"; });
      var unitRows = units.map(function (u) {
        var statusAction = u.status === "active" ? '<button class="small-action" data-deactivate="'+u.id+'">Deactivate</button>' :
          '<button class="small-action" data-activate="'+u.id+'">Activate</button>';
        var action = '<div class="unit-actions"><button class="small-action" data-edit-unit="'+u.id+'">Edit</button><button class="small-action" data-contact="'+u.id+'">Call</button>'+statusAction+
          '<span class="contact-number" id="contact-'+u.id+'" hidden><a href="tel:'+esc(u.mobile)+'">'+esc(u.mobile||"—")+'</a></span></div>';
        var craneIcon = '<svg class="crane-mark" viewBox="0 0 48 48" aria-hidden="true"><path d="M7 39h34M12 37V14h4v23m-4-19h20m-19-4 19 9m-3-1 4 2m-1-1v12m0 0a4 4 0 1 0 8 0" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        return '<tr data-unit-row="'+u.id+'"><td><div class="capacity-display">'+craneIcon+'<span><strong>'+u.tons+'</strong><small>TON</small></span></div><small class="subcell">U-'+u.id+'</small></td>'+
          '<td><strong>'+esc(u.manager)+'</strong><small class="subcell">'+esc(u.mobile||"—")+'</small></td>'+
          '<td>'+plateBadge(u.plate)+'</td><td>'+esc(u.kind)+'<small class="subcell">'+esc(u.color)+'</small></td>'+
          '<td>'+esc(u.notes||"—")+'</td><td><span class="state '+u.status+'">'+u.status+'</span></td><td>'+action+'</td></tr>';
      }).join("");
      var draftRows = drafts.map(function (d) {
        var weight = [50,70,80].includes(d.source_tons) ? d.source_tons : "unknown";
        return '<tr><td><img class="crane-icon" src="'+prefix+'/assets/crane-'+weight+'.svg" alt="'+(d.source_tons||"Unknown")+' ton crane"> D-'+d.id+'</td>'+
          '<td>'+esc(d.manager)+'</td><td>'+esc(d.source_spec||"Missing")+
          (d.possible_duplicate_spec ? '<small class="warning-cell">Possible duplicate specification</small>' : '')+'</td>'+
          '<td>'+(d.source_tons ? d.source_tons+" t" : "Missing")+'</td><td><span class="state inactive">Draft</span></td></tr>';
      }).join("");
      var unitOptions = units.map(function (u) { return '<option value="'+u.id+'">U-'+u.id+' · '+esc(u.manager)+' · '+esc(u.plate)+'</option>'; }).join("");
      var demoPlate={two:String(10+(units.length%89)).padStart(2,"0"),letter:"ع",three:String(100+(units.length%899)).padStart(3,"0"),region:String(10+(units.length%89)).padStart(2,"0")};
      var demoMobile="09000000"+String(100+(units.length%900)).slice(-3);
      var options = drafts.map(function (d) {
        return '<option value="'+d.id+'" data-manager="'+esc(d.manager)+'" data-tons="'+(d.source_tons||"")+'" data-plate="'+esc(d.source_spec||"")+'">D-'+d.id+' · '+esc(d.manager)+'</option>';
      }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Imported profile drafts</h2><p>'+drafts.length+' profiles require manager review before they can be assigned</p></div></div>'+
        table(["Draft","Manager","Source specification","Capacity from source","State"],draftRows,"No pending drafts")+
        '<p class="muted">Import the extracted workbook rows from the terminal with mansur -unit -import-source. Drafts stay out of scheduling until completed.</p></section>'+
        '<section class="card"><div class="card-heading"><div><h2>Complete a draft profile</h2><p>Confirm the source details and supply missing contact and equipment fields</p></div></div>'+
        '<form class="form-grid" id="draft-form"><label>Draft profile<select name="draft_id" required><option value="">Select a draft</option>'+options+'</select></label>'+
        '<label>Manager<input name="manager" value="اپراتور نمونه" required></label><label>Mobile<input name="mobile" value="09130000100" required></label>'+plateFieldsMarkup({two:"10",letter:"ع",three:"101",region:"42"})+
        '<label>Equipment type<input name="kind" value="telescopic" required></label><label>Capacity (tons)<input name="tons" type="number" min="1" value="50" required></label>'+
        '<label>Color<input name="color" value="زرد" required></label><label class="wide">Special notes<input name="notes" value="پروفایل آزمایشی"></label>'+
        '<button class="primary-button">Complete profile</button></form></section>'+
        '<section class="card"><div class="card-heading"><div><h2>ثبت یونیت جدید</h2><p>برای اطلاعات تکمیل‌نشده مقدار نمونه و قابل ویرایش آماده است.</p></div></div>'+
        '<form class="form-grid" id="unit-form"><label>مدیر / اپراتور<input name="manager" value="اپراتور نمونه" required></label><label>موبایل<input name="mobile" value="'+demoMobile+'" required></label>'+plateFieldsMarkup(demoPlate)+
        '<label>نوع جرثقیل<input name="kind" value="telescopic" required></label><label>ظرفیت (تن)<input name="tons" type="number" min="1" value="50" required></label><label>رنگ<input name="color" value="زرد" required></label><label class="wide">توضیحات<input name="notes" value="پروفایل نمونه" ></label><button class="primary-button">ثبت پروفایل یونیت</button></form></section>'+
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

  function submit(form) {
    var data = Object.fromEntries(new FormData(form));
    if (form.id === "draft-form") {
      data.draft_id = Number(data.draft_id);
      data.tons = Number(data.tons);
      try { data.plate = composePlate(form); } catch (error) { notify(error.message, true); return; }
      ["plate_two","plate_letter","plate_three","plate_region"].forEach(function (field) { delete data[field]; });
      data.action = "complete";
      return api("/api/unit-drafts",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Draft completed and added to the active unit list."); return renderUnits(); });
    }
    if (form.id === "unit-form") {
      data.tons = Number(data.tons);
      try { data.plate = composePlate(form); } catch (error) { notify(error.message, true); return; }
      ["plate_two","plate_letter","plate_three","plate_region"].forEach(function (field) { delete data[field]; });
      return api("/api/units",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Unit profile created."); return renderUnits(); });
    }
    if (form.id === "own-unit-form") {
      data.tons = Number(data.tons);
      return api("/api/profile",{method:"POST",body:JSON.stringify(data)}).then(function () {
        notify("اطلاعات یونیت ذخیره شد.");
        if (isActive()) return renderOwnUnit();
      });
    }
    if (form.id === "unit-edit-form") {
      data.action = "edit";
      data.unit_id = Number(data.unit_id);
      try { data.plate = composePlate(form); } catch (error) { notify(error.message, true); return; }
      ["plate_two","plate_letter","plate_three","plate_region"].forEach(function (field) { delete data[field]; });
      data.tons = Number(data.tons);
      return api("/api/units",{method:"POST",body:JSON.stringify(data)}).then(function () { notify("Unit profile updated."); return renderUnits(); });
    }
  }

  function change(event) {
    if (event.target.name === "draft_id") {
      var option = event.target.selectedOptions[0];
      var form = view.querySelector("#draft-form");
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
  }

  function click(button) {
    if (button.dataset.loadUnit) {
      var editForm = view.querySelector("#unit-edit-form");
      var selected = units.find(function (u) { return Number(u.id) === Number(editForm.elements.unit_id.value); });
      if (!selected) { notify("Select a unit", true); return; }
      ["manager","mobile","kind","tons","color","notes"].forEach(function (field) { editForm.elements[field].value = selected[field] == null ? "" : selected[field]; });
      setPlate(editForm, selected.plate);
      return;
    }
    if (button.dataset.contact) {
      var number = view.querySelector("#contact-" + button.dataset.contact);
      if (number) {
        number.hidden = !number.hidden;
        button.textContent = translateText(number.hidden ? "Call" : "Hide number");
      }
      return;
    }
    if (button.dataset.editUnit) {
      var select = view.querySelector("#unit-edit-form select[name=unit_id]");
      select.value = button.dataset.editUnit;
      var loadButton = view.querySelector("#unit-edit-form [data-load-unit]");
      loadButton.click();
      view.querySelector("#unit-edit-form").scrollIntoView({behavior:"smooth",block:"center"});
      return;
    }
    if (button.dataset.activate || button.dataset.deactivate) {
      var unitId = Number(button.dataset.activate || button.dataset.deactivate);
      var payload = {unit_id:unitId,action:button.dataset.activate?"activate":"deactivate"};
      if (payload.action === "deactivate") { payload.reason=prompt("Reason for deactivation"); if (!payload.reason) return; }
      return api("/api/units",{method:"POST",body:JSON.stringify(payload)}).then(function () { notify("Unit status updated."); return renderUnits(); });
    }
  }

  return {mount: () => hasGrant("units") ? renderUnits() : renderOwnUnit(), submit, change, click};
}
