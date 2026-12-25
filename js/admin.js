// =============================================================================
// ASIX STUDIO OFFICIAL — Panel Super Admin (Tahap 1: Pengaturan Tema, Hero,
// Video Promo, Running Text & Logo LIVE ke Firestore; Tab lain aktif di Tahap 2-5)
// =============================================================================

import { THEME_PRESETS } from "./config.js";
import { getSiteSettings, applySiteTheme } from "./theme.js";
import { isSuperAdmin, triggerGoogleLogin } from "./auth.js";
import { saveSiteSettings, fetchPublicCollection } from "./firebase.js";
import { uploadImageToStorage } from "./storage.js";
import { escapeHtml, showToast, formatBytes } from "./utils.js";

let activeAdminTab = "settings";

function renderSettingsTab(settings) {
  const pv = settings.promo_video || {};
  const runningLines = Array.isArray(settings.running_text)
    ? settings.running_text.join("\n")
    : "";

  return `
    <h2>Pengaturan Website, Tema &amp; Hero Dinamis</h2>
    <p class="admin-sub">Semua perubahan disimpan ke <code>settings/site_config</code> di Cloud Firestore dan langsung aktif di seluruh halaman.</p>

    <form id="formSiteSettings">
      <!-- 1. Tema & Warna Auto-Kontras -->
      <div class="form-section">
        <h3>1. Tema &amp; Warna Auto-Kontras</h3>
        <div class="preset-chips" id="themePresetChips">
          ${Object.entries(THEME_PRESETS)
            .map(([key, p]) => `
              <button type="button" class="preset-chip ${settings.theme_preset === key ? "active" : ""}" data-preset="${key}">
                <span class="preset-swatch" style="background:linear-gradient(135deg,${p.primary},${p.accent});"></span>
                <span>${escapeHtml(p.label)}</span>
              </button>
            `)
            .join("")}
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="inpPrimaryColor">Warna Primer Kustom</label>
            <div class="color-row">
              <input id="inpPrimaryColor" type="color" value="${escapeHtml(settings.primary_color || "#f97316")}" />
              <input id="inpPrimaryHex" type="text" value="${escapeHtml(settings.primary_color || "#f97316")}" />
            </div>
          </div>
          <div class="field">
            <label for="inpAccentColor">Warna Aksen Kustom</label>
            <div class="color-row">
              <input id="inpAccentColor" type="color" value="${escapeHtml(settings.accent_color || "#fb923c")}" />
              <input id="inpAccentHex" type="text" value="${escapeHtml(settings.accent_color || "#fb923c")}" />
            </div>
          </div>
        </div>
      </div>

      <!-- 2. Gaya Hero & Animasi Teks -->
      <div class="form-section">
        <h3>2. Hero Dinamis (3 Preset + 3 Animasi Looping)</h3>
        <div class="form-grid-2">
          <div class="field">
            <label for="selHeroStyle">Preset Gaya Visual Hero</label>
            <select id="selHeroStyle">
              <option value="split" ${settings.hero_style === "split" ? "selected" : ""}>1. Split Showcase (Kiri Teks + Kanan Kartu 3D/Glass)</option>
              <option value="spotlight" ${settings.hero_style === "spotlight" ? "selected" : ""}>2. Center Spotlight (Tengah + Kartu Melayang)</option>
              <option value="bento" ${settings.hero_style === "bento" ? "selected" : ""}>3. Bento Interactive Grid (Hero + Ringkasan Grid)</option>
            </select>
          </div>
          <div class="field">
            <label for="selHeroAnim">Animasi Teks Hero Looping</label>
            <select id="selHeroAnim">
              <option value="wave-loop" ${settings.hero_animation === "wave-loop" ? "selected" : ""}>wave-loop (Bergelombang Terus-Menerus)</option>
              <option value="zoom-pulse" ${settings.hero_animation === "zoom-pulse" ? "selected" : ""}>zoom-pulse (Denyut Halus &amp; Glow)</option>
              <option value="spectrum-flow" ${settings.hero_animation === "spectrum-flow" ? "selected" : ""}>spectrum-flow (Gradasi Cahaya Mengalir)</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label for="inpHeroTitle">Headline Hero</label>
          <input id="inpHeroTitle" type="text" value="${escapeHtml(settings.hero_title)}" required />
        </div>
        <div class="field">
          <label for="inpHeroSubtitle">Subheadline Hero</label>
          <textarea id="inpHeroSubtitle">${escapeHtml(settings.hero_subtitle)}</textarea>
        </div>
      </div>

      <!-- 3. Video Promosi YouTube Home -->
      <div class="form-section">
        <h3>3. Blok Video Promosi YouTube (Home)</h3>
        <label class="switch-row">
          <input id="chkPromoEnabled" type="checkbox" ${pv.enabled !== false ? "checked" : ""} />
          <span>Tampilkan Blok Video Promosi di Halaman Home</span>
        </label>
        <div class="field">
          <label for="inpPromoUrl">Link YouTube Video Promo (kosongkan untuk mode Placeholder)</label>
          <input id="inpPromoUrl" type="url" placeholder="https://www.youtube.com/watch?v=..." value="${escapeHtml(pv.youtube_url || "")}" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="inpPromoTitle">Judul Blok Video</label>
            <input id="inpPromoTitle" type="text" value="${escapeHtml(pv.title || "")}" />
          </div>
          <div class="field">
            <label for="inpPromoCta">Teks Tombol CTA</label>
            <input id="inpPromoCta" type="text" value="${escapeHtml(pv.cta_text || "Mulai di Asix Academy")}" />
          </div>
        </div>
        <div class="field">
          <label for="inpPromoDesc">Ringkasan Video</label>
          <textarea id="inpPromoDesc">${escapeHtml(pv.description || "")}</textarea>
        </div>
      </div>

      <!-- 4. Sticky Running Text -->
      <div class="form-section">
        <h3>4. Sticky Running Text (1 Baris = 1 Teks)</h3>
        <div class="field">
          <label for="inpRunningText">Daftar Teks Berjalan</label>
          <textarea id="inpRunningText" placeholder="Satu kalimat per baris...">${escapeHtml(runningLines)}</textarea>
        </div>
      </div>

      <!-- 5. Identitas Brand, Logo Cloudinary & Kontak WA -->
      <div class="form-section">
        <h3>5. Identitas Brand, Logo &amp; Kontak WhatsApp</h3>
        <div class="form-grid-2">
          <div class="field">
            <label for="inpBrandName">Nama Brand</label>
            <input id="inpBrandName" type="text" value="${escapeHtml(settings.brand_name || "ASIX STUDIO")}" />
          </div>
          <div class="field">
            <label for="inpWaNumber">Nomor WhatsApp Official</label>
            <input id="inpWaNumber" type="text" value="${escapeHtml(settings.wa_number || "0851-1314-8357")}" />
          </div>
        </div>
        <div class="field">
          <label for="inpJamLayanan">Jam Operasional Layanan</label>
          <input id="inpJamLayanan" type="text" value="${escapeHtml(settings.jam_layanan || "Senin - Minggu, 08.00 - 21.00 WIB")}" />
        </div>
        <div class="field">
          <label>Logo Brand &amp; Favicon Dinamis (Upload langsung dari Galeri → Cloudinary)</label>
          <div class="upload-inline">
            ${
              settings.logo_url
                ? `<img id="adminLogoPreview" class="logo-preview-thumb" src="${escapeHtml(settings.logo_url)}" alt="Logo" />`
                : `<div id="adminLogoPreviewWrap" class="logo-preview-thumb" style="display:grid;place-items:center;font-weight:800;">A6</div>`
            }
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              📤 Upload Logo Baru
              <input id="inpLogoFile" type="file" accept="image/*" style="display:none;" />
            </label>
            <input id="inpLogoUrl" type="hidden" value="${escapeHtml(settings.logo_url || "")}" />
            <small id="logoUploadStatus" style="color:var(--text-muted);"></small>
          </div>
        </div>
      </div>

      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        <button id="btnSaveSettings" type="submit" class="btn btn-primary">💾 Simpan Pengaturan ke Firestore</button>
        <a href="#/" class="btn btn-secondary">👁️ Lihat Hasil di Home</a>
      </div>
    </form>
  `;
}

function renderDashboardTab(stats) {
  return `
    <h2>Dashboard Super Admin</h2>
    <p class="admin-sub">Ringkasan cepat koleksi Cloud Firestore ASIX STUDIO Official.</p>
    <div class="admin-stats-grid">
      <div class="stat-box"><small>Total Modul</small><strong>${stats.moduls}</strong></div>
      <div class="stat-box"><small>Produk Store</small><strong>${stats.products}</strong></div>
      <div class="stat-box"><small>Testimoni Terbit</small><strong>${stats.testimonials}</strong></div>
      <div class="stat-box"><small>FAQ Aktif</small><strong>${stats.faqs}</strong></div>
    </div>
    <div class="form-section">
      <h3>Status Eksekusi Bertahap</h3>
      <p style="margin:0;color:var(--text-soft);font-size:14px;">
        ✅ <strong>Tahap 0 &amp; Tahap 1 Aktif:</strong> Fondasi Firebase, Cloudinary, Login Google Whitelist, Tema Dinamis, 3 Preset Hero, Video Promo YouTube, dan Tab <strong>Pengaturan Website</strong> sudah siap dipakai sekarang.<br/><br/>
        🚀 <strong>Lanjut Tahap 2–5:</strong> CRUD Member 1 Pintu, Modul/Materi Academy, Konten Library/Today/Tools, Moderasi Testimoni, Katalog Store &amp; Kasir POS akan diaktifkan bertahap di tab-tab sebelah kiri.
      </p>
    </div>
  `;
}

function renderUpcomingTab(title, stageLabel, desc) {
  return `
    <span class="eyebrow-pill">${escapeHtml(stageLabel)}</span>
    <h2 style="margin-top:12px;">${escapeHtml(title)}</h2>
    <p class="admin-sub">${escapeHtml(desc)}</p>
    <button type="button" class="btn btn-secondary btn-sm" id="btnBackToSettingsTab">⚙️ Buka Tab Pengaturan Website &amp; Tema</button>
  `;
}

export async function renderAdminPage(mountEl) {
  if (!isSuperAdmin()) {
    mountEl.innerHTML = `
      <section class="stage-placeholder-page">
        <div class="container">
          <div class="stage-card">
            <span class="eyebrow-pill">🔒 Area Super Admin</span>
            <h1>Akses Terbatas</h1>
            <p>Halaman ini hanya dapat dibuka oleh akun Google dengan role <code>super_admin</code> yang terdaftar di koleksi <code>members</code>.</p>
            <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
              <a href="#/" class="btn btn-secondary">← Kembali ke Home</a>
              <button id="btnAdminLoginNow" class="btn btn-primary" type="button">Masuk dengan Google</button>
            </div>
          </div>
        </div>
      </section>
    `;
    document.getElementById("btnAdminLoginNow")?.addEventListener("click", async () => {
      const member = await triggerGoogleLogin();
      if (member && member.role === "super_admin") {
        renderAdminPage(mountEl);
      }
    });
    return;
  }

  const settings = getSiteSettings();
  let stats = { moduls: 0, products: 0, testimonials: 0, faqs: 0 };
  if (activeAdminTab === "dashboard") {
    const [m, p, t, f] = await Promise.all([
      fetchPublicCollection("moduls"),
      fetchPublicCollection("products"),
      fetchPublicCollection("testimonials", "status", "terbit"),
      fetchPublicCollection("faqs")
    ]);
    stats = { moduls: m.length, products: p.length, testimonials: t.length, faqs: f.length };
  }

  const tabs = [
    { key: "dashboard", label: "📊 Dashboard" },
    { key: "members", label: "👥 Kelola Member" },
    { key: "academy", label: "🎓 Asix Academy" },
    { key: "store", label: "🛒 Store & Kasir POS" },
    { key: "content", label: "📚 Konten & Testimoni" },
    { key: "settings", label: "⚙️ Pengaturan & Tema" }
  ];

  let panelHtml = "";
  if (activeAdminTab === "settings") {
    panelHtml = renderSettingsTab(settings);
  } else if (activeAdminTab === "dashboard") {
    panelHtml = renderDashboardTab(stats);
  } else if (activeAdminTab === "members") {
    panelHtml = renderUpcomingTab("Kelola Member (1 Pintu)", "Aktif di Tahap 2 & 5", "Tambah/edit member Gmail, status aktif/nonaktif, dan centang modul yang dibuka dalam 1 modal tunggal.");
  } else if (activeAdminTab === "academy") {
    panelHtml = renderUpcomingTab("Kelola Asix Academy", "Aktif di Tahap 2 & 5", "CRUD Modul & Materi (YouTube, Drive, File, Link, Teks), upload cover Cloudinary, urutan, dan saklar preview publik.");
  } else if (activeAdminTab === "store") {
    panelHtml = renderUpcomingTab("Kelola Asix Store & Kasir POS", "Aktif di Tahap 4 & 5", "Kelola produk digital, verifikasi pesanan online, input transaksi Kasir/POS manual, dan cetak struk 58mm / invoice A4.");
  } else {
    panelHtml = renderUpcomingTab("Kelola Konten, Testimoni & FAQ", "Aktif di Tahap 3 & 5", "CRUD Library/Today/Tools dengan saklar Publik vs Khusus Member, moderasi testimoni member, dan pengelolaan FAQ.");
  }

  mountEl.innerHTML = `
    <section class="admin-wrap">
      <div class="container">
        <div class="admin-layout">
          <aside class="admin-sidebar" aria-label="Menu Super Admin">
            <div class="admin-sidebar-title">🔒 Super Admin</div>
            ${tabs
              .map((tab) => `
                <button type="button" class="admin-nav-btn ${activeAdminTab === tab.key ? "active" : ""}" data-tab="${tab.key}">
                  <span>${tab.label}</span>
                </button>
              `)
              .join("")}
          </aside>
          <div class="admin-panel">${panelHtml}</div>
        </div>
      </div>
    </section>
  `;

  document.querySelectorAll(".admin-nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeAdminTab = btn.dataset.tab;
      renderAdminPage(mountEl);
    });
  });

  document.getElementById("btnBackToSettingsTab")?.addEventListener("click", () => {
    activeAdminTab = "settings";
    renderAdminPage(mountEl);
  });

  if (activeAdminTab === "settings") {
    bindSettingsForm(settings);
  }
}

function bindSettingsForm(initialSettings) {
  let selectedPreset = initialSettings.theme_preset || "asix-orange-dark";

  const inpPrimaryColor = document.getElementById("inpPrimaryColor");
  const inpPrimaryHex = document.getElementById("inpPrimaryHex");
  const inpAccentColor = document.getElementById("inpAccentColor");
  const inpAccentHex = document.getElementById("inpAccentHex");

  const previewThemeLive = () => {
    applySiteTheme({
      ...getSiteSettings(),
      theme_preset: selectedPreset,
      primary_color: inpPrimaryHex.value.trim(),
      accent_color: inpAccentHex.value.trim()
    });
  };

  document.querySelectorAll("#themePresetChips .preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const key = chip.dataset.preset;
      const preset = THEME_PRESETS[key];
      if (!preset) return;
      selectedPreset = key;
      inpPrimaryColor.value = preset.primary;
      inpPrimaryHex.value = preset.primary;
      inpAccentColor.value = preset.accent;
      inpAccentHex.value = preset.accent;

      document.querySelectorAll("#themePresetChips .preset-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      previewThemeLive();
    });
  });

  inpPrimaryColor?.addEventListener("input", () => {
    inpPrimaryHex.value = inpPrimaryColor.value;
    previewThemeLive();
  });
  inpPrimaryHex?.addEventListener("change", () => {
    if (/^#[0-9a-fA-F]{6}$/.test(inpPrimaryHex.value.trim())) {
      inpPrimaryColor.value = inpPrimaryHex.value.trim();
      previewThemeLive();
    }
  });
  inpAccentColor?.addEventListener("input", () => {
    inpAccentHex.value = inpAccentColor.value;
    previewThemeLive();
  });
  inpAccentHex?.addEventListener("change", () => {
    if (/^#[0-9a-fA-F]{6}$/.test(inpAccentHex.value.trim())) {
      inpAccentColor.value = inpAccentHex.value.trim();
      previewThemeLive();
    }
  });

  // Upload Logo ke Cloudinary
  document.getElementById("inpLogoFile")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById("logoUploadStatus");
    if (statusEl) statusEl.textContent = "Mengompres & mengunggah logo...";

    try {
      const res = await uploadImageToStorage(file);
      document.getElementById("inpLogoUrl").value = res.url;
      const prevImg = document.getElementById("adminLogoPreview");
      const prevWrap = document.getElementById("adminLogoPreviewWrap");
      if (prevImg) {
        prevImg.src = res.url;
      } else if (prevWrap) {
        prevWrap.outerHTML = `<img id="adminLogoPreview" class="logo-preview-thumb" src="${escapeHtml(res.url)}" alt="Logo" />`;
      }
      if (statusEl) statusEl.textContent = `Sukses (${formatBytes(res.compressedBytes)}) — klik Simpan Pengaturan.`;
      showToast("Logo berhasil diunggah ke Cloudinary!", "success");
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  // Submit Simpan ke Firestore
  document.getElementById("formSiteSettings")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnSaveSettings");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    const runningLines = document.getElementById("inpRunningText").value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    const payload = {
      brand_name: document.getElementById("inpBrandName").value.trim() || "ASIX STUDIO",
      logo_url: document.getElementById("inpLogoUrl").value.trim(),
      wa_number: document.getElementById("inpWaNumber").value.trim() || "0851-1314-8357",
      jam_layanan: document.getElementById("inpJamLayanan").value.trim() || "Senin - Minggu, 08.00 - 21.00 WIB",
      theme_preset: selectedPreset,
      primary_color: inpPrimaryHex.value.trim() || "#f97316",
      accent_color: inpAccentHex.value.trim() || "#fb923c",
      hero_style: document.getElementById("selHeroStyle").value,
      hero_animation: document.getElementById("selHeroAnim").value,
      hero_title: document.getElementById("inpHeroTitle").value.trim(),
      hero_subtitle: document.getElementById("inpHeroSubtitle").value.trim(),
      promo_video: {
        enabled: document.getElementById("chkPromoEnabled").checked,
        youtube_url: document.getElementById("inpPromoUrl").value.trim(),
        title: document.getElementById("inpPromoTitle").value.trim(),
        description: document.getElementById("inpPromoDesc").value.trim(),
        cta_text: document.getElementById("inpPromoCta").value.trim() || "Mulai di Asix Academy",
        cta_target: "academy"
      },
      running_text: runningLines
    };

    try {
      await saveSiteSettings(payload);
      applySiteTheme(payload);
      showToast("Pengaturan Website & Tema berhasil disimpan!", "success");
    } catch (err) {
      showToast(`Gagal menyimpan: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "💾 Simpan Pengaturan ke Firestore";
    }
  });
}
