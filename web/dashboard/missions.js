import {action, escape, message, row} from "./components.js";

const phases = {
  accept: ["پذیرفته‌شده", "Accepted"],
  start: ["در مسیر محل کار", "En route to site"],
  arrive: ["در حال اجرا", "At work"],
  end_work: ["آماده بازگشت", "Ready to return"],
  return: ["در مسیر گاراژ", "Returning to garage"],
  finish: ["تکمیل‌شده", "Completed"],
};

export const activeMissions = {
  id: "missions",
  title: (c) => c.text("مأموریت‌های فعال", "Active missions"),
  link: (c) => c.can("execution") ? action("execution", c.text("صفحه اجرا", "Execution")) : "",
  async load(c) {
    const {active_jobs: jobs} = await c.read("/api/overview");
    if (!jobs.length) return message(c.text("مأموریت فعالی وجود ندارد.", "No active missions."));
    return '<div class="module-scroll"><ul class="module-rows">' + jobs.map(item => {
      const phase = c.text(...(phases[item.phase] || ["در انتظار پذیرش", "Waiting for acceptance"]));
      const capacity = item.tons == null ? "" : item.tons + c.text(" تن", " t");
      const meta = [phase, item.site, item.kind, capacity, item.manager, c.formatPlate(item.plate),
        item.scope, item.started_at ? c.text("شروع", "Started") + ": " + item.started_at : ""
      ].filter(Boolean).join(" · ");
      return row("J-" + item.id + " · " + item.customer, meta,
        c.can("execution") ? action("execution", c.text("جزئیات اجرا", "View execution"), item.id) : "");
    }).join("") + '</ul></div>';
  },
};

export const recentMissions = {
  id: "history",
  title: (c) => c.text("مأموریت‌های پایان‌یافته اخیر", "Recently completed missions"),
  link: (c) => c.can("reports") ? action("reports", c.text("گزارش‌ها", "Reports")) : "",
  async load(c) {
    const {recent_jobs: jobs} = await c.read("/api/overview");
    return jobs.length
      ? '<ul class="module-rows">' + jobs.map(item => row(
        "J-" + item.id + " · " + item.customer,
        [item.site, item.finished_at?.slice(0, 10)].filter(Boolean).join(" · "),
        c.can("execution") ? action("execution", c.text("جزئیات اجرا", "View execution"), item.id) : ""
      )).join("") + '</ul>'
      : message(c.text("مأموریت پایان‌یافته‌ای ثبت نشده است.", "No completed missions."));
  },
};

export function marketplaceContent(offers, text) {
  if (!offers.length) return message(text("مأموریت سازگاری در صف نیست.", "No eligible missions are available."));
  return '<div class="offer-grid">' + offers.map(item =>
    '<article class="mission-offer"><div class="offer-top"><span class="state issued">' +
    text("ابلاغ‌شده", "Issued") + '</span><strong><bdi>J-' + escape(item.id) + '</bdi></strong></div><h3>' +
    escape(item.customer) + '</h3><p>' + escape(item.site) + ' · ' + escape(item.scope) +
    '</p><div class="offer-details"><span>' + escape(item.tons) + text(" تن", " t") + ' · ' +
    escape(item.kind) + '</span><span>' + text("اولویت", "Priority") + ' ' + escape(item.priority) +
    '/5</span></div><button type="button" class="primary-button" data-claim="' + escape(item.id) +
    '">' + text("پذیرش مأموریت", "Accept mission") + '</button></article>'
  ).join("") + '</div>';
}

export const availableMissions = {
  id: "marketplace",
  visible: (c) => c.operator,
  title: (c) => c.text("مأموریت‌های قابل انتخاب", "Available missions"),
  async load(c, target) {
    const offers = await c.read("/api/marketplace");
    if (target.isConnected) c.onOffers(offers);
    return marketplaceContent(offers, c.text);
  },
};

export const dispatchQueue = {
  id: "dispatch",
  visible: (c) => c.can("schedule"),
  title: (c) => c.text("صف اعزام", "Dispatch queue"),
  link: (c) => action("schedule", c.text("زمان‌بندی", "Scheduling")),
  async load(c) {
    const jobs = await c.read("/api/schedule");
    if (!jobs.length) return message(c.text("مأموریتی در صف اعزام نیست.", "No missions waiting for dispatch."));
    return '<ul class="module-rows">' + jobs.slice(0, 5).map(job => row(
      "J-" + job.id + " · " + job.customer,
      job.site + " · " + c.text("اولویت", "Priority") + " " + job.priority + "/5"
    )).join("") + '</ul>';
  },
};
