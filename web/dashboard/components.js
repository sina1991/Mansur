export function escape(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

export function message(text) {
  return '<p class="muted module-message">' + escape(text) + '</p>';
}

export function number(value) {
  return new Intl.NumberFormat(document.documentElement.lang === "fa" ? "fa-IR" : "en").format(value);
}

export function action(page, label, missionId) {
  const mission = missionId == null ? "" : ' data-open-mission="' + escape(missionId) + '"';
  return '<button type="button" class="small-action" data-go="' + escape(page) + '"' + mission + '>' +
    escape(label) + '</button>';
}

export function metric(label, value) {
  return '<div class="module-metric"><strong>' + number(value) + '</strong><span>' + escape(label) + '</span></div>';
}

export function row(title, detail, trailing = "") {
  return '<li class="module-row"><span><strong>' + escape(title) + '</strong><small>' +
    escape(detail) + '</small></span>' + trailing + '</li>';
}
