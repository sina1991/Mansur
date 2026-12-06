import {action, escape, message} from "./components.js";
import {activeMissions, availableMissions, dispatchQueue, recentMissions} from "./missions.js";
import {fleet, operators} from "./fleet.js";
import {customers, operations} from "./operations.js";
import {locations} from "./location.js";

const workspace = {
  id: "workspace",
  title: (c) => c.text("ماژول‌های کاری", "Workspace modules"),
  load(c) {
    const links = Object.entries(c.titles).filter(([page]) => page !== "overview" && c.can(page))
      .map(([page, label]) => action(page, c.translate(page === "units" && !c.hasGrant("units") ? "My unit" : label)));
    return links.length ? '<div class="module-links">' + links.join("") + '</div>' :
      message(c.text("برای این حساب بخش دیگری فعال نیست.", "No other sections are enabled for this account."));
  },
};

const modules = new Map(
  [operations, dispatchQueue, activeMissions, fleet, locations, operators, customers, recentMissions, availableMissions, workspace]
    .map(module => [module.id, module])
);
const designs = {
  industrial: ["dispatch", "missions", "operations", "marketplace", "fleet", "map", "operators", "customers", "history", "workspace"],
  enterprise: ["operations", "fleet", "missions", "map", "operators", "customers", "dispatch", "marketplace", "history", "workspace"],
};

export function createOverview(view, context) {
  let dispose = () => {};
  let refresh = () => {};
  return {
    mount(design) {
      dispose();
      const layout = designs[design] || designs.industrial;
      const grid = document.createElement("div");
      grid.className = "module-grid";
      grid.dataset.design = design;
      const requests = new Map();
      const panels = new Map();
      const cleanups = new Map();
      const generations = new Map();
      const ctx = {
        ...context,
        read(path) {
          if (!requests.has(path)) {
            requests.set(path, context.api(path).catch(error => {
              requests.delete(path);
              throw error;
            }));
          }
          return requests.get(path);
        },
      };

      async function load(module, body, offers) {
        cleanups.get(module.id)?.();
        cleanups.delete(module.id);
        const generation = (generations.get(module.id) || 0) + 1;
        generations.set(module.id, generation);
        body.innerHTML = message(ctx.text("در حال بارگذاری…", "Loading…"));
        body.setAttribute("aria-busy", "true");
        const localeContext = offers === undefined ? ctx : {...ctx, read: () => Promise.resolve(offers)};
        try {
          const result = await module.load(localeContext, body);
          if (!body.isConnected || generations.get(module.id) !== generation) {
            if (typeof result === "function") result();
            return;
          }
          if (typeof result === "string") body.innerHTML = result;
          if (typeof result === "function") cleanups.set(module.id, result);
        } catch (error) {
          if (!body.isConnected || generations.get(module.id) !== generation) return;
          body.innerHTML = message(ctx.text("بارگذاری این ماژول انجام نشد.", "This module could not be loaded.")) +
            '<button type="button" class="small-action" data-module-retry="' + module.id + '">' +
            escape(ctx.text("تلاش دوباره", "Retry")) + '</button>';
        } finally {
          if (generations.get(module.id) === generation) body.removeAttribute("aria-busy");
        }
      }

      for (const id of layout) {
        const module = modules.get(id);
        if (module.visible && !module.visible(ctx)) continue;
        const panel = document.createElement("section");
        panel.className = "card dashboard-module";
        panel.dataset.module = id;
        panel.setAttribute("aria-labelledby", "module-" + id);
        panel.innerHTML = '<div class="module-heading"><h2 id="module-' + id + '">' + escape(module.title(ctx)) +
          '</h2>' + (module.link?.(ctx) || "") + '</div><div class="module-content"></div>';
        grid.append(panel);
        panels.set(id, panel.querySelector(".module-content"));
      }

      view.replaceChildren(grid);
      for (const [id, body] of panels) load(modules.get(id), body);
      grid.addEventListener("click", event => {
        const id = event.target.closest("[data-module-retry]")?.dataset.moduleRetry;
        if (panels.has(id)) load(modules.get(id), panels.get(id));
      });
      refresh = offers => {
        if (panels.has("marketplace")) load(availableMissions, panels.get("marketplace"), offers);
      };
      dispose = () => {
        grid.remove();
        cleanups.forEach(cleanup => cleanup());
        cleanups.clear();
        refresh = () => {};
      };
    },
    unmount: () => dispose(),
    refreshOffers: offers => refresh(offers),
  };
}
