import {escape as esc} from "./components.js";
import {formatPlate, plateBadge, table} from "./forms.js";

export function createFinancePage({view, api, notify, hasGrant, isActive}) {
  function renderFinance(unitId) {
    var globalLedger = hasGrant("finance");
    return Promise.all([api("/api/finance"),globalLedger ? api("/api/finance-units") : []]).then(function (data) {
      if (!isActive()) return;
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
        if (!isActive()) return;
        var entries = statement.entries.map(function (x) { return '<tr><td>J-'+x.job_id+'</td><td>'+Number(x.amount_irr).toLocaleString()+' IRR</td><td>'+esc(x.posted_at)+'</td></tr>'; }).join("");
        view.querySelector("#unit-statement").innerHTML = '<p><strong>'+esc(statement.manager)+'</strong> · '+Number(statement.balance_irr).toLocaleString()+' IRR</p>'+
          table(["Job","Amount","Posted"],entries,"No financial entries for this unit");
      });
    });
  }

  function click(button) {
    if (button.dataset.loadFinance) {
      var selectedUnit = view.querySelector('#finance-unit-form [name="unit_id"]').value;
      if (!selectedUnit) { notify("Select a unit", true); return; }
      return renderFinance(Number(selectedUnit));
    }
  }

  return {mount: renderFinance, click};
}
