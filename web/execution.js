"use strict";

window.createMissionExecution = function ({view, api, notify, role, formatPlate, text}) {
  let selected = null;
  let root = null;
  let timer = null;
  let map = null;
  let markers = new Map();
  let routeId = null;
  let route = [];
  let routeRevision = "";
  let destination = null;
  let destinationKey = "";
  let routeGeneration = 0;
  let stages = [];
  let missions = [];
  let staleAfter = 45;
  let listSignature = "";
  let detailSignature = "";
  let loading = false;
  let mounted = 0;
  let focused = null;
  let viewMode = "active";

  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);

  function phaseLabel(phase) {
    return stages.find(item => item[0] === phase)?.[1] || "در انتظار پذیرش";
  }

  function date(value) {
    if (value == null) return "—";
    const time = typeof value === "number" ? new Date(value * 1000) : new Date(value.replace(" ", "T") + "Z");
    return Number.isFinite(time.getTime()) ? time.toLocaleString("fa-IR", {timeZone: "Asia/Tehran"}) : "—";
  }

  function duration(seconds) {
    if (seconds == null) return "—";
    const parts = [[Math.floor(seconds / 3600), "ساعت"], [Math.floor(seconds % 3600 / 60), "دقیقه"], [seconds % 60, "ثانیه"]];
    return parts.filter(([value], index) => value || index === 2).map(([value, unit]) => value.toLocaleString("fa-IR") + " " + unit).join(" و ");
  }

  function line(phase) {
    const index = stages.findIndex(stage => stage[0] === phase);
    return '<span class="mission-steps" aria-hidden="true">' + stages.map(([id, label], step) => {
      const current = index === step;
      return '<span class="mission-step ' + (current ? "current" : step < index ? "reached" : "") +
        '"><i></i><span>' + escape(label) + '</span></span>';
    }).join("") + '</span>';
  }

  function row(item) {
    return '<button type="button" class="mission-row" data-mission-id="' + item.id + '" aria-expanded="' + (selected === item.id) + '">' +
      '<span class="mission-row-info"><strong><bdi>J-' + item.id + '</bdi> · ' + escape(item.customer) + '</strong>' +
      '<span>' + escape(item.manager) + ' · ' + escape(formatPlate(item.plate)) + ' · ' + escape(item.site) + '</span>' +
      '<span class="screen-reader-only">' + escape(phaseLabel(item.phase)) + '</span></span>' +
      line(item.phase) + '</button>';
  }

  function paintList() {
    const list = missions.filter(item => (item.state === "completed") === (viewMode === "completed"));
    const container = root.querySelector("#mission-list");
    const signature = JSON.stringify([viewMode, selected, list.map(item => [item.id, item.phase, item.customer, item.site, item.manager, item.plate])]);
    if (signature === listSignature) return;
    const buttonId = container.contains(document.activeElement) ? document.activeElement.dataset.missionId : null;
    container.innerHTML = list.map(row).join("") ||
      '<p class="muted">' + (viewMode === "active" ? "مأموریت فعالی وجود ندارد." : "مأموریتی تکمیل نشده است.") + '</p>';
    if (buttonId) container.querySelector('[data-mission-id="' + buttonId + '"]')?.focus({preventScroll: true});
    listSignature = signature;
  }

  function pointIsFresh(item) {
    const now = Date.now() / 1000;
    return item.phone_until > now && now - item.received_at < staleAfter;
  }

  function paintMap() {
    const points = missions.filter(item => item.latitude != null && item.longitude != null);
    const chosen = points.find(item => item.id === selected);
    const subtitle = root.querySelector("#mission-map-status");
    subtitle.textContent = chosen ?
      (pointIsFresh(chosen) ? text("موقعیت نمایشی از گوشی", "Live phone location") :
        text("آخرین موقعیت دریافت‌شده از گوشی", "Last known phone location")) +
      " · J-" + chosen.id + " · " + date(chosen.received_at) + text(" · دقت حدود ", " · Accuracy about ") +
      Math.round(chosen.accuracy).toLocaleString(text("fa-IR", "en")) + text(" متر · ", " m · ") +
      chosen.latitude.toFixed(5) + ", " + chosen.longitude.toFixed(5) :
      points.length ? points.length.toLocaleString(text("fa-IR", "en")) + text(" مأموریت با موقعیت ثبت‌شده از گوشی", " missions with a recorded phone location") :
        text("در انتظار اولین موقعیت از گوشی", "Waiting for the first phone location");
    const mission = missions.find(item => item.id === selected);
    root.querySelector("#mission-route-status").textContent = mission
      ? route.length ? text("نقاط ثبت‌شدهٔ مسیر: ", "Recorded route points: ") + route.length
        : text("هنوز مسیری برای این مأموریت ثبت نشده است.", "No route has been recorded for this mission yet.")
      : text("برای دیدن مقصد و مسیر ثبت‌شده، مأموریت را انتخاب کنید.", "Select a mission to see its destination and recorded route.");
    if (!map) return;
    for (const [id, marker] of markers) {
      if (!points.some(item => item.id === id)) {
        marker.remove();
        markers.delete(id);
      }
    }
    for (const item of points) {
      const coords = [item.longitude, item.latitude];
      if (!markers.has(item.id)) {
        markers.set(item.id, mansurMap.marker(coords, "J-" + item.id, "#468f27",
          () => select(item.id, true).catch(error => notify(error.message, true))).addTo(map));
      }
      const marker = markers.get(item.id);
      marker.setLngLat(coords);
      marker.getElement().style.setProperty("--marker-color", pointIsFresh(item) ? "#23864b" : "#777b80");
    }
    const site = mission?.site_latitude != null ? [mission.site_longitude, mission.site_latitude] : null;
    const key = site ? JSON.stringify(site) : "";
    if (key !== destinationKey) {
      destination?.remove();
      destination = site ? mansurMap.marker(site, text("محل اجرا", "Work site"), "#d75528").addTo(map) : null;
      destinationKey = key;
    }
    const segments = new Map();
    for (const point of route) {
      if (!segments.has(point.segment)) segments.set(point.segment, []);
      segments.get(point.segment).push([point.longitude, point.latitude]);
    }
    const source = map.getSource("mission-path");
    const revision = routeId + ":" + (route.at(-1)?.id || 0);
    if (source && revision !== routeRevision) {
      source.setData({type: "FeatureCollection", features: [...segments.values()].map(coordinates => ({
        type: "Feature", properties: {}, geometry: coordinates.length > 1
          ? {type: "LineString", coordinates} : {type: "Point", coordinates: coordinates[0]},
      }))});
      routeRevision = revision;
    }
    const focusKey = mission ? mission.id + ":" + Boolean(site || chosen || route.length) : points.length ? "fleet" : null;
    if (focusKey === focused || focusKey == null) return;
    const coords = mission ? [...(site ? [site] : []), ...(chosen ? [[chosen.longitude, chosen.latitude]] : []),
      ...route.map(point => [point.longitude, point.latitude])] : points.map(item => [item.longitude, item.latitude]);
    if (coords.length) {
      const region = coords.reduce((box, point) => box.extend(point), new maplibregl.LngLatBounds(coords[0], coords[0]));
      map.fitBounds(region, {maxZoom: 15, padding: 40, duration: 0});
    }
    focused = focusKey;
  }

  async function loadRoute() {
    const id = selected;
    if (routeId !== id) {
      routeId = id;
      route = [];
      routeGeneration++;
    }
    if (!id) return;
    const version = mounted;
    const generation = routeGeneration;
    const after = route.at(-1)?.id || 0;
    const points = await api("/api/execution-route?job_id=" + id + "&after=" + after);
    if (version !== mounted || generation !== routeGeneration || id !== selected) return;
    const latest = route.at(-1)?.id || 0;
    route.push(...points.filter(point => point.id > latest));
  }

  function qrPanel(item) {
    if (item.job.state !== "in_progress" || !["admin", "operator"].includes(role)) return "";
    const {invite_token, invite_until, phone_connected} = item.tracking;
    let body;
    if (invite_token) {
      const url = new URL(location.pathname.replace(/\/$/, "") + "/track", location.origin);
      url.hash = item.job.id + "." + invite_token;
      body = '<div class="mission-qr"><canvas data-qr-url="' + escape(url.href) + '" aria-label="QR اشتراک موقعیت گوشی"></canvas>' +
        '<div><p>با گوشی QR را اسکن کنید و اجازهٔ ارسال موقعیت بدهید.</p><p>اعتبار لینک تا ' + date(invite_until) + '</p>' +
        '<a href="' + escape(url.href) + '" target="_blank" rel="noopener noreferrer">بازکردن لینک ارسال موقعیت</a></div></div>';
    } else {
      body = '<p>' + (phone_connected ? "نشست ارسال موقعیت گوشی برقرار است." : "برای اتصال گوشی، QR تازه بسازید.") + '</p>';
    }
    return '<section class="mission-subsection"><h3>ردیابی نمایشی با گوشی</h3>' + body +
      '<button type="button" class="small-action" data-renew-qr>' +
      (phone_connected ? "قطع نشست و صدور QR جدید" : "صدور QR جدید") + '</button></section>';
  }

  function drawQR(canvas) {
    if (!canvas || typeof qrcode !== "function") return;
    const qr = qrcode(0, "M");
    qr.addData(canvas.dataset.qrUrl);
    qr.make();
    const size = qr.getModuleCount();
    const pixel = Math.max(3, Math.floor(176 / (size + 8)));
    canvas.width = canvas.height = (size + 8) * pixel;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "black";
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (qr.isDark(y, x)) ctx.fillRect((x + 4) * pixel, (y + 4) * pixel, pixel, pixel);
      }
    }
  }

  function detailMarkup(item) {
    const {job, assignment, phase, timestamps, updates, completion, next_action} = item;
    const stampList = stages.map(([id, , label]) => '<li><span>' + escape(label) + '</span><bdi>' + date(timestamps[id]) + '</bdi></li>').join("");
    const notes = updates.filter(update => update.event === "progress" || update.note).map(update =>
      '<li><bdi>' + date(update.created_at) + '</bdi> · ' + escape(update.note) + '</li>').join("");
    const next = stages.find(stage => stage[0] === next_action);
    const nextButton = role === "operator" && next ? '<form class="mission-action-form" data-mission-action="' + next_action + '">' +
      (next_action === "finish" ? '<label>مبلغ نهایی (ریال)<input name="amount_irr" type="number" min="0" max="9007199254740991" value="0" required></label>' +
        '<label>خلاصهٔ پایان مأموریت<textarea name="note" maxlength="2000" rows="2"></textarea></label>' : "") +
      '<button class="primary-button" type="submit">' + escape(next[2]) + '</button></form>' : "";
    const progressForm = role === "operator" && job.state === "in_progress" ?
      '<form class="mission-action-form" data-mission-action="progress"><label>گزارش میدانی<textarea name="note" maxlength="2000" rows="2" required></textarea></label>' +
      '<button type="submit" class="small-action">ثبت گزارش</button></form>' : "";
    const gps = role === "admin" && job.state !== "completed" ?
      '<form class="mission-action-form mission-subsection" data-gps-source><label>آدرس منبع GPS<input name="url" type="url" maxlength="2048" placeholder="https://…" value="' +
      escape(job.gps_source_url) + '"></label><p class="muted">برای اتصال سرویس GPS دستگاه در آینده.</p><button type="submit" class="small-action">ذخیرهٔ آدرس</button></form>' : "";
    const summary = completion ?
      '<section class="mission-subsection"><h3>سند پایان مأموریت</h3><dl><dt>مدت عملیات</dt><dd>' +
      (completion.operation_seconds == null && completion.work_minutes ? Number(completion.work_minutes).toLocaleString("fa-IR") + " دقیقه (ثبت قبلی)" : duration(completion.operation_seconds)) +
      '</dd><dt>مدت کل مأموریت</dt><dd>' + duration(completion.mission_seconds) +
      '</dd><dt>مبلغ نهایی</dt><dd>' + Number(completion.amount_irr).toLocaleString("fa-IR") + ' ریال</dd></dl>' +
      (completion.work_summary ? '<p>' + escape(completion.work_summary) + '</p>' : "") + '</section>' : "";
    return '<header><h2><bdi>J-' + job.id + '</bdi> · ' + escape(job.customer) + '</h2><p><strong>' + escape(phaseLabel(phase)) + '</strong> · ' +
      escape(job.site) + ' · ' + escape(assignment?.manager) + ' · ' + escape(formatPlate(assignment?.plate)) + '</p>' +
      '<p>' + escape(job.scope) + '</p></header>' + nextButton + qrPanel(item) + gps +
      '<section class="mission-subsection"><h3>زمان مراحل مأموریت</h3><ul class="mission-time-list">' + stampList + '</ul></section>' +
      '<section class="mission-subsection"><h3>گزارش‌های میدانی</h3>' +
      (notes ? '<ul class="mission-notes">' + notes + '</ul>' : '<p class="muted">گزارشی ثبت نشده است.</p>') + progressForm +
      '</section>' + summary;
  }

  async function loadDetail({scroll = false, force = false} = {}) {
    const version = mounted;
    const id = selected;
    if (!id || !root) return;
    const item = await api("/api/execution?job_id=" + id);
    if (version !== mounted || id !== selected || !root) return;
    const target = root.querySelector("#mission-detail");
    const signature = JSON.stringify(item);
    const editing = target.contains(document.activeElement) &&
      ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName);
    if (!force && (signature === detailSignature || editing)) return;
    target.hidden = false;
    target.innerHTML = detailMarkup(item);
    drawQR(target.querySelector("canvas[data-qr-url]"));
    detailSignature = signature;
    if (scroll) target.scrollIntoView({behavior: "smooth", block: "start"});
  }

  async function refresh() {
    if (!root || loading) return;
    const version = mounted;
    loading = true;
    try {
      const data = await api("/api/execution-jobs");
      if (version !== mounted || !root) return;
      stages = data.stages;
      missions = data.missions;
      staleAfter = data.stale_after;
      if (selected && !missions.some(item => item.id === selected)) {
        selected = null;
        root.querySelector("#mission-detail").hidden = true;
      }
      paintList();
      await loadRoute();
      if (version !== mounted || !root) return;
      paintMap();
      await loadDetail();
    } finally {
      if (version === mounted) loading = false;
    }
  }

  async function select(id, scroll) {
    if (!root) return;
    selected = id;
    const item = missions.find(item => item.id === id);
    if (item) setMode(item.state === "completed" ? "completed" : "active");
    paintList();
    await loadRoute();
    if (!root || selected !== id) return;
    paintMap();
    await loadDetail({scroll, force: true});
  }

  function setMode(mode) {
    viewMode = mode;
    root.querySelectorAll("[data-list-mode]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.listMode === mode));
    });
    paintList();
  }

  async function post(path, data) {
    const container = root;
    const id = selected;
    await api(path, {method: "POST", body: JSON.stringify({job_id: id, ...data})});
    if (container !== root || id !== selected) return;
    notify("تغییر ثبت شد.");
    if (data.action === "finish") setMode("completed");
    await loadDetail({force: true});
    await refresh();
  }

  function unmount() {
    mounted++;
    clearInterval(timer);
    if (map) map.remove();
    markers.clear();
    routeId = destination = null;
    route = [];
    routeRevision = destinationKey = "";
    map = root = focused = null;
    loading = false;
  }

  async function mount() {
    unmount();
    viewMode = "active";
    listSignature = detailSignature = "";
    stages = [];
    missions = [];
    view.innerHTML = '<div id="mission-execution" class="mission-execution">' +
      '<section class="card"><h2>نقشهٔ مأموریت‌ها</h2><div id="mission-map" class="regional-map" aria-label="نقشهٔ موقعیت مأموریت‌ها"></div>' +
      '<p class="muted" id="mission-map-status" aria-live="polite"></p><p class="muted" id="mission-map-tiles" hidden>نقشهٔ محلی در دسترس نیست یا هنوز در حال بارگذاری است.</p><p class="muted" id="mission-route-status"></p></section>' +
      '<section class="card"><div class="mission-list-tabs"><button class="small-action" type="button" data-list-mode="active" aria-pressed="true">مأموریت‌های فعال</button>' +
      '<button class="small-action" type="button" data-list-mode="completed" aria-pressed="false">تکمیل‌شده‌ها</button></div><div id="mission-list"></div></section>' +
      '<section class="card" id="mission-detail" hidden></section></div>';
    root = view.querySelector("#mission-execution");
    map = mansurMap.create(root.querySelector("#mission-map"), root.querySelector("#mission-map-tiles"));
    map?.on("style.load", () => {
      map.addSource("mission-path", {type: "geojson", data: {type: "FeatureCollection", features: []}});
      map.addLayer({id: "mission-path-halo", type: "line", source: "mission-path", paint: {
        "line-color": "#fff", "line-width": 7,
      }, layout: {"line-cap": "round", "line-join": "round"}});
      map.addLayer({id: "mission-path-line", type: "line", source: "mission-path", paint: {
        "line-color": "#245ce6", "line-width": 4,
      }, layout: {"line-cap": "round", "line-join": "round"}});
      map.addLayer({id: "mission-path-point", type: "circle", source: "mission-path", paint: {
        "circle-color": "#245ce6", "circle-radius": 5, "circle-stroke-color": "#fff", "circle-stroke-width": 2,
      }});
      paintMap();
    });
    root.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.dataset.listMode) setMode(button.dataset.listMode);
      if (button.dataset.missionId) select(Number(button.dataset.missionId), true).catch(error => notify(error.message, true));
      if (button.hasAttribute("data-renew-qr")) {
        button.disabled = true;
        post("/api/execution-tracking", {action: "invite"}).catch(error => notify(error.message, true))
          .finally(() => { button.disabled = false; });
      }
    });
    root.addEventListener("submit", event => {
      const form = event.target;
      event.preventDefault();
      event.stopPropagation();
      const fields = Object.fromEntries(new FormData(form));
      const button = form.querySelector('[type="submit"]');
      if (button.disabled) return;
      button.disabled = true;
      const task = form.hasAttribute("data-gps-source") ?
        post("/api/execution-tracking", {action: "source", url: fields.url}) :
        post("/api/execution", {action: form.dataset.missionAction, note: fields.note || "",
                               amount_irr: fields.amount_irr == null ? null : Number(fields.amount_irr)});
      task.catch(error => notify(error.message, true)).finally(() => { button.disabled = false; });
    });
    const version = mounted;
    await refresh();
    if (version === mounted) {
      const item = missions.find(item => item.id === selected);
      if (item?.state === "completed") setMode("completed");
      timer = setInterval(() => {
        if (!document.hidden) refresh().catch(error => notify(error.message, true));
      }, 5000);
    }
  }

  return {mount, unmount, languageChanged: () => { if (root) paintMap(); }, prepare: id => { selected = id; }};
};
