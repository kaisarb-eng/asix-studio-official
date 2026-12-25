// =============================================================================
// ASIX STUDIO OFFICIAL — SPA Router & Bootstrap Aplikasi (Tahap 1)
// =============================================================================

import { fetchSiteSettings } from "./firebase.js";
import { applySiteTheme } from "./theme.js";
import { initAuthObserver, subscribeAuth, isSuperAdmin, triggerGoogleLogin } from "./auth.js";
import { renderHomePage, cleanupHomeView } from "./home.js";
import { renderAcademyPage } from "./academy.js";
import { renderStorePage } from "./store.js";
import { renderContentPanel } from "./content.js";
import { renderAdminPage } from "./admin.js";
import { showToast } from "./utils.js";

function parseRoute() {
  const raw = (window.location.hash || "#/").replace(/^#\/?/, "").trim();
  const [segment] = raw.split("/");
  return segment || "home";
}

function updateActiveNavIndicators(route) {
  document.querySelectorAll(".desktop-nav .nav-link, .bottom-nav .bottom-nav-item[data-route]").forEach((el) => {
    el.classList.toggle("active", el.dataset.route === route);
  });

  const moreBtn = document.getElementById("btnMobileMore");
  if (moreBtn) {
    moreBtn.classList.toggle("active", ["today", "tools", "faq", "admin"].includes(route));
  }
}

function closeMoreSheet() {
  const sheet = document.getElementById("mobileMoreSheet");
  const backdrop = document.getElementById("mobileMoreBackdrop");
  const btn = document.getElementById("btnMobileMore");
  if (sheet) sheet.hidden = true;
  if (backdrop) backdrop.hidden = true;
  if (btn) btn.setAttribute("aria-expanded", "false");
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
}

async function handleRouteChange() {
  closeMoreSheet();
  cleanupHomeView();

  const route = parseRoute();
  const mainEl = document.getElementById("appMain");
  if (!mainEl) return;

  updateActiveNavIndicators(route);
  window.scrollTo({ top: 0, behavior: "instant" });

  switch (route) {
    case "home":
      await renderHomePage(mainEl);
      break;
    case "academy":
      await renderAcademyPage(mainEl);
      break;
    case "store":
      await renderStorePage(mainEl);
      break;
    case "library":
    case "today":
    case "tools":
    case "faq":
      await renderContentPanel(mainEl, route);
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
  // Mobile "Lainnya" Sheet
  document.getElementById("btnMobileMore")?.addEventListener("click", toggleMoreSheet);
  document.getElementById("btnCloseMoreSheet")?.addEventListener("click", closeMoreSheet);
  document.getElementById("mobileMoreBackdrop")?.addEventListener("click", closeMoreSheet);
  document.querySelectorAll("#mobileMoreSheet .sheet-link[data-route]").forEach((a) => {
    a.addEventListener("click", closeMoreSheet);
  });

  // Cart Header Button
  document.getElementById("btnCartHeader")?.addEventListener("click", () => {
    window.location.hash = "#/store";
    showToast("Keranjang belanja Asix Store akan aktif penuh pada Tahap 4.", "info");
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
  // 1. Terapkan tema default instan agar bebas FOUC, lalu sinkronkan dengan Firestore
  applySiteTheme();
  bindGlobalChromeEvents();

  const [settings] = await Promise.all([
    fetchSiteSettings(),
    initAuthObserver()
  ]);

  applySiteTheme(settings);

  // Render halaman sesuai hash URL
  await handleRouteChange();
  window.addEventListener("hashchange", handleRouteChange);

  // Re-render halaman aktif bila status login berubah (misal tombol Tulis Testimoni / Panel Admin)
  subscribeAuth(() => {
    const route = parseRoute();
    if (route === "admin" || route === "home" || route === "academy") {
      handleRouteChange();
    }
  });

  // Register Service Worker PWA
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

bootstrapApp();
