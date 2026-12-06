import {action, message, row} from "./components.js";

function position(mission) {
  if (mission.latitude != null && mission.longitude != null) return [mission.longitude, mission.latitude];
  if (mission.site_latitude != null && mission.site_longitude != null) return [mission.site_longitude, mission.site_latitude];
  return null;
}

export const locations = {
  id: "map",
  visible: (c) => c.can("execution"),
  title: (c) => c.text("موقعیت مأموریت‌ها", "Mission locations"),
  link: (c) => action("execution", c.text("نقشه و مسیر کامل", "Full map and routes")),
  async load(c, target) {
    const {missions} = await c.read("/api/execution-jobs");
    const points = missions.filter(mission => mission.state !== "completed" && position(mission));
    if (!points.length) return message(c.text(
      "برای مأموریت‌های فعال موقعیتی ثبت نشده است.",
      "No locations are recorded for active missions."
    ));
    if (!target.isConnected) return;
    const node = document.createElement("div");
    node.className = "regional-map module-map";
    const warning = document.createElement("p");
    warning.className = "muted module-message";
    warning.setAttribute("role", "status");
    warning.textContent = c.text("نقشهٔ محلی در دسترس نیست یا در حال بارگذاری است.", "The local map is unavailable or loading.");
    const list = document.createElement("ul");
    list.className = "module-rows module-map-list";
    list.innerHTML = points.map(mission => {
      const label = mission.latitude != null
        ? c.text("آخرین موقعیت گوشی", "Last phone location")
        : c.text("محل ثبت‌شدهٔ کار", "Recorded work site");
      return row("J-" + mission.id + " · " + mission.customer, label + " · " + mission.site,
        action("execution", c.text("جزئیات", "Details"), mission.id));
    }).join("");
    target.replaceChildren(node, warning, list);
    const map = window.mansurMap.create(node, warning);
    if (!map) {
      node.hidden = true;
      return;
    }
    try {
      const bounds = new window.maplibregl.LngLatBounds();
      for (const mission of points) {
        const coords = position(mission);
        bounds.extend(coords);
        const hasPhone = mission.latitude != null && mission.longitude != null;
        window.mansurMap.marker(coords, "J-" + mission.id + " · " + mission.customer,
          hasPhone ? "#267153" : "#a34e17", () => c.navigate("execution", mission.id)).addTo(map);
      }
      map.fitBounds(bounds, {maxZoom: 14, padding: 32, duration: 0});
      return () => map.remove();
    } catch (error) {
      map.remove();
      node.hidden = true;
      warning.hidden = false;
    }
  },
};
