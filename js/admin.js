// =============================================================================
// ASIX STUDIO OFFICIAL — Panel Super Admin (Tahap 2A)
// Aktif Penuh: Dashboard Ringkas, Kelola Member (1 Pintu), Kelola Asix Academy
// (CRUD Modul & Materi + Upload Cover Cloudinary + Auto Sync Kurikulum),
// serta Pengaturan Website & Tema.
// =============================================================================

import { APP_CONFIG, THEME_PRESETS } from "./config.js";
import { getSiteSettings, applySiteTheme } from "./theme.js";
import { isSuperAdmin, getAuthState, triggerGoogleLogin, refreshAuthHeader } from "./auth.js";
import {
  saveSiteSettings,
  fetchPublicCollection,
  fetchAllOrdersAdmin,
  fetchTrafficSummary,
  fetchAllMembers,
  saveMemberDoc,
  deleteMemberDoc,
  fetchAllModuls,
  saveModulDoc,
  deleteModulWithMateris,
  fetchAllMateris,
  fetchMaterisByModul,
  saveMateriDoc,
  deleteMateriDoc,
  swapSortOrder
} from "./firebase.js";
import { uploadImageToStorage } from "./storage.js";
import { renderContentAndTestiAdminTab, renderCsvMigrationTab } from "./admin-content.js";
import { renderStoreAdminTab, setStoreAdminSubTab } from "./admin-store.js";
import { renderAnalyticsAdminTab } from "./admin-analytics.js";
import {
  escapeHtml,
  showToast,
  formatBytes,
  formatRupiah,
  formatDateShort,
  generateNextCode,
  buildWaLink,
  normalizeImageUrl,
  openModal,
  closeModal
} from "./utils.js";

const MATERI_TIPE_META = {
  video: { label: "Video YouTube", icon: "🎬", placeholder: "https://www.youtube.com/watch?v=..." },
  drive: { label: "Google Drive Preview", icon: "📁", placeholder: "https://drive.google.com/file/d/.../view" },
  file: { label: "File Unduhan", icon: "📥", placeholder: "https://drive.google.com/uc?export=download&id=... atau link ZIP/PDF" },
  link: { label: "Link / Tools Interaktif", icon: "🔗", placeholder: "https://... atau /materi/...html" },
  html: { label: "HTML Interaktif (Embed)", icon: "🧩", placeholder: "/materi/workflow-webapp-hybrid-asix-studio.html atau https://..." },
  teks: { label: "Teks / Artikel", icon: "📝", placeholder: "(Opsional) Link referensi tambahan" }
};

// State lokal Admin Panel
const adminState = {
  activeTab: "dashboard",
  // Cache data Tahap 2A
  members: [],
  moduls: [],
  materis: [],
  // Filter Member
  memberSearch: "",
  memberStatusFilter: "semua",
  memberRoleFilter: "semua",
  // Academy Sub-View: null = daftar modul, string modulId = kelola materi modul tsb
  selectedModulId: null,
  modulSearch: "",
  modulStatusFilter: "semua"
};

let currentMountEl = null;

// =============================================================================
// RENDER SHELL UTAMA PANEL SUPER ADMIN
// =============================================================================

export async function renderAdminPage(mountEl) {
  currentMountEl = mountEl;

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

  const tabs = [
    { key: "dashboard", label: "📊 Dashboard" },
    { key: "analytics", label: "📈 Log Aktivitas" },
    { key: "members", label: "👥 Kelola Member" },
    { key: "academy", label: "🎓 Asix Academy" },
    { key: "store", label: "🛒 Store & Kasir POS" },
    { key: "content", label: "📚 Konten, Testi & FAQ" },
    { key: "migrate", label: "📥 Migrasi CSV" },
    { key: "settings", label: "⚙️ Pengaturan & Tema" }
  ];

  mountEl.innerHTML = `
    <section class="admin-wrap">
      <div class="container">
        <div class="admin-layout">
          <aside class="admin-sidebar" aria-label="Menu Super Admin">
            <div class="admin-sidebar-title">🔒 Super Admin</div>
            ${tabs
              .map((tab) => `
                <button type="button" class="admin-nav-btn ${adminState.activeTab === tab.key ? "active" : ""}" data-tab="${tab.key}">
                  <span>${tab.label}</span>
                </button>
              `)
              .join("")}
          </aside>
          <div class="admin-panel" id="adminPanelBody">
            <div class="page-loading" style="min-height:240px;">
              <div class="spinner"></div>
              <p>Memuat data panel admin...</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;

  document.querySelectorAll(".admin-nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      adminState.activeTab = btn.dataset.tab;
      if (adminState.activeTab !== "academy") {
        adminState.selectedModulId = null;
      }
      renderAdminPage(mountEl);
    });
  });

  await renderActiveTabBody();
}

async function renderActiveTabBody() {
  const panelEl = document.getElementById("adminPanelBody");
  if (!panelEl) return;

  try {
    if (adminState.activeTab === "dashboard") {
      await renderDashboardTab(panelEl);
    } else if (adminState.activeTab === "analytics") {
      await renderAnalyticsAdminTab(panelEl);
    } else if (adminState.activeTab === "members") {
      await renderMembersTab(panelEl);
    } else if (adminState.activeTab === "academy") {
      await renderAcademyTab(panelEl);
    } else if (adminState.activeTab === "settings") {
      if (adminState.moduls.length === 0) {
        try { adminState.moduls = await fetchAllModuls(); } catch {}
      }
      renderSettingsTab(panelEl, getSiteSettings());
    } else if (adminState.activeTab === "store") {
      await renderStoreAdminTab(panelEl);
    } else if (adminState.activeTab === "content") {
      await renderContentAndTestiAdminTab(panelEl);
    } else if (adminState.activeTab === "migrate") {
      await renderCsvMigrationTab(panelEl);
    }
  } catch (err) {
    console.error("Admin render error:", err);
    panelEl.innerHTML = `
      <div class="empty-state-box">
        <strong>Gagal memuat data</strong>
        <p>${escapeHtml(err.message)}</p>
        <button type="button" class="btn btn-secondary btn-sm" id="btnRetryAdminTab">Coba Muat Ulang</button>
      </div>
    `;
    document.getElementById("btnRetryAdminTab")?.addEventListener("click", () => renderActiveTabBody());
  }
}

function renderUpcomingTab(panelEl, title, stageLabel, desc) {
  panelEl.innerHTML = `
    <span class="eyebrow-pill">${escapeHtml(stageLabel)}</span>
    <h2 style="margin-top:12px;">${escapeHtml(title)}</h2>
    <p class="admin-sub">${escapeHtml(desc)}</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <button type="button" class="btn btn-primary btn-sm" data-jump-tab="academy">🎓 Buka Asix Academy</button>
      <button type="button" class="btn btn-secondary btn-sm" data-jump-tab="members">👥 Buka Kelola Member</button>
      <button type="button" class="btn btn-ghost btn-sm" data-jump-tab="settings">⚙️ Pengaturan Website</button>
    </div>
  `;
  panelEl.querySelectorAll("[data-jump-tab]").forEach((b) => {
    b.addEventListener("click", () => {
      adminState.activeTab = b.dataset.jumpTab;
      renderAdminPage(currentMountEl);
    });
  });
}

// =============================================================================
// TAB 1: DASHBOARD RINGKAS (LIVE STATS)
// =============================================================================

async function renderDashboardTab(panelEl) {
  const [members, moduls, materis, products, testimonials, faqs, orders, trafficSummary] = await Promise.all([
    fetchAllMembers(),
    fetchAllModuls(),
    fetchAllMateris(),
    fetchPublicCollection("products"),
    fetchPublicCollection("testimonials", "status", "terbit"),
    fetchPublicCollection("faqs"),
    fetchAllOrdersAdmin(),
    fetchTrafficSummary()
  ]);
  const siteSettings = getSiteSettings();
  const displayVisits = (trafficSummary.total_visits || 0) + (Number(siteSettings.traffic_offset) || 0);

  adminState.members = members;
  adminState.moduls = moduls;

  const activeMembers = members.filter((m) => m.status === "aktif").length;
  const activeModuls = moduls.filter((m) => m.status !== "nonaktif").length;
  const activeMateris = materis.filter((m) => m.status !== "nonaktif").length;
  const totalOmzet = orders
    .filter((o) => o.status === "selesai")
    .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const pendingOrders = orders.filter((o) => o.status === "menunggu_verifikasi").length;

  panelEl.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>Dashboard Super Admin</h2>
        <p class="admin-sub" style="margin-bottom:0;">Ringkasan real-time ekosistem ASIX STUDIO Official (Academy, Store, POS &amp; Konten).</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-sm" id="btnQuickOpenPos">🧾 Kasir POS</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnQuickOpenAnalytics">📈 Log Trafik</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnQuickOpenReport">📊 Laporan Jual</button>
        <a href="#/qr" class="btn btn-ghost btn-sm">📱 QR Code PNG</a>
      </div>
    </div>

    <div class="admin-stats-grid">
      <div class="stat-box"><small>Total Kunjungan</small><strong>${displayVisits.toLocaleString("id-ID")}</strong></div>
      <div class="stat-box"><small>Omzet Lunas (Online+POS)</small><strong style="font-size:18px;">${formatRupiah(totalOmzet)}</strong></div>
      <div class="stat-box"><small>Pesanan Pending</small><strong>${pendingOrders}</strong></div>
      <div class="stat-box"><small>Member Aktif</small><strong>${activeMembers}</strong></div>
      <div class="stat-box"><small>Modul / Materi</small><strong>${activeModuls} / ${activeMateris}</strong></div>
      <div class="stat-box"><small>Produk Store</small><strong>${products.length}</strong></div>
      <div class="stat-box"><small>Testimoni / FAQ</small><strong>${testimonials.length} / ${faqs.length}</strong></div>
    </div>

    <div class="form-section">
      <h3>🎉 ASIX STUDIO Official — Semua Modul Aktif Penuh (Tahap 0 – Tahap 5 FINAL)</h3>
      <p style="margin:0;color:var(--text-soft);font-size:14px;line-height:1.7;">
        ✅ <strong>Asix Academy (LMS):</strong> Katalog, Ruang Belajar, 5 Tipe Materi, Preview Publik aman Rules, Progress Real-Time &amp; Member 1 Pintu.<br/>
        ✅ <strong>Asix Store &amp; Kasir POS:</strong> Katalog, Keranjang Global, Checkout Hybrid (QRIS/Transfer + Upload Bukti + WA), Lacak Pesanan, Verifikasi Admin, Kasir POS Manual, Cetak Struk 58mm &amp; Invoice A4.<br/>
        ✅ <strong>Asix Library, Today, Tools, Testimoni, FAQ &amp; QR Code:</strong> Saklar Publik/Member, Migrasi CSV 1-Klik, Mode Gelap/Terang, serta Halaman <code>#/qr</code> untuk unduh PNG Story WA (9:16) &amp; Poster Cetak.
      </p>
    </div>
  `;

  document.getElementById("btnQuickOpenPos")?.addEventListener("click", () => {
    setStoreAdminSubTab("pos");
    adminState.activeTab = "store";
    renderAdminPage(currentMountEl);
  });

  document.getElementById("btnQuickOpenAnalytics")?.addEventListener("click", () => {
    adminState.activeTab = "analytics";
    renderAdminPage(currentMountEl);
  });

  document.getElementById("btnQuickOpenReport")?.addEventListener("click", () => {
    setStoreAdminSubTab("report");
    adminState.activeTab = "store";
    renderAdminPage(currentMountEl);
  });

  document.getElementById("btnQuickAddMember")?.addEventListener("click", () => {
    adminState.activeTab = "members";
    renderAdminPage(currentMountEl).then(() => openMemberModal(null));
  });

  document.getElementById("btnQuickAddModul")?.addEventListener("click", () => {
    adminState.activeTab = "academy";
    adminState.selectedModulId = null;
    renderAdminPage(currentMountEl).then(() => openModulModal(null));
  });
}

// =============================================================================
// TAB 2: KELOLA MEMBER (1 PINTU)
// =============================================================================

async function renderMembersTab(panelEl) {
  const [members, moduls] = await Promise.all([fetchAllMembers(), fetchAllModuls()]);
  adminState.members = members;
  adminState.moduls = moduls;

  panelEl.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>Kelola Member (1 Pintu)</h2>
        <p class="admin-sub" style="margin-bottom:0;">Tambah akun Gmail member dan atur centang akses modul langsung di 1 modal tunggal.</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btnAddMember">+ Tambah Member</button>
    </div>

    <div class="admin-toolbar">
      <input id="inpMemberSearch" class="admin-search" type="search" placeholder="Cari nama, Gmail, WA, atau ID Member..." value="${escapeHtml(adminState.memberSearch)}" />
      <select id="selMemberStatus" class="admin-filter-select">
        <option value="semua" ${adminState.memberStatusFilter === "semua" ? "selected" : ""}>Semua Status</option>
        <option value="aktif" ${adminState.memberStatusFilter === "aktif" ? "selected" : ""}>Aktif</option>
        <option value="nonaktif" ${adminState.memberStatusFilter === "nonaktif" ? "selected" : ""}>Nonaktif</option>
      </select>
      <select id="selMemberRole" class="admin-filter-select">
        <option value="semua" ${adminState.memberRoleFilter === "semua" ? "selected" : ""}>Semua Peran</option>
        <option value="member" ${adminState.memberRoleFilter === "member" ? "selected" : ""}>Member</option>
        <option value="super_admin" ${adminState.memberRoleFilter === "super_admin" ? "selected" : ""}>Super Admin</option>
      </select>
    </div>

    <div id="memberListContainer" class="admin-list"></div>
  `;

  document.getElementById("btnAddMember")?.addEventListener("click", () => openMemberModal(null));

  document.getElementById("inpMemberSearch")?.addEventListener("input", (e) => {
    adminState.memberSearch = e.target.value;
    paintMemberList();
  });
  document.getElementById("selMemberStatus")?.addEventListener("change", (e) => {
    adminState.memberStatusFilter = e.target.value;
    paintMemberList();
  });
  document.getElementById("selMemberRole")?.addEventListener("change", (e) => {
    adminState.memberRoleFilter = e.target.value;
    paintMemberList();
  });

  paintMemberList();
}

function paintMemberList() {
  const box = document.getElementById("memberListContainer");
  if (!box) return;

  const myEmail = (getAuthState().member?.email || "").toLowerCase();
  const q = adminState.memberSearch.trim().toLowerCase();
  const modulMap = new Map(adminState.moduls.map((m) => [m.id, m.nama_modul]));

  const filtered = adminState.members.filter((m) => {
    if (adminState.memberStatusFilter !== "semua" && m.status !== adminState.memberStatusFilter) return false;
    if (adminState.memberRoleFilter !== "semua" && m.role !== adminState.memberRoleFilter) return false;
    if (!q) return true;
    const hay = `${m.member_id || ""} ${m.nama || ""} ${m.email || ""} ${m.whatsapp || ""}`.toLowerCase();
    return hay.includes(q);
  });

  if (filtered.length === 0) {
    box.innerHTML = `
      <div class="empty-state-box">
        <strong>Belum ada data member yang cocok</strong>
        <p>Klik tombol <strong>+ Tambah Member</strong> untuk mendaftarkan Gmail member baru.</p>
      </div>
    `;
    return;
  }

  box.innerHTML = filtered
    .map((m) => {
      const isSelf = (m.email || m.id || "").toLowerCase() === myEmail;
      const ownedIds = Array.isArray(m.modul_ids) ? m.modul_ids : [];
      const ownedNames = ownedIds.map((id) => modulMap.get(id) || id);
      const modulLabel = m.role === "super_admin"
        ? "Akses Penuh (Semua Modul)"
        : ownedIds.length > 0
          ? `${ownedIds.length} Modul (${ownedNames.slice(0, 2).join(", ")}${ownedNames.length > 2 ? ", ..." : ""})`
          : "0 Modul dibuka";

      const waHref = m.whatsapp
        ? buildWaLink(
            m.whatsapp,
            `Halo ${m.nama || "Teman Asix"}, akun Member Asix Anda (${m.email}) sudah aktif! Silakan login di ${APP_CONFIG.domain} menggunakan tombol Masuk.`
          )
        : "";

      return `
        <article class="admin-item-card">
          <div class="admin-item-info">
            <div class="admin-item-title-row">
              <span class="code-chip">${escapeHtml(m.member_id || "MBR")}</span>
              <strong>${escapeHtml(m.nama || "Tanpa Nama")}</strong>
              <span class="pill-status ${m.status === "aktif" ? "pill-aktif" : "pill-nonaktif"}">
                ${m.status === "aktif" ? "● Aktif" : "● Nonaktif"}
              </span>
              ${m.role === "super_admin" ? `<span class="pill-status pill-admin">🔒 Super Admin</span>` : ""}
              ${isSelf ? `<span class="code-chip">Akun Anda</span>` : ""}
            </div>
            <div class="admin-meta-row">
              <span>📧 ${escapeHtml(m.email || m.id)}</span>
              <span>📱 ${escapeHtml(m.whatsapp || "—")}</span>
              <span>🎓 ${escapeHtml(modulLabel)}</span>
              <span>🕒 Login terakhir: ${escapeHtml(formatDateShort(m.last_login))}</span>
            </div>
          </div>
          <div class="admin-item-actions">
            ${waHref ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-xs" title="Kirim info login ke WA">💬 WA</a>` : ""}
            <button type="button" class="btn btn-secondary btn-xs" data-edit-member="${escapeHtml(m.id)}">✏️ Edit &amp; Modul</button>
            ${
              isSelf
                ? ""
                : `<button type="button" class="btn btn-danger btn-xs" data-del-member="${escapeHtml(m.id)}">🗑️</button>`
            }
          </div>
        </article>
      `;
    })
    .join("");

  box.querySelectorAll("[data-edit-member]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = adminState.members.find((m) => m.id === btn.dataset.editMember);
      if (target) openMemberModal(target);
    });
  });

  box.querySelectorAll("[data-del-member]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = adminState.members.find((m) => m.id === btn.dataset.delMember);
      if (target) confirmDeleteMember(target);
    });
  });
}

function openMemberModal(existingMember = null) {
  const isEdit = Boolean(existingMember);
  const myEmail = (getAuthState().member?.email || "").toLowerCase();
  const isSelf = isEdit && (existingMember.email || existingMember.id || "").toLowerCase() === myEmail;

  const autoId = isEdit
    ? (existingMember.member_id || generateNextCode(adminState.members.map((m) => m.member_id), "MBR-", 4))
    : generateNextCode(adminState.members.map((m) => m.member_id), "MBR-", 4);

  const selectedModuls = new Set(Array.isArray(existingMember?.modul_ids) ? existingMember.modul_ids : []);

  const modulChecklistHtml = adminState.moduls.length === 0
    ? `<p class="field-hint" style="margin:0;">Belum ada modul di Asix Academy. Buat modul dulu di tab <strong>Asix Academy</strong> agar muncul di daftar centang ini.</p>`
    : `
      <div class="modul-checklist-grid" id="memberModulChecklist">
        ${adminState.moduls
          .map((mod) => `
            <label class="modul-check-item">
              <input type="checkbox" name="member_modul_ids" value="${escapeHtml(mod.id)}" ${selectedModuls.has(mod.id) ? "checked" : ""} />
              <span>
                <strong>${escapeHtml(mod.nama_modul)}</strong>
                <small>${escapeHtml(mod.id)} • ${mod.status === "nonaktif" ? "Nonaktif" : "Aktif"}</small>
              </span>
            </label>
          `)
          .join("")}
      </div>
    `;

  openModal({
    title: isEdit ? `Edit Member — ${existingMember.nama || existingMember.email}` : "Tambah Member Baru (1 Pintu)",
    size: "lg",
    bodyHtml: `
      <form id="formMemberModal">
        <div class="form-grid-2">
          <div class="field">
            <label for="mFieldId">ID Member (Otomatis)</label>
            <input id="mFieldId" type="text" value="${escapeHtml(autoId)}" readonly />
          </div>
          <div class="field">
            <label for="mFieldNama">Nama Lengkap *</label>
            <input id="mFieldNama" type="text" placeholder="Contoh: Budi Santoso" value="${escapeHtml(existingMember?.nama || "")}" required />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="mFieldEmail">Email Gmail (ID Login Google) *</label>
            <input id="mFieldEmail" type="email" placeholder="contoh@gmail.com" value="${escapeHtml(existingMember?.email || existingMember?.id || "")}" ${isEdit ? "readonly" : "required"} />
            <span class="field-hint">${isEdit ? "Email adalah ID dokumen login; jika ganti email, tambah member baru." : "Wajib Gmail aktif yang dipakai member saat klik Masuk dengan Google."}</span>
          </div>
          <div class="field">
            <label for="mFieldWa">No. WhatsApp</label>
            <input id="mFieldWa" type="text" placeholder="0812-3456-7890" value="${escapeHtml(existingMember?.whatsapp || "")}" />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="mFieldStatus">Status Akses</label>
            <select id="mFieldStatus" ${isSelf ? "disabled" : ""}>
              <option value="aktif" ${(existingMember?.status || "aktif") === "aktif" ? "selected" : ""}>Aktif (Bisa Login)</option>
              <option value="nonaktif" ${existingMember?.status === "nonaktif" ? "selected" : ""}>Nonaktif (Diblokir Login)</option>
            </select>
          </div>
          <div class="field">
            <label for="mFieldRole">Peran Akun</label>
            <select id="mFieldRole" ${isSelf ? "disabled" : ""}>
              <option value="member" ${(existingMember?.role || "member") === "member" ? "selected" : ""}>Member</option>
              <option value="super_admin" ${existingMember?.role === "super_admin" ? "selected" : ""}>Super Admin</option>
            </select>
          </div>
        </div>

        <div class="field" style="margin-bottom:0;">
          <div class="modul-checklist-box">
            <div class="modul-checklist-head">
              <strong style="font-size:13.5px;">🎓 Akses Modul yang Dibuka</strong>
              ${
                adminState.moduls.length > 0
                  ? `<div style="display:flex;gap:6px;">
                       <button type="button" class="btn btn-ghost btn-xs" id="btnCheckAllModuls">Pilih Semua</button>
                       <button type="button" class="btn btn-ghost btn-xs" id="btnUncheckAllModuls">Kosongkan</button>
                     </div>`
                  : ""
              }
            </div>
            ${modulChecklistHtml}
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelMemberModal">Batal</button>
      <button type="submit" form="formMemberModal" class="btn btn-primary btn-sm" id="btnSaveMemberModal">💾 Simpan Data Member</button>
    `
  });

  document.getElementById("btnCancelMemberModal")?.addEventListener("click", closeModal);

  document.getElementById("btnCheckAllModuls")?.addEventListener("click", () => {
    document.querySelectorAll('input[name="member_modul_ids"]').forEach((cb) => { cb.checked = true; });
  });
  document.getElementById("btnUncheckAllModuls")?.addEventListener("click", () => {
    document.querySelectorAll('input[name="member_modul_ids"]').forEach((cb) => { cb.checked = false; });
  });

  document.getElementById("formMemberModal")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const emailRaw = document.getElementById("mFieldEmail").value.trim().toLowerCase();
    const nama = document.getElementById("mFieldNama").value.trim();

    if (!emailRaw || !emailRaw.includes("@")) {
      showToast("Masukkan alamat email Gmail yang valid.", "error");
      return;
    }

    if (!isEdit && adminState.members.some((m) => (m.id || "").toLowerCase() === emailRaw)) {
      showToast("Email tersebut sudah terdaftar! Gunakan tombol Edit pada baris member tersebut.", "error");
      return;
    }

    const checkedModuls = Array.from(document.querySelectorAll('input[name="member_modul_ids"]:checked'))
      .map((cb) => cb.value);

    const btn = document.getElementById("btnSaveMemberModal");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
      await saveMemberDoc(
        emailRaw,
        {
          member_id: document.getElementById("mFieldId").value.trim(),
          nama,
          whatsapp: document.getElementById("mFieldWa").value.trim(),
          status: isSelf ? "aktif" : document.getElementById("mFieldStatus").value,
          role: isSelf ? "super_admin" : document.getElementById("mFieldRole").value,
          modul_ids: checkedModuls
        },
        !isEdit
      );
      closeModal();
      showToast(isEdit ? `Data member ${nama} berhasil diperbarui!` : `Member baru ${nama} berhasil ditambahkan!`, "success");
      await renderActiveTabBody();
    } catch (err) {
      showToast(`Gagal menyimpan member: ${err.message}`, "error");
      btn.disabled = false;
      btn.textContent = "💾 Simpan Data Member";
    }
  });
}

function confirmDeleteMember(member) {
  openModal({
    title: "Hapus Akun Member?",
    bodyHtml: `
      <p style="margin:0;color:var(--text-soft);font-size:14px;">
        Anda yakin ingin menghapus <strong>${escapeHtml(member.nama)}</strong> (<code>${escapeHtml(member.email || member.id)}</code>)?<br/>
        Email ini tidak akan bisa login lagi sampai didaftarkan ulang.
      </p>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelDelM">Batal</button>
      <button type="button" class="btn btn-danger btn-sm" id="btnConfirmDelM">🗑️ Ya, Hapus Member</button>
    `
  });

  document.getElementById("btnCancelDelM")?.addEventListener("click", closeModal);
  document.getElementById("btnConfirmDelM")?.addEventListener("click", async () => {
    const btn = document.getElementById("btnConfirmDelM");
    btn.disabled = true;
    btn.textContent = "Menghapus...";
    try {
      await deleteMemberDoc(member.id);
      closeModal();
      showToast(`Member ${member.nama} berhasil dihapus.`, "success");
      await renderActiveTabBody();
    } catch (err) {
      showToast(`Gagal menghapus: ${err.message}`, "error");
      btn.disabled = false;
    }
  });
}

// =============================================================================
// TAB 3: KELOLA ASIX ACADEMY (CRUD MODUL + CRUD MATERI PER BAB)
// =============================================================================

async function renderAcademyTab(panelEl) {
  const moduls = await fetchAllModuls();
  adminState.moduls = moduls;

  if (adminState.selectedModulId) {
    const targetModul = moduls.find((m) => m.id === adminState.selectedModulId);
    if (targetModul) {
      await renderMateriManager(panelEl, targetModul);
      return;
    }
    adminState.selectedModulId = null;
  }

  panelEl.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>Kelola Asix Academy (Modul &amp; Materi)</h2>
        <p class="admin-sub" style="margin-bottom:0;">Buat modul belajar, upload cover langsung ke Cloudinary, lalu kelola materi per bab di setiap modul.</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btnAddModul">+ Tambah Modul</button>
    </div>

    <div class="admin-toolbar">
      <input id="inpModulSearch" class="admin-search" type="search" placeholder="Cari nama atau kode modul..." value="${escapeHtml(adminState.modulSearch)}" />
      <select id="selModulStatus" class="admin-filter-select">
        <option value="semua" ${adminState.modulStatusFilter === "semua" ? "selected" : ""}>Semua Status</option>
        <option value="aktif" ${adminState.modulStatusFilter === "aktif" ? "selected" : ""}>Aktif</option>
        <option value="nonaktif" ${adminState.modulStatusFilter === "nonaktif" ? "selected" : ""}>Nonaktif</option>
      </select>
    </div>

    <div id="modulListContainer" class="admin-list"></div>
  `;

  document.getElementById("btnAddModul")?.addEventListener("click", () => openModulModal(null));
  document.getElementById("inpModulSearch")?.addEventListener("input", (e) => {
    adminState.modulSearch = e.target.value;
    paintModulList();
  });
  document.getElementById("selModulStatus")?.addEventListener("change", (e) => {
    adminState.modulStatusFilter = e.target.value;
    paintModulList();
  });

  paintModulList();
}

function paintModulList() {
  const box = document.getElementById("modulListContainer");
  if (!box) return;

  const q = adminState.modulSearch.trim().toLowerCase();
  const filtered = adminState.moduls.filter((m) => {
    if (adminState.modulStatusFilter !== "semua" && m.status !== adminState.modulStatusFilter) return false;
    if (!q) return true;
    return `${m.id} ${m.nama_modul || ""} ${m.deskripsi || ""}`.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    box.innerHTML = `
      <div class="empty-state-box">
        <strong>Belum ada modul Asix Academy</strong>
        <p>Klik <strong>+ Tambah Modul</strong> untuk membuat modul pertama. Modul aktif akan langsung muncul di halaman Home &amp; Asix Academy.</p>
      </div>
    `;
    return;
  }

  const canReorder = !q && adminState.modulStatusFilter === "semua";

  box.innerHTML = filtered
    .map((m, idx) => {
      const hargaPromo = Number(m.harga_promo) || 0;
      const hargaNormal = Number(m.harga_normal) || 0;
      const priceText = hargaPromo > 0 && hargaNormal > hargaPromo
        ? `${formatRupiah(hargaPromo)} (Normal ${formatRupiah(hargaNormal)})`
        : hargaPromo > 0 || hargaNormal > 0
          ? formatRupiah(hargaPromo || hargaNormal)
          : "Gratis";

      const totalMateri = Number(m.total_materi) || (Array.isArray(m.curriculum_summary) ? m.curriculum_summary.length : 0);
      const previewCount = Number(m.preview_count) || 0;

      return `
        <article class="admin-item-card">
          <div class="admin-item-main">
            <div class="admin-item-thumb">
              ${normalizeImageUrl(m.cover_url) ? `<img src="${escapeHtml(normalizeImageUrl(m.cover_url))}" alt="${escapeHtml(m.nama_modul)}" loading="lazy" />` : "🎓"}
            </div>
            <div class="admin-item-info">
              <div class="admin-item-title-row">
                <span class="code-chip">#${Number(m.urutan) || idx + 1} • ${escapeHtml(m.id)}</span>
                <strong>${escapeHtml(m.nama_modul)}</strong>
                <span class="pill-status ${m.status === "nonaktif" ? "pill-nonaktif" : "pill-aktif"}">
                  ${m.status === "nonaktif" ? "Nonaktif" : "Aktif"}
                </span>
                ${m.show_in_store ? `<span class="pill-status pill-preview">🛒 Di Store</span>` : ""}
                <span class="code-chip">${m.payment_mode === "pos" ? "🧾 POS/Store" : "↗ Lynk.id"}</span>
              </div>
              <div class="admin-meta-row">
                <span>💰 ${escapeHtml(priceText)}</span>
                <span>📚 ${totalMateri} Materi (${previewCount} Preview)</span>
              </div>
            </div>
          </div>

          <div class="admin-item-actions">
            ${
              canReorder
                ? `<div class="order-btns">
                     <button type="button" class="order-btn" data-move-modul="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="Geser Naik">↑</button>
                     <button type="button" class="order-btn" data-move-modul="down" data-idx="${idx}" ${idx === filtered.length - 1 ? "disabled" : ""} title="Geser Turun">↓</button>
                   </div>`
                : ""
            }
            <button type="button" class="btn btn-primary btn-xs" data-open-materi="${escapeHtml(m.id)}">📚 Materi (${totalMateri})</button>
            <button type="button" class="btn btn-secondary btn-xs" data-edit-modul="${escapeHtml(m.id)}">✏️</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-modul="${escapeHtml(m.id)}">🗑️</button>
          </div>
        </article>
      `;
    })
    .join("");

  box.querySelectorAll("[data-open-materi]").forEach((btn) => {
    btn.addEventListener("click", () => {
      adminState.selectedModulId = btn.dataset.openMateri;
      renderActiveTabBody();
    });
  });

  box.querySelectorAll("[data-edit-modul]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mod = adminState.moduls.find((m) => m.id === btn.dataset.editModul);
      if (mod) openModulModal(mod);
    });
  });

  box.querySelectorAll("[data-del-modul]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mod = adminState.moduls.find((m) => m.id === btn.dataset.delModul);
      if (mod) confirmDeleteModul(mod);
    });
  });

  box.querySelectorAll("[data-move-modul]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.idx);
      const dir = btn.dataset.moveModul;
      const swapIdx = dir === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= filtered.length) return;
      btn.disabled = true;
      try {
        await swapSortOrder("moduls", filtered[idx], filtered[swapIdx]);
        showToast("Urutan modul diperbarui.", "success");
        await renderActiveTabBody();
      } catch (err) {
        showToast(`Gagal ubah urutan: ${err.message}`, "error");
      }
    });
  });
}

function openModulModal(existingModul = null) {
  const isEdit = Boolean(existingModul);
  const autoId = isEdit
    ? existingModul.id
    : generateNextCode(adminState.moduls.map((m) => m.id), "MOD-", 3);

  const nextUrutan = isEdit
    ? Number(existingModul.urutan) || 1
    : adminState.moduls.reduce((max, m) => Math.max(max, Number(m.urutan) || 0), 0) + 1;

  openModal({
    title: isEdit ? `Edit Modul — ${existingModul.id}` : "Tambah Modul Baru",
    size: "lg",
    bodyHtml: `
      <form id="formModulModal">
        <div class="form-grid-2">
          <div class="field">
            <label for="modId">Kode Modul (Otomatis)</label>
            <input id="modId" type="text" value="${escapeHtml(autoId)}" readonly />
          </div>
          <div class="field">
            <label for="modUrutan">Urutan Tampil</label>
            <input id="modUrutan" type="number" min="1" value="${nextUrutan}" required />
          </div>
        </div>

        <div class="field">
          <label for="modNama">Nama Modul *</label>
          <input id="modNama" type="text" placeholder="Contoh: Modul 1 — Fundamental AI & Konten Pendek" value="${escapeHtml(existingModul?.nama_modul || "")}" required />
        </div>

        <div class="field">
          <label for="modDeskripsi">Deskripsi Singkat Modul</label>
          <textarea id="modDeskripsi" placeholder="Jelaskan apa yang akan dikuasai Member Asix setelah menyelesaikan modul ini...">${escapeHtml(existingModul?.deskripsi || "")}</textarea>
        </div>

        <div class="field">
          <label for="modPreviewText">Teks Highlight Preview (Opsional)</label>
          <input id="modPreviewText" type="text" placeholder="Contoh: Termasuk 10+ video praktik, file template & akses grup" value="${escapeHtml(existingModul?.preview_text || "")}" />
        </div>

        <div class="field">
          <label>Cover Modul (Upload langsung dari Galeri → Cloudinary)</label>
          <div class="upload-inline">
            <div class="cover-upload-preview" id="modCoverPreviewBox">
              ${normalizeImageUrl(existingModul?.cover_url) ? `<img src="${escapeHtml(normalizeImageUrl(existingModul.cover_url))}" alt="Cover" />` : "Belum ada cover"}
            </div>
            <div>
              <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                📤 Pilih Cover dari Galeri
                <input id="inpModCoverFile" type="file" accept="image/*" style="display:none;" />
              </label>
              <input id="modCoverUrl" type="hidden" value="${escapeHtml(existingModul?.cover_url || "")}" />
              <div id="modCoverStatus" class="field-hint" style="margin-top:6px;">Rasio disarankan 16:10 atau 16:9 (otomatis dikompres &lt; 200 KB).</div>
            </div>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="modHargaNormal">Harga Normal / Coret (Rp)</label>
            <input id="modHargaNormal" type="number" min="0" step="1000" value="${Number(existingModul?.harga_normal) || 0}" />
          </div>
          <div class="field">
            <label for="modHargaPromo">Harga Promo / Jual (Rp)</label>
            <input id="modHargaPromo" type="number" min="0" step="1000" value="${Number(existingModul?.harga_promo) || 0}" />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="modPaymentMode">Metode Pembayaran / Checkout</label>
            <select id="modPaymentMode">
              <option value="lynk" ${(existingModul?.payment_mode || "lynk") === "lynk" ? "selected" : ""}>↗ Checkout Langsung ke Lynk.id (Link Eksternal)</option>
              <option value="pos" ${existingModul?.payment_mode === "pos" ? "selected" : ""}>🛒 Manual POS Kasir / Checkout Store (QRIS/Transfer)</option>
            </select>
          </div>
          <div class="field">
            <label for="modStatus">Status Modul</label>
            <select id="modStatus">
              <option value="aktif" ${(existingModul?.status || "aktif") === "aktif" ? "selected" : ""}>Aktif (Tampil di Katalog)</option>
              <option value="nonaktif" ${existingModul?.status === "nonaktif" ? "selected" : ""}>Nonaktif (Sembunyi)</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label for="modCheckoutUrl">Link Checkout Eksternal / Lynk.id (Opsional jika pakai mode POS)</label>
          <input id="modCheckoutUrl" type="url" placeholder="https://lynk.id/asix_studio/..." value="${escapeHtml(existingModul?.checkout_url || "")}" />
        </div>

        <label class="switch-row" style="margin-bottom:0;">
          <input id="modShowInStore" type="checkbox" ${existingModul?.show_in_store ? "checked" : ""} />
          <span>🛒 Tampilkan modul ini juga di katalog <strong>Asix Store</strong> (tanpa duplikasi data)</span>
        </label>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelModModal">Batal</button>
      <button type="submit" form="formModulModal" class="btn btn-primary btn-sm" id="btnSaveModModal">💾 Simpan Modul</button>
    `
  });

  document.getElementById("btnCancelModModal")?.addEventListener("click", closeModal);

  document.getElementById("inpModCoverFile")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById("modCoverStatus");
    const previewBox = document.getElementById("modCoverPreviewBox");
    if (statusEl) statusEl.textContent = "Mengompres & mengunggah ke Cloudinary...";

    try {
      const res = await uploadImageToStorage(file);
      document.getElementById("modCoverUrl").value = res.url;
      if (previewBox) previewBox.innerHTML = `<img src="${escapeHtml(res.url)}" alt="Cover" />`;
      if (statusEl) statusEl.textContent = `✓ Terunggah (${formatBytes(res.compressedBytes)}) — klik Simpan Modul.`;
      showToast("Cover modul berhasil diunggah!", "success");
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("formModulModal")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnSaveModModal");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
      await saveModulDoc(
        document.getElementById("modId").value.trim(),
        {
          nama_modul: document.getElementById("modNama").value.trim(),
          deskripsi: document.getElementById("modDeskripsi").value.trim(),
          preview_text: document.getElementById("modPreviewText").value.trim(),
          cover_url: document.getElementById("modCoverUrl").value.trim(),
          harga_normal: Number(document.getElementById("modHargaNormal").value) || 0,
          harga_promo: Number(document.getElementById("modHargaPromo").value) || 0,
          checkout_url: document.getElementById("modCheckoutUrl").value.trim(),
          payment_mode: document.getElementById("modPaymentMode")?.value || "lynk",
          show_in_store: Boolean(document.getElementById("modShowInStore")?.checked),
          urutan: Number(document.getElementById("modUrutan").value) || 1,
          status: document.getElementById("modStatus").value
        },
        !isEdit
      );
      closeModal();
      showToast(isEdit ? "Modul berhasil diperbarui!" : "Modul baru berhasil dibuat!", "success");
      await renderActiveTabBody();
    } catch (err) {
      showToast(`Gagal menyimpan modul: ${err.message}`, "error");
      btn.disabled = false;
      btn.textContent = "💾 Simpan Modul";
    }
  });
}

function confirmDeleteModul(modul) {
  openModal({
    title: `Hapus Modul ${modul.id}?`,
    bodyHtml: `
      <p style="margin:0;color:var(--text-soft);font-size:14px;">
        Anda yakin ingin menghapus modul <strong>${escapeHtml(modul.nama_modul)}</strong> beserta <strong>seluruh materi di dalamnya</strong>?<br/>
        Tindakan ini tidak dapat dibatalkan. (Jika hanya ingin menyembunyikan sementara, ubah Status ke <em>Nonaktif</em>.)
      </p>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelDelMod">Batal</button>
      <button type="button" class="btn btn-danger btn-sm" id="btnConfirmDelMod">🗑️ Ya, Hapus Modul</button>
    `
  });

  document.getElementById("btnCancelDelMod")?.addEventListener("click", closeModal);
  document.getElementById("btnConfirmDelMod")?.addEventListener("click", async () => {
    const btn = document.getElementById("btnConfirmDelMod");
    btn.disabled = true;
    btn.textContent = "Menghapus...";
    try {
      await deleteModulWithMateris(modul.id);
      closeModal();
      showToast(`Modul ${modul.nama_modul} berhasil dihapus.`, "success");
      await renderActiveTabBody();
    } catch (err) {
      showToast(`Gagal menghapus modul: ${err.message}`, "error");
      btn.disabled = false;
    }
  });
}

// =============================================================================
// SUB-VIEW TAB 3: KELOLA MATERI PER MODUL & BAB
// =============================================================================

async function renderMateriManager(panelEl, modul) {
  const materis = await fetchMaterisByModul(modul.id);
  adminState.materis = materis;

  const existingBabs = [...new Set(materis.map((m) => m.bagian).filter(Boolean))];

  panelEl.innerHTML = `
    <div class="materi-context-bar">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-xs" id="btnBackToModuls">← Daftar Modul</button>
        <select id="selSwitchModul" class="admin-filter-select" aria-label="Pindah Modul">
          ${adminState.moduls
            .map((m) => `<option value="${escapeHtml(m.id)}" ${m.id === modul.id ? "selected" : ""}>${escapeHtml(m.id)} — ${escapeHtml(m.nama_modul)}</option>`)
            .join("")}
        </select>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btnAddMateri">+ Tambah Materi</button>
    </div>

    <div class="admin-header-row" style="margin-bottom:14px;">
      <div>
        <h2>Kurikulum: ${escapeHtml(modul.nama_modul)}</h2>
        <p class="admin-sub" style="margin-bottom:0;">Total ${materis.length} materi • ${materis.filter((m) => m.is_preview).length} materi ditandai Preview Publik.</p>
      </div>
    </div>

    <div id="materiListContainer" class="admin-list"></div>
  `;

  document.getElementById("btnBackToModuls")?.addEventListener("click", () => {
    adminState.selectedModulId = null;
    renderActiveTabBody();
  });

  document.getElementById("selSwitchModul")?.addEventListener("change", (e) => {
    adminState.selectedModulId = e.target.value;
    renderActiveTabBody();
  });

  document.getElementById("btnAddMateri")?.addEventListener("click", () => {
    openMateriModal(modul, null, existingBabs);
  });

  const box = document.getElementById("materiListContainer");
  if (materis.length === 0) {
    box.innerHTML = `
      <div class="empty-state-box">
        <strong>Belum ada materi di modul ini</strong>
        <p>Klik <strong>+ Tambah Materi</strong> untuk mulai menyusun bab, video YouTube, file unduhan, atau artikel praktik.</p>
      </div>
    `;
    return;
  }

  let lastBab = "";
  box.innerHTML = materis
    .map((mat, idx) => {
      const meta = MATERI_TIPE_META[mat.tipe] || MATERI_TIPE_META.video;
      const babHeader = mat.bagian !== lastBab
        ? `<div class="bab-group-label">📂 ${escapeHtml(mat.bagian || "Bab Utama")}</div>`
        : "";
      lastBab = mat.bagian;

      return `
        ${babHeader}
        <article class="admin-item-card">
          <div class="admin-item-info">
            <div class="admin-item-title-row">
              <span class="code-chip">#${Number(mat.urutan) || idx + 1} • ${escapeHtml(mat.id)}</span>
              <strong>${meta.icon} ${escapeHtml(mat.judul)}</strong>
              <span class="pill-status ${mat.is_preview ? "pill-preview" : "pill-locked"}">
                ${mat.is_preview ? "🌐 Preview Publik" : "🔒 Khusus Pembeli"}
              </span>
              ${mat.image_url ? `<span class="code-chip">🖼️ Gambar</span>` : ""}
              ${mat.embed_html || mat.tipe === "html" ? `<span class="code-chip">🧩 Embed</span>` : ""}
              ${mat.status === "nonaktif" ? `<span class="pill-status pill-nonaktif">Nonaktif</span>` : ""}
            </div>
            <div class="admin-meta-row">
              <span>Tipe: ${escapeHtml(meta.label)}</span>
              ${mat.url ? `<span style="max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">🔗 ${escapeHtml(mat.url)}</span>` : ""}
            </div>
          </div>

          <div class="admin-item-actions">
            <div class="order-btns">
              <button type="button" class="order-btn" data-move-mat="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="Geser Naik">↑</button>
              <button type="button" class="order-btn" data-move-mat="down" data-idx="${idx}" ${idx === materis.length - 1 ? "disabled" : ""} title="Geser Turun">↓</button>
            </div>
            <button type="button" class="btn btn-secondary btn-xs" data-edit-mat="${escapeHtml(mat.id)}">✏️ Edit</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-mat="${escapeHtml(mat.id)}">🗑️</button>
          </div>
        </article>
      `;
    })
    .join("");

  box.querySelectorAll("[data-edit-mat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mat = materis.find((m) => m.id === btn.dataset.editMat);
      if (mat) openMateriModal(modul, mat, existingBabs);
    });
  });

  box.querySelectorAll("[data-del-mat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mat = materis.find((m) => m.id === btn.dataset.delMat);
      if (mat) confirmDeleteMateri(modul, mat);
    });
  });

  box.querySelectorAll("[data-move-mat]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.idx);
      const dir = btn.dataset.moveMat;
      const swapIdx = dir === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= materis.length) return;
      btn.disabled = true;
      try {
        await swapSortOrder("materis", materis[idx], materis[swapIdx], modul.id);
        showToast("Urutan materi diperbarui.", "success");
        await renderActiveTabBody();
      } catch (err) {
        showToast(`Gagal ubah urutan: ${err.message}`, "error");
      }
    });
  });
}

async function openMateriModal(modul, existingMateri = null, existingBabs = []) {
  const isEdit = Boolean(existingMateri);
  let autoId = existingMateri?.id || "";

  if (!isEdit) {
    const allMateris = await fetchAllMateris();
    autoId = generateNextCode(allMateris.map((m) => m.id), "MAT-", 4);
  }

  const nextUrutan = isEdit
    ? Number(existingMateri.urutan) || 1
    : adminState.materis.reduce((max, m) => Math.max(max, Number(m.urutan) || 0), 0) + 1;

  const defaultBab = isEdit
    ? existingMateri.bagian || "Bab 1: Pengenalan"
    : existingBabs[existingBabs.length - 1] || "Bab 1: Pengenalan";

  const currentTipe = existingMateri?.tipe || "video";
  const currentImageUrl = String(existingMateri?.image_url || "").trim();
  const currentImagePreview = normalizeImageUrl(currentImageUrl);
  const existingUrl = String(existingMateri?.url || "").trim();
  const isExistingLocalHtml = /^(\/|\.\.?\/)/.test(existingUrl) && /\.html?(\?|#|$)/i.test(existingUrl);
  const currentEmbedHtml = currentTipe === "html"
    ? existingMateri?.embed_html !== false
    : existingMateri?.embed_html !== undefined
      ? Boolean(existingMateri.embed_html)
      : (currentTipe === "link" && isExistingLocalHtml);
  const showEmbedOption = currentTipe === "html" || currentTipe === "link";
  const initialUrlHint = currentTipe === "teks"
    ? "(Opsional)"
    : currentTipe === "html"
      ? "(Isi path lokal /materi/...html atau URL https://...)"
      : "(Wajib untuk Video/Drive/File/Link/HTML)";

  openModal({
    title: isEdit ? `Edit Materi — ${existingMateri.id}` : `Tambah Materi ke ${modul.id}`,
    size: "lg",
    bodyHtml: `
      <form id="formMateriModal">
        <div class="form-grid-2">
          <div class="field">
            <label for="matId">Kode Materi (Otomatis)</label>
            <input id="matId" type="text" value="${escapeHtml(autoId)}" readonly />
          </div>
          <div class="field">
            <label for="matUrutan">Urutan Materi</label>
            <input id="matUrutan" type="number" min="1" value="${nextUrutan}" required />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="matBagian">Nama Bab / Bagian *</label>
            <input id="matBagian" type="text" list="babSuggestions" placeholder="Contoh: Bab 1: Persiapan Awal" value="${escapeHtml(defaultBab)}" required />
            <datalist id="babSuggestions">
              ${existingBabs.map((b) => `<option value="${escapeHtml(b)}"></option>`).join("")}
            </datalist>
          </div>
          <div class="field">
            <label for="matTipe">Tipe Materi</label>
            <select id="matTipe">
              ${Object.entries(MATERI_TIPE_META)
                .map(([key, info]) => `<option value="${key}" ${currentTipe === key ? "selected" : ""}>${info.icon} ${escapeHtml(info.label)}</option>`)
                .join("")}
            </select>
          </div>
        </div>

        <div class="field">
          <label for="matJudul">Judul Materi *</label>
          <input id="matJudul" type="text" placeholder="Contoh: Cara Setup Akun & Struktur Folder" value="${escapeHtml(existingMateri?.judul || "")}" required />
        </div>

        <div class="field">
          <label for="matUrl">URL / Path Materi <span id="matUrlHintLabel" style="font-weight:500;color:var(--text-muted);">${escapeHtml(initialUrlHint)}</span></label>
          <input id="matUrl" type="text" placeholder="${escapeHtml(MATERI_TIPE_META[currentTipe]?.placeholder || "https://...")}" value="${escapeHtml(existingMateri?.url || "")}" />
        </div>

        <label class="switch-row" id="wrapMatEmbedHtml" style="${showEmbedOption ? "" : "display:none;"}">
          <input id="matEmbedHtml" type="checkbox" ${currentEmbedHtml ? "checked" : ""} />
          <span>🧩 Tampilkan sebagai <strong>Preview Embed HTML (iframe)</strong> di Ruang Belajar (dilengkapi tombol Layar Penuh &amp; cadangan Tab Baru)</span>
        </label>

        <div class="field">
          <label>Gambar Materi (Opsional — Upload langsung dari Galeri → Cloudinary)</label>
          <div class="upload-inline">
            <div class="cover-upload-preview" id="matImagePreviewBox">
              ${currentImagePreview ? `<img src="${escapeHtml(currentImagePreview)}" alt="Gambar Materi" />` : "Belum ada gambar"}
            </div>
            <div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                  📤 Upload Gambar Materi
                  <input id="inpMatImageFile" type="file" accept="image/*" style="display:none;" />
                </label>
                <button type="button" class="btn btn-ghost btn-xs" id="btnRemoveMatImage" ${currentImageUrl ? "" : "hidden"}>🗑️ Hapus</button>
              </div>
              <input id="matImageUrl" type="hidden" value="${escapeHtml(currentImageUrl)}" />
              <div id="matImageStatus" class="field-hint" style="margin-top:6px;">Tampil di halaman belajar Member Asix &amp; bisa diklik untuk diperbesar (otomatis dikompres &lt; 200 KB).</div>
            </div>
          </div>
        </div>

        <div class="field">
          <label for="matDeskripsi">Deskripsi / Catatan / Isi Teks Materi</label>
          <textarea id="matDeskripsi" style="min-height:110px;" placeholder="Tulis ringkasan materi, prompt siap copy, atau isi artikel lengkap di sini...">${escapeHtml(existingMateri?.deskripsi || "")}</textarea>
        </div>

        <div class="form-grid-2" style="align-items:center;">
          <label class="switch-row" style="margin-bottom:0;">
            <input id="matIsPreview" type="checkbox" ${existingMateri?.is_preview ? "checked" : ""} />
            <span>🌐 Jadikan <strong>Preview Publik</strong> (Gratis ditonton sebelum beli)</span>
          </label>
          <div class="field" style="margin-bottom:0;">
            <label for="matStatus">Status Materi</label>
            <select id="matStatus">
              <option value="aktif" ${(existingMateri?.status || "aktif") === "aktif" ? "selected" : ""}>Aktif</option>
              <option value="nonaktif" ${existingMateri?.status === "nonaktif" ? "selected" : ""}>Nonaktif (Sembunyi)</option>
            </select>
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelMatModal">Batal</button>
      <button type="submit" form="formMateriModal" class="btn btn-primary btn-sm" id="btnSaveMatModal">💾 Simpan Materi</button>
    `
  });

  document.getElementById("btnCancelMatModal")?.addEventListener("click", closeModal);

  document.getElementById("matTipe")?.addEventListener("change", (e) => {
    const t = e.target.value;
    const urlInput = document.getElementById("matUrl");
    const hint = document.getElementById("matUrlHintLabel");
    const embedWrap = document.getElementById("wrapMatEmbedHtml");
    const embedCb = document.getElementById("matEmbedHtml");
    if (urlInput) urlInput.placeholder = MATERI_TIPE_META[t]?.placeholder || "https://...";
    if (hint) {
      hint.textContent = t === "teks"
        ? "(Opsional)"
        : t === "html"
          ? "(Isi path lokal /materi/...html atau URL https://...)"
          : "(Wajib untuk Video/Drive/File/Link/HTML)";
    }
    if (embedWrap) {
      const canEmbed = t === "html" || t === "link";
      embedWrap.style.display = canEmbed ? "flex" : "none";
      if (embedCb && t === "html") embedCb.checked = true;
    }
  });

  document.getElementById("inpMatImageFile")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById("matImageStatus");
    const previewBox = document.getElementById("matImagePreviewBox");
    const rmBtn = document.getElementById("btnRemoveMatImage");
    if (statusEl) statusEl.textContent = "Mengompres & mengunggah gambar ke Cloudinary...";
    try {
      const res = await uploadImageToStorage(file);
      document.getElementById("matImageUrl").value = res.url;
      if (previewBox) previewBox.innerHTML = `<img src="${escapeHtml(res.url)}" alt="Gambar Materi" />`;
      if (rmBtn) rmBtn.hidden = false;
      if (statusEl) statusEl.textContent = `✓ Terunggah (${formatBytes(res.compressedBytes)}) — klik Simpan Materi.`;
      showToast("Gambar materi berhasil diunggah ke Cloudinary!", "success");
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("btnRemoveMatImage")?.addEventListener("click", () => {
    const hidden = document.getElementById("matImageUrl");
    const previewBox = document.getElementById("matImagePreviewBox");
    const rmBtn = document.getElementById("btnRemoveMatImage");
    const statusEl = document.getElementById("matImageStatus");
    if (hidden) hidden.value = "";
    if (previewBox) previewBox.textContent = "Belum ada gambar";
    if (rmBtn) rmBtn.hidden = true;
    if (statusEl) statusEl.textContent = "Gambar dihapus — klik Simpan Materi untuk menerapkan.";
  });

  document.getElementById("formMateriModal")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const tipe = document.getElementById("matTipe").value;
    const urlVal = document.getElementById("matUrl").value.trim();
    const imageUrlVal = document.getElementById("matImageUrl")?.value.trim() || "";
    const embedHtmlVal = ["html", "link"].includes(tipe)
      ? Boolean(document.getElementById("matEmbedHtml")?.checked)
      : false;

    if (tipe !== "teks" && !urlVal) {
      showToast("URL / path materi wajib diisi untuk tipe selain Teks/Artikel.", "error");
      return;
    }

    if (urlVal && /^(javascript|data|vbscript):/i.test(urlVal)) {
      showToast("Format URL materi tidak diizinkan.", "error");
      return;
    }

    if (tipe === "html" && urlVal && !/^(\/|\.\.?\/|https?:\/\/)/i.test(urlVal)) {
      showToast("Untuk HTML Interaktif, gunakan path seperti /materi/nama-file.html atau URL https://...", "error");
      return;
    }

    const btn = document.getElementById("btnSaveMatModal");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
      await saveMateriDoc(
        document.getElementById("matId").value.trim(),
        {
          modul_id: modul.id,
          bagian: document.getElementById("matBagian").value.trim() || "Bab 1: Pengenalan",
          judul: document.getElementById("matJudul").value.trim(),
          tipe,
          url: urlVal,
          image_url: imageUrlVal,
          embed_html: embedHtmlVal,
          deskripsi: document.getElementById("matDeskripsi").value.trim(),
          urutan: Number(document.getElementById("matUrutan").value) || 1,
          is_preview: document.getElementById("matIsPreview").checked,
          status: document.getElementById("matStatus").value
        },
        !isEdit
      );
      closeModal();
      showToast(isEdit ? "Materi berhasil diperbarui!" : "Materi baru berhasil ditambahkan!", "success");
      await renderActiveTabBody();
    } catch (err) {
      showToast(`Gagal menyimpan materi: ${err.message}`, "error");
      btn.disabled = false;
      btn.textContent = "💾 Simpan Materi";
    }
  });
}

function confirmDeleteMateri(modul, materi) {
  openModal({
    title: `Hapus Materi ${materi.id}?`,
    bodyHtml: `
      <p style="margin:0;color:var(--text-soft);font-size:14px;">
        Anda yakin ingin menghapus materi <strong>${escapeHtml(materi.judul)}</strong> dari modul <strong>${escapeHtml(modul.nama_modul)}</strong>?<br/>
        Persentase progress belajar member akan otomatis menyesuaikan ulang.
      </p>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelDelMat">Batal</button>
      <button type="button" class="btn btn-danger btn-sm" id="btnConfirmDelMat">🗑️ Ya, Hapus Materi</button>
    `
  });

  document.getElementById("btnCancelDelMat")?.addEventListener("click", closeModal);
  document.getElementById("btnConfirmDelMat")?.addEventListener("click", async () => {
    const btn = document.getElementById("btnConfirmDelMat");
    btn.disabled = true;
    btn.textContent = "Menghapus...";
    try {
      await deleteMateriDoc(materi.id, modul.id);
      closeModal();
      showToast("Materi berhasil dihapus.", "success");
      await renderActiveTabBody();
    } catch (err) {
      showToast(`Gagal menghapus materi: ${err.message}`, "error");
      btn.disabled = false;
    }
  });
}

// =============================================================================
// TAB 6: PENGATURAN WEBSITE & TEMA (AKTIF SEJAK TAHAP 1)
// =============================================================================

function renderSettingsTab(panelEl, settings) {
  const pv = settings.promo_video || {};
  const runningLines = Array.isArray(settings.running_text)
    ? settings.running_text.join("\n")
    : "";

  panelEl.innerHTML = `
    <h2>Pengaturan Website, Tema &amp; Hero Dinamis</h2>
    <p class="admin-sub">Semua perubahan disimpan ke <code>settings/site_config</code> di Cloud Firestore dan langsung aktif di seluruh halaman.</p>

    <form id="formSiteSettings">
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

      <div class="form-section">
        <h3>3. Blok Video Hero YouTube (1 Player Auto-Next + 3 Slot Dinamis)</h3>
        <label class="switch-row">
          <input id="chkPromoEnabled" type="checkbox" ${pv.enabled !== false ? "checked" : ""} />
          <span>Tampilkan Blok Video Hero di Halaman Home</span>
        </label>
        <div class="form-grid-2" style="margin-bottom:10px;">
          <label class="switch-row" style="margin-bottom:0;">
            <input id="chkPromoAutoRotate" type="checkbox" ${pv.auto_rotate !== false ? "checked" : ""} />
            <span>🔄 Auto-Next otomatis ke video berikutnya &amp; looping</span>
          </label>
          <label class="switch-row" style="margin-bottom:0;">
            <input id="chkPromoMuteDefault" type="checkbox" ${pv.mute_default !== false ? "checked" : ""} />
            <span>🔇 Default Mute (disarankan agar autoplay tidak diblokir)</span>
          </label>
        </div>
        <p class="field-hint" style="margin:0 0 12px;">
          Bisa isi 1, 2, atau 3 link YouTube (<code>youtu.be/</code>, <code>watch?v=</code>, <code>/shorts/</code>, atau <code>/embed/</code>). Slot yang kosong/nonaktif otomatis dilewati.
        </p>

        ${[0, 1, 2].map((idx) => {
          const existingVideos = Array.isArray(pv.videos) ? pv.videos : [];
          const fallbackSlot0 = idx === 0 && existingVideos.length === 0 && pv.youtube_url
            ? { active: true, url: pv.youtube_url, label: "Video Utama", title: pv.title || "" }
            : null;
          const slot = existingVideos[idx] || fallbackSlot0 || { active: idx === 0, url: "", label: "", title: "" };
          const n = idx + 1;
          return `
            <div style="padding:12px 14px;border-radius:12px;background:var(--surface-panel-inner);border:1px solid var(--border-glass);margin-bottom:10px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
                <strong style="font-size:13.5px;">🎬 Slot Video ${n}</strong>
                <label class="switch-row" style="margin-bottom:0;font-size:12.5px;">
                  <input id="chkPromoSlotActive${n}" type="checkbox" ${slot.active !== false ? "checked" : ""} />
                  <span>Aktif</span>
                </label>
              </div>
              <div class="field" style="margin-bottom:8px;">
                <label for="inpPromoSlotUrl${n}">Link YouTube Video ${n}</label>
                <input id="inpPromoSlotUrl${n}" type="url" placeholder="https://youtu.be/... atau https://www.youtube.com/watch?v=..." value="${escapeHtml(slot.url || "")}" />
              </div>
              <div class="form-grid-2">
                <div class="field" style="margin-bottom:0;">
                  <label for="inpPromoSlotLabel${n}">Teks Tab Singkat ${n}</label>
                  <input id="inpPromoSlotLabel${n}" type="text" placeholder="Contoh: Tutorial Checkout" value="${escapeHtml(slot.label || "")}" />
                </div>
                <div class="field" style="margin-bottom:0;">
                  <label for="inpPromoSlotTitle${n}">Judul Dinamis Video ${n}</label>
                  <input id="inpPromoSlotTitle${n}" type="text" placeholder="Judul yang tampil di samping player" value="${escapeHtml(slot.title || "")}" />
                </div>
              </div>
            </div>
          `;
        }).join("")}

        <div class="field">
          <label for="inpPromoBadge">Teks Badge / Keterangan di Atas Judul Video (kosongkan jika ingin disembunyikan)</label>
          <input id="inpPromoBadge" type="text" placeholder="Contoh: 🎬 Cuplikan Singkat ASIX STUDIO" value="${escapeHtml(pv.badge_text ?? "")}" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="inpPromoTitle">Judul Cadangan Blok Video</label>
            <input id="inpPromoTitle" type="text" value="${escapeHtml(pv.title || "")}" />
          </div>
          <div class="field">
            <label for="inpPromoCta">Teks Tombol CTA</label>
            <input id="inpPromoCta" type="text" value="${escapeHtml(pv.cta_text || "Yuk Mulai Belajar")}" />
          </div>
        </div>
        <div class="field" style="margin-bottom:0;">
          <label for="inpPromoDesc">Ringkasan Video</label>
          <textarea id="inpPromoDesc">${escapeHtml(pv.description || "")}</textarea>
        </div>
      </div>

      <div class="form-section">
        <h3>4. Sticky Running Text (1 Baris = 1 Teks)</h3>
        <div class="field">
          <label for="inpRunningText">Daftar Teks Berjalan</label>
          <textarea id="inpRunningText" placeholder="Satu kalimat per baris...">${escapeHtml(runningLines)}</textarea>
        </div>
      </div>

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

      <div class="form-section">
        <h3>6. Pembayaran Asix Store (QRIS &amp; Rekening Bank)</h3>
        <div class="field">
          <label>Gambar QRIS Resmi (Upload dari Galeri → Cloudinary)</label>
          <div class="upload-inline">
            <div class="cover-upload-preview" id="adminQrisPreviewBox" style="width:110px;aspect-ratio:1/1;">
              ${normalizeImageUrl(settings.qris_url) ? `<img src="${escapeHtml(normalizeImageUrl(settings.qris_url))}" alt="QRIS" />` : "Belum ada QRIS"}
            </div>
            <div>
              <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                📤 Upload Gambar QRIS
                <input id="inpQrisFile" type="file" accept="image/*" style="display:none;" />
              </label>
              <input id="inpQrisUrl" type="hidden" value="${escapeHtml(settings.qris_url || "")}" />
              <div id="qrisUploadStatus" class="field-hint" style="margin-top:6px;">Otomatis tampil di halaman Checkout Asix Store.</div>
            </div>
          </div>
        </div>
        <div class="field" style="margin-bottom:0;">
          <label for="inpBankInfo">Info Rekening Transfer Bank</label>
          <textarea id="inpBankInfo" placeholder="Contoh:&#10;Bank BCA: 1234567890&#10;a.n. ASIX STUDIO&#10;&#10;Bank Mandiri: 0987654321&#10;a.n. ASIX STUDIO">${escapeHtml(settings.bank_info || "")}</textarea>
        </div>
      </div>

      <div class="form-section">
        <h3>7. Statistik Kunjungan di Halaman Depan (Opsional)</h3>
        <label class="switch-row">
          <input id="chkShowTrafficHome" type="checkbox" ${settings.show_traffic_home ? "checked" : ""} />
          <span>Tampilkan Kartu Statistik Kunjungan &amp; Ekosistem di Halaman Home (Publik)</span>
        </label>
        <p class="field-hint" style="margin:-4px 0 12px;">
          Default dalam kondisi <strong>Nonaktif (Sembunyi)</strong>. Aktifkan kapan saja setelah jumlah kunjungan ramai, sementara pencatatan trafik di menu <strong>📈 Log Aktivitas</strong> tetap berjalan otomatis di belakang layar.
        </p>
        <div class="field" style="margin-bottom:0;max-width:300px;">
          <label for="inpTrafficOffset">Offset Angka Kunjungan Awal (Opsional)</label>
          <input id="inpTrafficOffset" type="number" min="0" value="${Number(settings.traffic_offset) || 0}" />
          <span class="field-hint">Isi 0 untuk murni data baru, atau isi angka riwayat dari web lama.</span>
        </div>
      </div>

      <div class="form-section">
        <h3>8. Tombol Pill &ldquo;Join&rdquo; di Header (Pengunjung Belum Login)</h3>
        <div class="form-grid-2">
          <div class="field" style="margin-bottom:0;">
            <label for="selJoinMode">Tujuan Mode Tombol Join</label>
            <select id="selJoinMode">
              <option value="external" ${(settings.join_mode || "external") === "external" ? "selected" : ""}>🔗 Link Eksternal (Default: Lynk.id / Custom URL)</option>
              <option value="modul" ${settings.join_mode === "modul" ? "selected" : ""}>🎓 Langsung ke Modul Tertentu (mis. Modul 3)</option>
              <option value="academy" ${settings.join_mode === "academy" ? "selected" : ""}>📚 Arahkan ke Katalog Asix Academy</option>
              <option value="cart" ${settings.join_mode === "cart" ? "selected" : ""}>🛒 Buka Keranjang Asix Store</option>
              <option value="wa" ${settings.join_mode === "wa" ? "selected" : ""}>💬 Chat WhatsApp Admin Resmi</option>
            </select>
          </div>
          <div class="field" id="wrapJoinUrl" style="margin-bottom:0;${(settings.join_mode || "external") === "external" ? "" : "display:none;"}">
            <label for="inpJoinUrl">URL Tujuan Tombol Join</label>
            <input id="inpJoinUrl" type="text" placeholder="https://lynk.id/asix_studio" value="${escapeHtml(settings.join_url || "https://lynk.id/asix_studio")}" />
            <span class="field-hint">Buka tab baru tanpa popup login Google. Kosongkan untuk fallback ke <code>https://lynk.id/asix_studio</code>.</span>
          </div>
          <div class="field" id="wrapJoinModul" style="margin-bottom:0;${settings.join_mode === "modul" ? "" : "display:none;"}">
            <label for="selJoinModulId">Pilih Modul Tujuan</label>
            <select id="selJoinModulId">
              <option value="">-- Pilih Modul Asix Academy --</option>
              ${adminState.moduls
                .map((m) => `<option value="${escapeHtml(m.id)}" ${settings.join_modul_id === m.id ? "selected" : ""}>${escapeHtml(m.id)} — ${escapeHtml(m.nama_modul)}</option>`)
                .join("")}
            </select>
            <span class="field-hint">Pengunjung langsung diarahkan ke halaman preview &amp; checkout modul ini.</span>
          </div>
        </div>
        <p class="field-hint" style="margin:10px 0 0;">
          Tombol <strong>Masuk (Google)</strong> tetap tersedia terpisah di sebelah kanan tombol Join agar member lama selalu punya akses login.
        </p>
      </div>

      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        <button id="btnSaveSettings" type="submit" class="btn btn-primary">💾 Simpan Pengaturan ke Firestore</button>
        <a href="#/" class="btn btn-secondary">👁️ Lihat Hasil di Home</a>
      </div>
    </form>
  `;

  bindSettingsForm(settings);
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

  document.getElementById("inpQrisFile")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById("qrisUploadStatus");
    const box = document.getElementById("adminQrisPreviewBox");
    if (statusEl) statusEl.textContent = "Mengompres & mengunggah QRIS...";
    try {
      const res = await uploadImageToStorage(file);
      document.getElementById("inpQrisUrl").value = res.url;
      if (box) box.innerHTML = `<img src="${escapeHtml(res.url)}" alt="QRIS" />`;
      if (statusEl) statusEl.textContent = `✓ QRIS terunggah (${formatBytes(res.compressedBytes)}) — klik Simpan Pengaturan.`;
      showToast("QRIS berhasil diunggah ke Cloudinary!", "success");
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("selJoinMode")?.addEventListener("change", (e) => {
    const wrapUrl = document.getElementById("wrapJoinUrl");
    const wrapMod = document.getElementById("wrapJoinModul");
    if (wrapUrl) wrapUrl.style.display = e.target.value === "external" ? "flex" : "none";
    if (wrapMod) wrapMod.style.display = e.target.value === "modul" ? "flex" : "none";
  });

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
      promo_video: (() => {
        const videos = [1, 2, 3].map((n) => ({
          active: Boolean(document.getElementById(`chkPromoSlotActive${n}`)?.checked),
          url: document.getElementById(`inpPromoSlotUrl${n}`)?.value.trim() || "",
          label: document.getElementById(`inpPromoSlotLabel${n}`)?.value.trim() || "",
          title: document.getElementById(`inpPromoSlotTitle${n}`)?.value.trim() || ""
        }));
        const firstActiveUrl = (videos.find((v) => v.active && v.url) || {}).url || "";
        return {
          enabled: document.getElementById("chkPromoEnabled").checked,
          youtube_url: firstActiveUrl,
          auto_rotate: Boolean(document.getElementById("chkPromoAutoRotate")?.checked),
          mute_default: Boolean(document.getElementById("chkPromoMuteDefault")?.checked),
          videos,
          badge_text: document.getElementById("inpPromoBadge").value.trim(),
          title: document.getElementById("inpPromoTitle").value.trim(),
          description: document.getElementById("inpPromoDesc").value.trim(),
          cta_text: document.getElementById("inpPromoCta").value.trim() || "Yuk Mulai Belajar",
          cta_target: "academy"
        };
      })(),
      running_text: runningLines,
      qris_url: document.getElementById("inpQrisUrl")?.value.trim() || "",
      bank_info: document.getElementById("inpBankInfo")?.value.trim() || "",
      show_traffic_home: Boolean(document.getElementById("chkShowTrafficHome")?.checked),
      traffic_offset: Math.max(0, Number(document.getElementById("inpTrafficOffset")?.value) || 0),
      join_mode: document.getElementById("selJoinMode")?.value || "external",
      join_url: document.getElementById("inpJoinUrl")?.value.trim() || "https://lynk.id/asix_studio",
      join_modul_id: document.getElementById("selJoinModulId")?.value.trim() || ""
    };

    try {
      await saveSiteSettings(payload);
      applySiteTheme(payload);
      refreshAuthHeader();
      showToast("Pengaturan Website & Tema berhasil disimpan!", "success");
    } catch (err) {
      showToast(`Gagal menyimpan: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "💾 Simpan Pengaturan ke Firestore";
    }
  });
}
