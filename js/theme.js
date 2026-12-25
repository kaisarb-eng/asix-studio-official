// =============================================================================
// ASIX STUDIO OFFICIAL — Theme Engine, Auto-Contrast, Running Text & Favicon
// =============================================================================

import { THEME_PRESETS, DEFAULT_SITE_SETTINGS } from "./config.js";
import { escapeHtml, buildWaLink } from "./utils.js";

let currentSettings = { ...DEFAULT_SITE_SETTINGS };

export function getSiteSettings() {
  return currentSettings;
}

function hexToRgb(hex = "#f97316") {
  const clean = String(hex).replace("#", "").trim();
  const full = clean.length === 3
    ? clean.split("").map((c) => c + c).join("")
    : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 249, g: 115, b: 22 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

/**
 * Menghitung warna teks paling kontras (#0b1120 vs #ffffff) berdasarkan luminansi relatif.
 */
export function getContrastInk(hexColor) {
  const { r, g, b } = hexToRgb(hexColor);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 145 ? "#0b1120" : "#ffffff";
}

function updateDynamicFavicon(logoUrl, primaryHex) {
  const link = document.getElementById("dynamicFavicon");
  if (!link) return;
  if (logoUrl) {
    link.type = "image/png";
    link.href = logoUrl;
    return;
  }
  const ink = getContrastInk(primaryHex);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${primaryHex}"/><text x="50%" y="56%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-weight="900" font-size="27" fill="${ink}">A6</text></svg>`;
  link.type = "image/svg+xml";
  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function renderRunningText(items = []) {
  const track = document.getElementById("runningTrack");
  if (!track) return;

  const list = Array.isArray(items) && items.length > 0
    ? items.map((s) => String(s).trim()).filter(Boolean)
    : DEFAULT_SITE_SETTINGS.running_text;

  const groupHtml = `
    <div class="running-group">
      ${list
        .map((text) => `<span>${escapeHtml(text)}</span><span class="running-sep" aria-hidden="true">✦</span>`)
        .join("")}
    </div>
  `;

  // Duplikasi 2x agar marquee looping mulus tanpa celah kosong
  track.innerHTML = groupHtml + groupHtml;
}

function renderBrandChrome(settings) {
  const brand = settings.brand_name || "ASIX STUDIO";
  const waDisplay = settings.wa_number || "0851-1314-8357";
  const jam = settings.jam_layanan || "Senin - Minggu, 08.00 - 21.00 WIB";
  const logoHtml = settings.logo_url
    ? `<img src="${escapeHtml(settings.logo_url)}" alt="Logo ${escapeHtml(brand)}" />`
    : `<span class="brand-logo-fallback">A6</span>`;

  const setText = (id, val) => {
    const node = document.getElementById(id);
    if (node) node.textContent = val;
  };
  const setHtml = (id, html) => {
    const node = document.getElementById(id);
    if (node) node.innerHTML = html;
  };

  setText("headerBrandName", brand);
  setText("footerBrandName", brand);
  setText("footerCopyBrand", brand);
  setText("footerWaNumber", waDisplay);
  setText("footerJamLayanan", jam);
  setHtml("headerLogoWrap", logoHtml);
  setHtml("footerLogoWrap", logoHtml);

  const waHref = buildWaLink(waDisplay, `Halo Admin ${brand}, saya ingin bertanya mengenai Asix Academy / Asix Store.`);
  const waCard = document.getElementById("footerWaCard");
  const sheetWa = document.getElementById("sheetWaLink");
  if (waCard) waCard.href = waHref;
  if (sheetWa) {
    sheetWa.href = waHref;
    sheetWa.textContent = `💬 Chat WhatsApp Admin (${waDisplay})`;
  }
}

/**
 * Terapkan tema, warna auto-kontras, running text, brand chrome, dan favicon.
 */
export function applySiteTheme(settingsInput = {}) {
  const merged = {
    ...DEFAULT_SITE_SETTINGS,
    ...settingsInput,
    promo_video: {
      ...DEFAULT_SITE_SETTINGS.promo_video,
      ...(settingsInput.promo_video || {})
    }
  };
  currentSettings = merged;

  const preset = THEME_PRESETS[merged.theme_preset] || THEME_PRESETS["asix-orange-dark"];
  const primary = merged.primary_color || preset.primary;
  const accent = merged.accent_color || preset.accent;

  const pRgb = hexToRgb(primary);
  const aRgb = hexToRgb(accent);
  const onPrimary = getContrastInk(primary);
  const onAccent = getContrastInk(accent);

  const root = document.documentElement;
  root.dataset.theme = merged.theme_preset || "asix-orange-dark";
  root.style.setProperty("--bg-base", preset.bgBase);
  root.style.setProperty("--bg-elevated", preset.bgElevated);
  root.style.setProperty("--primary", primary);
  root.style.setProperty("--primary-rgb", `${pRgb.r}, ${pRgb.g}, ${pRgb.b}`);
  root.style.setProperty("--accent", accent);
  root.style.setProperty("--accent-rgb", `${aRgb.r}, ${aRgb.g}, ${aRgb.b}`);
  root.style.setProperty("--on-primary", onPrimary);
  root.style.setProperty("--on-accent", onAccent);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", primary);

  updateDynamicFavicon(merged.logo_url, primary);
  renderRunningText(merged.running_text);
  renderBrandChrome(merged);

  return currentSettings;
}
