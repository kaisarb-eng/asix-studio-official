// =============================================================================
// ASIX STUDIO OFFICIAL — Asix Library, Asix Today, Asix Tools, Testimoni & FAQ
// (Tahap 3 Aktif Penuh — Terhubung Cloud Firestore + Saklar Publik/Member)
// =============================================================================

import { isActiveMember, isSuperAdmin, getAuthState, triggerGoogleLogin } from "./auth.js";
import { getSiteSettings } from "./theme.js";
import { trackEvent } from "./analytics.js";
import {
  fetchContentsForUser,
  fetchPublicCollection,
  submitMemberTestimonial
} from "./firebase.js";
import {
  escapeHtml,
  normalizeImageUrl,
  formatRichTextHtml,
  formatDateIndo,
  buildWaLink,
  showToast,
  openModal,
  closeModal
} from "./utils.js";

const PANEL_CONFIG = {
  library: {
    pill: "📚 Asix Library",
    title: "Hasil Karya",
    desc: "Referensi karya member, jadikan inspirasi untuk memulai berkarya.",
    icon: "📚",
    ctaLabel: "Lihat Detail",
    linkLabel: "🚀 Buka Demo / Link ↗"
  },
  today: {
    pill: "📰 Asix Today",
    title: "Update dan Info Terbaru",
    desc: "Kabar terbaru seputar rilis fitur, modul, tips AI, dan info resmi dari ASIX STUDIO.",
    icon: "📰",
    ctaLabel: "Baca Artikel",
    linkLabel: "🔗 Sumber / Tautan ↗"
  },
  tools: {
    pill: "🛠️ Asix Tools",
    title: "Asix Serba-Serbi",
    desc: "Berbagai tools gratis, skill AI, dan game interaktif siap pakai dari ASIX STUDIO.",
    icon: "🛠️",
    ctaLabel: "Lihat Detail",
    linkLabel: "🚀 Buka Tools Sekarang ↗"
  }
};

// =============================================================================
// ENTRY POINT ROUTE: #/library, #/today, #/tools, #/faq (+ optional /:itemId)
// =============================================================================

export async function renderContentPanel(mountEl, panelKey = "library", itemIdParam = "") {
  mountEl.innerHTML = `
    <div class="container page-loading">
      <div class="spinner"></div>
      <p>Memuat konten ASIX STUDIO...</p>
    </div>
  `;

  try {
    if (panelKey === "faq") {
      await renderFaqPage(mountEl);
      return;
    }
    await renderVisualHubPage(mountEl, panelKey, itemIdParam);
  } catch (err) {
    console.error("Content panel error:", err);
    mountEl.innerHTML = `
      <section class="stage-placeholder-page">
        <div class="container">
          <div class="stage-card">
            <span class="eyebrow-pill">⚠️ Gagal Memuat</span>
            <h1>Kendala Koneksi</h1>
            <p>${escapeHtml(err.message)}</p>
            <button type="button" class="btn btn-primary btn-sm" id="btnRetryContent">Coba Lagi</button>
          </div>
        </div>
      </section>
    `;
    document.getElementById("btnRetryContent")?.addEventListener("click", () => {
      renderContentPanel(mountEl, panelKey, itemIdParam);
    });
  }
}

// =============================================================================
// VIEW 1: ASIX LIBRARY / ASIX TODAY / ASIX TOOLS
// =============================================================================

async function renderVisualHubPage(mountEl, panelKey, itemIdParam = "") {
  const cfg = PANEL_CONFIG[panelKey] || PANEL_CONFIG.library;
  const loggedIn = isActiveMember();
  const adminMode = isSuperAdmin();

  const allAllowed = await fetchContentsForUser(loggedIn);
  const items = allAllowed.filter((c) => c.panel === panelKey && c.status === "terbit");

  const categories = [...new Set(items.map((i) => i.kategori).filter(Boolean))];
  const state = {
    search: "",
    kategori: "semua",
    akses: "semua"
  };

  mountEl.innerHTML = `
    <section class="content-hub-section">
      <div class="container">
        <div class="academy-banner">
          <div>
            <span class="eyebrow-pill">${cfg.pill}</span>
            <h1>${escapeHtml(cfg.title)}</h1>
            <p>${escapeHtml(cfg.desc)}</p>
          </div>
          <div class="academy-banner-actions">
            ${
              adminMode
                ? `<a href="#/admin" class="btn btn-secondary btn-sm">⚙️ Kelola Konten di Admin</a>`
                : `<span class="badge badge-member" style="padding:8px 14px;">${items.length} Konten Tersedia</span>`
            }
          </div>
        </div>

        ${
          !loggedIn && (panelKey === "library" || panelKey === "tools")
            ? `
              <div class="member-unlock-strip">
                <div>
                  <strong>🔒 Punya Akun Member Asix?</strong>
                  <p>Masuk dengan Google untuk langsung membuka koleksi eksklusif <strong>Khusus Member</strong> di ${escapeHtml(cfg.pill)}.</p>
                </div>
                <button type="button" id="btnContentLogin" class="btn btn-primary btn-sm">Masuk dengan Google</button>
              </div>
            `
            : ""
        }

        <div class="academy-filter-bar">
          <input id="inpContentSearch" class="academy-search-input" type="search" placeholder="Cari judul, topik, atau ringkasan..." />
          <div class="filter-chips" id="contentCategoryChips">
            <button type="button" class="filter-chip active" data-kat="semua">Semua (${items.length})</button>
            ${categories
              .map((kat) => `<button type="button" class="filter-chip" data-kat="${escapeHtml(kat)}">${escapeHtml(kat)}</button>`)
              .join("")}
          </div>
        </div>

        ${
          loggedIn
            ? `
              <div class="filter-chips" id="contentAccessChips" style="margin-bottom:18px;">
                <button type="button" class="filter-chip active" data-akses="semua">Semua Akses</button>
                <button type="button" class="filter-chip" data-akses="publik">🌐 Publik</button>
                <button type="button" class="filter-chip" data-akses="member_only">🔒 Khusus Member</button>
              </div>
            `
            : ""
        }

        <div id="contentGridContainer" class="cards-grid-3"></div>
      </div>
    </section>
  `;

  document.getElementById("btnContentLogin")?.addEventListener("click", triggerGoogleLogin);

  const paintGrid = () => {
    const grid = document.getElementById("contentGridContainer");
    if (!grid) return;

    const q = state.search.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (state.kategori !== "semua" && item.kategori !== state.kategori) return false;
      if (state.akses !== "semua" && item.akses !== state.akses) return false;
      if (!q) return true;
      return `${item.judul || ""} ${item.ringkasan || ""} ${item.isi || ""} ${item.kategori || ""}`.toLowerCase().includes(q);
    });

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="empty-state-box" style="grid-column:1 / -1;">
          <strong>Belum ada konten ditemukan</strong>
          <p>${items.length === 0 ? `Konten ${cfg.pill} belum ditambahkan atau masih menunggu migrasi CSV di Panel Super Admin.` : "Coba kata kunci pencarian atau kategori lainnya."}</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = filtered
      .map((item) => {
        const coverSrc = normalizeImageUrl(item.cover_url);
        const isMemberOnly = item.akses === "member_only";
        const coverHtml = coverSrc
          ? `<img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(item.judul)}" loading="lazy" />`
          : `<div class="cover-placeholder"><span class="cover-icon">${cfg.icon}</span><span>${escapeHtml(item.judul)}</span></div>`;

        const hideOverlayBadges = panelKey === "library" || panelKey === "tools";
        const overlayBadgesHtml = hideOverlayBadges
          ? ""
          : `
              <div class="cover-badges">
                <span class="badge">${escapeHtml(item.kategori || "Umum")}</span>
                <span class="badge ${isMemberOnly ? "badge-member" : "badge-public"}">
                  ${isMemberOnly ? "🔒 Khusus Member" : "🌐 Publik"}
                </span>
              </div>
            `;
        return `
          <article class="media-card">
            <div class="media-cover">
              ${coverHtml}
              ${overlayBadgesHtml}
            </div>
            <div class="media-body">
              <div class="content-card-meta">
                <span>${item.tanggal ? `📅 ${escapeHtml(formatDateIndo(item.tanggal))}` : ""}</span>
                <span>${escapeHtml(item.id)}</span>
              </div>
              <h3>${escapeHtml(item.judul)}</h3>
              <p>${escapeHtml(item.ringkasan || (item.isi || "").slice(0, 140))}</p>
              <div class="content-card-actions">
                <button type="button" class="btn btn-primary btn-sm" data-read-content="${escapeHtml(item.id)}">
                  ${escapeHtml(cfg.ctaLabel)} →
                </button>
                ${
                  item.link
                    ? `<a href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" title="Buka Tautan">↗</a>`
                    : ""
                }
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    grid.querySelectorAll("[data-read-content]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = items.find((i) => i.id === btn.dataset.readContent);
        if (found) openContentReaderModal(found, cfg);
      });
    });
  };

  document.getElementById("inpContentSearch")?.addEventListener("input", (e) => {
    state.search = e.target.value;
    paintGrid();
  });

  document.querySelectorAll("#contentCategoryChips .filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.kategori = chip.dataset.kat;
      document.querySelectorAll("#contentCategoryChips .filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      paintGrid();
    });
  });

  document.querySelectorAll("#contentAccessChips .filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.akses = chip.dataset.akses;
      document.querySelectorAll("#contentAccessChips .filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      paintGrid();
    });
  });

  paintGrid();

  // Jika user datang dari link spesifik (misal #/library/KNT-0016 dari Home), buka modal otomatis
  if (itemIdParam) {
    const deepItem = items.find((i) => i.id === itemIdParam);
    if (deepItem) {
      openContentReaderModal(deepItem, cfg);
    }
  }
}

function openContentReaderModal(item, cfg) {
  trackEvent({ type: "content_view", targetId: item.id, targetLabel: `${item.panel}: ${item.judul}`, member: getAuthState().member });
  const coverSrc = normalizeImageUrl(item.cover_url);
  const isMemberOnly = item.akses === "member_only";
  const bodyContent = item.isi || item.ringkasan || "Belum ada detail teks.";

  openModal({
    title: item.judul || "Detail Konten",
    size: "lg",
    bodyHtml: `
      ${coverSrc ? `<div class="reader-cover-wrap"><img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(item.judul)}" /></div>` : ""}
      <div class="reader-meta-pills">
        <span class="badge">${escapeHtml(item.kategori || "Umum")}</span>
        <span class="badge ${isMemberOnly ? "badge-member" : "badge-public"}">
          ${isMemberOnly ? "🔒 Khusus Member" : "🌐 Publik"}
        </span>
        ${item.tanggal ? `<span class="code-chip">📅 ${escapeHtml(formatDateIndo(item.tanggal))}</span>` : ""}
      </div>
      ${item.ringkasan && item.isi && item.ringkasan !== item.isi ? `<p style="margin:0 0 12px;font-weight:600;color:var(--text-main);font-size:14.5px;">${escapeHtml(item.ringkasan)}</p>` : ""}
      <div class="reader-content-body">${formatRichTextHtml(bodyContent)}</div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCopyReaderText">📋 Salin Teks</button>
      ${
        item.link
          ? `<a href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">${escapeHtml(cfg.linkLabel)}</a>`
          : `<button type="button" class="btn btn-primary btn-sm" id="btnCloseReaderOk">Tutup</button>`
      }
    `
  });

  document.getElementById("btnCloseReaderOk")?.addEventListener("click", closeModal);
  document.getElementById("btnCopyReaderText")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(`${item.judul}\n\n${bodyContent}${item.link ? `\n\nLink: ${item.link}` : ""}`);
      showToast("Teks konten berhasil disalin!", "success");
    } catch {
      showToast("Gagal menyalin otomatis.", "info");
    }
  });
}

// =============================================================================
// VIEW 2: HALAMAN FAQ LENGKAP (SEARCH + FILTER CHIP UMUM / PER MODUL + ACCORDION)
// =============================================================================

async function renderFaqPage(mountEl) {
  const [faqsRaw, modulsRaw] = await Promise.all([
    fetchPublicCollection("faqs"),
    fetchPublicCollection("moduls")
  ]);

  const faqs = faqsRaw
    .filter((f) => f.status !== "nonaktif")
    .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999));

  const modulNameMap = new Map(modulsRaw.map((m) => [m.id, m.nama_modul]));
  const faqModulIds = [...new Set(faqs.map((f) => String(f.modul_id || "").trim()).filter(Boolean))].sort();

  const settings = getSiteSettings();
  const waHref = buildWaLink(settings.wa_number, "Halo Admin ASIX STUDIO, saya ingin bertanya lebih lanjut mengenai Asix Academy / Asix Store.");

  const state = {
    search: "",
    filter: "semua" // semua | umum | MOD-xxx
  };

  mountEl.innerHTML = `
    <section class="content-hub-section">
      <div class="container">
        <div class="academy-banner">
          <div>
            <span class="eyebrow-pill">❓ Pusat Bantuan</span>
            <h1>FAQ — Pertanyaan yang Sering Diajukan</h1>
            <p>Temukan jawaban cepat seputar pendaftaran kelas Asix Academy, login Google, akses seumur hidup, hingga pembelian produk digital.</p>
          </div>
          <div class="academy-banner-actions">
            ${
              isSuperAdmin()
                ? `<a href="#/admin" class="btn btn-secondary btn-sm">⚙️ Kelola FAQ di Admin</a>`
                : `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">💬 Tanya Admin WA ↗</a>`
            }
          </div>
        </div>

        <div class="academy-filter-bar">
          <input id="inpFaqSearch" class="academy-search-input" type="search" placeholder="Cari pertanyaan atau kata kunci..." />
          <div class="filter-chips" id="faqFilterChips">
            <button type="button" class="filter-chip active" data-faq-filter="semua">Semua (${faqs.length})</button>
            <button type="button" class="filter-chip" data-faq-filter="umum">Umum (${faqs.filter((f) => !f.modul_id).length})</button>
            ${faqModulIds
              .map((mid) => {
                const label = modulNameMap.get(mid) ? `${mid} — ${modulNameMap.get(mid).slice(0, 22)}${modulNameMap.get(mid).length > 22 ? "…" : ""}` : mid;
                return `<button type="button" class="filter-chip" data-faq-filter="${escapeHtml(mid)}">${escapeHtml(label)}</button>`;
              })
              .join("")}
          </div>
        </div>

        <div id="faqAccordionContainer" class="faq-list"></div>

        <div class="faq-support-banner">
          <div>
            <h3>Masih ada pertanyaan yang belum terjawab?</h3>
            <p>Tim ASIX STUDIO siap membantu Anda langsung via WhatsApp resmi <strong>${escapeHtml(settings.wa_number)}</strong> (${escapeHtml(settings.jam_layanan)}).</p>
          </div>
          <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">💬 Chat WhatsApp Admin ↗</a>
        </div>
      </div>
    </section>
  `;

  const paintFaq = () => {
    const box = document.getElementById("faqAccordionContainer");
    if (!box) return;

    const q = state.search.trim().toLowerCase();
    const filtered = faqs.filter((f) => {
      const mid = String(f.modul_id || "").trim();
      if (state.filter === "umum" && mid) return false;
      if (state.filter !== "semua" && state.filter !== "umum" && mid !== state.filter) return false;
      if (!q) return true;
      return `${f.pertanyaan || ""} ${f.jawaban || ""} ${mid}`.toLowerCase().includes(q);
    });

    if (filtered.length === 0) {
      box.innerHTML = `
        <div class="empty-state-box">
          <strong>Pertanyaan tidak ditemukan</strong>
          <p>${faqs.length === 0 ? "Belum ada FAQ yang diterbitkan. Anda bisa langsung import faq.csv di Panel Super Admin." : "Coba ubah kata kunci pencarian atau pilih filter Semua."}</p>
        </div>
      `;
      return;
    }

    box.innerHTML = filtered
      .map((f, idx) => {
        const mid = String(f.modul_id || "").trim();
        const tag = mid ? `<span class="code-chip" style="margin-right:8px;">${escapeHtml(mid)}</span>` : "";
        return `
          <div class="faq-item ${idx === 0 ? "open" : ""}">
            <button type="button" class="faq-trigger" aria-expanded="${idx === 0 ? "true" : "false"}">
              <span>${tag}${escapeHtml(f.pertanyaan)}</span>
              <span class="faq-chevron" aria-hidden="true">▾</span>
            </button>
            <div class="faq-answer">
              <div class="faq-answer-inner">${formatRichTextHtml(f.jawaban)}</div>
            </div>
          </div>
        `;
      })
      .join("");

    box.querySelectorAll(".faq-trigger").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = btn.closest(".faq-item");
        const isOpen = item.classList.toggle("open");
        btn.setAttribute("aria-expanded", String(isOpen));
      });
    });
  };

  document.getElementById("inpFaqSearch")?.addEventListener("input", (e) => {
    state.search = e.target.value;
    paintFaq();
  });

  document.querySelectorAll("#faqFilterChips .filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.filter = chip.dataset.faqFilter;
      document.querySelectorAll("#faqFilterChips .filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      paintFaq();
    });
  });

  paintFaq();
}

// =============================================================================
// MODAL KIRIM TESTIMONI MEMBER (STATUS OTOMATIS: PENDING -> MODERASI ADMIN)
// =============================================================================

export function openTestimonialModal() {
  if (!isActiveMember()) {
    showToast("Silakan login dengan Google sebagai Member Asix untuk menulis testimoni.", "info");
    return;
  }

  const member = getAuthState().member;

  openModal({
    title: "✍️ Tulis Testimoni Member Asix",
    bodyHtml: `
      <p style="margin:0 0 14px;font-size:13.5px;color:var(--text-muted);">
        Bagikan pengalaman belajar Anda bersama ASIX STUDIO. Testimoni yang dikirim akan ditinjau singkat oleh Admin sebelum tampil di halaman Home.
      </p>
      <form id="formMemberTestimonial">
        <div class="field">
          <label for="tFieldNama">Nama Tampil *</label>
          <input id="tFieldNama" type="text" value="${escapeHtml(member?.nama || "")}" placeholder="Nama Anda" required />
        </div>
        <div class="field">
          <label for="tFieldAsal">Kota / Profesi *</label>
          <input id="tFieldAsal" type="text" placeholder="Contoh: Surabaya • Content Creator" required />
        </div>
        <div class="field" style="margin-bottom:0;">
          <label for="tFieldIsi">Pengalaman &amp; Testimoni Anda *</label>
          <textarea id="tFieldIsi" placeholder="Ceritakan manfaat yang paling terasa setelah belajar atau menggunakan produk ASIX STUDIO..." required style="min-height:110px;"></textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelTestiModal">Batal</button>
      <button type="submit" form="formMemberTestimonial" class="btn btn-primary btn-sm" id="btnSubmitTestiModal">🚀 Kirim Testimoni</button>
    `
  });

  document.getElementById("btnCancelTestiModal")?.addEventListener("click", closeModal);

  document.getElementById("formMemberTestimonial")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nama = document.getElementById("tFieldNama").value.trim();
    const asal = document.getElementById("tFieldAsal").value.trim();
    const isi = document.getElementById("tFieldIsi").value.trim();

    if (isi.length < 10) {
      showToast("Tulis testimoni minimal 10 karakter ya.", "error");
      return;
    }

    const btn = document.getElementById("btnSubmitTestiModal");
    btn.disabled = true;
    btn.textContent = "Mengirim...";

    try {
      await submitMemberTestimonial({
        nama,
        asal,
        isi,
        email: member?.email || ""
      });
      closeModal();
      showToast("Terima kasih! Testimoni Anda dikirim dan menunggu persetujuan Admin.", "success", 4500);
    } catch (err) {
      showToast(`Gagal mengirim testimoni: ${err.message}`, "error");
      btn.disabled = false;
      btn.textContent = "🚀 Kirim Testimoni";
    }
  });
}
