export function createChatPage({view, api, notify, role}) {
  function renderChat() {
    var adminSeed = role === "admin" ? '<button class="small-action" data-demo-seed>Prepare sample accounts and records</button>' : "";
    view.innerHTML = '<section class="card chat-intro"><div class="card-heading"><div><p class="eyebrow">Pilot chat</p><h2>از درخواست مشتری تا انتشار مأموریت</h2><p>Create a mission through a guided conversation</p></div></div>'+
      '<p>The example values are editable and clearly marked as demo data.</p><div class="chat-transcript" id="chat-transcript"><div class="chat-bubble assistant">سلام! درخواست مشتری را وارد کنید؛ مقدارهای پیش‌فرض برای اجرای سریع آماده‌اند.</div></div>'+
      '<form class="form-grid chat-form" id="simulation-form"><label>مشتری<input name="customer" value="شرکت نمونهٔ سازه" required></label><label>محل پروژه<input name="site" value="پروژهٔ شمال ـ محوطه A" required></label><label>نوع جرثقیل<input name="kind" value="telescopic" required></label><label>ظرفیت (تن)<input name="tons" type="number" min="1" value="50" required></label><label>اولویت<select name="priority"><option value="4">۴ ـ بالا</option><option value="3">۳ ـ عادی</option><option value="5">۵ ـ فوری</option></select></label><label class="wide">شرح کار<input name="scope" value="جابجایی و نصب دستگاه نمونه" required></label><button class="primary-button">ثبت و انتشار در صف اپراتورها</button></form>'+
      '<div class="chat-actions"><button class="small-action" data-go="jobs">Open job manager</button>'+adminSeed+'</div></section>';
    var transcript = view.querySelector("#chat-transcript");
    var saved = JSON.parse(sessionStorage.getItem("mansur-pilot-chat") || "[]");
    saved.forEach(function (entry) { var bubble=document.createElement("div"); bubble.className="chat-bubble "+entry.role; bubble.textContent=entry.text; transcript.appendChild(bubble); });
  }
  function saveChat(roleName, message) {
    var saved = JSON.parse(sessionStorage.getItem("mansur-pilot-chat") || "[]");
    saved.push({role:roleName,text:message}); sessionStorage.setItem("mansur-pilot-chat",JSON.stringify(saved.slice(-12)));
  }
  function appendChat(roleName, message) {
    var transcript=view.querySelector("#chat-transcript"); if (!transcript) return;
    var bubble=document.createElement("div"); bubble.className="chat-bubble "+roleName; bubble.textContent=message; transcript.appendChild(bubble);
    transcript.scrollTop=transcript.scrollHeight; saveChat(roleName,message);
  }

  function submit(form) {
    var data = Object.fromEntries(new FormData(form));
    if (form.id === "simulation-form") {
      data.tons=Number(data.tons); data.priority=Number(data.priority);
      appendChat("user", "برای "+data.customer+" در "+data.site+" جرثقیل "+data.tons+" تنی برای "+data.scope+" لازم است.");
      return api("/api/jobs",{method:"POST",body:JSON.stringify({action:"add",...data})})
        .then(function (created) { return api("/api/jobs",{method:"POST",body:JSON.stringify({action:"issue",job_id:created.id})}).then(function () { return created; }); })
        .then(function (created) { appendChat("assistant", "درخواست ثبت و سند مأموریت J-"+created.id+" صادر شد. مأموریت اکنون در صف اپراتورها قرار دارد."); notify("Mission published"); });
    }
  }

  function click(button) {
    if (button.dataset.demoSeed !== undefined) {
      return api("/api/demo/seed",{method:"POST",body:JSON.stringify({})}).then(function (result) {
        var lines=result.sample_accounts.map(function (account) { return account.role+" · "+account.mobile+" · "+account.password; });
        appendChat("assistant", lines.length ? "حساب‌های نمونهٔ تازه ساخته‌شده (گذرواژه 1234):\n"+lines.join("\n") : "حساب‌های نمونه از قبل وجود دارند؛ گذرواژه‌های قبلی تغییر نکرده‌اند."); notify("Demo data seeded");
      });
    }
  }

  return {mount: renderChat, submit, click};
}
