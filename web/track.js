"use strict";

const [jobId, invite] = location.hash.slice(1).split(".");
const start = document.querySelector("#track-start");
const stop = document.querySelector("#track-stop");
const statusLine = document.querySelector("#track-status");
let phoneKey = null;
let watch = null;
let timer = null;
let sending = false;
let lastSent = 0;

function status(message) {
  statusLine.textContent = message;
}

async function request(action, key, fields = {}) {
  const response = await fetch(location.pathname.replace(/\/$/, "") + "-api", {
    method: "POST",
    credentials: "omit",
    headers: {"Content-Type": "application/json", Authorization: "Bearer " + key},
    body: JSON.stringify({job_id: Number(jobId), action, ...fields}),
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || "ارسال موقعیت ناموفق بود.");
    error.status = response.status;
    throw error;
  }
  return result;
}

function clearPhone() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  clearInterval(timer);
  watch = null;
  phoneKey = null;
  stop.hidden = true;
}

async function checkSession() {
  if (!phoneKey) return;
  try {
    await request("check", phoneKey);
  } catch (error) {
    if (phoneKey && error.status === 403) {
      clearPhone();
      status(error.message);
    }
  }
}

async function sendPosition(position) {
  if (!phoneKey || sending || Date.now() - lastSent < 2000) return;
  sending = true;
  lastSent = Date.now();
  try {
    const {latitude, longitude, accuracy} = position.coords;
    await request("position", phoneKey, {latitude, longitude, accuracy});
    if (phoneKey) status("آخرین موقعیت ارسال شد · " + new Date().toLocaleTimeString("fa-IR"));
  } catch (error) {
    if (phoneKey) {
      if (error.status === 403) clearPhone();
      status(error.message);
    }
  } finally {
    sending = false;
  }
}

start.addEventListener("click", () => {
  start.disabled = true;
  status("در انتظار اجازه و دریافت موقعیت گوشی…");
  navigator.geolocation.getCurrentPosition(async position => {
    try {
      const result = await request("connect", invite);
      phoneKey = result.phone_key;
      history.replaceState(null, "", location.pathname);
      stop.hidden = false;
      status("اشتراک موقعیت فعال است.");
      watch = navigator.geolocation.watchPosition(sendPosition, error => {
        if (error.code === 1) stop.click();
        else status("در انتظار دریافت موقعیت تازه از گوشی…");
      }, {enableHighAccuracy: true, timeout: 20000, maximumAge: 0});
      timer = setInterval(checkSession, 10000);
      await sendPosition(position);
    } catch (error) {
      status(error.message);
      if (error.status !== 403) start.disabled = false;
    }
  }, error => {
    status(error.code === 1 ? "دسترسی به موقعیت داده نشد. تنظیمات مرورگر را بررسی کنید." : "گوشی هنوز موقعیت را دریافت نکرده است. دوباره تلاش کنید.");
    start.disabled = false;
  }, {enableHighAccuracy: true, timeout: 20000, maximumAge: 0});
});

stop.addEventListener("click", async () => {
  const key = phoneKey;
  clearPhone();
  status("ارسال موقعیت از این گوشی متوقف شد. برای اتصال دوباره QR تازه بگیرید.");
  if (key) {
    try {
      await request("stop", key);
    } catch (_) {
      status("ارسال از این گوشی متوقف شد. وضعیت اتصال داشبورد با تأخیر به‌روز می‌شود.");
    }
  }
});

if (!/^\d+$/.test(jobId || "") || !/^[A-Za-z0-9_-]{32}$/.test(invite || "")) {
  status("لینک معتبر نیست. QR تازهٔ مأموریت را اسکن کنید.");
} else {
  document.querySelector("#track-mission").textContent = "مأموریت J-" + jobId;
  if (!window.isSecureContext || !navigator.geolocation) {
    status("این صفحه را با HTTPS در مرورگر گوشی باز کنید.");
  } else {
    start.disabled = false;
  }
}
