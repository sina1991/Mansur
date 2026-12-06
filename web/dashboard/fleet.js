import {action, message, metric, row} from "./components.js";

export const fleet = {
  id: "fleet",
  visible: (c) => c.can("units"),
  title: (c) => c.text("ناوگان جرثقیل", "Crane fleet"),
  link: (c) => action("units", c.text("مدیریت یونیت‌ها", "Manage units")),
  async load(c) {
    const units = c.hasGrant("units") ? await c.read("/api/units") : [(await c.read("/api/profile")).unit];
    const active = units.filter(unit => unit.status === "active").length;
    return '<div class="module-metrics">' +
      metric(c.text("ثبت‌شده", "Registered"), units.length) +
      metric(c.text("فعال", "Active"), active) +
      metric(c.text("غیرفعال", "Inactive"), units.length - active) + '</div>';
  },
};

export const operators = {
  id: "operators",
  visible: (c) => c.can("users") || c.operator || c.can("execution"),
  title: (c) => c.text("اپراتورها", "Operators"),
  link: (c) => c.can("users")
    ? action("users", c.text("مدیریت حساب‌ها", "Manage accounts"))
    : c.operator
      ? action("profile", c.text("پروفایل من", "My profile"))
      : action("execution", c.text("صفحه اجرا", "Execution")),
  async load(c) {
    if (c.can("users")) {
      const accounts = (await c.read("/api/users")).filter(user => user.role === "operator");
      return '<div class="module-metrics">' +
        metric(c.text("حساب اپراتور", "Operator accounts"), accounts.length) +
        metric(c.text("دارای یونیت", "With assigned unit"), accounts.filter(user => user.profile_unit_id != null).length) +
        '</div>';
    }
    if (c.operator) {
      const {unit} = await c.read("/api/profile");
      return '<ul class="module-rows">' +
        row(unit.manager, "U-" + unit.id + " · " + c.formatPlate(unit.plate)) + '</ul>';
    }
    const {missions} = await c.read("/api/execution-jobs");
    const names = [...new Set(missions.filter(mission => mission.state !== "completed")
      .map(mission => mission.manager).filter(Boolean))];
    return names.length
      ? '<ul class="module-rows">' + names.slice(0, 5).map(name =>
        row(name, c.text("در مأموریت فعال", "On an active mission"))).join("") + '</ul>'
      : message(c.text("اپراتوری در مأموریت فعال ثبت نشده است.", "No operators recorded on active missions."));
  },
};
