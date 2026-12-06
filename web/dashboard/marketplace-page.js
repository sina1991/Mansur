import {marketplaceContent} from "./missions.js";

export function createMarketplacePage({view, api, notify, rememberOffers, isActive, navigate, text}) {
  function refresh(offers) {
    if (!isActive()) return;
    rememberOffers(offers);
    view.innerHTML = '<section class="card"><div class="card-heading"><div><h2>Available missions</h2>' +
      '<p>Only missions matching your crane capacity are shown.</p></div></div>' +
      marketplaceContent(offers, text) + '</section>';
  }

  function click(button) {
    if (button.dataset.claim) {
      button.disabled = true;
      return api("/api/claim",{method:"POST",body:JSON.stringify({job_id:Number(button.dataset.claim)})})
        .then(function () { notify("مأموریت پذیرفته شد."); navigate("execution", Number(button.dataset.claim)); })
        .finally(function () { button.disabled = false; });
    }
  }

  return {mount: () => api("/api/marketplace").then(refresh), refresh, click};
}
