// =============================================================================
// ASIX STUDIO OFFICIAL — SPA Router & Bootstrap Aplikasi (Tahap 3)
// =============================================================================

import { fetchSiteSettings } from "./firebase.js";
import { applySiteTheme, initColorMode, toggleColorMode } from "./theme.js";
import { initAuthObserver, subscribeAuth, getAuthState, isSuperAdmin, triggerGoogleLogin, refreshAuthHeader } from "./auth.js";
import { trackSessionVisit } from "./analytics.js";
import { renderHomePage, cleanupHomeView } from "./home.js";
import { renderAcademyPage } from "./academy.js";
import { renderStorePage } from "./store.js";
import { syncCartBadge, syncFloatingCartBar, openCartDrawer } from "./cart.js";
import { renderContentPanel } from "./content.js";
import { renderAdminPage } from "./admin.js";
import { renderQrPage, renderFooterMiniQr } from "./qr.js";
import { showToast } from "./utils.js";

function parseRoute() {
  const raw = (window.location.hash || "#/").replace(/^#\/?/, "").trim();
  const parts = raw.split("/").filter(Boolean);
  return {
    route: parts[0] || "home",
    param: parts[1] ? decodeURIComponent(parts[1]) : ""
  };
}

function updateActiveNavIndicators(route) {
  document.querySelectorAll(".desktop-nav .nav-link, .bottom-nav .bottom-nav-item[data-route]").forEach((el) => {
    el.classList.toggle("active", el.dataset.route === route);
  });

  const moreBtn = document.getElementById("btnMobileMore");
  if (moreBtn) {
    moreBtn.classList.toggle("active", ["today", "tools", "faq", "qr", "admin"].includes(route));
  }
}

function closeMoreSheet() {
  const sheet = document.getElementById("mobileMoreSheet");
  const backdrop = document.getElementById("mobileMoreBackdrop");
  const btn = document.getElementById("btnMobileMore");
  if (sheet) sheet.hidden = true;
  if (backdrop) backdrop.hidden = true;
  if (btn) btn.setAttribute("aria-expanded", "false");
  syncFloatingCartBar();
}

function toggleMoreSheet() {
  const sheet = document.getElementById("mobileMoreSheet");
  const backdrop = document.getElementById("mobileMoreBackdrop");
  const btn = document.getElementById("btnMobileMore");
  if (!sheet || !backdrop) return;
  const willOpen = sheet.hidden;
  sheet.hidden = !willOpen;
  backdrop.hidden = !willOpen;
  if (btn) btn.setAttribute("aria-expanded", String(willOpen));
  syncFloatingCartBar();
}

async function handleRouteChange() {
  closeMoreSheet();
  cleanupHomeView();

  const { route, param } = parseRoute();
  const mainEl = document.getElementById("appMain");
  if (!mainEl) return;

  updateActiveNavIndicators(route);
  syncFloatingCartBar();
  window.scrollTo({ top: 0, behavior: "instant" });

  switch (route) {
    case "home":
      await renderHomePage(mainEl);
      break;
    case "academy":
      await renderAcademyPage(mainEl, param);
      break;
    case "store":
      await renderStorePage(mainEl, param);
      break;
    case "library":
    case "today":
    case "tools":
    case "faq":
      await renderContentPanel(mainEl, route, param);
      break;
    case "qr":
      await renderQrPage(mainEl);
      break;
    case "admin":
      await renderAdminPage(mainEl);
      break;
    default:
      window.location.hash = "#/";
      break;
  }
}

function bindGlobalChromeEvents() {
  // Dark / Light Mode Toggle
  document.getElementById("btnColorModeToggle")?.addEventListener("click", () => {
    const next = toggleColorMode();
    showToast(next === "light" ? "Mode Terang aktif ☀️" : "Mode Gelap aktif 🌙", "info", 1800);
  });

  // Mobile "Lainnya" Sheet
  document.getElementById("btnMobileMore")?.addEventListener("click", toggleMoreSheet);
  document.getElementById("btnCloseMoreSheet")?.addEventListener("click", closeMoreSheet);
  document.getElementById("mobileMoreBackdrop")?.addEventListener("click", closeMoreSheet);
  document.querySelectorAll("#mobileMoreSheet .sheet-link[data-route]").forEach((a) => {
    a.addEventListener("click", closeMoreSheet);
  });

  // Cart Header Button -> Buka Slide-Over Drawer Keranjang dari halaman mana pun
  document.getElementById("btnCartHeader")?.addEventListener("click", () => {
    openCartDrawer();
  });

  // Footer 🔒 Admin Button
  document.getElementById("btnFooterAdmin")?.addEventListener("click", async () => {
    if (isSuperAdmin()) {
      window.location.hash = "#/admin";
      return;
    }
    const member = await triggerGoogleLogin();
    if (member && member.role === "super_admin") {
      window.location.hash = "#/admin";
    } else if (member) {
      showToast("Akun ini terdaftar sebagai Member, bukan Super Admin.", "info");
    }
  });
}

async function bootstrapApp() {
  initColorMode();
  applySiteTheme();
  syncCartBadge();
  syncFloatingCartBar();
  renderFooterMiniQr();
  bindGlobalChromeEvents();

  const [settings] = await Promise.all([
    fetchSiteSettings(),
    initAuthObserver()
  ]);

  applySiteTheme(settings);
  refreshAuthHeader();
  trackSessionVisit(getAuthState().member);

  await handleRouteChange();
  syncFloatingCartBar();
  window.addEventListener("hashchange", handleRouteChange);

  // Re-render halaman aktif bila status login berubah
  subscribeAuth(() => {
    const { route } = parseRoute();
    if (["admin", "home", "academy", "library", "today", "tools"].includes(route)) {
      handleRouteChange();
    }
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

bootstrapApp();
