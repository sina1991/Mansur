import {escape as esc} from "./components.js";
import {plateBadge, table} from "./forms.js";

export function createSchedulePage({view, api, notify, isActive}) {
  function renderSchedule() {
    return api("/api/schedule").then(function (data) {
      if (!isActive()) return;
      var rows = data.map(function (j) {
        return '<tr><td>J-'+j.id+'</td><td>'+esc(j.customer)+'</td><td>'+esc(j.site)+'</td><td>'+esc(j.kind)+' · '+j.tons+' t</td>'+
          '<td>'+j.priority+'/5</td><td><button class="small-action" data-propose="'+j.id+'">Find units</button></td></tr>';
      }).join("");
      view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Issued mission queue</h2><p>Priority 5 appears first. Select a suitable active unit.</p></div></div>'+
        table(["ID","Customer","Site","Requirement","Priority","Candidates"],rows,"No issued jobs in the queue")+
        '</section><section class="card" id="candidates"><div class="card-heading"><div><h2>Unit suggestions</h2><p>Review unit notes before assignment</p></div></div><p class="muted">Choose Find units on a mission.</p></section>';
    });
  }

  function click(button) {
    if (button.dataset.propose) {
      return api("/api/proposals?job_id="+button.dataset.propose).then(function (list) {
        var target = view.querySelector("#candidates");
        if (!target) return;
        if (!list.length) { target.innerHTML='<div class="empty-state"><strong>No suitable active unit is available</strong></div>'; return; }
        var rows = list.map(function (u) { return '<tr><td>U-'+u.unit_id+'</td><td>'+esc(u.manager)+'</td><td>'+plateBadge(u.plate)+'</td>'+
          '<td>'+u.tons+' t · '+esc(u.kind)+'</td><td>'+esc(u.notes||"—")+'</td><td><button class="small-action" data-assign-job="'+button.dataset.propose+'" data-assign-unit="'+u.unit_id+'">Assign</button></td></tr>'; }).join("");
        target.innerHTML='<div class="card-heading"><div><h2>Suitable active units</h2><p>Review notes before assigning</p></div></div>'+table(["ID","Manager","Plate","Equipment","Special notes","Action"],rows);
      });
    }
    if (button.dataset.assignJob) {
      return api("/api/schedule",{method:"POST",body:JSON.stringify({action:"assign",job_id:Number(button.dataset.assignJob),unit_id:Number(button.dataset.assignUnit)})})
        .then(function () { notify("Unit assigned and dispatch document created."); return renderSchedule(); });
    }
  }

  return {mount: renderSchedule, click};
}
