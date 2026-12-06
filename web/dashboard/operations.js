import {action, message, metric, number, row} from "./components.js";

export const operations = {
  id: "operations",
  title: (c) => c.text("وضعیت عملیاتی", "Operational status"),
  async load(c) {
    const {active_jobs: active, recent_jobs: recent} = await c.read("/api/overview");
    const returning = active.filter(job => job.phase === "return").length;
    return '<div class="module-metrics">' +
      metric(c.text("مأموریت فعال", "Active missions"), active.length) +
      metric(c.text("در مسیر گاراژ", "Returning to garage"), returning) +
      metric(c.text("تکمیل‌شده اخیر", "Recently completed"), recent.length) + '</div>';
  },
};

export const customers = {
  id: "customers",
  visible: (c) => c.can("jobs") || c.operator,
  title: (c) => c.text("مشتریان مأموریت‌ها", "Mission customers"),
  link: (c) => c.can("jobs")
    ? action("jobs", c.text("مدیریت مأموریت‌ها", "Manage jobs"))
    : action("profile", c.text("سوابق من", "My history")),
  async load(c) {
    const jobs = c.can("jobs") ? await c.read("/api/jobs") : (await c.read("/api/profile")).jobs;
    const counts = new Map();
    for (const job of jobs) {
      if (job.customer) counts.set(job.customer, (counts.get(job.customer) || 0) + 1);
    }
    const ranked = [...counts].sort((a, b) => b[1] - a[1]);
    return ranked.length
      ? '<div class="module-metrics">' + metric(c.text("نام مشتری ثبت‌شده", "Recorded customer names"), ranked.length) +
        '</div><ul class="module-rows">' + ranked.slice(0, 5).map(([name, count]) =>
          row(name, number(count) + " " + c.text("مأموریت", count === 1 ? "mission" : "missions"))).join("") + '</ul>'
      : message(c.text("هنوز مشتری در مأموریت‌ها ثبت نشده است.", "No customers recorded in missions yet."));
  },
};
