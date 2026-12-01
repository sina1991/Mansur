"use strict";

window.mansurMap = (() => {
  const center = [59.6168, 36.2972];
  const bounds = [[55.0, 32.0], [62.0, 38.5]];
  const assets = new URL(location.pathname.replace(/\/$/, "") + "/map-assets/", location.origin).href;
  let initialized = false;
  const text = (fa, en) => document.documentElement.lang === "en" ? en : fa;

  function create(container, warning) {
    const {maplibregl, pmtiles, basemaps} = window;
    warning.hidden = false;
    if (!maplibregl || !pmtiles || !basemaps) return null;
    try {
      if (!initialized) {
        maplibregl.setWorkerUrl(assets + "maplibre-gl-csp-worker.js");
        const protocol = new pmtiles.Protocol();
        maplibregl.addProtocol("pmtiles", protocol.tile);
        if (maplibregl.getRTLTextPluginStatus() === "unavailable") {
          maplibregl.setRTLTextPlugin(assets + "rtl.js", true).catch(console.warn);
        }
        initialized = true;
      }
      const source = "protomaps";
      const local = document.documentElement.lang === "fa";
      const map = new maplibregl.Map({
        container, center, zoom: 11, renderWorldCopies: false, maxZoom: 19,
        dragRotate: false, touchPitch: false, attributionControl: false,
        locale: {
          "FullscreenControl.Enter": text("تمام‌صفحه", "Fullscreen"),
          "FullscreenControl.Exit": text("خروج از تمام‌صفحه", "Exit fullscreen"),
          "NavigationControl.ZoomIn": text("بزرگ‌نمایی", "Zoom in"),
          "NavigationControl.ZoomOut": text("کوچک‌نمایی", "Zoom out"),
        },
        style: {
          version: 8,
          glyphs: assets + "fonts/{fontstack}/{range}.pbf",
          sprite: assets + "sprites/v4/light",
          sources: {[source]: {type: "vector", url: "pmtiles://" + assets + "khorasan-razavi.pmtiles",
            attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · <a href="https://protomaps.com">Protomaps</a>'}},
          layers: basemaps.layers(source, basemaps.namedFlavor("light"), {lang: local ? "fa" : "en"}),
        },
      });
      map.addControl(new maplibregl.NavigationControl({showCompass: false}));
      map.addControl(new maplibregl.FullscreenControl());
      map.addControl(new maplibregl.AttributionControl());
      map.addControl({
        onAdd() {
          const group = document.createElement("div");
          group.className = "maplibregl-ctrl maplibregl-ctrl-group regional-map-controls";
          for (const [label, action] of [
            [text("مشهد", "Mashhad"), () => map.jumpTo({center, zoom: 11})],
            [text("خراسان رضوی", "Razavi Khorasan"), () => map.fitBounds(bounds, {padding: 20, duration: 0})],
          ]) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            button.onclick = action;
            group.append(button);
          }
          return group;
        },
        onRemove() {},
      }, "top-left");
      let problem = false;
      map.on("error", () => { problem = true; warning.hidden = false; });
      map.once("idle", () => { warning.hidden = !problem; });
      return map;
    } catch (error) {
      console.warn(error);
      return null;
    }
  }

  function marker(position, title, color, click) {
    const node = document.createElement(click ? "button" : "div");
    if (click) { node.type = "button"; node.addEventListener("click", click); }
    node.className = "regional-map-marker";
    node.style.setProperty("--marker-color", color);
    node.title = title;
    node.setAttribute("aria-label", title);
    return new maplibregl.Marker({element: node}).setLngLat(position);
  }

  function pick(form) {
    const dialog = document.createElement("dialog");
    dialog.className = "map-picker";
    dialog.innerHTML = '<h2></h2><div class="regional-map"></div><p class="muted" role="status"></p>' +
      '<div class="map-picker-fields"><label>Latitude<input type="number" min="-90" max="90" step="any"></label>' +
      '<label>Longitude<input type="number" min="-180" max="180" step="any"></label></div>' +
      '<div class="map-picker-actions"><button type="button" class="primary-button"></button>' +
      '<button type="button" class="small-action"></button></div>';
    dialog.querySelector("h2").textContent = text("انتخاب محل اجرا", "Select work site");
    const warning = dialog.querySelector("p");
    warning.textContent = text("نقشهٔ محلی در دسترس نیست یا هنوز در حال بارگذاری است. می‌توانید مختصات را وارد کنید.",
      "The local map is unavailable or loading. You can enter coordinates.");
    const [lat, lon] = dialog.querySelectorAll("input");
    lat.previousSibling.textContent = text("عرض جغرافیایی", "Latitude");
    lon.previousSibling.textContent = text("طول جغرافیایی", "Longitude");
    lat.value = form.elements.site_latitude.value;
    lon.value = form.elements.site_longitude.value;
    const [save, cancel] = dialog.querySelectorAll(".map-picker-actions button");
    save.textContent = text("تأیید نقطه", "Confirm location");
    cancel.textContent = text("انصراف", "Cancel");
    document.body.append(dialog);
    dialog.showModal();
    const map = create(dialog.querySelector(".regional-map"), warning);
    let pin;
    const coordinates = () => lat.value && lon.value && lat.checkValidity() && lon.checkValidity()
      ? [lon.valueAsNumber, lat.valueAsNumber] : null;
    const paint = () => {
      const point = coordinates();
      pin?.remove();
      if (map && point) pin = marker(point, text("محل اجرا", "Work site"), "#d75528").addTo(map);
    };
    map?.on("click", event => {
      lat.value = event.lngLat.lat.toFixed(6);
      lon.value = event.lngLat.wrap().lng.toFixed(6);
      paint();
    });
    if (map && coordinates()) map.jumpTo({center: coordinates(), zoom: 15});
    paint();
    lat.oninput = lon.oninput = paint;
    save.onclick = () => {
      if (!coordinates()) {
        (lat.value && lat.checkValidity() ? lon : lat).focus();
        return;
      }
      form.elements.site_latitude.value = lat.value;
      form.elements.site_longitude.value = lon.value;
      showCoordinates(form);
      dialog.close();
    };
    cancel.onclick = () => dialog.close();
    dialog.addEventListener("close", () => { map?.remove(); dialog.remove(); }, {once: true});
  }

  function showCoordinates(form) {
    const {site_latitude: lat, site_longitude: lon} = form.elements;
    const present = lat.value !== "" && lon.value !== "";
    form.querySelector("[data-site-coordinates]").textContent = present ? lat.value + ", " + lon.value : "";
    form.querySelector("[data-clear-location]").hidden = !present;
  }

  return {create, marker, pick, showCoordinates};
})();
