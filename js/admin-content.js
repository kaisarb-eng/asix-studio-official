// =============================================================================
// ASIX STUDIO OFFICIAL — Modul Super Admin Tahap 3:
// 1. CRUD Konten (Asix Library, Asix Today, Asix Tools + Saklar Publik/Member)
// 2. Moderasi Testimoni Member (Pending / Terbit / Sembunyi)
// 3. CRUD FAQ (Umum & per Modul + Urutan ↑↓)
// 4. Import Migrasi CSV 1-Klik (modul.csv, materi.csv, konten.csv, faq.csv)
// =============================================================================

import {
  fetchAllContentsAdmin,
  saveContentDoc,
  deleteContentDoc,
  fetchAllTestimonialsAdmin,
  saveTestimonialAdmin,
  updateTestimonialStatus,
  deleteTestimonialDoc,
  fetchAllFaqs,
  saveFaqDoc,
  deleteFaqDoc,
  fetchAllModuls,
  saveModulDoc,
  saveMateriDoc,
  syncModulCurriculumSummary,
  swapSortOrder
} from "./firebase.js";
import { uploadImageToStorage } from "./storage.js";
import {
  escapeHtml,
  normalizeImageUrl,
  formatBytes,
  formatDateIndo,
  generateNextCode,
  parseCsvText,
  showToast,
  openModal,
  closeModal
} from "./utils.js";

const PANEL_LABEL = {
  library: "📚 Asix Library",
  today: "📰 Asix Today",
  tools: "🛠️ Asix Tools"
};

const contentAdminState = {
  subTab: "contents", // contents | testimonials | faqs
  contents: [],
  testimonials: [],
  faqs: [],
  moduls: [],
  // Filters
  panelFilter: "semua",
  contentSearch: "",
  testiFilter: "semua",
  faqFilter: "semua"
};

// =============================================================================
// TAB UTAMA: KONTEN, TESTIMONI & FAQ (3 SUB-TABS)
// =============================================================================

export async function renderContentAndTestiAdminTab(panelEl) {
  const [contents, testimonials, faqs, moduls] = await Promise.all([
    fetchAllContentsAdmin(),
    fetchAllTestimonialsAdmin(),
    fetchAllFaqs(),
    fetchAllModuls()
  ]);

  contentAdminState.contents = contents;
  contentAdminState.testimonials = testimonials;
  contentAdminState.faqs = faqs;
  contentAdminState.moduls = moduls;

  const pendingTestiCount = testimonials.filter((t) => t.status === "pending").length;

  panelEl.innerHTML = `
    <div class="admin-subtabs" id="contentAdminSubtabs">
      <button type="button" class="admin-subtab-btn ${contentAdminState.subTab === "contents" ? "active" : ""}" data-subtab="contents">
        📚 Library / Today / Tools (${contents.length})
      </button>
      <button type="button" class="admin-subtab-btn ${contentAdminState.subTab === "testimonials" ? "active" : ""}" data-subtab="testimonials">
        💬 Moderasi Testimoni (${testimonials.length})
        ${pendingTestiCount > 0 ? `<span class="pending-dot-count">${pendingTestiCount}</span>` : ""}
      </button>
      <button type="button" class="admin-subtab-btn ${contentAdminState.subTab === "faqs" ? "active" : ""}" data-subtab="faqs">
        ❓ Kelola FAQ (${faqs.length})
      </button>
    </div>
    <div id="contentSubTabBody"></div>
  `;

  panelEl.querySelectorAll("#contentAdminSubtabs .admin-subtab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      contentAdminState.subTab = btn.dataset.subtab;
      renderContentAndTestiAdminTab(panelEl);
    });
  });

  const subBody = document.getElementById("contentSubTabBody");
  if (contentAdminState.subTab === "contents") {
    renderContentsSubTab(subBody, panelEl);
  } else if (contentAdminState.subTab === "testimonials") {
    renderTestimonialsSubTab(subBody, panelEl);
  } else {
    renderFaqsSubTab(subBody, panelEl);
  }
}

// -----------------------------------------------------------------------------
// SUB-TAB A: CRUD KONTEN (LIBRARY / TODAY / TOOLS)
// -----------------------------------------------------------------------------

function renderContentsSubTab(subBody, parentPanelEl) {
  subBody.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>Kelola Asix Library, Asix Today &amp; Asix Tools</h2>
        <p class="admin-sub" style="margin-bottom:0;">Atur kartu visual, upload cover Cloudinary, dan saklar akses <strong>🌐 Publik</strong> vs <strong>🔒 Khusus Member</strong>.</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btnAddContentItem">+ Tambah Konten</button>
    </div>

    <div class="admin-toolbar">
      <input id="inpAdminContentSearch" class="admin-search" type="search" placeholder="Cari judul, kategori, atau isi..." value="${escapeHtml(contentAdminState.contentSearch)}" />
      <select id="selAdminPanelFilter" class="admin-filter-select">
        <option value="semua" ${contentAdminState.panelFilter === "semua" ? "selected" : ""}>Semua Panel</option>
        <option value="library" ${contentAdminState.panelFilter === "library" ? "selected" : ""}>📚 Asix Library</option>
        <option value="today" ${contentAdminState.panelFilter === "today" ? "selected" : ""}>📰 Asix Today</option>
        <option value="tools" ${contentAdminState.panelFilter === "tools" ? "selected" : ""}>🛠️ Asix Tools</option>
      </select>
    </div>

    <div id="adminContentsList" class="admin-list"></div>
  `;

  document.getElementById("btnAddContentItem")?.addEventListener("click", () => {
    openContentModal(null, parentPanelEl);
  });

  document.getElementById("inpAdminContentSearch")?.addEventListener("input", (e) => {
    contentAdminState.contentSearch = e.target.value;
    paintAdminContentsList(parentPanelEl);
  });

  document.getElementById("selAdminPanelFilter")?.addEventListener("change", (e) => {
    contentAdminState.panelFilter = e.target.value;
    paintAdminContentsList(parentPanelEl);
  });

  paintAdminContentsList(parentPanelEl);
}

function paintAdminContentsList(parentPanelEl) {
  const box = document.getElementById("adminContentsList");
  if (!box) return;

  const q = contentAdminState.contentSearch.trim().toLowerCase();
  const filtered = contentAdminState.contents.filter((c) => {
    if (contentAdminState.panelFilter !== "semua" && c.panel !== contentAdminState.panelFilter) return false;
    if (!q) return true;
    return `${c.id} ${c.judul || ""} ${c.kategori || ""} ${c.ringkasan || ""}`.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    box.innerHTML = `
      <div class="empty-state-box">
        <strong>Belum ada konten di filter ini</strong>
        <p>Klik <strong>+ Tambah Konten</strong> atau gunakan tab <strong>📥 Migrasi CSV</strong> untuk mengimpor <code>konten.csv</code> sekaligus.</p>
      </div>
    `;
    return;
  }

  box.innerHTML = filtered
    .map((c) => {
      const thumbSrc = normalizeImageUrl(c.cover_url);
      const isMemberOnly = c.akses === "member_only";
      return `
        <article class="admin-item-card">
          <div class="admin-item-main">
            <div class="admin-item-thumb">
              ${thumbSrc ? `<img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(c.judul)}" loading="lazy" />` : "📄"}
            </div>
            <div class="admin-item-info">
              <div class="admin-item-title-row">
                <span class="code-chip">${escapeHtml(c.id)}</span>
                <span class="code-chip">${PANEL_LABEL[c.panel] || escapeHtml(c.panel)}</span>
                <strong>${escapeHtml(c.judul)}</strong>
                <span class="pill-status ${isMemberOnly ? "pill-admin" : "pill-preview"}">
                  ${isMemberOnly ? "🔒 Khusus Member" : "🌐 Publik"}
                </span>
                <span class="pill-status ${c.status === "terbit" ? "pill-aktif" : "pill-nonaktif"}">
                  ${c.status === "terbit" ? "Terbit" : "Draft"}
                </span>
              </div>
              <div class="admin-meta-row">
                <span>🏷️ ${escapeHtml(c.kategori || "Umum")}</span>
                ${c.tanggal ? `<span>📅 ${escapeHtml(formatDateIndo(c.tanggal))}</span>` : ""}
                ${c.link ? `<span>🔗 Ada Link</span>` : ""}
              </div>
            </div>
          </div>

          <div class="admin-item-actions">
            <button type="button" class="btn btn-secondary btn-xs" data-toggle-akses="${escapeHtml(c.id)}" title="Ganti Akses Publik / Member">
              ${isMemberOnly ? "🌐 Jadikan Publik" : "🔒 Khusus Member"}
            </button>
            <button type="button" class="btn btn-secondary btn-xs" data-edit-cnt="${escapeHtml(c.id)}">✏️</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-cnt="${escapeHtml(c.id)}">🗑️</button>
          </div>
        </article>
      `;
    })
    .join("");

  box.querySelectorAll("[data-toggle-akses]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const item = contentAdminState.contents.find((c) => c.id === btn.dataset.toggleAkses);
      if (!item) return;
      btn.disabled = true;
      const nextAkses = item.akses === "member_only" ? "publik" : "member_only";
      try {
        await saveContentDoc(item.id, { ...item, akses: nextAkses }, false);
        showToast(`Akses "${item.judul}" diubah ke ${nextAkses === "publik" ? "Publik" : "Khusus Member"}.`, "success");
        await renderContentAndTestiAdminTab(parentPanelEl);
      } catch (err) {
        showToast(`Gagal ubah akses: ${err.message}`, "error");
        btn.disabled = false;
      }
    });
  });

  box.querySelectorAll("[data-edit-cnt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = contentAdminState.contents.find((c) => c.id === btn.dataset.editCnt);
      if (item) openContentModal(item, parentPanelEl);
    });
  });

  box.querySelectorAll("[data-del-cnt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = contentAdminState.contents.find((c) => c.id === btn.dataset.delCnt);
      if (item) confirmDeleteContent(item, parentPanelEl);
    });
  });
}

function openContentModal(existing = null, parentPanelEl) {
  const isEdit = Boolean(existing);
  const autoId = isEdit
    ? existing.id
    : generateNextCode(contentAdminState.contents.map((c) => c.id), "KNT-", 4);
  const todayIso = new Date().toISOString().slice(0, 10);
  const previewSrc = normalizeImageUrl(existing?.cover_url || "");

  openModal({
    title: isEdit ? `Edit Konten — ${existing.id}` : "Tambah Konten Baru",
    size: "lg",
    bodyHtml: `
      <form id="formContentModal">
        <div class="form-grid-2">
          <div class="field">
            <label for="cId">Kode Konten (Otomatis)</label>
            <input id="cId" type="text" value="${escapeHtml(autoId)}" readonly />
          </div>
          <div class="field">
            <label for="cPanel">Panel Tujuan *</label>
            <select id="cPanel">
              <option value="library" ${(existing?.panel || "library") === "library" ? "selected" : ""}>📚 Asix Library</option>
              <option value="today" ${existing?.panel === "today" ? "selected" : ""}>📰 Asix Today</option>
              <option value="tools" ${existing?.panel === "tools" ? "selected" : ""}>🛠️ Asix Tools</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label for="cJudul">Judul Konten *</label>
          <input id="cJudul" type="text" value="${escapeHtml(existing?.judul || "")}" placeholder="Contoh: Asix Rental Mobil Custom" required />
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="cKategori">Kategori</label>
            <input id="cKategori" type="text" value="${escapeHtml(existing?.kategori || "")}" placeholder="Contoh: Web App, Update AI, Tools Gratis" />
          </div>
          <div class="field">
            <label for="cTanggal">Tanggal</label>
            <input id="cTanggal" type="date" value="${escapeHtml(existing?.tanggal || todayIso)}" />
          </div>
        </div>

        <div class="field">
          <label for="cRingkasan">Ringkasan Singkat (Tampil di Kartu)</label>
          <textarea id="cRingkasan" style="min-height:70px;" placeholder="1-2 kalimat menarik untuk ditampilkan di kartu katalog...">${escapeHtml(existing?.ringkasan || "")}</textarea>
        </div>

        <div class="field">
          <label for="cIsi">Isi Lengkap / Artikel / Panduan</label>
          <textarea id="cIsi" style="min-height:120px;" placeholder="Tulis penjelasan lengkap di sini...">${escapeHtml(existing?.isi || "")}</textarea>
        </div>

        <div class="field">
          <label for="cLink">Link Demo / Tools / Sumber Berita (Opsional)</label>
          <input id="cLink" type="url" value="${escapeHtml(existing?.link || "")}" placeholder="https://..." />
        </div>

        <div class="field">
          <label>Cover Gambar (Upload langsung dari Galeri → Cloudinary)</label>
          <div class="upload-inline">
            <div class="cover-upload-preview" id="cntCoverPreviewBox">
              ${previewSrc ? `<img src="${escapeHtml(previewSrc)}" alt="Cover" />` : "Belum ada cover"}
            </div>
            <div>
              <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                📤 Pilih Cover dari Galeri
                <input id="inpCntCoverFile" type="file" accept="image/*" style="display:none;" />
              </label>
              <input id="cCoverUrl" type="hidden" value="${escapeHtml(existing?.cover_url || "")}" />
              <div id="cntCoverStatus" class="field-hint" style="margin-top:6px;">Otomatis dikompres &lt; 200 KB ke Cloudinary.</div>
            </div>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field" style="margin-bottom:0;">
            <label for="cAkses">Hak Akses</label>
            <select id="cAkses">
              <option value="publik" ${(existing?.akses || "publik") === "publik" ? "selected" : ""}>🌐 Publik (Semua Pengunjung)</option>
              <option value="member_only" ${existing?.akses === "member_only" ? "selected" : ""}>🔒 Khusus Member Aktif</option>
            </select>
          </div>
          <div class="field" style="margin-bottom:0;">
            <label for="cStatus">Status Publikasi</label>
            <select id="cStatus">
              <option value="terbit" ${(existing?.status || "terbit") === "terbit" ? "selected" : ""}>Terbit</option>
              <option value="draft" ${existing?.status === "draft" ? "selected" : ""}>Draft (Sembunyi)</option>
            </select>
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelCntModal">Batal</button>
      <button type="submit" form="formContentModal" class="btn btn-primary btn-sm" id="btnSaveCntModal">💾 Simpan Konten</button>
    `
  });

  document.getElementById("btnCancelCntModal")?.addEventListener("click", closeModal);

  document.getElementById("inpCntCoverFile")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById("cntCoverStatus");
    const box = document.getElementById("cntCoverPreviewBox");
    if (statusEl) statusEl.textContent = "Mengompres & upload ke Cloudinary...";
    try {
      const res = await uploadImageToStorage(file);
      document.getElementById("cCoverUrl").value = res.url;
      if (box) box.innerHTML = `<img src="${escapeHtml(res.url)}" alt="Cover" />`;
      if (statusEl) statusEl.textContent = `✓ Terunggah (${formatBytes(res.compressedBytes)}) — klik Simpan Konten.`;
      showToast("Cover konten berhasil diunggah!", "success");
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("formContentModal")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnSaveCntModal");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";
    try {
      await saveContentDoc(
        document.getElementById("cId").value.trim(),
        {
          panel: document.getElementById("cPanel").value,
          judul: document.getElementById("cJudul").value.trim(),
          kategori: document.getElementById("cKategori").value.trim() || "Umum",
          tanggal: document.getElementById("cTanggal").value || todayIso,
          ringkasan: document.getElementById("cRingkasan").value.trim(),
          isi: document.getElementById("cIsi").value.trim(),
          link: document.getElementById("cLink").value.trim(),
          cover_url: document.getElementById("cCoverUrl").value.trim(),
          akses: document.getElementById("cAkses").value,
          status: document.getElementById("cStatus").value
        },
        !isEdit
      );
      closeModal();
      showToast(isEdit ? "Konten berhasil diperbarui!" : "Konten baru berhasil ditambahkan!", "success");
      await renderContentAndTestiAdminTab(parentPanelEl);
    } catch (err) {
      showToast(`Gagal menyimpan: ${err.message}`, "error");
      btn.disabled = false;
      btn.textContent = "💾 Simpan Konten";
    }
  });
}

function confirmDeleteContent(item, parentPanelEl) {
  openModal({
    title: `Hapus Konten ${item.id}?`,
    bodyHtml: `<p style="margin:0;color:var(--text-soft);font-size:14px;">Hapus <strong>${escapeHtml(item.judul)}</strong> secara permanen dari Firestore?</p>`,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelDelCnt">Batal</button>
      <button type="button" class="btn btn-danger btn-sm" id="btnConfirmDelCnt">🗑️ Ya, Hapus</button>
    `
  });
  document.getElementById("btnCancelDelCnt")?.addEventListener("click", closeModal);
  document.getElementById("btnConfirmDelCnt")?.addEventListener("click", async () => {
    try {
      await deleteContentDoc(item.id);
      closeModal();
      showToast("Konten berhasil dihapus.", "success");
      await renderContentAndTestiAdminTab(parentPanelEl);
    } catch (err) {
      showToast(`Gagal menghapus: ${err.message}`, "error");
    }
  });
}

// -----------------------------------------------------------------------------
// SUB-TAB B: MODERASI TESTIMONI MEMBER
// -----------------------------------------------------------------------------

function renderTestimonialsSubTab(subBody, parentPanelEl) {
  subBody.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>Moderasi Testimoni Member</h2>
        <p class="admin-sub" style="margin-bottom:0;">Tinjau testimoni masuk dari member sebelum tayang di Marquee Home.</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btnAddTestiAdmin">+ Tambah Testimoni</button>
    </div>

    <div class="admin-toolbar">
      <select id="selAdminTestiFilter" class="admin-filter-select">
        <option value="semua" ${contentAdminState.testiFilter === "semua" ? "selected" : ""}>Semua Status</option>
        <option value="pending" ${contentAdminState.testiFilter === "pending" ? "selected" : ""}>⏳ Menunggu Moderasi (Pending)</option>
        <option value="terbit" ${contentAdminState.testiFilter === "terbit" ? "selected" : ""}>✅ Terbit di Home</option>
        <option value="sembunyi" ${contentAdminState.testiFilter === "sembunyi" ? "selected" : ""}>🙈 Disembunyikan</option>
      </select>
    </div>

    <div id="adminTestiList" class="admin-list"></div>
  `;

  document.getElementById("btnAddTestiAdmin")?.addEventListener("click", () => {
    openAdminTestiModal(null, parentPanelEl);
  });

  document.getElementById("selAdminTestiFilter")?.addEventListener("change", (e) => {
    contentAdminState.testiFilter = e.target.value;
    paintAdminTestiList(parentPanelEl);
  });

  paintAdminTestiList(parentPanelEl);
}

function paintAdminTestiList(parentPanelEl) {
  const box = document.getElementById("adminTestiList");
  if (!box) return;

  const filtered = contentAdminState.testimonials.filter((t) => {
    if (contentAdminState.testiFilter !== "semua" && t.status !== contentAdminState.testiFilter) return false;
    return true;
  });

  if (filtered.length === 0) {
    box.innerHTML = `
      <div class="empty-state-box">
        <strong>Belum ada testimoni pada filter ini</strong>
        <p>Member aktif bisa mengirim testimoni dari Home, atau Anda bisa import dari <code>konten.csv</code> di tab Migrasi CSV.</p>
      </div>
    `;
    return;
  }

  box.innerHTML = filtered
    .map((t) => {
      const pillClass = t.status === "terbit" ? "pill-aktif" : t.status === "pending" ? "pill-pending" : "pill-sembunyi";
      const pillLabel = t.status === "terbit" ? "✅ Terbit" : t.status === "pending" ? "⏳ Pending" : "🙈 Sembunyi";
      return `
        <article class="admin-item-card">
          <div class="admin-item-info">
            <div class="admin-item-title-row">
              <span class="code-chip">${escapeHtml(t.id)}</span>
              <strong>${escapeHtml(t.nama || "Member Asix")}</strong>
              <span class="pill-status ${pillClass}">${pillLabel}</span>
            </div>
            <p style="margin:6px 0;font-size:13.5px;color:var(--text-soft);">“${escapeHtml(t.isi)}”</p>
            <div class="admin-meta-row">
              <span>📍 ${escapeHtml(t.asal || "Member Asix")}</span>
              ${t.email ? `<span>📧 ${escapeHtml(t.email)}</span>` : ""}
              ${t.tanggal ? `<span>📅 ${escapeHtml(formatDateIndo(t.tanggal))}</span>` : ""}
            </div>
          </div>

          <div class="admin-item-actions">
            ${
              t.status !== "terbit"
                ? `<button type="button" class="btn btn-primary btn-xs" data-set-testi-status="terbit" data-tid="${escapeHtml(t.id)}">✅ Terbitkan</button>`
                : `<button type="button" class="btn btn-secondary btn-xs" data-set-testi-status="sembunyi" data-tid="${escapeHtml(t.id)}">🙈 Sembunyikan</button>`
            }
            <button type="button" class="btn btn-secondary btn-xs" data-edit-tid="${escapeHtml(t.id)}">✏️</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-tid="${escapeHtml(t.id)}">🗑️</button>
          </div>
        </article>
      `;
    })
    .join("");

  box.querySelectorAll("[data-set-testi-status]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const newStatus = btn.dataset.setTestiStatus;
      try {
        await updateTestimonialStatus(btn.dataset.tid, newStatus);
        showToast(newStatus === "terbit" ? "Testimoni diterbitkan di Home!" : "Testimoni disembunyikan.", "success");
        await renderContentAndTestiAdminTab(parentPanelEl);
      } catch (err) {
        showToast(`Gagal ubah status: ${err.message}`, "error");
        btn.disabled = false;
      }
    });
  });

  box.querySelectorAll("[data-edit-tid]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = contentAdminState.testimonials.find((t) => t.id === btn.dataset.editTid);
      if (target) openAdminTestiModal(target, parentPanelEl);
    });
  });

  box.querySelectorAll("[data-del-tid]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = contentAdminState.testimonials.find((t) => t.id === btn.dataset.delTid);
      if (!target) return;
      openModal({
        title: "Hapus Testimoni?",
        bodyHtml: `<p style="margin:0;color:var(--text-soft);font-size:14px;">Hapus testimoni dari <strong>${escapeHtml(target.nama)}</strong>?</p>`,
        footerHtml: `
          <button type="button" class="btn btn-ghost btn-sm" id="btnCancelDelT">Batal</button>
          <button type="button" class="btn btn-danger btn-sm" id="btnConfirmDelT">🗑️ Hapus</button>
        `
      });
      document.getElementById("btnCancelDelT")?.addEventListener("click", closeModal);
      document.getElementById("btnConfirmDelT")?.addEventListener("click", async () => {
        await deleteTestimonialDoc(target.id);
        closeModal();
        showToast("Testimoni dihapus.", "success");
        await renderContentAndTestiAdminTab(parentPanelEl);
      });
    });
  });
}

function openAdminTestiModal(existing = null, parentPanelEl) {
  const isEdit = Boolean(existing);
  const autoId = isEdit
    ? existing.id
    : generateNextCode(contentAdminState.testimonials.map((t) => t.id), "TST-", 4);

  openModal({
    title: isEdit ? `Edit Testimoni — ${existing.id}` : "Tambah Testimoni Baru",
    bodyHtml: `
      <form id="formAdminTestiModal">
        <div class="form-grid-2">
          <div class="field">
            <label for="atNama">Nama *</label>
            <input id="atNama" type="text" value="${escapeHtml(existing?.nama || "")}" required />
          </div>
          <div class="field">
            <label for="atAsal">Kota / Profesi</label>
            <input id="atAsal" type="text" value="${escapeHtml(existing?.asal || "")}" placeholder="Contoh: Surabaya / Freelancer" />
          </div>
        </div>
        <div class="field">
          <label for="atIsi">Isi Testimoni *</label>
          <textarea id="atIsi" required style="min-height:100px;">${escapeHtml(existing?.isi || "")}</textarea>
        </div>
        <div class="field" style="margin-bottom:0;">
          <label for="atStatus">Status</label>
          <select id="atStatus">
            <option value="terbit" ${(existing?.status || "terbit") === "terbit" ? "selected" : ""}>✅ Terbit (Tampil di Home)</option>
            <option value="pending" ${existing?.status === "pending" ? "selected" : ""}>⏳ Pending</option>
            <option value="sembunyi" ${existing?.status === "sembunyi" ? "selected" : ""}>🙈 Sembunyi</option>
          </select>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelAt">Batal</button>
      <button type="submit" form="formAdminTestiModal" class="btn btn-primary btn-sm" id="btnSaveAt">💾 Simpan</button>
    `
  });

  document.getElementById("btnCancelAt")?.addEventListener("click", closeModal);
  document.getElementById("formAdminTestiModal")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnSaveAt");
    btn.disabled = true;
    try {
      await saveTestimonialAdmin(
        autoId,
        {
          nama: document.getElementById("atNama").value.trim(),
          asal: document.getElementById("atAsal").value.trim() || "Member Asix",
          isi: document.getElementById("atIsi").value.trim(),
          email: existing?.email || "",
          status: document.getElementById("atStatus").value,
          tanggal: existing?.tanggal || new Date().toISOString().slice(0, 10)
        },
        !isEdit
      );
      closeModal();
      showToast("Testimoni berhasil disimpan!", "success");
      await renderContentAndTestiAdminTab(parentPanelEl);
    } catch (err) {
      showToast(`Gagal simpan: ${err.message}`, "error");
      btn.disabled = false;
    }
  });
}

// -----------------------------------------------------------------------------
// SUB-TAB C: KELOLA FAQ (UMUM & PER MODUL + URUTAN ↑↓)
// -----------------------------------------------------------------------------

function renderFaqsSubTab(subBody, parentPanelEl) {
  subBody.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>Kelola FAQ (Umum &amp; Per Modul)</h2>
        <p class="admin-sub" style="margin-bottom:0;">FAQ kategori Umum otomatis muncul di Home dan halaman FAQ lengkap.</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btnAddFaqAdmin">+ Tambah FAQ</button>
    </div>

    <div class="admin-toolbar">
      <select id="selAdminFaqFilter" class="admin-filter-select">
        <option value="semua" ${contentAdminState.faqFilter === "semua" ? "selected" : ""}>Semua FAQ</option>
        <option value="umum" ${contentAdminState.faqFilter === "umum" ? "selected" : ""}>FAQ Umum</option>
        ${contentAdminState.moduls
          .map((m) => `<option value="${escapeHtml(m.id)}" ${contentAdminState.faqFilter === m.id ? "selected" : ""}>${escapeHtml(m.id)} — ${escapeHtml(m.nama_modul)}</option>`)
          .join("")}
      </select>
    </div>

    <div id="adminFaqsList" class="admin-list"></div>
  `;

  document.getElementById("btnAddFaqAdmin")?.addEventListener("click", () => {
    openAdminFaqModal(null, parentPanelEl);
  });

  document.getElementById("selAdminFaqFilter")?.addEventListener("change", (e) => {
    contentAdminState.faqFilter = e.target.value;
    paintAdminFaqsList(parentPanelEl);
  });

  paintAdminFaqsList(parentPanelEl);
}

function paintAdminFaqsList(parentPanelEl) {
  const box = document.getElementById("adminFaqsList");
  if (!box) return;

  const filtered = contentAdminState.faqs.filter((f) => {
    const mid = String(f.modul_id || "").trim();
    if (contentAdminState.faqFilter === "umum") return !mid;
    if (contentAdminState.faqFilter !== "semua") return mid === contentAdminState.faqFilter;
    return true;
  });

  if (filtered.length === 0) {
    box.innerHTML = `
      <div class="empty-state-box">
        <strong>Belum ada FAQ di filter ini</strong>
        <p>Klik <strong>+ Tambah FAQ</strong> atau import <code>faq.csv</code> di tab <strong>📥 Migrasi CSV</strong>.</p>
      </div>
    `;
    return;
  }

  const canReorder = contentAdminState.faqFilter === "semua";

  box.innerHTML = filtered
    .map((f, idx) => `
      <article class="admin-item-card">
        <div class="admin-item-info">
          <div class="admin-item-title-row">
            <span class="code-chip">#${Number(f.urutan) || idx + 1} • ${escapeHtml(f.id)}</span>
            <span class="code-chip">${f.modul_id ? escapeHtml(f.modul_id) : "Umum"}</span>
            <strong>${escapeHtml(f.pertanyaan)}</strong>
            <span class="pill-status ${f.status === "nonaktif" ? "pill-nonaktif" : "pill-aktif"}">
              ${f.status === "nonaktif" ? "Nonaktif" : "Aktif"}
            </span>
          </div>
          <p style="margin:6px 0 0;font-size:13px;color:var(--text-muted);">${escapeHtml((f.jawaban || "").slice(0, 170))}${(f.jawaban || "").length > 170 ? "…" : ""}</p>
        </div>

        <div class="admin-item-actions">
          ${
            canReorder
              ? `<div class="order-btns">
                   <button type="button" class="order-btn" data-move-faq="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                   <button type="button" class="order-btn" data-move-faq="down" data-idx="${idx}" ${idx === filtered.length - 1 ? "disabled" : ""}>↓</button>
                 </div>`
              : ""
          }
          <button type="button" class="btn btn-secondary btn-xs" data-edit-faq="${escapeHtml(f.id)}">✏️</button>
          <button type="button" class="btn btn-danger btn-xs" data-del-faq="${escapeHtml(f.id)}">🗑️</button>
        </div>
      </article>
    `)
    .join("");

  box.querySelectorAll("[data-move-faq]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.idx);
      const swapIdx = btn.dataset.moveFaq === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= filtered.length) return;
      btn.disabled = true;
      await swapSortOrder("faqs", filtered[idx], filtered[swapIdx]);
      showToast("Urutan FAQ diperbarui.", "success");
      await renderContentAndTestiAdminTab(parentPanelEl);
    });
  });

  box.querySelectorAll("[data-edit-faq]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = contentAdminState.faqs.find((f) => f.id === btn.dataset.editFaq);
      if (target) openAdminFaqModal(target, parentPanelEl);
    });
  });

  box.querySelectorAll("[data-del-faq]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = contentAdminState.faqs.find((f) => f.id === btn.dataset.delFaq);
      if (!target) return;
      openModal({
        title: `Hapus FAQ ${target.id}?`,
        bodyHtml: `<p style="margin:0;color:var(--text-soft);font-size:14px;">Hapus pertanyaan <strong>${escapeHtml(target.pertanyaan)}</strong>?</p>`,
        footerHtml: `
          <button type="button" class="btn btn-ghost btn-sm" id="btnCancelDelF">Batal</button>
          <button type="button" class="btn btn-danger btn-sm" id="btnConfirmDelF">🗑️ Hapus</button>
        `
      });
      document.getElementById("btnCancelDelF")?.addEventListener("click", closeModal);
      document.getElementById("btnConfirmDelF")?.addEventListener("click", async () => {
        await deleteFaqDoc(target.id);
        closeModal();
        showToast("FAQ dihapus.", "success");
        await renderContentAndTestiAdminTab(parentPanelEl);
      });
    });
  });
}

function openAdminFaqModal(existing = null, parentPanelEl) {
  const isEdit = Boolean(existing);
  const autoId = isEdit
    ? existing.id
    : generateNextCode(contentAdminState.faqs.map((f) => f.id), "FAQ-", 4);
  const nextUrutan = isEdit
    ? Number(existing.urutan) || 1
    : contentAdminState.faqs.reduce((m, f) => Math.max(m, Number(f.urutan) || 0), 0) + 1;

  openModal({
    title: isEdit ? `Edit FAQ — ${existing.id}` : "Tambah FAQ Baru",
    size: "lg",
    bodyHtml: `
      <form id="formAdminFaqModal">
        <div class="form-grid-2">
          <div class="field">
            <label for="afModul">Kategori / Modul Terkait</label>
            <select id="afModul">
              <option value="" ${!existing?.modul_id ? "selected" : ""}>Umum (Tampil di Home &amp; FAQ)</option>
              ${contentAdminState.moduls
                .map((m) => `<option value="${escapeHtml(m.id)}" ${existing?.modul_id === m.id ? "selected" : ""}>${escapeHtml(m.id)} — ${escapeHtml(m.nama_modul)}</option>`)
                .join("")}
            </select>
          </div>
          <div class="field">
            <label for="afUrutan">Urutan Tampil</label>
            <input id="afUrutan" type="number" min="1" value="${nextUrutan}" required />
          </div>
        </div>
        <div class="field">
          <label for="afPertanyaan">Pertanyaan *</label>
          <input id="afPertanyaan" type="text" value="${escapeHtml(existing?.pertanyaan || "")}" required />
        </div>
        <div class="field">
          <label for="afJawaban">Jawaban *</label>
          <textarea id="afJawaban" style="min-height:110px;" required>${escapeHtml(existing?.jawaban || "")}</textarea>
        </div>
        <div class="field" style="margin-bottom:0;">
          <label for="afStatus">Status</label>
          <select id="afStatus">
            <option value="aktif" ${(existing?.status || "aktif") === "aktif" ? "selected" : ""}>Aktif</option>
            <option value="nonaktif" ${existing?.status === "nonaktif" ? "selected" : ""}>Nonaktif</option>
          </select>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelAf">Batal</button>
      <button type="submit" form="formAdminFaqModal" class="btn btn-primary btn-sm" id="btnSaveAf">💾 Simpan FAQ</button>
    `
  });

  document.getElementById("btnCancelAf")?.addEventListener("click", closeModal);
  document.getElementById("formAdminFaqModal")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnSaveAf");
    btn.disabled = true;
    try {
      await saveFaqDoc(
        autoId,
        {
          modul_id: document.getElementById("afModul").value,
          pertanyaan: document.getElementById("afPertanyaan").value.trim(),
          jawaban: document.getElementById("afJawaban").value.trim(),
          urutan: Number(document.getElementById("afUrutan").value) || 1,
          status: document.getElementById("afStatus").value
        },
        !isEdit
      );
      closeModal();
      showToast("FAQ berhasil disimpan!", "success");
      await renderContentAndTestiAdminTab(parentPanelEl);
    } catch (err) {
      showToast(`Gagal simpan FAQ: ${err.message}`, "error");
      btn.disabled = false;
    }
  });
}

// =============================================================================
// TAB BARU: IMPORT MIGRASI CSV 1-KLIK (ASIX ACADEMY LAMA -> FIRESTORE)
// =============================================================================

export async function renderCsvMigrationTab(panelEl) {
  const existingModuls = await fetchAllModuls();
  const existingModulIds = new Set(existingModuls.map((m) => m.id));

  panelEl.innerHTML = `
    <h2>📥 Import Migrasi CSV (Asix Academy Lama → Firestore)</h2>
    <p class="admin-sub">
      Upload langsung file CSV hasil export Google Sheet lama. Data otomatis dirapikan, dipetakan ke koleksi Firestore baru, dan kurikulum disinkronkan otomatis.
    </p>

    <div class="csv-grid">
      <!-- 1. MODUL.CSV -->
      <article class="csv-card">
        <div class="csv-card-head">
          <h3>1. Import <code>modul.csv</code></h3>
          <span class="code-chip">${existingModuls.length} Modul Ada</span>
        </div>
        <p>Menambahkan modul lama (misal <code>MOD-004</code> s/d <code>MOD-006</code>). Status <em>draft</em> otomatis masuk sebagai <code>nonaktif</code>.</p>
        <label class="switch-row" style="margin-bottom:0;font-size:12.5px;">
          <input id="chkSkipExistingModul" type="checkbox" checked />
          <span>Aman: Lewati modul yang sudah ada (cover Cloudinary &amp; harga MOD-001 s/d 003 tidak tertimpa)</span>
        </label>
        <label class="btn btn-primary btn-sm" style="cursor:pointer;">
          📂 Pilih File modul.csv
          <input id="inpCsvModul" type="file" accept=".csv,text/csv" style="display:none;" />
        </label>
        <div id="logCsvModul" class="csv-log-box">Siap membaca file <code>DB Asix Academy 2026 - modul.csv</code>.</div>
      </article>

      <!-- 2. MATERI.CSV -->
      <article class="csv-card">
        <div class="csv-card-head">
          <h3>2. Import <code>materi.csv</code></h3>
          <span class="pill-status pill-aktif">Auto Sync Kurikulum</span>
        </div>
        <p>Mengimpor semua materi (video, file, link, teks, bab, urutan, dan saklar <code>is_preview</code>) lalu langsung menyinkronkan sidebar kurikulum ke setiap modul.</p>
        <label class="btn btn-primary btn-sm" style="cursor:pointer;">
          📂 Pilih File materi.csv
          <input id="inpCsvMateri" type="file" accept=".csv,text/csv" style="display:none;" />
        </label>
        <div id="logCsvMateri" class="csv-log-box">Siap membaca file <code>DB Asix Academy 2026 - materi.csv</code>.</div>
      </article>

      <!-- 3. KONTEN.CSV -->
      <article class="csv-card">
        <div class="csv-card-head">
          <h3>3. Import <code>konten.csv</code></h3>
          <span class="pill-status pill-preview">Auto Split 4 Panel</span>
        </div>
        <p>Otomatis memisahkan <code>library</code> → Library, <code>today</code> → Today, <code>others</code> → <strong>Asix Tools</strong>, dan <code>testimoni</code> → <strong>Testimoni</strong>.</p>
        <div class="field" style="margin-bottom:0;">
          <label for="selCsvKontenAkses" style="font-size:12px;">Hak Akses Default untuk Library/Today/Tools</label>
          <select id="selCsvKontenAkses">
            <option value="publik" selected>🌐 Publik (Bisa diubah 1-klik kapan saja)</option>
            <option value="member_only">🔒 Khusus Member</option>
          </select>
        </div>
        <label class="btn btn-primary btn-sm" style="cursor:pointer;">
          📂 Pilih File konten.csv
          <input id="inpCsvKonten" type="file" accept=".csv,text/csv" style="display:none;" />
        </label>
        <div id="logCsvKonten" class="csv-log-box">Siap membaca file <code>DB Asix Academy 2026 - konten.csv</code>.</div>
      </article>

      <!-- 4. FAQ.CSV -->
      <article class="csv-card">
        <div class="csv-card-head">
          <h3>4. Import <code>faq.csv</code></h3>
          <span class="code-chip">Umum + Modul</span>
        </div>
        <p>Mengimpor seluruh daftar pertanyaan &amp; jawaban FAQ lengkap dengan keterkaitan modulnya ke koleksi <code>faqs</code>.</p>
        <label class="btn btn-primary btn-sm" style="cursor:pointer;">
          📂 Pilih File faq.csv
          <input id="inpCsvFaq" type="file" accept=".csv,text/csv" style="display:none;" />
        </label>
        <div id="logCsvFaq" class="csv-log-box">Siap membaca file <code>DB Asix Academy 2026 - faq.csv</code>.</div>
      </article>
    </div>
  `;

  // 1. Handler modul.csv
  document.getElementById("inpCsvModul")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const log = document.getElementById("logCsvModul");
    const skipExisting = document.getElementById("chkSkipExistingModul")?.checked ?? true;
    log.textContent = `Membaca ${file.name}...`;

    try {
      const { headers, records } = parseCsvText(await file.text());
      if (!headers.includes("modul_id") || !headers.includes("nama_modul")) {
        throw new Error("Kolom wajib (modul_id, nama_modul) tidak ditemukan.");
      }

      let imported = 0;
      let skipped = 0;
      for (const r of records) {
        const mid = (r.modul_id || "").trim();
        if (!mid) continue;
        if (skipExisting && existingModulIds.has(mid)) {
          skipped += 1;
          continue;
        }
        const statusMapped = (r.status || "").toLowerCase() === "aktif" ? "aktif" : "nonaktif";
        await saveModulDoc(
          mid,
          {
            nama_modul: r.nama_modul || mid,
            deskripsi: r.deskripsi || "",
            preview_text: r.preview_text || "",
            cover_url: r.cover_url || "",
            harga_normal: Number(r.harga_normal) || 0,
            harga_promo: Number(r.harga_promo) || 0,
            checkout_url: r.checkout_url || "",
            urutan: Number(r.urutan) || 1,
            status: statusMapped
          },
          !existingModulIds.has(mid)
        );
        existingModulIds.add(mid);
        imported += 1;
      }

      log.innerHTML = `✅ <strong>Selesai!</strong> ${imported} modul diimpor, ${skipped} modul lama dilewati dengan aman.`;
      showToast(`Import modul.csv sukses (${imported} masuk, ${skipped} dilewati)!`, "success");
    } catch (err) {
      log.textContent = `❌ Error: ${err.message}`;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  // 2. Handler materi.csv
  document.getElementById("inpCsvMateri")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const log = document.getElementById("logCsvMateri");
    log.textContent = `Membaca ${file.name}...`;

    try {
      const { headers, records } = parseCsvText(await file.text());
      if (!headers.includes("materi_id") || !headers.includes("modul_id") || !headers.includes("judul")) {
        throw new Error("Kolom wajib (materi_id, modul_id, judul) tidak ditemukan.");
      }

      const affectedModuls = new Set();
      let count = 0;

      for (const r of records) {
        const matId = (r.materi_id || "").trim();
        const modId = (r.modul_id || "").trim();
        if (!matId || !modId) continue;

        const isPrev = ["true", "1", "ya", "yes"].includes(String(r.is_preview || "").toLowerCase());
        const tipeRaw = String(r.tipe || "video").toLowerCase();
        const tipe = ["video", "drive", "file", "link", "teks"].includes(tipeRaw) ? tipeRaw : "link";

        log.textContent = `Mengimpor materi ${count + 1}/${records.length} (${matId})...`;

        // Simpan dokumen materi langsung (sinkronisasi kurikulum dijalankan sekali per modul di akhir agar super cepat)
        await saveMateriDoc(
          matId,
          {
            modul_id: modId,
            bagian: r.bagian || "Materi Utama",
            judul: r.judul || matId,
            tipe,
            url: r.url || "",
            deskripsi: r.deskripsi || "",
            urutan: Number(r.urutan) || 1,
            is_preview: isPrev,
            status: (r.status || "").toLowerCase() === "nonaktif" ? "nonaktif" : "aktif"
          },
          true,
          true
        );
        affectedModuls.add(modId);
        count += 1;
      }

      log.textContent = `Menyinkronkan kurikulum untuk ${affectedModuls.size} modul...`;
      for (const mid of affectedModuls) {
        await syncModulCurriculumSummary(mid);
      }

      log.innerHTML = `✅ <strong>Selesai!</strong> ${count} materi berhasil diimpor &amp; kurikulum ${affectedModuls.size} modul (${[...affectedModuls].join(", ")}) tersinkron!`;
      showToast(`Import materi.csv sukses (${count} materi)!`, "success", 4500);
    } catch (err) {
      log.textContent = `❌ Error: ${err.message}`;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  // 3. Handler konten.csv
  document.getElementById("inpCsvKonten")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const log = document.getElementById("logCsvKonten");
    const defaultAkses = document.getElementById("selCsvKontenAkses")?.value || "publik";
    log.textContent = `Membaca ${file.name}...`;

    try {
      const { headers, records } = parseCsvText(await file.text());
      if (!headers.includes("konten_id") || !headers.includes("panel") || !headers.includes("judul")) {
        throw new Error("Kolom wajib (konten_id, panel, judul) tidak ditemukan.");
      }

      const counts = { library: 0, today: 0, tools: 0, testimoni: 0 };

      for (const r of records) {
        const cid = (r.konten_id || "").trim();
        const rawPanel = String(r.panel || "").trim().toLowerCase();
        if (!cid || !rawPanel) continue;

        if (rawPanel === "testimoni") {
          const st = String(r.status || "").toLowerCase() === "terbit" ? "terbit" : "pending";
          await saveTestimonialAdmin(
            cid,
            {
              nama: r.judul || "Member Asix",
              asal: r.kategori || "Member Asix",
              isi: r.isi || r.ringkasan || "",
              email: "",
              status: st,
              tanggal: r.tanggal || new Date().toISOString().slice(0, 10)
            },
            true
          );
          counts.testimoni += 1;
        } else {
          const mappedPanel = rawPanel === "others" ? "tools" : (["library", "today", "tools"].includes(rawPanel) ? rawPanel : "library");
          const st = String(r.status || "").toLowerCase() === "draft" ? "draft" : "terbit";
          await saveContentDoc(
            cid,
            {
              panel: mappedPanel,
              judul: r.judul || cid,
              ringkasan: r.ringkasan || "",
              isi: r.isi || r.ringkasan || "",
              cover_url: r.cover_url || "",
              link: r.link || "",
              kategori: r.kategori || "Umum",
              akses: defaultAkses,
              status: st,
              tanggal: r.tanggal || new Date().toISOString().slice(0, 10)
            },
            true
          );
          counts[mappedPanel] += 1;
        }
      }

      log.innerHTML = `✅ <strong>Selesai!</strong> Library: ${counts.library} • Today: ${counts.today} • Tools (dari others): ${counts.tools} • Testimoni: ${counts.testimoni}.`;
      showToast("Import konten.csv & testimoni sukses!", "success", 4500);
    } catch (err) {
      log.textContent = `❌ Error: ${err.message}`;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  // 4. Handler faq.csv
  document.getElementById("inpCsvFaq")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const log = document.getElementById("logCsvFaq");
    log.textContent = `Membaca ${file.name}...`;

    try {
      const { headers, records } = parseCsvText(await file.text());
      if (!headers.includes("faq_id") || !headers.includes("pertanyaan")) {
        throw new Error("Kolom wajib (faq_id, pertanyaan) tidak ditemukan.");
      }

      let count = 0;
      for (const r of records) {
        const fid = (r.faq_id || "").trim();
        if (!fid || !r.pertanyaan) continue;
        await saveFaqDoc(
          fid,
          {
            modul_id: r.modul_id || "",
            pertanyaan: r.pertanyaan,
            jawaban: r.jawaban || "",
            urutan: Number(r.urutan) || 1,
            status: (r.status || "").toLowerCase() === "nonaktif" ? "nonaktif" : "aktif"
          },
          true
        );
        count += 1;
      }

      log.innerHTML = `✅ <strong>Selesai!</strong> ${count} pertanyaan FAQ berhasil diimpor ke Firestore.`;
      showToast(`Import faq.csv sukses (${count} FAQ)!`, "success");
    } catch (err) {
      log.textContent = `❌ Error: ${err.message}`;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });
}
