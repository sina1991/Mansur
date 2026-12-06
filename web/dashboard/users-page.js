import {escape as esc} from "./components.js";

export function createUsersPage({view, api, notify, translateText, titles, isActive}) {
  function renderUsers() {
    return api("/api/users").then(function (accounts) {
      if (!isActive()) return;
      var features = ["units","jobs","issue","chat","schedule","safety","execution","finance","reports"];
      var cards = accounts.map(function (account) {
        var inputs = features.map(function (permission) {
          var title = permission === "issue" ? "Issue mission document" : titles[permission];
          return '<label><input type="checkbox" data-permission="'+permission+'" data-user-id="'+account.id+'" '+
            (account.permissions.includes(permission) ? "checked " : "")+(account.role === "admin" ? "disabled" : "")+
            '><span>'+translateText(title)+'</span></label>';
        }).join("");
        return '<article class="card"><h3>'+esc(account.name)+'</h3><p><bdi>'+esc(account.mobile)+'</bdi> · '+esc(translateText(account.role))+'</p>'+
          '<div class="permission-grid">'+inputs+'</div></article>';
      }).join("");
      view.innerHTML = '<section class="card"><h2>دسترسی کاربران</h2><p>تغییر هر گزینه فوراً ذخیره می‌شود. برای صدور سند، هر دو گزینهٔ «ماموریت‌ها» و «صدور سند مأموریت» را فعال کنید.</p></section>'+cards;
    });
  }

  function change(event) {
    if (event.target.dataset.permission) {
      var checkbox = event.target;
      var enabled = checkbox.checked;
      checkbox.disabled = true;
      return api("/api/users",{method:"POST",body:JSON.stringify({
        permission:checkbox.dataset.permission, user_id:Number(checkbox.dataset.userId), enabled:enabled
      })}).then(function () { notify("دسترسی ذخیره شد."); }).catch(function (error) {
        checkbox.checked = !enabled;
        notify(error.message,true);
      }).finally(function () { checkbox.disabled = false; });
    }
  }

  return {mount: renderUsers, change};
}
