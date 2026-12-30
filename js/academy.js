// =============================================================================
// ASIX STUDIO OFFICIAL — Panel Asix Academy (LMS Penuh — Tahap 2B)
// Katalog Modul, Ruang Belajar (Sidebar Kurikulum per Bab), Pemutar Multi-Tipe
// (YouTube Click-to-Play, Google Drive Preview, File + Modal Konfirmasi,
// Link/Tools, Teks/Artikel), Mode Preview Publik, & Progress Dinamis Anti-Error
// =============================================================================

import { getAuthState, isActiveMember, isSuperAdmin, triggerGoogleLogin } from "./auth.js";
import { getSiteSettings } from "./theme.js";
import { trackEvent } from "./analytics.js";
import { addToCart, openCartDrawer } from "./cart.js";
import {
  fetchPublicCollection,
  fetchUserProgressForModul,
  fetchUserProgressMap,
  saveUserProgress,
  fetchFullMaterisForOwner,
  fetchPreviewCurriculumForGuest
} from "./firebase.js";
import {
  escapeHtml,
  formatRupiah,
  extractYouTubeId,
  buildGoogleDrivePreviewUrl,
  formatRichTextHtml,
  buildWaLink,
  showToast,
  normalizeImageUrl,
  openModal,
  closeModal,
  openImageLightbox
} from "./utils.js";

const TIPE_META = {
  video: { label: "Video", icon: "🎬" },
  drive: { label: "Drive Preview", icon: "📁" },
  file: { label: "File Unduhan", icon: "📥" },
  link: { label: "Tools / Link", icon: "🔗" },
  html: { label: "HTML Interaktif", icon: "🧩" },
  teks: { label: "Artikel / Teks", icon: "📝" }
};

function sanitizeMateriUrl(rawUrl = "") {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return "";
  if (trimmed.startsWith("/") || trimmed.startsWith("./") || trimmed.startsWith("../")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

function isLocalHtmlPath(rawUrl = "") {
  const safe = sanitizeMateriUrl(rawUrl);
  if (!safe) return false;
  try {
    const parsed = new URL(safe, window.location.href);
    const sameOrigin = parsed.origin === window.location.origin;
    return sameOrigin && /\.html?$/i.test(parsed.pathname);
  } catch {
    return /\.html?(\?|#|$)/i.test(safe);
  }
}

function isCrossOriginUrl(rawUrl = "") {
  const safe = sanitizeMateriUrl(rawUrl);
  if (!safe) return false;
  try {
    const parsed = new URL(safe, window.location.href);
    return parsed.origin !== window.location.origin;
  } catch {
    return false;
  }
}

function shouldRenderHtmlEmbed(mat) {
  if (!mat || !sanitizeMateriUrl(mat.url)) return false;
  if (mat.tipe === "html") return mat.embed_html !== false;
  if (mat.embed_html === true) return true;
  if (mat.tipe === "link" && mat.embed_html === undefined && isLocalHtmlPath(mat.url)) {
    return true;
  }
  return false;
}

function buildMateriImageHtml(mat, inArticle = false) {
  const imgSrc = normalizeImageUrl(mat?.image_url || "");
  if (!imgSrc) return "";
  const extraClass = inArticle ? " in-article" : "";
  return `
    <button type="button" class="materi-image-wrap${extraClass}" data-zoom-img="${escapeHtml(imgSrc)}" data-zoom-cap="${escapeHtml(mat.judul || "Gambar Materi")}" aria-label="Perbesar gambar ${escapeHtml(mat.judul || "materi")}">
      <img class="materi-image-thumb" src="${escapeHtml(imgSrc)}" alt="Gambar ${escapeHtml(mat.judul || "materi")}" loading="lazy" />
      <span class="materi-image-zoom-hint">🔍 Klik untuk perbesar</span>
    </button>
  `;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const academyState = {
  catalogSearch: "",
  catalogFilter: "semua" // semua | dimiliki | terkunci
};

function hasAccessToModul(modulId) {
  if (isSuperAdmin()) return true;
  if (!isActiveMember()) return false;
  const member = getAuthState().member;
  const owned = Array.isArray(member?.modul_ids) ? member.modul_ids : [];
  return owned.includes(modulId);
}

/**
 * Menghitung persentase progress real-time HANYA terhadap materi aktif saat ini (anti >100%).
 */
function calculateDynamicProgress(activeMateriIds = [], rawCompletedIds = []) {
  const activeSet = new Set(activeMateriIds.filter(Boolean));
  const validCompleted = [...new Set((rawCompletedIds || []).filter((id) => activeSet.has(id)))];
  const total = activeSet.size;
  const completedCount = validCompleted.length;
  const percent = total > 0 ? Math.min(100, Math.round((completedCount / total) * 100)) : 0;
  return { total, completedCount, percent, validSet: new Set(validCompleted) };
}

/**
 * Menentukan apakah materi berhak mendapat badge "Baru" untuk member pemilik modul.
 */
function isMateriNewForUser(materi, isCompleted, progressUpdatedMs, hasAnyCompleted) {
  if (isCompleted || materi.locked) return false;
  const createdMs = Number(materi.created_ms) || 0;
  if (!createdMs) return false;
  const now = Date.now();
  if (hasAnyCompleted && progressUpdatedMs > 0 && createdMs > progressUpdatedMs) {
    return true;
  }
  return now - createdMs <= SEVEN_DAYS_MS;
}

function buyModulViaStoreCart(modul) {
  addToCart({
    id: modul.id,
    nama: modul.nama_modul || modul.id,
    kategori: "Modul Asix Academy",
    harga_normal: Number(modul.harga_normal) || 0,
    harga_promo: Number(modul.harga_promo) || 0,
    cover_url: modul.cover_url || "",
    akses_url: `${window.location.origin}/#/academy/${encodeURIComponent(modul.id)}`
  }, 1);
  trackEvent({ type: "buy_click", targetId: modul.id, targetLabel: modul.nama_modul, member: getAuthState().member });
  openCartDrawer();
}

function renderPriceMarkup(modul) {
  const normal = Number(modul.harga_normal) || 0;
  const promo = Number(modul.harga_promo) || 0;
  if (normal > 0 && promo > 0 && promo < normal) {
    return `
      <span class="price-strike">${formatRupiah(normal)}</span>
      <span class="price-now">${formatRupiah(promo)}</span>
    `;
  }
  const finalPrice = promo || normal;
  return `<span class="price-now">${finalPrice > 0 ? formatRupiah(finalPrice) : "Gratis"}</span>`;
}

// =============================================================================
// ENTRY POINT ROUTE #/academy & #/academy/:modulId
// =============================================================================

export async function renderAcademyPage(mountEl, modulIdParam = "") {
  mountEl.innerHTML = `
    <div class="container page-loading">
      <div class="spinner"></div>
      <p>${modulIdParam ? "Membuka Ruang Belajar Asix Academy..." : "Memuat katalog Asix Academy..."}</p>
    </div>
  `;

  try {
    const modulsRaw = await fetchPublicCollection("moduls");
    const activeModuls = modulsRaw
      .filter((m) => m.status !== "nonaktif")
      .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999));

    if (modulIdParam) {
      const target = activeModuls.find((m) => m.id === modulIdParam);
      if (!target) {
        mountEl.innerHTML = `
          <section class="stage-placeholder-page">
            <div class="container">
              <div class="stage-card">
                <span class="eyebrow-pill">🎓 Asix Academy</span>
                <h1>Modul Tidak Ditemukan</h1>
                <p>Modul dengan kode <code>${escapeHtml(modulIdParam)}</code> tidak ditemukan atau sedang dinonaktifkan.</p>
                <a href="#/academy" class="btn btn-primary btn-sm">← Kembali ke Katalog Asix Academy</a>
              </div>
            </div>
          </section>
        `;
        return;
      }
      await renderClassroomView(mountEl, target);
      return;
    }

    await renderCatalogView(mountEl, activeModuls);
  } catch (err) {
    console.error("Academy load error:", err);
    mountEl.innerHTML = `
      <section class="stage-placeholder-page">
        <div class="container">
          <div class="stage-card">
            <span class="eyebrow-pill">⚠️ Gagal Memuat</span>
            <h1>Terjadi Kendala Koneksi</h1>
            <p>${escapeHtml(err.message)}</p>
            <button type="button" class="btn btn-primary btn-sm" id="btnRetryAcademy">Coba Lagi</button>
          </div>
        </div>
      </section>
    `;
    document.getElementById("btnRetryAcademy")?.addEventListener("click", () => {
      renderAcademyPage(mountEl, modulIdParam);
    });
  }
}

// =============================================================================
// VIEW 1: KATALOG MODUL ASIX ACADEMY
// =============================================================================

async function renderCatalogView(mountEl, moduls) {
  const loggedIn = isActiveMember();
  const member = getAuthState().member;
  const email = (member?.email || "").toLowerCase();

  const ownedModuls = moduls.filter((m) => hasAccessToModul(m.id));
  const progressMap = loggedIn && ownedModuls.length > 0
    ? await fetchUserProgressMap(email, ownedModuls.map((m) => m.id))
    : new Map();

  mountEl.innerHTML = `
    <section class="academy-catalog-section">
      <div class="container">
        <div class="academy-banner">
          <div>
            <span class="eyebrow-pill">🎓 Asix Academy (LMS)</span>
            <h1>Katalog Kelas &amp; Modul Praktik</h1>
            <p>
              ${
                loggedIn
                  ? `Halo <strong>${escapeHtml(member?.nama || "Member Asix")}</strong>! Anda memiliki akses ke <strong>${ownedModuls.length}</strong> dari <strong>${moduls.length}</strong> modul aktif.`
                  : "Pelajari skill AI &amp; pengembangan web app modern secara runtut. Coba materi preview gratis atau masuk dengan Google untuk membuka kelas Anda."
              }
            </p>
          </div>
          <div class="academy-banner-actions">
            ${
              loggedIn
                ? isSuperAdmin()
                  ? `<a href="#/admin" class="btn btn-secondary btn-sm">⚙️ Kelola Modul di Admin</a>`
                  : `<span class="badge badge-public" style="padding:8px 14px;">✓ Member Aktif (${ownedModuls.length} Modul)</span>`
                : `<button type="button" id="btnCatalogGoogleLogin" class="btn btn-primary btn-sm">Masuk dengan Google</button>`
            }
          </div>
        </div>

        <div class="academy-filter-bar">
          <input id="inpCatalogSearch" class="academy-search-input" type="search" placeholder="Cari judul atau topik modul..." value="${escapeHtml(academyState.catalogSearch)}" />
          <div class="filter-chips" id="catalogFilterChips">
            <button type="button" class="filter-chip ${academyState.catalogFilter === "semua" ? "active" : ""}" data-filter="semua">Semua (${moduls.length})</button>
            ${
              loggedIn
                ? `
                  <button type="button" class="filter-chip ${academyState.catalogFilter === "dimiliki" ? "active" : ""}" data-filter="dimiliki">✓ Dimiliki (${ownedModuls.length})</button>
                  <button type="button" class="filter-chip ${academyState.catalogFilter === "terkunci" ? "active" : ""}" data-filter="terkunci">🔒 Terkunci (${moduls.length - ownedModuls.length})</button>
                `
                : ""
            }
          </div>
        </div>

        <div id="academyCatalogGrid" class="cards-grid-3"></div>
      </div>
    </section>
  `;

  document.getElementById("btnCatalogGoogleLogin")?.addEventListener("click", triggerGoogleLogin);

  const paintGrid = () => {
    const grid = document.getElementById("academyCatalogGrid");
    if (!grid) return;

    const q = academyState.catalogSearch.trim().toLowerCase();
    const filtered = moduls.filter((m) => {
      const owned = hasAccessToModul(m.id);
      if (academyState.catalogFilter === "dimiliki" && !owned) return false;
      if (academyState.catalogFilter === "terkunci" && owned) return false;
      if (!q) return true;
      return `${m.id} ${m.nama_modul || ""} ${m.deskripsi || ""} ${m.preview_text || ""}`.toLowerCase().includes(q);
    });

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="empty-state-box" style="grid-column:1 / -1;">
          <strong>Belum ada modul yang sesuai</strong>
          <p>${moduls.length === 0 ? "Super Admin belum menerbitkan modul aktif di Asix Academy." : "Coba ubah kata kunci pencarian atau filter status."}</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = filtered
      .map((m) => {
        const owned = hasAccessToModul(m.id);
        const summary = Array.isArray(m.curriculum_summary) ? m.curriculum_summary : [];
        const activeIds = summary.map((item) => item.id);
        const totalMateri = Number(m.total_materi) || activeIds.length;
        const previewCount = Number(m.preview_count) || summary.filter((i) => i.is_preview).length;

        const progData = progressMap.get(m.id) || { completed_materi_ids: [] };
        const prog = calculateDynamicProgress(activeIds, progData.completed_materi_ids);

        const coverSrc = normalizeImageUrl(m.cover_url);
        const coverHtml = coverSrc
          ? `<img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(m.nama_modul)}" loading="lazy" />`
          : `<div class="cover-placeholder"><span class="cover-icon">🎓</span><span>${escapeHtml(m.nama_modul)}</span></div>`;

        return `
          <article class="media-card academy-modul-card">
            <div class="media-cover">
              ${coverHtml}
              <div class="cover-badges">
                <span class="badge ${owned ? "badge-public" : "badge-locked"}">
                  ${owned ? "✓ Dimiliki" : "🔒 Terkunci"}
                </span>
                ${
                  !owned && previewCount > 0
                    ? `<span class="badge badge-member">👁️ ${previewCount} Preview</span>`
                    : `<span class="badge">📚 ${totalMateri} Materi</span>`
                }
              </div>
            </div>
            <div class="media-body">
              <h3>${escapeHtml(m.nama_modul)}</h3>
              <p>${escapeHtml(m.deskripsi || "Modul belajar terstruktur ASIX STUDIO.")}</p>
              ${m.preview_text ? `<div class="modul-highlight-note">✦ ${escapeHtml(m.preview_text)}</div>` : ""}

              ${
                owned
                  ? `
                    <div class="card-progress-box">
                      <div class="card-progress-meta">
                        <span>Progress Belajar</span>
                        <strong>${prog.percent}% (${prog.completedCount}/${totalMateri})</strong>
                      </div>
                      <div class="progress-bar-track">
                        <div class="progress-bar-fill" style="width:${prog.percent}%;"></div>
                      </div>
                    </div>
                    <a href="#/academy/${encodeURIComponent(m.id)}" class="btn btn-primary btn-sm">
                      ${prog.completedCount > 0 && prog.percent < 100 ? "Lanjut Belajar →" : prog.percent === 100 ? "Ulas Kembali Materi →" : "Mulai Belajar →"}
                    </a>
                  `
                  : `
                    <div class="price-row">${renderPriceMarkup(m)}</div>
                    <a href="#/academy/${encodeURIComponent(m.id)}" class="btn btn-primary btn-sm">
                      Preview &amp; Beli Modul
                    </a>
                  `
              }
            </div>
          </article>
        `;
      })
      .join("");
  };

  document.getElementById("inpCatalogSearch")?.addEventListener("input", (e) => {
    academyState.catalogSearch = e.target.value;
    paintGrid();
  });

  document.querySelectorAll("#catalogFilterChips .filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      academyState.catalogFilter = chip.dataset.filter;
      document.querySelectorAll("#catalogFilterChips .filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      paintGrid();
    });
  });

  paintGrid();
}

// =============================================================================
// VIEW 2: RUANG BELAJAR (DETAIL MODUL + SIDEBAR KURIKULUM + PLAYER + PROGRESS)
// =============================================================================

async function renderClassroomView(mountEl, modul) {
  trackEvent({ type: "modul_view", targetId: modul.id, targetLabel: modul.nama_modul, member: getAuthState().member });
  const isOwner = hasAccessToModul(modul.id);
  const member = getAuthState().member;
  const email = (member?.email || "").toLowerCase();

  const [materis, progressDoc] = await Promise.all([
    isOwner ? fetchFullMaterisForOwner(modul.id) : fetchPreviewCurriculumForGuest(modul),
    isOwner && email ? fetchUserProgressForModul(email, modul.id) : Promise.resolve({ completed_materi_ids: [], updated_ms: 0 })
  ]);

  const activeMateriIds = materis.map((m) => m.id);
  let completedIds = [...(progressDoc.completed_materi_ids || [])];
  const initialUpdatedMs = progressDoc.updated_ms || 0;
  const hadPreviousProgress = completedIds.length > 0;

  // Tentukan materi awal yang dibuka:
  // - Pemilik: materi pertama yang belum selesai (atau materi pertama jika semua selesai)
  // - Publik/Terkunci: materi preview pertama (atau item pertama jika belum ada preview)
  let selectedIdx = 0;
  if (materis.length > 0) {
    if (isOwner) {
      const firstUnfinished = materis.findIndex((m) => !completedIds.includes(m.id));
      selectedIdx = firstUnfinished !== -1 ? firstUnfinished : 0;
    } else {
      const firstPreview = materis.findIndex((m) => !m.locked);
      selectedIdx = firstPreview !== -1 ? firstPreview : 0;
    }
  }

  let mobileCurriculumOpen = false;

  mountEl.innerHTML = `
    <section class="classroom-section">
      <div class="container">
        <div class="classroom-topbar">
          <div class="classroom-top-left">
            <div class="classroom-header-row1">
              <a href="#/academy" class="btn btn-secondary btn-xs">← Katalog</a>
              <span class="code-chip">${escapeHtml(modul.id)}</span>
              <span class="badge ${isOwner ? "badge-public" : "badge-member"}">
                ${isOwner ? "✓ Dimiliki" : "🔒 Preview Publik"}
              </span>
            </div>
            <h1 class="classroom-modul-title">${escapeHtml(modul.nama_modul)}</h1>
          </div>

          <div class="classroom-top-right" id="classroomProgressTop"></div>
        </div>

        <button type="button" class="btn btn-secondary btn-sm mobile-curriculum-toggle" id="btnToggleMobileCurriculum">
          📚 Daftar Kurikulum (${materis.length} Materi) ▾
        </button>

        <div class="classroom-layout">
          <!-- SIDEBAR KURIKULUM KHUSUS RUANG BELAJAR -->
          <aside class="curriculum-sidebar" id="curriculumSidebar" aria-label="Daftar Kurikulum Modul"></aside>

          <!-- AREA PEMUTAR MATERI UTAMA -->
          <div class="classroom-main" id="classroomPlayerPane"></div>
        </div>
      </div>
    </section>
  `;

  const topProgressEl = document.getElementById("classroomProgressTop");
  const sidebarEl = document.getElementById("curriculumSidebar");
  const playerPaneEl = document.getElementById("classroomPlayerPane");
  const mobileToggleBtn = document.getElementById("btnToggleMobileCurriculum");

  mobileToggleBtn?.addEventListener("click", () => {
    mobileCurriculumOpen = !mobileCurriculumOpen;
    sidebarEl.classList.toggle("mobile-open", mobileCurriculumOpen);
    mobileToggleBtn.textContent = mobileCurriculumOpen
      ? `📚 Sembunyikan Kurikulum ▴`
      : `📚 Daftar Kurikulum (${materis.length} Materi) ▾`;
  });

  const paintTopAndSidebar = () => {
    const prog = calculateDynamicProgress(activeMateriIds, completedIds);

    if (isOwner) {
      topProgressEl.innerHTML = `
        <div class="classroom-progress-pill">
          <div class="card-progress-meta" style="margin-bottom:5px;">
            <span>Progress Anda</span>
            <strong>${prog.percent}% (${prog.completedCount}/${prog.total})</strong>
          </div>
          <div class="progress-bar-track">
            <div class="progress-bar-fill" style="width:${prog.percent}%;"></div>
          </div>
        </div>
      `;
    } else {
      const settings = getSiteSettings();
      const waBuyUrl = buildWaLink(
        settings.wa_number,
        `Halo Admin ASIX STUDIO, saya tertarik mendaftar kelas ${modul.nama_modul} (${modul.id}).`
      );
      const isPosMode = modul.payment_mode === "pos";
      topProgressEl.innerHTML = `
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          ${
            isPosMode
              ? `<button type="button" class="btn btn-primary btn-sm" id="btnTopBuyModulPos">🛒 Beli Modul</button>`
              : modul.checkout_url
                ? `<a href="${escapeHtml(modul.checkout_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">⚡ Beli Modul ↗</a>`
                : `<a href="${escapeHtml(waBuyUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">💬 Daftar via WA ↗</a>`
          }
        </div>
      `;
      document.getElementById("btnTopBuyModulPos")?.addEventListener("click", () => buyModulViaStoreCart(modul));
    }

    if (materis.length === 0) {
      sidebarEl.innerHTML = `
        <div class="curriculum-head">
          <strong>Kurikulum Modul</strong>
          <small>0 Materi</small>
        </div>
        <div style="padding:14px;font-size:13px;color:var(--text-muted);">
          Belum ada materi yang diterbitkan di modul ini.
        </div>
      `;
      return;
    }

    let lastBab = "";
    const itemsHtml = materis
      .map((mat, idx) => {
        const meta = TIPE_META[mat.tipe] || TIPE_META.video;
        const isDone = isOwner && prog.validSet.has(mat.id);
        const isNew = isOwner && isMateriNewForUser(mat, isDone, initialUpdatedMs, hadPreviousProgress);
        const isActive = idx === selectedIdx;

        const babHeader = mat.bagian !== lastBab
          ? `<div class="curriculum-bab-title">${escapeHtml(mat.bagian || "Bab Utama")}</div>`
          : "";
        lastBab = mat.bagian;

        const leadingIcon = mat.locked
          ? `<span class="cur-icon cur-icon-lock">🔒</span>`
          : isDone
            ? `<span class="cur-icon cur-icon-done">✓</span>`
            : `<span class="cur-icon">${meta.icon}</span>`;

        return `
          ${babHeader}
          <button type="button" class="curriculum-item ${isActive ? "active" : ""} ${isDone ? "done" : ""} ${mat.locked ? "locked" : ""}" data-mat-idx="${idx}">
            ${leadingIcon}
            <span class="cur-text">
              <strong>${escapeHtml(mat.judul)}</strong>
              <small>
                ${escapeHtml(meta.label)}
                ${!isOwner && !mat.locked ? `<span class="mini-tag tag-preview">Preview Gratis</span>` : ""}
                ${isNew ? `<span class="mini-tag tag-new">Baru</span>` : ""}
              </small>
            </span>
          </button>
        `;
      })
      .join("");

    sidebarEl.innerHTML = `
      <div class="curriculum-head">
        <strong>Daftar Kurikulum</strong>
        <small>${isOwner ? `${prog.completedCount}/${prog.total} selesai` : `${materis.length} materi`}</small>
      </div>
      <div class="curriculum-list">${itemsHtml}</div>
    `;

    sidebarEl.querySelectorAll(".curriculum-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedIdx = Number(btn.dataset.matIdx) || 0;
        if (mobileCurriculumOpen) {
          mobileCurriculumOpen = false;
          sidebarEl.classList.remove("mobile-open");
          if (mobileToggleBtn) mobileToggleBtn.textContent = `📚 Daftar Kurikulum (${materis.length} Materi) ▾`;
        }
        paintTopAndSidebar();
        paintPlayerPane();
        playerPaneEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });
  };

  const paintPlayerPane = () => {
    if (materis.length === 0) {
      playerPaneEl.innerHTML = `
        <div class="empty-state-box">
          <strong>Materi Sedang Disiapkan</strong>
          <p>Admin ASIX STUDIO belum menambahkan materi pada modul <strong>${escapeHtml(modul.nama_modul)}</strong>. Cek lagi segera!</p>
        </div>
      `;
      return;
    }

    const mat = materis[selectedIdx];
    const prog = calculateDynamicProgress(activeMateriIds, completedIds);
    const isDone = isOwner && prog.validSet.has(mat.id);
    const hasPrev = selectedIdx > 0;
    const hasNext = selectedIdx < materis.length - 1;

    // KASUS A: MATERI TERKUNCI (PUBLIK / BELUM MEMILIKI MODUL)
    if (mat.locked) {
      const settings = getSiteSettings();
      const waBuyUrl = buildWaLink(
        settings.wa_number,
        `Halo Admin ASIX STUDIO, saya ingin membeli akses penuh modul "${modul.nama_modul}" (${modul.id}).`
      );
      const firstPreviewIdx = materis.findIndex((m) => !m.locked);

      playerPaneEl.innerHTML = `
        <div class="locked-cta-stage">
          <div class="locked-emblem">🔒</div>
          <span class="eyebrow-pill">Materi Khusus Member Pemilik Modul</span>
          <h2>${escapeHtml(mat.judul)}</h2>
          <p>
            Materi ini termasuk dalam kurikulum lengkap <strong>${escapeHtml(modul.nama_modul)}</strong>.
            Miliki akses modul sekarang untuk membuka seluruh video, file praktik, dan pelacakan progress belajar.
          </p>
          ${modul.preview_text ? `<div class="modul-highlight-note" style="max-width:520px;margin:0 auto 14px;">✦ ${escapeHtml(modul.preview_text)}</div>` : ""}
          <div class="price-row" style="justify-content:center;margin-bottom:20px;">
            ${renderPriceMarkup(modul)}
          </div>

          <div class="locked-cta-buttons">
            ${
              modul.payment_mode === "pos"
                ? `<button type="button" class="btn btn-primary" data-buy-modul-pos>🛒 Beli Modul Sekarang</button>`
                : modul.checkout_url
                  ? `<a href="${escapeHtml(modul.checkout_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">⚡ Beli Modul Sekarang ↗</a>`
                  : ""
            }
            <a href="${escapeHtml(waBuyUrl)}" target="_blank" rel="noopener noreferrer" class="btn ${(modul.payment_mode === "pos" || modul.checkout_url) ? "btn-secondary" : "btn-primary"}">
              💬 Daftar / Beli via WA (${escapeHtml(settings.wa_number)})
            </a>
            <a href="#/store" class="btn btn-secondary">🛒 Lihat di Asix Store</a>
          </div>

          <div class="locked-cta-secondary">
            ${
              !isActiveMember()
                ? `<button type="button" id="btnLockedLogin" class="btn btn-ghost btn-sm">Sudah punya akses? Masuk dengan Google</button>`
                : ""
            }
            ${
              firstPreviewIdx !== -1
                ? `<button type="button" id="btnJumpToPreview" class="btn btn-ghost btn-sm">👁️ Coba Tonton Materi Preview Gratis</button>`
                : ""
            }
          </div>
        </div>

        <div class="stage-control-bar stage-control-bar-standalone">
          <div class="stage-nav-group">
            <button type="button" class="stage-icon-btn" id="btnPrevMateri" ${!hasPrev ? "disabled" : ""} aria-label="Materi Sebelumnya" title="Materi Sebelumnya">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <span class="nav-counter-pill">${selectedIdx + 1} / ${materis.length}</span>
            <button type="button" class="stage-icon-btn stage-icon-btn-primary" id="btnNextMateri" ${!hasNext ? "disabled" : ""} aria-label="Materi Selanjutnya" title="Materi Selanjutnya">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
          <span class="stage-nav-hint">Pilih materi lain di daftar kurikulum</span>
        </div>
      `;

      document.getElementById("btnLockedLogin")?.addEventListener("click", triggerGoogleLogin);
      playerPaneEl.querySelectorAll("[data-buy-modul-pos]").forEach((btn) => {
        btn.addEventListener("click", () => buyModulViaStoreCart(modul));
      });
      playerPaneEl.querySelectorAll(".locked-cta-buttons a").forEach((a) => {
        a.addEventListener("click", () => trackEvent({ type: "buy_click", targetId: modul.id, targetLabel: modul.nama_modul, member: getAuthState().member }));
      });
      document.getElementById("btnJumpToPreview")?.addEventListener("click", () => {
        selectedIdx = firstPreviewIdx;
        paintTopAndSidebar();
        paintPlayerPane();
      });
      bindPrevNextButtons();
      return;
    }

    // KASUS B: MATERI TERBUKA (PEMILIK / SUPER ADMIN / PREVIEW PUBLIK)
    const meta = TIPE_META[mat.tipe] || TIPE_META.video;
    const stageHtml = buildMaterialStageHtml(mat);

    const previewUpsellHtml = !isOwner
      ? (() => {
          const settings = getSiteSettings();
          const waBuyUrl = buildWaLink(
            settings.wa_number,
            `Halo Admin ASIX STUDIO, saya baru saja menonton preview modul "${modul.nama_modul}" dan ingin mendaftar akses penuhnya.`
          );
          return `
            <div class="preview-upsell-banner">
              <div>
                <strong>👁️ Anda sedang melihat Materi Preview Gratis</strong>
                <p>Buka seluruh ${materis.length} materi lengkap modul <strong>${escapeHtml(modul.nama_modul)}</strong> beserta file praktik &amp; checklist progress.</p>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${
                  modul.payment_mode === "pos"
                    ? `<button type="button" class="btn btn-primary btn-sm" data-buy-modul-pos>🛒 Beli Modul</button>`
                    : modul.checkout_url
                      ? `<a href="${escapeHtml(modul.checkout_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">⚡ Beli Modul ↗</a>`
                      : ""
                }
                <a href="${escapeHtml(waBuyUrl)}" target="_blank" rel="noopener noreferrer" class="btn ${(modul.payment_mode === "pos" || modul.checkout_url) ? "btn-secondary" : "btn-primary"} btn-sm">💬 Daftar via WA</a>
              </div>
            </div>
          `;
        })()
      : "";

    playerPaneEl.innerHTML = `
      <div class="player-card">
        <div id="materiStageContainer" class="materi-stage">
          ${stageHtml}
        </div>

        <!-- Bar Navigasi Ikon Ringkas & Aksi Cepat Tepat di Bawah Layar Video -->
        <div class="stage-control-bar">
          <div class="stage-nav-group">
            <button type="button" class="stage-icon-btn" id="btnPrevMateri" ${!hasPrev ? "disabled" : ""} aria-label="Materi Sebelumnya" title="Materi Sebelumnya">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <span class="nav-counter-pill">${selectedIdx + 1} / ${materis.length}</span>
            <button type="button" class="stage-icon-btn stage-icon-btn-primary" id="btnNextMateri" ${!hasNext ? "disabled" : ""} aria-label="Materi Selanjutnya" title="Materi Selanjutnya">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>

          <div class="stage-action-group">
            ${
              isOwner
                ? `<button type="button" id="btnToggleComplete" class="btn ${isDone ? "btn-complete-done" : "btn-primary"} btn-xs">
                     ${isDone ? "✓ Selesai" : "✓ Tandai Selesai"}
                   </button>`
                : ""
            }
            <button type="button" id="btnFullscreenStage" class="stage-icon-btn" title="Layar Penuh" aria-label="Layar Penuh">⛶</button>
            ${
              sanitizeMateriUrl(mat.url)
                ? `<button type="button" id="btnOpenNewTab" class="stage-icon-btn" title="Buka di Tab Baru" aria-label="Buka di Tab Baru">↗</button>`
                : ""
            }
          </div>
        </div>

        <div class="materi-meta-bar">
          <div>
            <div class="classroom-badges-inline" style="margin-bottom:6px;">
              <span class="code-chip">${escapeHtml(mat.bagian || "Bab Utama")}</span>
              <span class="badge">${meta.icon} ${escapeHtml(meta.label)}</span>
              ${shouldRenderHtmlEmbed(mat) && mat.tipe !== "html" ? `<span class="badge badge-member">🧩 Embed Interaktif</span>` : ""}
              ${mat.is_preview ? `<span class="badge badge-member">🌐 Preview Publik</span>` : ""}
            </div>
            <h2 class="materi-active-title">${escapeHtml(mat.judul)}</h2>
          </div>
        </div>

        ${mat.tipe !== "teks" ? buildMateriImageHtml(mat, false) : ""}

        ${
          mat.tipe !== "teks" && mat.deskripsi
            ? `
              <div class="materi-notes-box">
                <div class="materi-notes-head">
                  <strong>📝 Catatan &amp; Ringkasan Materi</strong>
                  <button type="button" class="btn btn-ghost btn-xs" id="btnCopyNotes">📋 Salin</button>
                </div>
                <div class="materi-notes-body">${formatRichTextHtml(mat.deskripsi)}</div>
              </div>
            `
            : ""
        }
      </div>

      ${previewUpsellHtml}
    `;

    bindStageInteractions(mat);
    bindPrevNextButtons();
    playerPaneEl.querySelectorAll("[data-buy-modul-pos]").forEach((btn) => {
      btn.addEventListener("click", () => buyModulViaStoreCart(modul));
    });

    // Tombol Tandai Selesai (Progress Dinamis)
    document.getElementById("btnToggleComplete")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const already = completedIds.includes(mat.id);
      const nextCompleted = already
        ? completedIds.filter((id) => id !== mat.id)
        : [...completedIds, mat.id];

      // Bersihkan ID lama yang sudah tidak ada di daftar materi aktif
      const activeSet = new Set(activeMateriIds);
      const cleaned = [...new Set(nextCompleted.filter((id) => activeSet.has(id)))];

      try {
        await saveUserProgress(email, modul.id, cleaned);
        completedIds = cleaned;
        showToast(
          already ? "Status selesai dibatalkan." : "Mantap! Materi ditandai selesai.",
          already ? "info" : "success"
        );
        paintTopAndSidebar();
        paintPlayerPane();
      } catch (err) {
        showToast(`Gagal menyimpan progress: ${err.message}`, "error");
        btn.disabled = false;
      }
    });

    // Helper Layar Penuh Stage
    const toggleStageFullscreen = () => {
      const stage = document.getElementById("materiStageContainer");
      if (!stage) return;
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (stage.requestFullscreen) {
        stage.requestFullscreen().catch(() => {
          showToast("Browser tidak mendukung layar penuh di area ini.", "info");
        });
      } else {
        showToast("Browser tidak mendukung layar penuh di area ini.", "info");
      }
    };

    // Tombol Layar Penuh (bar bawah & toolbar embed HTML)
    document.getElementById("btnFullscreenStage")?.addEventListener("click", toggleStageFullscreen);
    document.getElementById("btnEmbedFullscreen")?.addEventListener("click", toggleStageFullscreen);

    // Tombol Buka di Tab Baru (pakai konfirmasi bila tipe file)
    document.getElementById("btnOpenNewTab")?.addEventListener("click", () => {
      const safeUrl = sanitizeMateriUrl(mat.url);
      if (!safeUrl) {
        showToast("Tautan materi tidak valid atau belum tersedia.", "error");
        return;
      }
      if (mat.tipe === "file") {
        openFileDownloadConfirmModal(mat);
      } else {
        window.open(safeUrl, "_blank", "noopener,noreferrer");
      }
    });

    // Tombol Salin Catatan
    document.getElementById("btnCopyNotes")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(mat.deskripsi || "");
        showToast("Catatan berhasil disalin ke clipboard!", "success");
      } catch {
        showToast("Gagal menyalin otomatis. Silakan blok teks secara manual.", "info");
      }
    });
  };

  function bindPrevNextButtons() {
    document.getElementById("btnPrevMateri")?.addEventListener("click", () => {
      if (selectedIdx > 0) {
        selectedIdx -= 1;
        paintTopAndSidebar();
        paintPlayerPane();
      }
    });
    document.getElementById("btnNextMateri")?.addEventListener("click", () => {
      if (selectedIdx < materis.length - 1) {
        selectedIdx += 1;
        paintTopAndSidebar();
        paintPlayerPane();
      }
    });
  }

  function bindStageInteractions(mat) {
    // 1. Click-to-Play YouTube Poster
    const ytPosterBtn = document.getElementById("btnYtClickToPlay");
    if (ytPosterBtn) {
      ytPosterBtn.addEventListener("click", () => {
        const ytId = ytPosterBtn.dataset.ytid;
        const wrap = document.getElementById("ytPlayerBox");
        if (!wrap || !ytId) return;
        wrap.innerHTML = `
          <iframe
            src="https://www.youtube.com/embed/${encodeURIComponent(ytId)}?autoplay=1&rel=0&modestbranding=1"
            title="${escapeHtml(mat.judul)}"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowfullscreen
          ></iframe>
        `;
      });
    }

    // 2. File Unduhan (Wajib Modal Konfirmasi sesuai PRD)
    document.getElementById("btnTriggerFileDownload")?.addEventListener("click", () => {
      openFileDownloadConfirmModal(mat);
    });

    // 3. Salin Link / Salin Teks Artikel
    document.getElementById("btnCopyMateriUrl")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(mat.url || "");
        showToast("Tautan berhasil disalin!", "success");
      } catch {
        showToast("Gagal menyalin tautan.", "info");
      }
    });

    document.getElementById("btnCopyArticleText")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(mat.deskripsi || "");
        showToast("Isi materi berhasil disalin!", "success");
      } catch {
        showToast("Gagal menyalin teks.", "info");
      }
    });

    // 4. Klik gambar materi untuk perbesar (Lightbox)
    playerPaneEl.querySelectorAll("[data-zoom-img]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openImageLightbox(btn.dataset.zoomImg, btn.dataset.zoomCap || mat.judul || "Gambar Materi");
      });
    });

    // 5. Fallback otomatis bila iframe HTML memicu event error
    const htmlIframe = document.getElementById("materiHtmlIframe");
    if (htmlIframe) {
      htmlIframe.addEventListener("error", () => {
        const fbMsg = document.getElementById("htmlEmbedFallbackMsg");
        if (fbMsg) {
          fbMsg.textContent = "Tautan ini gagal dimuat di layar kecil atau menolak embed. Silakan buka di tab baru.";
        }
      });
    }
  }

  paintTopAndSidebar();
  paintPlayerPane();
}

// =============================================================================
// BUILDER PEMUTAR 6 TIPE MATERI (VIDEO, DRIVE, FILE, LINK, HTML EMBED, TEKS)
// =============================================================================

function buildMaterialStageHtml(mat) {
  const tipe = mat.tipe || "video";
  const safeUrl = sanitizeMateriUrl(mat.url);

  // 0. HTML INTERAKTIF (IFRAME EMBED + LAYAR PENUH + FALLBACK TAB BARU)
  if (shouldRenderHtmlEmbed(mat)) {
    const crossOrigin = isCrossOriginUrl(safeUrl);
    const sandboxAttr = crossOrigin
      ? 'sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads" referrerpolicy="no-referrer-when-downgrade"'
      : "";
    return `
      <div class="html-embed-wrap">
        <div class="html-embed-toolbar">
          <span class="html-embed-toolbar-label">🧩 Pratinjau HTML Interaktif — ${escapeHtml(mat.judul || "Materi")}</span>
          <div class="html-embed-toolbar-actions">
            <button type="button" id="btnEmbedFullscreen" class="btn btn-secondary btn-xs">⛶ Layar Penuh</button>
            <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-xs">Buka Tab Baru ↗</a>
          </div>
        </div>
        <iframe
          id="materiHtmlIframe"
          class="html-embed-frame"
          src="${escapeHtml(safeUrl)}"
          title="Pratinjau ${escapeHtml(mat.judul || "Materi HTML Interaktif")}"
          loading="lazy"
          allow="fullscreen"
          allowfullscreen
          ${sandboxAttr}
        ></iframe>
        <div class="html-embed-fallback">
          <span id="htmlEmbedFallbackMsg">
            ${
              crossOrigin
                ? "Jika pratinjau tidak tampil atau diblokir oleh situs eksternal, gunakan tombol Buka di Tab Baru."
                : "Peta belajar interaktif aktif. Klik Layar Penuh atau Buka di Tab Baru untuk tampilan lebih lega."
            }
          </span>
          <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="rich-link">Buka di Tab Baru ↗</a>
        </div>
      </div>
    `;
  }

  if (tipe === "html") {
    return `
      <div class="interactive-stage-card">
        <div class="stage-big-icon">🧩</div>
        <span class="eyebrow-pill">HTML Interaktif</span>
        <h3>${escapeHtml(mat.judul)}</h3>
        ${
          safeUrl
            ? `<p>Pratinjau embed dinonaktifkan untuk materi ini. Klik tombol di bawah untuk membuka halaman interaktif di tab baru.</p>
               <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
                 <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">🚀 Buka Halaman HTML ↗</a>
                 <button type="button" id="btnCopyMateriUrl" class="btn btn-secondary">📋 Salin URL</button>
               </div>`
            : `<p>Tautan file HTML interaktif belum tersedia. Silakan cek catatan materi di bawah.</p>`
        }
      </div>
    `;
  }

  // 1. VIDEO YOUTUBE (CLICK-TO-PLAY THUMBNAIL)
  if (tipe === "video") {
    const ytId = extractYouTubeId(mat.url);
    if (ytId) {
      const thumbUrl = `https://i.ytimg.com/vi/${encodeURIComponent(ytId)}/hqdefault.jpg`;
      return `
        <div id="ytPlayerBox" class="video-frame-16x9">
          <button type="button" id="btnYtClickToPlay" class="yt-click-poster" data-ytid="${escapeHtml(ytId)}" aria-label="Putar Video ${escapeHtml(mat.judul)}">
            <img src="${thumbUrl}" alt="Thumbnail ${escapeHtml(mat.judul)}" />
            <span class="yt-poster-overlay">
              <span class="yt-play-circle">▶</span>
              <span class="yt-play-caption">Klik untuk Memutar Video</span>
            </span>
          </button>
        </div>
      `;
    }
    return `
      <div class="interactive-stage-card">
        <div class="stage-big-icon">🎬</div>
        <h3>Tautan Video Eksternal</h3>
        <p>Video ini menggunakan tautan di luar format standar YouTube. Klik tombol di bawah untuk memutarnya di tab baru.</p>
        <a href="${escapeHtml(mat.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">▶ Buka Video di Tab Baru ↗</a>
      </div>
    `;
  }

  // 2. GOOGLE DRIVE PREVIEW
  if (tipe === "drive") {
    const previewUrl = buildGoogleDrivePreviewUrl(mat.url);
    return `
      <div class="drive-frame-wrap">
        <iframe
          src="${escapeHtml(previewUrl)}"
          title="Pratinjau ${escapeHtml(mat.judul)}"
          allow="autoplay; fullscreen"
          allowfullscreen
        ></iframe>
      </div>
    `;
  }

  // 3. FILE UNDUHAN (DENGAN MODAL KONFIRMASI)
  if (tipe === "file") {
    return `
      <div class="interactive-stage-card">
        <div class="stage-big-icon">📥</div>
        <span class="eyebrow-pill">File Praktik &amp; Aset Unduhan</span>
        <h3>${escapeHtml(mat.judul)}</h3>
        <p>Pastikan perangkat Anda memiliki ruang penyimpanan cukup. Klik tombol di bawah untuk mengonfirmasi dan mengunduh file materi ini.</p>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
          <button type="button" id="btnTriggerFileDownload" class="btn btn-primary">📥 Unduh File Materi</button>
          ${mat.url ? `<button type="button" id="btnCopyMateriUrl" class="btn btn-secondary">📋 Salin Tautan</button>` : ""}
        </div>
      </div>
    `;
  }

  // 4. LINK / TOOLS INTERAKTIF
  if (tipe === "link") {
    const hasUrl = Boolean(safeUrl);
    let hostLabel = safeUrl || "";
    try { if (hasUrl) hostLabel = new URL(safeUrl, window.location.href).hostname; } catch {}
    return `
      <div class="interactive-stage-card">
        <div class="stage-big-icon">🔗</div>
        <span class="eyebrow-pill">Tools &amp; Tautan Interaktif</span>
        <h3>${escapeHtml(mat.judul)}</h3>
        ${
          hasUrl
            ? `<p>Akses tools, aplikasi praktik, atau sumber daya eksternal melalui tautan resmi berikut: <code>${escapeHtml(hostLabel)}</code></p>
               <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
                 <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">🚀 Buka Tools / Link ↗</a>
                 <button type="button" id="btnCopyMateriUrl" class="btn btn-secondary">📋 Salin URL</button>
               </div>`
            : `<p>Baca panduan lengkap dan tautan praktik di bagian <strong>Catatan &amp; Ringkasan Materi</strong> di bawah ini.</p>`
        }
      </div>
    `;
  }

  // 5. TEKS / ARTIKEL
  return `
    <div class="article-reader-stage">
      <div class="article-reader-head">
        <span class="eyebrow-pill">📝 Materi Teks &amp; Panduan</span>
        <button type="button" id="btnCopyArticleText" class="btn btn-secondary btn-xs">📋 Salin Isi Teks</button>
      </div>
      ${buildMateriImageHtml(mat, true)}
      <div class="article-reader-body">
        ${mat.deskripsi ? formatRichTextHtml(mat.deskripsi) : "<em>Belum ada isi teks untuk materi ini.</em>"}
      </div>
      ${
        safeUrl
          ? `<div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border-glass);">
               <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">🔗 Buka Referensi Tambahan ↗</a>
             </div>`
          : ""
      }
    </div>
  `;
}

function openFileDownloadConfirmModal(mat) {
  openModal({
    title: "Konfirmasi Unduh File Materi",
    bodyHtml: `
      <p style="margin:0 0 10px;color:var(--text-soft);font-size:14px;line-height:1.6;">
        Anda akan mengunduh atau membuka file materi:<br/>
        <strong>${escapeHtml(mat.judul)}</strong>
      </p>
      <div class="code-chip" style="display:block;padding:10px;word-break:break-all;font-weight:500;">
        ${escapeHtml(mat.url || "Tautan belum tersedia")}
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelDlModal">Batal</button>
      <a href="${escapeHtml(mat.url || "#")}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" id="btnConfirmDlModal">📥 Lanjut Unduh Sekarang ↗</a>
    `
  });

  document.getElementById("btnCancelDlModal")?.addEventListener("click", closeModal);
  document.getElementById("btnConfirmDlModal")?.addEventListener("click", () => {
    setTimeout(closeModal, 150);
  });
}
