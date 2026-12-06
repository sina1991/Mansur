import {createOverview} from "./dashboard/overview.js";
import {escape as esc} from "./dashboard/components.js";
import {formatPlate} from "./dashboard/forms.js";
import {fa} from "./dashboard/translations.js";
import {createUnitsPage} from "./dashboard/units-page.js";
import {createJobsPage} from "./dashboard/jobs-page.js";
import {createSchedulePage} from "./dashboard/schedule-page.js";
import {createFinancePage} from "./dashboard/finance-page.js";
import {createReportsPage} from "./dashboard/reports-page.js";
import {createUsersPage} from "./dashboard/users-page.js";
import {createChatPage} from "./dashboard/chat-page.js";
import {createSafetyPage} from "./dashboard/safety-page.js";
import {createProfilePage} from "./dashboard/profile-page.js";
import {createMarketplacePage} from "./dashboard/marketplace-page.js";

(function () {
  var prefix = location.pathname.replace(/\/$/, "");
  var csrf = document.querySelector('meta[name="csrf-token"]').content;
  var view = document.querySelector("#view");
  var toast = document.querySelector("#toast");
  var titles = {overview:"Overview",chat:"Chat simulation",units:"Units",jobs:"Jobs",schedule:"Scheduling",safety:"Safety & documents",marketplace:"Open missions",profile:"My profile",execution:"Execution",finance:"Finance",reports:"Reports"};
  var currentPage = "overview";
  var marketplaceSignature = "";
  var role = document.body.dataset.role || "operator";
  var grants = JSON.parse(document.body.dataset.access || "[]");
  var operator = role === "operator";
  titles.users = "Users";
  var lang = localStorage.getItem("mansur-language") === "en" ? "en" : "fa";
  function translateText(value) {
    if (lang !== "fa") return english[value] || value;
    if (fa[value]) return fa[value];
    var match = value.match(/^(\d+) profiles require manager review before they can be assigned$/);
    if (match) return "پروفایل " + match[1] + " موردنیاز بررسی مدیر پیش از تخصیص";
    match = value.match(/^(\d+) profiles$/);
    if (match) return match[1] + " پروفایل";
    return value;
  }
  var english = Object.create(null);
  Object.entries(fa).forEach(function ([key, value]) { english[value] = key; });
  function localize(root) {
    root.querySelectorAll("[data-i18n]").forEach(function (node) {
      var label = translateText(node.dataset.i18n);
      if (node.textContent !== label) node.textContent = label;
    });
    root.querySelectorAll("optgroup").forEach(function (node) { node.label = translateText(node.label); });
    root.querySelectorAll("[placeholder]").forEach(function (node) {
      node.dataset.enPlaceholder = node.dataset.enPlaceholder || node.placeholder;
      node.placeholder = translateText(node.dataset.enPlaceholder);
    });
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      if (!node.parentElement || node.parentElement.closest(".regional-map,[data-i18n]")) continue;
      var value = node.nodeValue.trim();
      var label = lang === "fa" ? translateText(value) : (english[value] || value);
      if (value && label !== value) node.nodeValue = node.nodeValue.replace(value, label);
    }
    root.querySelectorAll("table").forEach(function (table) {
      var labels = Array.from(table.querySelectorAll("thead th"), function (cell) { return cell.textContent; });
      table.querySelectorAll("tbody tr").forEach(function (row) {
        Array.from(row.cells).forEach(function (cell, index) {
          if (cell.colSpan === 1 && labels[index]) cell.dataset.label = labels[index];
        });
      });
    });
  }
  function applyLanguage() {
    document.documentElement.lang = lang;
    document.querySelector("#language-toggle").textContent = lang === "fa" ? "English" : "فارسی";
    document.querySelectorAll("[data-i18n]").forEach(function (node) { node.textContent = lang === "fa" ? translateText(node.dataset.i18n) : node.dataset.i18n; });
    document.querySelectorAll(".nav-item").forEach(function (node) {
      var textNode = Array.from(node.childNodes).find(function (child) { return child.nodeType === Node.TEXT_NODE && child.nodeValue.trim(); });
      if (!textNode) return;
      node.dataset.enText = node.dataset.enText || textNode.nodeValue.trim();
      textNode.nodeValue = " " + translateText(node.dataset.enText);
    });
    document.querySelector("#page-title").textContent = translateText(titles[currentPage]);
    if (currentPage !== "overview") localize(view);
  }
  new MutationObserver(function () {
    if (currentPage !== "overview") localize(view);
  }).observe(view, {childList:true,subtree:true,characterData:true});

  function api(path, options) {
    options = options || {};
    options.headers = Object.assign({}, options.headers || {});
    if (options.body) {
      options.headers["Content-Type"] = "application/json";
      options.headers["X-CSRF-Token"] = csrf;
    }
    return fetch(prefix + path, options).then(function (response) {
      return response.json().then(function (data) {
        if (!response.ok) throw new Error(data.error || "Request failed");
        return data;
      });
    });
  }
  function notify(message, error) {
    toast.textContent = translateText(message);
    toast.classList.toggle("error", !!error);
    toast.hidden = false;
    setTimeout(function () { toast.hidden = true; }, 4500);
  }
  var executionView = window.createMissionExecution({view, api, notify, role, formatPlate, text: (fa, en) => lang === "fa" ? fa : en});
  function canAccess(page) {
    if (page === "overview") return true;
    if (page === "users") return role === "admin";
    if (page === "chat") return grants.includes("chat") && grants.includes("jobs") && grants.includes("issue");
    if (operator && ["marketplace", "profile", "units", "execution", "finance", "reports"].includes(page)) return true;
    return grants.includes(page);
  }
  function rememberOffers(offers) {
    marketplaceSignature = offers.map(function (item) { return item.id; }).join(",");
  }
  var context = {
    view, notify, role, prefix, translateText, rememberOffers,
    api, can: canAccess, operator, titles, formatPlate, translate: translateText,
    hasGrant: (permission) => grants.includes(permission),
    text: (fa, en) => lang === "fa" ? fa : en,
    onOffers: rememberOffers,
    navigate(page, missionId) {
      if (missionId != null) executionView.prepare(Number(missionId));
      render(page);
    },
  };
  var overview = createOverview(view, context);
  var pageFactories = {
    units: createUnitsPage, jobs: createJobsPage, schedule: createSchedulePage,
    finance: createFinancePage, reports: createReportsPage, users: createUsersPage,
    chat: createChatPage, safety: createSafetyPage, profile: createProfilePage,
    marketplace: createMarketplacePage,
  };
  var pages = Object.fromEntries(Object.entries(pageFactories).map(([page, create]) =>
    [page, create({...context, isActive: () => currentPage === page})]));
  pages.execution = executionView;
  pages.overview = {mount: renderOverview, unmount: overview.unmount, click: pages.marketplace.click};
  function render(page) {
    pages[currentPage].unmount?.();
    if (!Object.hasOwn(pages, page) || !canAccess(page)) page = "overview";
    document.querySelectorAll(".nav-item").forEach(function (item) {
      var key = item.dataset.page;
      item.hidden = (["marketplace", "profile"].includes(key) && !operator) || (key === "users" && role !== "admin");
      item.disabled = !canAccess(key);
    });
    currentPage = page;
    document.querySelectorAll(".nav-item").forEach(function (item) { item.classList.toggle("active", item.dataset.page === page); });
    document.querySelector("#page-title").textContent = translateText(page === "units" && !grants.includes("units") ? "My unit" : titles[page]);
    view.innerHTML = '<div class="loading">' + (lang === "fa" ? "در حال بارگذاری…" : 'Loading ' + titles[page].toLowerCase() + '…') + '</div>';
    Promise.resolve().then(() => {
      if (currentPage === page) return pages[page].mount();
    }).catch(function (error) {
      if (currentPage === page) view.innerHTML = '<div class="empty-state"><strong>Could not load this section</strong><p>' + esc(error.message) + "</p></div>";
    });
  }
  function renderOverview() {
    overview.mount(document.documentElement.dataset.theme === "enterprise" ? "enterprise" : "industrial");
  }
  async function dispatch(handler, input) {
    try {
      await handler?.(input);
    } catch (error) {
      notify(error.message, true);
    }
  }
  view.addEventListener("submit", function (event) {
    event.preventDefault();
    dispatch(pages[currentPage].submit, event.target);
  });
  view.addEventListener("change", function (event) {
    dispatch(pages[currentPage].change, event);
  });
  view.addEventListener("click", function (event) {
    var button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.go) {
      return context.navigate(button.dataset.go, button.dataset.openMission);
    }
    dispatch(pages[currentPage].click, button);
  });
  document.querySelector("#navigation").addEventListener("click", function (event) {
    var button=event.target.closest("[data-page]"); if (button && !button.disabled) render(button.dataset.page);
  });
  document.querySelector("#language-toggle").addEventListener("click", function () {
    lang = lang === "en" ? "fa" : "en";
    localStorage.setItem("mansur-language", lang);
    applyLanguage();
    executionView.languageChanged();
    if (currentPage === "overview") renderOverview();
  });
  var themeControl = document.querySelector("#theme-select");
  function setTheme(theme) {
    if (theme === "light") theme = "enterprise";
    if (!["industrial", "enterprise", "contrast"].includes(theme)) theme = "industrial";
    document.documentElement.dataset.theme = theme;
    themeControl.value = theme;
  }
  themeControl.addEventListener("change", function () {
    setTheme(themeControl.value);
    localStorage.setItem("mansur-theme", themeControl.value);
    if (currentPage === "overview") renderOverview();
  });
  setTheme(localStorage.getItem("mansur-theme"));
  applyLanguage();
  render("overview");
  if (role === "operator") setInterval(function () {
    if (!["overview","marketplace"].includes(currentPage)) return;
    api("/api/marketplace").then(function (offers) {
      var signature=offers.map(function (item) { return item.id; }).join(",");
      if (signature === marketplaceSignature) return;
      if (currentPage === "overview") return overview.refreshOffers(offers);
      if (currentPage === "marketplace") return pages.marketplace.refresh(offers);
    }).catch(function () {});
  }, 10000);
})();
