// =============================================================================
// ASIX STUDIO OFFICIAL — Modul Super Admin Store & Kasir POS (Tahap 5 FINAL)
// 1. Kelola Produk Digital (CRUD + Cover & Infografis Cloudinary + Mode Internal/Eksternal)
// 2. Pesanan Online & Laporan Omzet (Verifikasi 1-Klik, Bukti Cloudinary, CSV)
// 3. Kasir / POS Manual (Produk Store + Modul + Item Custom, Diskon, Struk 58mm)
// =============================================================================

import { APP_CONFIG } from "./config.js";
import { getSiteSettings } from "./theme.js";

const ADMIN_STORE_DOMAIN = String(APP_CONFIG.domain || "https://asix-studio.pages.dev").replace(/\/+$/, "");
import {
  fetchAllProducts,
  saveProductDoc,
  deleteProductDoc,
  fetchAllModuls,
  fetchAllMembers,
  saveMemberDoc,
  fetchAllOrdersAdmin,
  createStoreOrder,
  updateOrderStatusAdmin,
  deleteOrderDoc,
  swapSortOrder
} from "./firebase.js";
import { uploadImageToStorage } from "./storage.js";
import { printOrderInvoiceA4, printOrderReceipt58mm, buildThermalWaText, downloadOrderReceiptPng } from "./store.js";
import { getLocalDateIso } from "./analytics.js";
import {
  escapeHtml,
  formatRupiah,
  formatBytes,
  formatDateIndo,
  normalizeImageUrl,
  generateNextCode,
  generateOrderCode,
  buildWaLink,
  showToast,
  openModal,
  closeModal
} from "./utils.js";

const ORDER_STATUS_META = {
  menunggu_verifikasi: { label: "⏳ Menunggu Verifikasi", cls: "pill-pending" },
  diproses: { label: "⚙️ Diproses", cls: "pill-preview" },
  selesai: { label: "✅ Lunas / Selesai", cls: "pill-aktif" },
  dibatalkan: { label: "❌ Dibatalkan", cls: "pill-nonaktif" }
};

const storeAdminState = {
  subTab: "products", // products | orders | pos
  products: [],
  moduls: [],
  members: [],
  orders: [],
  // Filters Produk
  search: "",
  statusFilter: "semua",
  // Filters Pesanan
  orderSearch: "",
  orderStatusFilter: "semua",
  orderSourceFilter: "semua",
  // State Laporan Penjualan
  reportPreset: "30d",
  reportFrom: (() => { const d = new Date(); d.setDate(d.getDate() - 29); return getLocalDateIso(d); })(),
  reportTo: getLocalDateIso(),
  // State Kasir POS
  posCatalogTab: "products", // products | moduls
  posSearch: "",
  posCart: [],
  posCustomerNama: "Pelanggan Walk-In",
  posCustomerWa: "",
  posCustomerEmail: "",
  posDiscountType: "rp", // rp | pct
  posDiscountVal: 0,
  posPayMethod: "tunai", // tunai | qris | transfer
  posCashReceived: 0,
  posCatatan: ""
};

export function setStoreAdminSubTab(tabKey) {
  if (["products", "orders", "pos", "report"].includes(tabKey)) {
    storeAdminState.subTab = tabKey;
  }
}

export async function renderStoreAdminTab(panelEl) {
  const [products, moduls, orders, members] = await Promise.all([
    fetchAllProducts(),
    fetchAllModuls(),
    fetchAllOrdersAdmin(),
    fetchAllMembers()
  ]);

  storeAdminState.products = products;
  storeAdminState.moduls = moduls;
  storeAdminState.orders = orders;
  storeAdminState.members = members;

  const pendingOrdersCount = orders.filter((o) => o.status === "menunggu_verifikasi").length;

  panelEl.innerHTML = `
    <div class="admin-subtabs" id="storeAdminSubtabs">
      <button type="button" class="admin-subtab-btn ${storeAdminState.subTab === "products" ? "active" : ""}" data-st-tab="products">
        📦 Kelola Produk (${products.length})
      </button>
      <button type="button" class="admin-subtab-btn ${storeAdminState.subTab === "orders" ? "active" : ""}" data-st-tab="orders">
        📋 Pesanan &amp; Omzet (${orders.length})
        ${pendingOrdersCount > 0 ? `<span class="pending-dot-count">${pendingOrdersCount}</span>` : ""}
      </button>
      <button type="button" class="admin-subtab-btn ${storeAdminState.subTab === "pos" ? "active" : ""}" data-st-tab="pos">
        🧾 Kasir / POS Manual
      </button>
      <button type="button" class="admin-subtab-btn ${storeAdminState.subTab === "report" ? "active" : ""}" data-st-tab="report">
        📊 Laporan Penjualan
      </button>
    </div>
    <div id="storeAdminSubBody"></div>
  `;

  panelEl.querySelectorAll("#storeAdminSubtabs .admin-subtab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      storeAdminState.subTab = btn.dataset.stTab;
      renderStoreAdminTab(panelEl);
    });
  });

  const subBody = document.getElementById("storeAdminSubBody");
  if (storeAdminState.subTab === "products") {
    renderProductsCrudSubTab(subBody, panelEl);
  } else if (storeAdminState.subTab === "orders") {
    renderOrdersSubTab(subBody, panelEl);
  } else if (storeAdminState.subTab === "report") {
    renderSalesReportSubTab(subBody, panelEl);
  } else {
    renderPosCashierSubTab(subBody, panelEl);
  }
}

// =============================================================================
// SUB-TAB 1: KELOLA PRODUK DIGITAL
// =============================================================================

function renderProductsCrudSubTab(subBody, parentPanelEl) {
  subBody.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>Kelola Produk Digital Asix Store</h2>
        <p class="admin-sub" style="margin-bottom:0;">Tambahkan produk digital dengan mode <strong>Checkout Internal</strong> (QRIS/Transfer) atau <strong>Link Eksternal</strong> (Lynk.id, dll).</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btnAddStoreProd">+ Tambah Produk</button>
    </div>

    <div class="admin-toolbar">
      <input id="inpAdminProdSearch" class="admin-search" type="search" placeholder="Cari nama produk, kategori, atau kode..." value="${escapeHtml(storeAdminState.search)}" />
      <select id="selAdminProdStatus" class="admin-filter-select">
        <option value="semua" ${storeAdminState.statusFilter === "semua" ? "selected" : ""}>Semua Status</option>
        <option value="aktif" ${storeAdminState.statusFilter === "aktif" ? "selected" : ""}>Aktif</option>
        <option value="nonaktif" ${storeAdminState.statusFilter === "nonaktif" ? "selected" : ""}>Nonaktif</option>
      </select>
    </div>

    <div id="adminProductsList" class="admin-list"></div>
  `;

  document.getElementById("btnAddStoreProd")?.addEventListener("click", () => {
    openProductModal(null, parentPanelEl);
  });

  document.getElementById("inpAdminProdSearch")?.addEventListener("input", (e) => {
    storeAdminState.search = e.target.value;
    paintProductsList(parentPanelEl);
  });

  document.getElementById("selAdminProdStatus")?.addEventListener("change", (e) => {
    storeAdminState.statusFilter = e.target.value;
    paintProductsList(parentPanelEl);
  });

  paintProductsList(parentPanelEl);
}

function paintProductsList(parentPanelEl) {
  const box = document.getElementById("adminProductsList");
  if (!box) return;

  const q = storeAdminState.search.trim().toLowerCase();
  const filtered = storeAdminState.products.filter((p) => {
    if (storeAdminState.statusFilter !== "semua" && p.status !== storeAdminState.statusFilter) return false;
    if (!q) return true;
    return `${p.id} ${p.nama || ""} ${p.kategori || ""}`.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    box.innerHTML = `
      <div class="empty-state-box">
        <strong>Belum ada produk di Asix Store</strong>
        <p>Klik <strong>+ Tambah Produk</strong> untuk mulai mengisi etalase Asix Store &amp; Sorotan Produk di Home.</p>
      </div>
    `;
    return;
  }

  const canReorder = !q && storeAdminState.statusFilter === "semua";

  box.innerHTML = filtered
    .map((p, idx) => {
      const thumb = normalizeImageUrl(p.cover_url);
      const promo = Number(p.harga_promo) || 0;
      const normal = Number(p.harga_normal) || 0;
      const priceText = promo > 0 && normal > promo
        ? `${formatRupiah(promo)} (Normal ${formatRupiah(normal)})`
        : formatRupiah(promo || normal);
      const isExt = p.checkout_mode === "external";

      return `
        <article class="admin-item-card">
          <div class="admin-item-main">
            <div class="admin-item-thumb">
              ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(p.nama)}" loading="lazy" />` : "⚡"}
            </div>
            <div class="admin-item-info">
              <div class="admin-item-title-row">
                <span class="code-chip">#${Number(p.urutan) || idx + 1} • ${escapeHtml(p.id)}</span>
                <strong>${escapeHtml(p.nama)}</strong>
                <span class="pill-status ${isExt ? "pill-preview" : "pill-admin"}">
                  ${isExt ? "↗ Link Eksternal" : "⚡ Checkout Store"}
                </span>
                <span class="pill-status ${p.status === "nonaktif" ? "pill-nonaktif" : "pill-aktif"}">
                  ${p.status === "nonaktif" ? "Nonaktif" : "Aktif"}
                </span>
              </div>
              <div class="admin-meta-row">
                <span>🏷️ ${escapeHtml(p.kategori || "Produk Digital")}</span>
                <span>💰 ${escapeHtml(priceText)}</span>
                ${p.infografis_url ? `<span>🖼️ Ada Infografis</span>` : ""}
                ${p.akses_url ? `<span>🔗 Ada Link Akses Digital</span>` : ""}
              </div>
            </div>
          </div>

          <div class="admin-item-actions">
            ${
              canReorder
                ? `<div class="order-btns">
                     <button type="button" class="order-btn" data-move-prod="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                     <button type="button" class="order-btn" data-move-prod="down" data-idx="${idx}" ${idx === filtered.length - 1 ? "disabled" : ""}>↓</button>
                   </div>`
                : ""
            }
            <button type="button" class="btn btn-secondary btn-xs" data-edit-prod="${escapeHtml(p.id)}">✏️</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-prod="${escapeHtml(p.id)}">🗑️</button>
          </div>
        </article>
      `;
    })
    .join("");

  box.querySelectorAll("[data-move-prod]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.idx);
      const swapIdx = btn.dataset.moveProd === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= filtered.length) return;
      btn.disabled = true;
      await swapSortOrder("products", filtered[idx], filtered[swapIdx]);
      showToast("Urutan produk diperbarui.", "success");
      await renderStoreAdminTab(parentPanelEl);
    });
  });

  box.querySelectorAll("[data-edit-prod]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = storeAdminState.products.find((p) => p.id === btn.dataset.editProd);
      if (target) openProductModal(target, parentPanelEl);
    });
  });

  box.querySelectorAll("[data-del-prod]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = storeAdminState.products.find((p) => p.id === btn.dataset.delProd);
      if (!target) return;
      openModal({
        title: `Hapus Produk ${target.id}?`,
        bodyHtml: `<p style="margin:0;color:var(--text-soft);font-size:14px;">Hapus <strong>${escapeHtml(target.nama)}</strong> dari etalase Asix Store?</p>`,
        footerHtml: `
          <button type="button" class="btn btn-ghost btn-sm" id="btnCancelDelP">Batal</button>
          <button type="button" class="btn btn-danger btn-sm" id="btnConfirmDelP">🗑️ Ya, Hapus</button>
        `
      });
      document.getElementById("btnCancelDelP")?.addEventListener("click", closeModal);
      document.getElementById("btnConfirmDelP")?.addEventListener("click", async () => {
        await deleteProductDoc(target.id);
        closeModal();
        showToast("Produk dihapus.", "success");
        await renderStoreAdminTab(parentPanelEl);
      });
    });
  });
}

function openProductModal(existing = null, parentPanelEl) {
  const isEdit = Boolean(existing);
  const autoId = isEdit
    ? existing.id
    : generateNextCode(storeAdminState.products.map((p) => p.id), "PRD-", 4);
  const nextUrutan = isEdit
    ? Number(existing.urutan) || 1
    : storeAdminState.products.reduce((m, p) => Math.max(m, Number(p.urutan) || 0), 0) + 1;
  const previewSrc = normalizeImageUrl(existing?.cover_url || "");
  const currentInfoUrl = String(existing?.infografis_url || "").trim();
  const infoPreviewSrc = normalizeImageUrl(currentInfoUrl);
  const fiturLines = Array.isArray(existing?.fitur_list) ? existing.fitur_list.join("\n") : "";

  openModal({
    title: isEdit ? `Edit Produk — ${existing.id}` : "Tambah Produk Digital Baru",
    size: "lg",
    bodyHtml: `
      <form id="formProductModal">
        <div class="form-grid-2">
          <div class="field">
            <label for="pId">Kode Produk (Otomatis)</label>
            <input id="pId" type="text" value="${escapeHtml(autoId)}" readonly />
          </div>
          <div class="field">
            <label for="pUrutan">Urutan Tampil</label>
            <input id="pUrutan" type="number" min="1" value="${nextUrutan}" required />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="pNama">Nama Produk *</label>
            <input id="pNama" type="text" value="${escapeHtml(existing?.nama || "")}" placeholder="Contoh: Template Web App Rental Mobil Custom" required />
          </div>
          <div class="field">
            <label for="pKategori">Kategori *</label>
            <input id="pKategori" type="text" value="${escapeHtml(existing?.kategori || "Template Web App")}" placeholder="Template Web App / Skill AI / Kelas / E-Book" required />
          </div>
        </div>

        <div class="field">
          <label for="pDeskripsi">Deskripsi Produk</label>
          <textarea id="pDeskripsi" style="min-height:95px;" placeholder="Jelaskan manfaat, cara pakai, dan detail produk...">${escapeHtml(existing?.deskripsi || "")}</textarea>
        </div>

        <div class="field">
          <label for="pFitur">Daftar Benefit / Fitur (Opsional, 1 baris = 1 poin)</label>
          <textarea id="pFitur" style="min-height:76px;" placeholder="Source code lengkap HTML/CSS/JS + GAS&#10;Panduan deploy Vercel &amp; Google Sheet&#10;Bebas ubah warna tema &amp; logo">${escapeHtml(fiturLines)}</textarea>
        </div>

        <div class="field">
          <label>Cover Produk (Upload Galeri → Cloudinary)</label>
          <div class="upload-inline">
            <div class="cover-upload-preview" id="prodCoverPreviewBox">
              ${previewSrc ? `<img src="${escapeHtml(previewSrc)}" alt="Cover" />` : "Belum ada cover"}
            </div>
            <div>
              <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                📤 Pilih Cover Produk
                <input id="inpProdCoverFile" type="file" accept="image/*" style="display:none;" />
              </label>
              <input id="pCoverUrl" type="hidden" value="${escapeHtml(existing?.cover_url || "")}" />
              <div id="prodCoverStatus" class="field-hint" style="margin-top:6px;">Otomatis dikompres &lt; 200 KB ke Cloudinary.</div>
            </div>
          </div>
        </div>

        <div class="field">
          <label>Infografis / Gambar Panduan (Opsional — Upload Galeri → Cloudinary)</label>
          <div class="upload-inline">
            <div class="cover-upload-preview" id="prodInfoPreviewBox">
              ${infoPreviewSrc ? `<img src="${escapeHtml(infoPreviewSrc)}" alt="Infografis Panduan" />` : "Belum ada infografis"}
            </div>
            <div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                  📤 Pilih Infografis Panduan
                  <input id="inpProdInfoFile" type="file" accept="image/*" style="display:none;" />
                </label>
                <button type="button" class="btn btn-ghost btn-xs" id="btnRemoveProdInfo" ${currentInfoUrl ? "" : "hidden"}>🗑️ Hapus</button>
              </div>
              <input id="pInfografisUrl" type="hidden" value="${escapeHtml(currentInfoUrl)}" />
              <div id="prodInfoStatus" class="field-hint" style="margin-top:6px;">Tampil di Detail Produk &amp; bisa diperbesar/diunduh pelanggan (otomatis dikompres &lt; 200 KB ke Cloudinary).</div>
            </div>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="pHargaNormal">Harga Normal / Coret (Rp)</label>
            <input id="pHargaNormal" type="number" min="0" step="1000" value="${Number(existing?.harga_normal) || 0}" />
          </div>
          <div class="field">
            <label for="pHargaPromo">Harga Promo / Jual (Rp)</label>
            <input id="pHargaPromo" type="number" min="0" step="1000" value="${Number(existing?.harga_promo) || 0}" />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="pCheckoutMode">Mode Checkout</label>
            <select id="pCheckoutMode">
              <option value="internal" ${(existing?.checkout_mode || "internal") === "internal" ? "selected" : ""}>⚡ Checkout Internal Asix Store (Keranjang + QRIS/Transfer)</option>
              <option value="external" ${existing?.checkout_mode === "external" ? "selected" : ""}>↗ Link Eksternal (Misal Lynk.id)</option>
            </select>
          </div>
          <div class="field">
            <label for="pStatus">Status</label>
            <select id="pStatus">
              <option value="aktif" ${(existing?.status || "aktif") === "aktif" ? "selected" : ""}>Aktif (Tampil di Store)</option>
              <option value="nonaktif" ${existing?.status === "nonaktif" ? "selected" : ""}>Nonaktif (Sembunyi)</option>
            </select>
          </div>
        </div>

        <div class="field" id="wrapExternalUrl" style="${existing?.checkout_mode === "external" ? "" : "display:none;"}">
          <label for="pExternalUrl">Link Checkout Eksternal (Lynk.id / dll)</label>
          <input id="pExternalUrl" type="url" value="${escapeHtml(existing?.external_url || "")}" placeholder="https://lynk.id/asix_studio/..." />
        </div>

        <div class="field" style="margin-bottom:0;">
          <label for="pAksesUrl">Link Akses / Unduh Produk Digital (Otomatis muncul di Lacak Pesanan saat Lunas)</label>
          <input id="pAksesUrl" type="url" value="${escapeHtml(existing?.akses_url || "")}" placeholder="https://drive.google.com/... atau link akses produk" />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelProdM">Batal</button>
      <button type="submit" form="formProductModal" class="btn btn-primary btn-sm" id="btnSaveProdM">💾 Simpan Produk</button>
    `
  });

  document.getElementById("btnCancelProdM")?.addEventListener("click", closeModal);

  document.getElementById("pCheckoutMode")?.addEventListener("change", (e) => {
    const wrap = document.getElementById("wrapExternalUrl");
    if (wrap) wrap.style.display = e.target.value === "external" ? "flex" : "none";
  });

  document.getElementById("inpProdCoverFile")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById("prodCoverStatus");
    const box = document.getElementById("prodCoverPreviewBox");
    if (statusEl) statusEl.textContent = "Mengompres & upload ke Cloudinary...";
    try {
      const res = await uploadImageToStorage(file);
      document.getElementById("pCoverUrl").value = res.url;
      if (box) box.innerHTML = `<img src="${escapeHtml(res.url)}" alt="Cover" />`;
      if (statusEl) statusEl.textContent = `✓ Terunggah (${formatBytes(res.compressedBytes)}) — klik Simpan Produk.`;
      showToast("Cover produk berhasil diunggah!", "success");
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("inpProdInfoFile")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById("prodInfoStatus");
    const box = document.getElementById("prodInfoPreviewBox");
    const rmBtn = document.getElementById("btnRemoveProdInfo");
    if (statusEl) statusEl.textContent = "Mengompres & upload infografis ke Cloudinary...";
    try {
      const res = await uploadImageToStorage(file);
      document.getElementById("pInfografisUrl").value = res.url;
      if (box) box.innerHTML = `<img src="${escapeHtml(res.url)}" alt="Infografis Panduan" />`;
      if (rmBtn) rmBtn.hidden = false;
      if (statusEl) statusEl.textContent = `✓ Terunggah (${formatBytes(res.compressedBytes)}) — klik Simpan Produk.`;
      showToast("Infografis panduan berhasil diunggah!", "success");
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("btnRemoveProdInfo")?.addEventListener("click", () => {
    const hidden = document.getElementById("pInfografisUrl");
    const box = document.getElementById("prodInfoPreviewBox");
    const rmBtn = document.getElementById("btnRemoveProdInfo");
    const statusEl = document.getElementById("prodInfoStatus");
    if (hidden) hidden.value = "";
    if (box) box.textContent = "Belum ada infografis";
    if (rmBtn) rmBtn.hidden = true;
    if (statusEl) statusEl.textContent = "Infografis dihapus — klik Simpan Produk untuk menerapkan.";
  });

  document.getElementById("formProductModal")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnSaveProdM");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    const fiturList = document.getElementById("pFitur").value
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      await saveProductDoc(
        document.getElementById("pId").value.trim(),
        {
          nama: document.getElementById("pNama").value.trim(),
          kategori: document.getElementById("pKategori").value.trim() || "Produk Digital",
          deskripsi: document.getElementById("pDeskripsi").value.trim(),
          fitur_list: fiturList,
          cover_url: document.getElementById("pCoverUrl").value.trim(),
          infografis_url: document.getElementById("pInfografisUrl")?.value.trim() || "",
          harga_normal: Number(document.getElementById("pHargaNormal").value) || 0,
          harga_promo: Number(document.getElementById("pHargaPromo").value) || 0,
          checkout_mode: document.getElementById("pCheckoutMode").value,
          external_url: document.getElementById("pExternalUrl").value.trim(),
          akses_url: document.getElementById("pAksesUrl").value.trim(),
          urutan: Number(document.getElementById("pUrutan").value) || 1,
          status: document.getElementById("pStatus").value
        },
        !isEdit
      );
      closeModal();
      showToast(isEdit ? "Produk berhasil diperbarui!" : "Produk baru berhasil ditambahkan!", "success");
      await renderStoreAdminTab(parentPanelEl);
    } catch (err) {
      showToast(`Gagal simpan produk: ${err.message}`, "error");
      btn.disabled = false;
      btn.textContent = "💾 Simpan Produk";
    }
  });
}

// =============================================================================
// SUB-TAB 2: VERIFIKASI PESANAN ONLINE & LAPORAN OMZET GABUNGAN (TAHAP 5)
// =============================================================================

function renderOrdersSubTab(subBody, parentPanelEl) {
  const orders = storeAdminState.orders;
  const todayIso = new Date().toISOString().slice(0, 10);

  const lunasOrders = orders.filter((o) => o.status === "selesai");
  const totalOmzet = lunasOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const todayOmzet = lunasOrders
    .filter((o) => o.tanggal === todayIso)
    .reduce((s, o) => s + (Number(o.total) || 0), 0);
  const pendingCount = orders.filter((o) => o.status === "menunggu_verifikasi").length;
  const posCount = orders.filter((o) => o.sumber === "pos").length;
  const onlineCount = orders.length - posCount;

  subBody.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>Pesanan Online &amp; Laporan Omzet</h2>
        <p class="admin-sub" style="margin-bottom:0;">Verifikasi bukti bayar pesanan online, cetak Struk 58mm / Invoice A4, dan ekspor laporan transaksi gabungan.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm" id="btnExportOrdersCsv">📥 Export Laporan CSV</button>
        <button type="button" class="btn btn-primary btn-sm" id="btnJumpToPos">+ Transaksi Kasir POS</button>
      </div>
    </div>

    <div class="admin-stats-grid">
      <div class="stat-box"><small>Total Omzet Lunas</small><strong style="font-size:19px;">${formatRupiah(totalOmzet)}</strong></div>
      <div class="stat-box"><small>Omzet Hari Ini</small><strong style="font-size:19px;">${formatRupiah(todayOmzet)}</strong></div>
      <div class="stat-box"><small>Menunggu Verifikasi</small><strong>${pendingCount}</strong></div>
      <div class="stat-box"><small>Online / Kasir POS</small><strong>${onlineCount} / ${posCount}</strong></div>
    </div>

    <div class="admin-toolbar">
      <input id="inpAdminOrderSearch" class="admin-search" type="search" placeholder="Cari kode ORD/POS, nama, email, atau WA..." value="${escapeHtml(storeAdminState.orderSearch)}" />
      <select id="selAdminOrderStatus" class="admin-filter-select">
        <option value="semua" ${storeAdminState.orderStatusFilter === "semua" ? "selected" : ""}>Semua Status</option>
        <option value="menunggu_verifikasi" ${storeAdminState.orderStatusFilter === "menunggu_verifikasi" ? "selected" : ""}>⏳ Menunggu Verifikasi</option>
        <option value="diproses" ${storeAdminState.orderStatusFilter === "diproses" ? "selected" : ""}>⚙️ Diproses</option>
        <option value="selesai" ${storeAdminState.orderStatusFilter === "selesai" ? "selected" : ""}>✅ Lunas / Selesai</option>
        <option value="dibatalkan" ${storeAdminState.orderStatusFilter === "dibatalkan" ? "selected" : ""}>❌ Dibatalkan</option>
      </select>
      <select id="selAdminOrderSource" class="admin-filter-select">
        <option value="semua" ${storeAdminState.orderSourceFilter === "semua" ? "selected" : ""}>Semua Sumber</option>
        <option value="online" ${storeAdminState.orderSourceFilter === "online" ? "selected" : ""}>🌐 Online Store</option>
        <option value="pos" ${storeAdminState.orderSourceFilter === "pos" ? "selected" : ""}>🧾 Kasir POS</option>
      </select>
    </div>

    <div id="adminOrdersList" class="admin-list"></div>
  `;

  document.getElementById("btnJumpToPos")?.addEventListener("click", () => {
    storeAdminState.subTab = "pos";
    renderStoreAdminTab(parentPanelEl);
  });

  document.getElementById("btnExportOrdersCsv")?.addEventListener("click", () => {
    exportOrdersCsv(storeAdminState.orders);
  });

  document.getElementById("inpAdminOrderSearch")?.addEventListener("input", (e) => {
    storeAdminState.orderSearch = e.target.value;
    paintAdminOrdersList(parentPanelEl);
  });
  document.getElementById("selAdminOrderStatus")?.addEventListener("change", (e) => {
    storeAdminState.orderStatusFilter = e.target.value;
    paintAdminOrdersList(parentPanelEl);
  });
  document.getElementById("selAdminOrderSource")?.addEventListener("change", (e) => {
    storeAdminState.orderSourceFilter = e.target.value;
    paintAdminOrdersList(parentPanelEl);
  });

  paintAdminOrdersList(parentPanelEl);
}

function paintAdminOrdersList(parentPanelEl) {
  const box = document.getElementById("adminOrdersList");
  if (!box) return;

  const q = storeAdminState.orderSearch.trim().toLowerCase();
  const filtered = storeAdminState.orders.filter((o) => {
    if (storeAdminState.orderStatusFilter !== "semua" && o.status !== storeAdminState.orderStatusFilter) return false;
    if (storeAdminState.orderSourceFilter !== "semua") {
      const src = o.sumber === "pos" ? "pos" : "online";
      if (src !== storeAdminState.orderSourceFilter) return false;
    }
    if (!q) return true;
    return `${o.id} ${o.order_id || ""} ${o.pembeli_nama || ""} ${o.pembeli_email || ""} ${o.pembeli_wa || ""}`.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    box.innerHTML = `
      <div class="empty-state-box">
        <strong>Belum ada pesanan yang cocok</strong>
        <p>Pesanan dari checkout online Asix Store maupun transaksi Kasir POS Manual akan tampil otomatis di sini.</p>
      </div>
    `;
    return;
  }

  box.innerHTML = filtered
    .map((o) => {
      const st = ORDER_STATUS_META[o.status] || { label: o.status, cls: "pill-locked" };
      const isPos = o.sumber === "pos";
      const itemsSummary = (o.items || []).map((i) => `${i.nama} (x${i.qty})`).join(", ");

      return `
        <article class="admin-item-card">
          <div class="admin-item-info">
            <div class="admin-item-title-row">
              <span class="code-chip">${escapeHtml(o.order_id || o.id)}</span>
              <span class="code-chip">${isPos ? "🧾 POS" : "🌐 Online"}</span>
              <strong>${escapeHtml(o.pembeli_nama || "Pelanggan")}</strong>
              <span class="pill-status ${st.cls}">${st.label}</span>
              ${o.bukti_url ? `<span class="pill-status pill-preview">📎 Bukti Ada</span>` : ""}
            </div>
            <div class="admin-meta-row">
              <span>💰 <strong>${formatRupiah(o.total)}</strong> (${escapeHtml(String(o.metode_bayar || "").toUpperCase())})</span>
              <span>📅 ${escapeHtml(formatDateIndo(o.tanggal || ""))}</span>
              ${o.pembeli_email ? `<span>📧 ${escapeHtml(o.pembeli_email)}</span>` : ""}
              ${o.pembeli_wa ? `<span>📱 ${escapeHtml(o.pembeli_wa)}</span>` : ""}
            </div>
            ${itemsSummary ? `<div style="font-size:12.5px;color:var(--text-soft);margin-top:4px;">📦 ${escapeHtml(itemsSummary)}</div>` : ""}
          </div>

          <div class="admin-item-actions">
            ${
              o.status !== "selesai"
                ? `<button type="button" class="btn btn-primary btn-xs" data-quick-lunas="${escapeHtml(o.id)}">✅ Lunas</button>`
                : ""
            }
            ${
              o.pembeli_email
                ? (() => {
                    const existMbr = storeAdminState.members.find(
                      (m) => (m.email || m.id || "").toLowerCase() === String(o.pembeli_email || "").trim().toLowerCase()
                    );
                    return existMbr
                      ? `<button type="button" class="btn btn-secondary btn-xs" data-promote-member="${escapeHtml(o.id)}" title="Email sudah terdaftar (${escapeHtml(existMbr.member_id || "Member")}) — klik untuk update akses modul">👤 Update Member</button>`
                      : `<button type="button" class="btn btn-primary btn-xs" data-promote-member="${escapeHtml(o.id)}" title="Daftarkan email pembeli ini menjadi Member Asix">👤+ Member</button>`;
                  })()
                : ""
            }
            <button type="button" class="btn btn-secondary btn-xs" data-detail-order="${escapeHtml(o.id)}">👁️ Detail</button>
            <button type="button" class="btn btn-ghost btn-xs" data-print-58="${escapeHtml(o.id)}" title="Cetak Struk Thermal 58mm">🧾 58mm</button>
            <button type="button" class="btn btn-ghost btn-xs" data-print-a4="${escapeHtml(o.id)}" title="Cetak Invoice A4">📄 A4</button>
            <button type="button" class="btn btn-danger btn-xs" data-del-order="${escapeHtml(o.id)}">🗑️</button>
          </div>
        </article>
      `;
    })
    .join("");

  box.querySelectorAll("[data-quick-lunas]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.quickLunas;
      btn.disabled = true;
      try {
        await updateOrderStatusAdmin(id, "selesai");
        showToast(`Pesanan ${id} diverifikasi LUNAS! Link produk otomatis terbuka di Lacak Pesanan.`, "success");
        await renderStoreAdminTab(parentPanelEl);
      } catch (err) {
        showToast(`Gagal verifikasi: ${err.message}`, "error");
        btn.disabled = false;
      }
    });
  });

  box.querySelectorAll("[data-promote-member]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = storeAdminState.orders.find((o) => o.id === btn.dataset.promoteMember);
      if (target) openQuickPromoteMemberModal(target, parentPanelEl);
    });
  });

  box.querySelectorAll("[data-detail-order]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = storeAdminState.orders.find((o) => o.id === btn.dataset.detailOrder);
      if (target) openAdminOrderDetailModal(target, parentPanelEl);
    });
  });

  box.querySelectorAll("[data-print-58]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const orderId = btn.getAttribute("data-print-58");
      const target = storeAdminState.orders.find((o) => o.id === orderId);
      if (target) printOrderReceipt58mm(target);
    });
  });

  box.querySelectorAll("[data-print-a4]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = storeAdminState.orders.find((o) => o.id === btn.dataset.printA4);
      if (target) printOrderInvoiceA4(target);
    });
  });

  box.querySelectorAll("[data-del-order]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = storeAdminState.orders.find((o) => o.id === btn.dataset.delOrder);
      if (!target) return;
      openModal({
        title: `Hapus Pesanan ${target.id}?`,
        bodyHtml: `<p style="margin:0;color:var(--text-soft);font-size:14px;">Hapus data pesanan <strong>${escapeHtml(target.id)}</strong> atas nama <strong>${escapeHtml(target.pembeli_nama)}</strong>?</p>`,
        footerHtml: `
          <button type="button" class="btn btn-ghost btn-sm" id="btnCancelDelOrd">Batal</button>
          <button type="button" class="btn btn-danger btn-sm" id="btnConfirmDelOrd">🗑️ Ya, Hapus</button>
        `
      });
      document.getElementById("btnCancelDelOrd")?.addEventListener("click", closeModal);
      document.getElementById("btnConfirmDelOrd")?.addEventListener("click", async () => {
        await deleteOrderDoc(target.id);
        closeModal();
        showToast("Pesanan berhasil dihapus.", "success");
        await renderStoreAdminTab(parentPanelEl);
      });
    });
  });
}

function openAdminOrderDetailModal(order, parentPanelEl) {
  const settings = getSiteSettings();
  const code = order.order_id || order.id;
  const st = ORDER_STATUS_META[order.status] || { label: order.status, cls: "pill-locked" };
  const proofUrl = normalizeImageUrl(order.bukti_url || "");
  const trackUrl = `${ADMIN_STORE_DOMAIN}/#/store/${encodeURIComponent(code)}`;

  const waBuyerHref = order.pembeli_wa
    ? buildWaLink(
        order.pembeli_wa,
        [
          `Halo ${order.pembeli_nama || "Teman Asix"}, pesanan Anda di ${settings.brand_name} Official (${code}) telah kami verifikasi LUNAS!`,
          "",
          `Total: ${formatRupiah(order.total)}`,
          `Cek status, invoice & akses produk Anda di sini:`,
          trackUrl,
          "",
          "Terima kasih telah berbelanja — Asix Selalu Itu Keren!"
        ].join("\n")
      )
    : "";

  openModal({
    title: `Detail Pesanan — ${code}`,
    size: "lg",
    bodyHtml: `
      <div class="reader-meta-pills">
        <span class="code-chip">${escapeHtml(code)}</span>
        <span class="code-chip">${order.sumber === "pos" ? "🧾 Kasir POS" : "🌐 Online Store"}</span>
        <span class="pill-status ${st.cls}">${st.label}</span>
      </div>

      <div class="checkout-summary-box">
        <div class="checkout-summary-row"><span>Pembeli</span><strong>${escapeHtml(order.pembeli_nama || "-")}</strong></div>
        <div class="checkout-summary-row"><span>Email</span><strong>${escapeHtml(order.pembeli_email || "-")}</strong></div>
        <div class="checkout-summary-row"><span>WhatsApp</span><strong>${escapeHtml(order.pembeli_wa || "-")}</strong></div>
        <div class="checkout-summary-row"><span>Tanggal</span><strong>${escapeHtml(formatDateIndo(order.tanggal || ""))}</strong></div>
        <div class="checkout-summary-row"><span>Metode</span><strong>${escapeHtml(String(order.metode_bayar || "").toUpperCase())}</strong></div>
        ${order.catatan ? `<div class="checkout-summary-row"><span>Catatan</span><strong>${escapeHtml(order.catatan)}</strong></div>` : ""}
      </div>

      <div class="checkout-summary-box">
        <div class="checkout-summary-head"><strong>Rincian Item</strong><strong>Subtotal</strong></div>
        ${(order.items || [])
          .map((i) => `
            <div class="checkout-summary-row">
              <span>${escapeHtml(i.nama)} × ${i.qty}</span>
              <strong>${formatRupiah(i.subtotal || i.harga * i.qty)}</strong>
            </div>
          `)
          .join("")}
        ${Number(order.diskon) > 0 ? `<div class="checkout-summary-row"><span>Diskon</span><span>− ${formatRupiah(order.diskon)}</span></div>` : ""}
        <div class="checkout-summary-row" style="padding-top:8px;margin-top:6px;border-top:1px solid var(--border-glass);">
          <strong>TOTAL</strong>
          <strong style="color:var(--accent);font-size:16px;">${formatRupiah(order.total)}</strong>
        </div>
      </div>

      ${
        proofUrl
          ? `
            <div class="form-section" style="margin-bottom:14px;">
              <h3 style="margin-bottom:10px;">📎 Bukti Pembayaran</h3>
              <a href="${escapeHtml(proofUrl)}" target="_blank" rel="noopener noreferrer">
                <img src="${escapeHtml(proofUrl)}" alt="Bukti Bayar" style="max-height:260px;border-radius:10px;border:1px solid var(--border-strong);margin:0 auto;" />
              </a>
            </div>
          `
          : ""
      }

      <div class="field" style="margin-bottom:12px;">
        <label for="selUpdateOrderStatus">Ubah Status Pesanan</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <select id="selUpdateOrderStatus" style="flex:1;min-width:180px;">
            <option value="menunggu_verifikasi" ${order.status === "menunggu_verifikasi" ? "selected" : ""}>⏳ Menunggu Verifikasi</option>
            <option value="diproses" ${order.status === "diproses" ? "selected" : ""}>⚙️ Sedang Diproses</option>
            <option value="selesai" ${order.status === "selesai" ? "selected" : ""}>✅ Lunas / Selesai</option>
            <option value="dibatalkan" ${order.status === "dibatalkan" ? "selected" : ""}>❌ Dibatalkan</option>
          </select>
          <button type="button" class="btn btn-primary btn-sm" id="btnApplyOrderStatus">💾 Simpan Status</button>
        </div>
      </div>

      <div class="modal-action-stack">
        ${
          order.pembeli_email
            ? `<button type="button" class="btn btn-primary modal-btn-full" id="btnOrdModalPromoteMember">👤 Jadikan / Update Member Asix (${escapeHtml(order.pembeli_email)})</button>`
            : ""
        }
        ${
          waBuyerHref
            ? `
              <a href="${escapeHtml(buildWaLink(order.pembeli_wa, buildThermalWaText(order, true)))}" target="_blank" rel="noopener noreferrer" class="btn btn-primary modal-btn-full">
                💬 Kirim Struk Format Thermal ke WA ↗
              </a>
              <a href="${escapeHtml(waBuyerHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm modal-btn-full">
                📩 Kirim Pesan Konfirmasi Lunas Biasa ↗
              </a>
            `
            : ""
        }
        <div class="modal-action-pair">
          <button type="button" class="btn btn-secondary btn-sm" id="btnOrdModal58">🖨️ Cetak 58mm</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnOrdModalPng">🖼️ Struk PNG</button>
        </div>
        <div class="modal-action-pair">
          <button type="button" class="btn btn-secondary btn-sm" id="btnOrdModalA4">📄 Invoice A4</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btnOrdModalCopyThermal">📋 Salin Teks Struk</button>
        </div>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-ghost btn-sm" id="btnCloseOrdModal">Tutup</button>`
  });

  document.getElementById("btnCloseOrdModal")?.addEventListener("click", closeModal);
  document.getElementById("btnOrdModalPromoteMember")?.addEventListener("click", () => {
    openQuickPromoteMemberModal(order, parentPanelEl);
  });
  document.getElementById("btnOrdModal58")?.addEventListener("click", () => printOrderReceipt58mm(order));
  document.getElementById("btnOrdModalPng")?.addEventListener("click", () => downloadOrderReceiptPng(order));
  document.getElementById("btnOrdModalA4")?.addEventListener("click", () => printOrderInvoiceA4(order));
  document.getElementById("btnOrdModalCopyThermal")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(buildThermalWaText(order, true));
      showToast("Struk format thermal berhasil disalin! Siap paste di WA.", "success");
    } catch {
      showToast("Gagal menyalin otomatis.", "info");
    }
  });

  document.getElementById("btnApplyOrderStatus")?.addEventListener("click", async () => {
    const newSt = document.getElementById("selUpdateOrderStatus").value;
    const btn = document.getElementById("btnApplyOrderStatus");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";
    try {
      await updateOrderStatusAdmin(order.id, newSt);
      closeModal();
      showToast(`Status pesanan ${code} diperbarui menjadi "${newSt}".`, "success");
      await renderStoreAdminTab(parentPanelEl);
    } catch (err) {
      showToast(`Gagal update status: ${err.message}`, "error");
      btn.disabled = false;
      btn.textContent = "💾 Simpan Status";
    }
  });
}


function detectPurchasedModulIdsFromOrder(order) {
  const matched = new Set();
  const modulList = storeAdminState.moduls || [];
  const productMap = new Map((storeAdminState.products || []).map((p) => [p.id, p]));

  for (const item of (order.items || [])) {
    const pid = String(item.product_id || "").trim();
    const itemNameLower = String(item.nama || "").trim().toLowerCase();

    // 1. Cocok langsung dengan ID modul (misal MOD-001)
    const directMod = modulList.find((m) => m.id === pid);
    if (directMod) {
      matched.add(directMod.id);
      continue;
    }

    // 2. Cocok via field modul_id_terkait di produk Store
    const prod = productMap.get(pid);
    if (prod && prod.modul_id_terkait && modulList.some((m) => m.id === prod.modul_id_terkait)) {
      matched.add(prod.modul_id_terkait);
      continue;
    }

    // 3. Cocok berdasarkan nama modul yang terkandung di nama item pesanan
    if (itemNameLower) {
      for (const m of modulList) {
        const modName = String(m.nama_modul || "").trim().toLowerCase();
        if (modName && (itemNameLower === modName || itemNameLower.includes(modName) || modName.includes(itemNameLower))) {
          matched.add(m.id);
        }
      }
    }
  }
  return matched;
}

function openQuickPromoteMemberModal(order, parentPanelEl) {
  const emailNorm = String(order.pembeli_email || "").trim().toLowerCase();
  if (!emailNorm || !emailNorm.includes("@")) {
    showToast("Pesanan ini tidak memiliki alamat email Gmail yang valid.", "error");
    return;
  }

  const existingMember = (storeAdminState.members || []).find(
    (m) => (m.email || m.id || "").toLowerCase() === emailNorm
  );
  const isUpdate = Boolean(existingMember);
  const isExistingSuperAdmin = existingMember?.role === "super_admin";

  const memberCode = isUpdate
    ? (existingMember.member_id || generateNextCode((storeAdminState.members || []).map((m) => m.member_id), "MBR-", 4))
    : generateNextCode((storeAdminState.members || []).map((m) => m.member_id), "MBR-", 4);

  const preCheckedModuls = new Set(Array.isArray(existingMember?.modul_ids) ? existingMember.modul_ids : []);
  const autoDetectedModuls = detectPurchasedModulIdsFromOrder(order);
  autoDetectedModuls.forEach((id) => preCheckedModuls.add(id));

  const code = order.order_id || order.id;
  const boughtItemsText = (order.items || []).map((i) => `${i.nama} (x${i.qty})`).join(", ");

  const modulChecklistHtml = (storeAdminState.moduls || []).length === 0
    ? `<p class="field-hint" style="margin:0;">Belum ada modul di Asix Academy.</p>`
    : `
      <div class="modul-checklist-grid">
        ${storeAdminState.moduls
          .map((mod) => {
            const isChecked = preCheckedModuls.has(mod.id);
            const isNewlyDetected = autoDetectedModuls.has(mod.id);
            return `
              <label class="modul-check-item">
                <input type="checkbox" name="quick_member_modul_ids" value="${escapeHtml(mod.id)}" ${isChecked ? "checked" : ""} />
                <span>
                  <strong>${escapeHtml(mod.nama_modul)}</strong>
                  <small>${escapeHtml(mod.id)}${isNewlyDetected ? " • ✨ Terdeteksi di pesanan ini" : ""}</small>
                </span>
              </label>
            `;
          })
          .join("")}
      </div>
    `;

  openModal({
    title: isUpdate ? `Update Member — ${existingMember.nama || emailNorm}` : `Jadikan Member Baru — ${code}`,
    size: "lg",
    bodyHtml: `
      <div class="modul-highlight-note" style="margin-bottom:14px;">
        ${
          isUpdate
            ? `ℹ️ Email <strong>${escapeHtml(emailNorm)}</strong> sudah terdaftar (<code>${escapeHtml(memberCode)}</code>). Menyimpan akan <strong>memperbarui data &amp; menambah akses modul tanpa bikin data ganda</strong>.`
            : `✨ Data Nama, Email, dan No. WA terisi otomatis dari pesanan <strong>${escapeHtml(code)}</strong>. Cek centang modul di bawah lalu klik Simpan.`
        }
        ${boughtItemsText ? `<div style="margin-top:4px;font-size:12px;color:var(--text-soft);">Item dibeli: ${escapeHtml(boughtItemsText)}</div>` : ""}
      </div>

      <form id="formQuickPromoteMember">
        <div class="form-grid-2">
          <div class="field">
            <label for="qmId">ID Member</label>
            <input id="qmId" type="text" value="${escapeHtml(memberCode)}" readonly />
          </div>
          <div class="field">
            <label for="qmNama">Nama Lengkap *</label>
            <input id="qmNama" type="text" value="${escapeHtml(existingMember?.nama || order.pembeli_nama || "")}" required />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="qmEmail">Email Gmail (ID Login Google)</label>
            <input id="qmEmail" type="email" value="${escapeHtml(emailNorm)}" readonly />
          </div>
          <div class="field">
            <label for="qmWa">No. WhatsApp</label>
            <input id="qmWa" type="text" value="${escapeHtml(existingMember?.whatsapp || order.pembeli_wa || "")}" placeholder="08..." />
          </div>
        </div>

        <div class="field">
          <label for="qmStatus">Status Akses</label>
          <select id="qmStatus" ${isExistingSuperAdmin ? "disabled" : ""}>
            <option value="aktif" selected>Aktif (Bisa Login Google)</option>
            <option value="nonaktif">Nonaktif</option>
          </select>
        </div>

        <div class="field" style="margin-bottom:0;">
          <div class="modul-checklist-box">
            <div class="modul-checklist-head">
              <strong style="font-size:13.5px;">🎓 Akses Modul yang Dibuka</strong>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-ghost btn-xs" id="btnQmCheckAll">Pilih Semua</button>
                <button type="button" class="btn btn-ghost btn-xs" id="btnQmUncheckAll">Kosongkan</button>
              </div>
            </div>
            ${modulChecklistHtml}
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelQm">Batal</button>
      <button type="submit" form="formQuickPromoteMember" class="btn btn-primary btn-sm" id="btnSaveQm">
        ${isUpdate ? "💾 Update Akses Member" : "💾 Simpan sebagai Member Aktif"}
      </button>
    `
  });

  document.getElementById("btnCancelQm")?.addEventListener("click", closeModal);
  document.getElementById("btnQmCheckAll")?.addEventListener("click", () => {
    document.querySelectorAll('input[name="quick_member_modul_ids"]').forEach((cb) => { cb.checked = true; });
  });
  document.getElementById("btnQmUncheckAll")?.addEventListener("click", () => {
    document.querySelectorAll('input[name="quick_member_modul_ids"]').forEach((cb) => { cb.checked = false; });
  });

  document.getElementById("formQuickPromoteMember")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nama = document.getElementById("qmNama").value.trim();
    const whatsapp = document.getElementById("qmWa").value.trim();
    const status = isExistingSuperAdmin ? "aktif" : (document.getElementById("qmStatus")?.value || "aktif");
    const role = isExistingSuperAdmin ? "super_admin" : (existingMember?.role || "member");
    const checkedModuls = Array.from(document.querySelectorAll('input[name="quick_member_modul_ids"]:checked'))
      .map((cb) => cb.value);

    const btn = document.getElementById("btnSaveQm");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
      await saveMemberDoc(
        emailNorm,
        {
          member_id: memberCode,
          nama: nama || order.pembeli_nama || "Member Asix",
          whatsapp,
          status,
          role,
          modul_ids: checkedModuls
        },
        !isUpdate
      );
      closeModal();
      showToast(
        isUpdate
          ? `Member ${nama} (${emailNorm}) berhasil diperbarui tanpa duplikat!`
          : `Member baru ${nama} (${emailNorm}) berhasil diaktifkan!`,
        "success",
        4000
      );
      await renderStoreAdminTab(parentPanelEl);
    } catch (err) {
      showToast(`Gagal menyimpan member: ${err.message}`, "error");
      btn.disabled = false;
      btn.textContent = isUpdate ? "💾 Update Akses Member" : "💾 Simpan sebagai Member Aktif";
    }
  });
}

function exportOrdersCsv(orders = []) {
  if (!orders.length) {
    showToast("Belum ada data transaksi untuk diekspor.", "info");
    return;
  }
  const csvEsc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const headers = ["order_id", "tanggal", "sumber", "status", "pembeli_nama", "pembeli_email", "pembeli_wa", "metode_bayar", "items", "subtotal", "diskon", "total", "catatan"];
  const lines = [headers.join(",")];
  for (const o of orders) {
    const itemStr = (o.items || []).map((i) => `${i.nama} x${i.qty}`).join(" | ");
    lines.push([
      o.order_id || o.id,
      o.tanggal || "",
      o.sumber || "online",
      o.status || "",
      o.pembeli_nama || "",
      o.pembeli_email || "",
      o.pembeli_wa || "",
      o.metode_bayar || "",
      itemStr,
      Number(o.subtotal) || 0,
      Number(o.diskon) || 0,
      Number(o.total) || 0,
      o.catatan || ""
    ].map(csvEsc).join(","));
  }

  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Laporan-Transaksi-ASIX-STUDIO-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Laporan CSV transaksi berhasil diunduh!", "success");
}

// =============================================================================
// SUB-TAB 3: KASIR / POS MANUAL (TAHAP 5 FINAL)
// =============================================================================

function computePosTotals() {
  const subtotal = storeAdminState.posCart.reduce(
    (sum, item) => sum + (Number(item.harga) || 0) * (Number(item.qty) || 1),
    0
  );
  const rawDisc = Math.max(0, Number(storeAdminState.posDiscountVal) || 0);
  const diskon = storeAdminState.posDiscountType === "pct"
    ? Math.round((subtotal * Math.min(100, rawDisc)) / 100)
    : Math.min(subtotal, rawDisc);
  const total = Math.max(0, subtotal - diskon);
  const cash = Math.max(0, Number(storeAdminState.posCashReceived) || 0);
  const kembalian = storeAdminState.posPayMethod === "tunai" && cash > 0 ? Math.max(0, cash - total) : 0;
  return { subtotal, diskon, total, cash, kembalian };
}

function addPosItem(item) {
  const found = storeAdminState.posCart.find((i) => i.product_id === item.product_id);
  if (found) {
    found.qty += 1;
  } else {
    storeAdminState.posCart.push({
      product_id: item.product_id,
      nama: item.nama,
      harga: Number(item.harga) || 0,
      akses_url: item.akses_url || "",
      qty: 1
    });
  }
}

function renderPosCashierSubTab(subBody, parentPanelEl) {
  subBody.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>🧾 Kasir / POS Manual</h2>
        <p class="admin-sub" style="margin-bottom:0;">Catat penjualan langsung (WA / DM / Offline), hitung diskon &amp; kembalian otomatis, lalu cetak Struk Thermal 58mm atau Invoice A4.</p>
      </div>
    </div>

    <div class="pos-layout">
      <!-- KIRI: KATALOG CEPAT + ITEM CUSTOM -->
      <div class="pos-catalog-pane">
        <div class="pos-pane-head">
          <div class="filter-chips" id="posSourceChips">
            <button type="button" class="filter-chip ${storeAdminState.posCatalogTab === "products" ? "active" : ""}" data-pos-src="products">🛒 Produk Store (${storeAdminState.products.length})</button>
            <button type="button" class="filter-chip ${storeAdminState.posCatalogTab === "moduls" ? "active" : ""}" data-pos-src="moduls">🎓 Modul Academy (${storeAdminState.moduls.length})</button>
          </div>
          <input id="inpPosSearch" class="admin-search" type="search" placeholder="Cari item cepat..." value="${escapeHtml(storeAdminState.posSearch)}" />
        </div>

        <div id="posQuickGrid" class="pos-quick-grid"></div>

        <!-- Tambah Item Custom / Jasa Bebas -->
        <div class="form-section" style="margin-top:14px;margin-bottom:0;">
          <h3 style="margin-bottom:10px;">➕ Tambah Item Custom / Jasa</h3>
          <form id="formPosCustomItem" class="pos-custom-form">
            <input id="posCustomName" type="text" placeholder="Nama item / jasa custom" required />
            <input id="posCustomPrice" type="number" min="0" step="1000" placeholder="Harga (Rp)" required />
            <button type="submit" class="btn btn-secondary btn-sm">+ Tambah</button>
          </form>
        </div>
      </div>

      <!-- KANAN: KERANJANG KASIR & PEMBAYARAN -->
      <div class="pos-cart-pane" id="posCartPane"></div>
    </div>
  `;

  document.querySelectorAll("#posSourceChips [data-pos-src]").forEach((btn) => {
    btn.addEventListener("click", () => {
      storeAdminState.posCatalogTab = btn.dataset.posSrc;
      document.querySelectorAll("#posSourceChips [data-pos-src]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      paintPosQuickGrid(parentPanelEl);
    });
  });

  document.getElementById("inpPosSearch")?.addEventListener("input", (e) => {
    storeAdminState.posSearch = e.target.value;
    paintPosQuickGrid(parentPanelEl);
  });

  document.getElementById("formPosCustomItem")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const nama = document.getElementById("posCustomName").value.trim();
    const harga = Number(document.getElementById("posCustomPrice").value) || 0;
    if (!nama) return;
    addPosItem({
      product_id: `CST-${Date.now().toString(36).toUpperCase()}`,
      nama,
      harga,
      akses_url: ""
    });
    document.getElementById("posCustomName").value = "";
    document.getElementById("posCustomPrice").value = "";
    paintPosCartPane(parentPanelEl);
    showToast(`"${nama}" masuk ke keranjang kasir.`, "info", 1800);
  });

  paintPosQuickGrid(parentPanelEl);
  paintPosCartPane(parentPanelEl);
}

function paintPosQuickGrid(parentPanelEl) {
  const grid = document.getElementById("posQuickGrid");
  if (!grid) return;

  const q = storeAdminState.posSearch.trim().toLowerCase();
  const isMod = storeAdminState.posCatalogTab === "moduls";

  const sourceList = isMod
    ? storeAdminState.moduls.map((m) => ({
        product_id: m.id,
        nama: m.nama_modul || m.id,
        kategori: "Modul Academy",
        harga: Number(m.harga_promo) > 0 ? Number(m.harga_promo) : Number(m.harga_normal) || 0,
        akses_url: `${ADMIN_STORE_DOMAIN}/#/academy/${m.id}`
      }))
    : storeAdminState.products.map((p) => ({
        product_id: p.id,
        nama: p.nama || p.id,
        kategori: p.kategori || "Produk Digital",
        harga: Number(p.harga_promo) > 0 ? Number(p.harga_promo) : Number(p.harga_normal) || 0,
        akses_url: p.akses_url || ""
      }));

  const filtered = sourceList.filter((item) => {
    if (!q) return true;
    return `${item.product_id} ${item.nama} ${item.kategori}`.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="empty-state-box" style="grid-column:1 / -1;padding:20px;"><strong>Belum ada item di tab ini</strong><p>Tambahkan produk/modul atau gunakan form Item Custom di bawah.</p></div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((item, idx) => `
      <button type="button" class="pos-item-tile" data-pos-pick="${idx}">
        <span class="code-chip">${escapeHtml(item.product_id)}</span>
        <strong>${escapeHtml(item.nama)}</strong>
        <span class="pos-tile-price">${formatRupiah(item.harga)}</span>
      </button>
    `)
    .join("");

  grid.querySelectorAll("[data-pos-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chosen = filtered[Number(btn.dataset.posPick)];
      if (!chosen) return;
      addPosItem(chosen);
      paintPosCartPane(parentPanelEl);
    });
  });
}

function paintPosCartPane(parentPanelEl) {
  const pane = document.getElementById("posCartPane");
  if (!pane) return;

  const { subtotal, diskon, total, cash, kembalian } = computePosTotals();
  const isCash = storeAdminState.posPayMethod === "tunai";

  pane.innerHTML = `
    <div class="pos-cart-head">
      <strong>🛒 Keranjang Kasir (${storeAdminState.posCart.reduce((s, i) => s + i.qty, 0)} item)</strong>
      ${storeAdminState.posCart.length > 0 ? `<button type="button" class="cart-del-link" id="btnPosClearCart">Reset</button>` : ""}
    </div>

    <div class="pos-cart-list">
      ${
        storeAdminState.posCart.length === 0
          ? `<div style="padding:18px;text-align:center;font-size:13px;color:var(--text-muted);">Klik item di kiri untuk menambahkan ke transaksi.</div>`
          : storeAdminState.posCart
              .map((item, idx) => `
                <div class="pos-cart-row">
                  <div style="min-width:0;flex:1;">
                    <strong style="display:block;font-size:13.5px;">${escapeHtml(item.nama)}</strong>
                    <small style="color:var(--text-muted);">${formatRupiah(item.harga)} × ${item.qty} = <strong style="color:var(--accent);">${formatRupiah(item.harga * item.qty)}</strong></small>
                  </div>
                  <div class="qty-stepper">
                    <button type="button" data-pos-dec="${idx}">−</button>
                    <span>${item.qty}</span>
                    <button type="button" data-pos-inc="${idx}">+</button>
                  </div>
                </div>
              `)
              .join("")
      }
    </div>

    <form id="formPosSubmit" class="pos-checkout-form">
      <div class="field">
        <label for="posCustNama">Nama Pembeli</label>
        <input id="posCustNama" type="text" value="${escapeHtml(storeAdminState.posCustomerNama)}" required />
      </div>
      <div class="form-grid-2">
        <div class="field">
          <label for="posCustWa">No. WA (Opsional)</label>
          <input id="posCustWa" type="text" placeholder="08..." value="${escapeHtml(storeAdminState.posCustomerWa)}" />
        </div>
        <div class="field">
          <label for="posCustEmail">Email (Opsional)</label>
          <input id="posCustEmail" type="email" placeholder="nama@gmail.com" value="${escapeHtml(storeAdminState.posCustomerEmail)}" />
        </div>
      </div>

      <div class="form-grid-2">
        <div class="field">
          <label for="posDiscVal">Diskon</label>
          <div style="display:flex;gap:6px;">
            <select id="posDiscType" style="width:74px;flex-shrink:0;">
              <option value="rp" ${storeAdminState.posDiscountType === "rp" ? "selected" : ""}>Rp</option>
              <option value="pct" ${storeAdminState.posDiscountType === "pct" ? "selected" : ""}>%</option>
            </select>
            <input id="posDiscVal" type="number" min="0" value="${storeAdminState.posDiscountVal}" />
          </div>
        </div>
        <div class="field">
          <label for="posPayMethod">Metode Bayar</label>
          <select id="posPayMethod">
            <option value="tunai" ${storeAdminState.posPayMethod === "tunai" ? "selected" : ""}>💵 Tunai / Cash</option>
            <option value="qris" ${storeAdminState.posPayMethod === "qris" ? "selected" : ""}>📱 QRIS</option>
            <option value="transfer" ${storeAdminState.posPayMethod === "transfer" ? "selected" : ""}>🏦 Transfer Bank</option>
          </select>
        </div>
      </div>

      ${
        isCash
          ? `
            <div class="field">
              <label for="posCashIn">Uang Diterima (Rp)</label>
              <input id="posCashIn" type="number" min="0" step="1000" value="${storeAdminState.posCashReceived || ""}" placeholder="Nominal uang tunai..." />
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
                <button type="button" class="btn btn-ghost btn-xs" data-cash-preset="${total}">Uang Pas</button>
                <button type="button" class="btn btn-ghost btn-xs" data-cash-preset="50000">50rb</button>
                <button type="button" class="btn btn-ghost btn-xs" data-cash-preset="100000">100rb</button>
              </div>
            </div>
          `
          : ""
      }

      <div class="field">
        <label for="posCatatan">Catatan (Opsional)</label>
        <input id="posCatatan" type="text" value="${escapeHtml(storeAdminState.posCatatan)}" placeholder="Catatan kasir..." />
      </div>

      <div class="pos-total-summary">
        <div class="checkout-summary-row"><span>Subtotal</span><span>${formatRupiah(subtotal)}</span></div>
        ${diskon > 0 ? `<div class="checkout-summary-row"><span>Diskon</span><span>− ${formatRupiah(diskon)}</span></div>` : ""}
        <div class="checkout-summary-row" style="font-size:16px;font-weight:800;color:var(--text-main);padding-top:6px;border-top:1px solid var(--border-glass);">
          <span>TOTAL BAYAR</span>
          <span style="color:var(--accent);">${formatRupiah(total)}</span>
        </div>
        ${isCash && cash > 0 ? `<div class="checkout-summary-row"><span>Kembalian</span><strong style="color:var(--success-ink);">${formatRupiah(kembalian)}</strong></div>` : ""}
      </div>

      <button type="submit" class="btn btn-primary" id="btnPosFinish" style="width:100%;" ${storeAdminState.posCart.length === 0 ? "disabled" : ""}>
        💾 Simpan &amp; Selesaikan Transaksi
      </button>
    </form>
  `;

  document.getElementById("btnPosClearCart")?.addEventListener("click", () => {
    storeAdminState.posCart = [];
    storeAdminState.posDiscountVal = 0;
    storeAdminState.posCashReceived = 0;
    paintPosCartPane(parentPanelEl);
  });

  pane.querySelectorAll("[data-pos-inc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      storeAdminState.posCart[Number(btn.dataset.posInc)].qty += 1;
      paintPosCartPane(parentPanelEl);
    });
  });

  pane.querySelectorAll("[data-pos-dec]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.posDec);
      storeAdminState.posCart[idx].qty -= 1;
      if (storeAdminState.posCart[idx].qty <= 0) storeAdminState.posCart.splice(idx, 1);
      paintPosCartPane(parentPanelEl);
    });
  });

  document.getElementById("posCustNama")?.addEventListener("input", (e) => { storeAdminState.posCustomerNama = e.target.value; });
  document.getElementById("posCustWa")?.addEventListener("input", (e) => { storeAdminState.posCustomerWa = e.target.value; });
  document.getElementById("posCustEmail")?.addEventListener("input", (e) => { storeAdminState.posCustomerEmail = e.target.value; });
  document.getElementById("posCatatan")?.addEventListener("input", (e) => { storeAdminState.posCatatan = e.target.value; });

  document.getElementById("posDiscType")?.addEventListener("change", (e) => {
    storeAdminState.posDiscountType = e.target.value;
    paintPosCartPane(parentPanelEl);
  });
  document.getElementById("posDiscVal")?.addEventListener("change", (e) => {
    storeAdminState.posDiscountVal = Number(e.target.value) || 0;
    paintPosCartPane(parentPanelEl);
  });
  document.getElementById("posPayMethod")?.addEventListener("change", (e) => {
    storeAdminState.posPayMethod = e.target.value;
    paintPosCartPane(parentPanelEl);
  });
  document.getElementById("posCashIn")?.addEventListener("change", (e) => {
    storeAdminState.posCashReceived = Number(e.target.value) || 0;
    paintPosCartPane(parentPanelEl);
  });
  pane.querySelectorAll("[data-cash-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      storeAdminState.posCashReceived = Number(btn.dataset.cashPreset) || 0;
      paintPosCartPane(parentPanelEl);
    });
  });

  document.getElementById("formPosSubmit")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (storeAdminState.posCart.length === 0) return;

    const totals = computePosTotals();
    const btn = document.getElementById("btnPosFinish");
    btn.disabled = true;
    btn.textContent = "Menyimpan Transaksi...";

    const posCode = generateOrderCode("POS");
    try {
      const orderRecord = await createStoreOrder(posCode, {
        sumber: "pos",
        pembeli_nama: storeAdminState.posCustomerNama.trim() || "Pelanggan Walk-In",
        pembeli_email: storeAdminState.posCustomerEmail.trim().toLowerCase(),
        pembeli_wa: storeAdminState.posCustomerWa.trim(),
        catatan: storeAdminState.posCatatan.trim(),
        items: storeAdminState.posCart.map((i) => ({
          product_id: i.product_id,
          nama: i.nama,
          harga: Number(i.harga) || 0,
          qty: Number(i.qty) || 1,
          subtotal: (Number(i.harga) || 0) * (Number(i.qty) || 1),
          akses_url: i.akses_url || ""
        })),
        subtotal: totals.subtotal,
        diskon: totals.diskon,
        total: totals.total,
        metode_bayar: storeAdminState.posPayMethod,
        bayar_tunai: totals.cash,
        kembalian: totals.kembalian,
        bukti_url: "",
        status: "selesai"
      });

      // Reset form kasir
      storeAdminState.posCart = [];
      storeAdminState.posCustomerNama = "Pelanggan Walk-In";
      storeAdminState.posCustomerWa = "";
      storeAdminState.posCustomerEmail = "";
      storeAdminState.posDiscountVal = 0;
      storeAdminState.posCashReceived = 0;
      storeAdminState.posCatatan = "";

      showToast(`Transaksi Kasir ${posCode} berhasil disimpan!`, "success");
      await renderStoreAdminTab(parentPanelEl);
      openPosSuccessModal(orderRecord, parentPanelEl);
    } catch (err) {
      showToast(`Gagal simpan POS: ${err.message}`, "error");
      btn.disabled = false;
      btn.textContent = "💾 Simpan & Selesaikan Transaksi";
    }
  });
}

function openPosSuccessModal(order, parentPanelEl) {
  const code = order.order_id || order.id;
  const thermalWaText = buildThermalWaText(order, false);
  const waThermalHref = order.pembeli_wa
    ? buildWaLink(order.pembeli_wa, thermalWaText)
    : `https://wa.me/?text=${encodeURIComponent(thermalWaText)}`;

  openModal({
    title: "✅ Transaksi Kasir POS Selesai!",
    bodyHtml: `
      <div style="text-align:center;margin-bottom:14px;">
        <div class="order-code-hero">${escapeHtml(code)}</div>
      </div>
      <div class="checkout-summary-box">
        <div class="checkout-summary-row"><span>Pembeli</span><strong>${escapeHtml(order.pembeli_nama)}</strong></div>
        <div class="checkout-summary-row"><span>Metode</span><strong>${escapeHtml(String(order.metode_bayar).toUpperCase())} (LUNAS)</strong></div>
        <div class="checkout-summary-row"><span>Total</span><strong style="color:var(--accent);">${formatRupiah(order.total)}</strong></div>
        ${Number(order.kembalian) > 0 ? `<div class="checkout-summary-row"><span>Kembalian</span><strong>${formatRupiah(order.kembalian)}</strong></div>` : ""}
      </div>
      <div class="modal-action-stack">
        <a href="${escapeHtml(waThermalHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary modal-btn-full">
          💬 Kirim Struk Format Thermal ke WA ↗
        </a>
        <div class="modal-action-pair">
          <button type="button" class="btn btn-secondary btn-sm" id="btnPosSuc58">🖨️ Cetak 58mm</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnPosSucPng">🖼️ Struk PNG</button>
        </div>
        <div class="modal-action-pair">
          <button type="button" class="btn btn-secondary btn-sm" id="btnPosSucA4">📄 Invoice A4</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btnPosSucCopy">📋 Salin Teks Struk</button>
        </div>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-ghost btn-sm" id="btnPosSucNew">🔄 Transaksi Baru</button>`
  });

  document.getElementById("btnPosSuc58")?.addEventListener("click", () => printOrderReceipt58mm(order));
  document.getElementById("btnPosSucPng")?.addEventListener("click", () => downloadOrderReceiptPng(order));
  document.getElementById("btnPosSucA4")?.addEventListener("click", () => printOrderInvoiceA4(order));
  document.getElementById("btnPosSucCopy")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(thermalWaText);
      showToast("Teks struk thermal berhasil disalin! Tinggal tempel ke WA.", "success");
    } catch {
      showToast("Gagal menyalin otomatis.", "info");
    }
  });
  document.getElementById("btnPosSucNew")?.addEventListener("click", closeModal);
}

// =============================================================================
// SUB-TAB 4: LAPORAN PENJUALAN LENGKAP (ONLINE + POS + GRAFIK + TOP PRODUK)
// =============================================================================

function shiftSalesDateIso(daysDelta) {
  const d = new Date();
  d.setDate(d.getDate() + daysDelta);
  return getLocalDateIso(d);
}

function buildSalesDateList(fromIso, toIso) {
  const res = [];
  const start = new Date(`${fromIso}T00:00:00`);
  const end = new Date(`${toIso}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [getLocalDateIso()];
  }
  const cur = new Date(start);
  let guard = 0;
  while (cur <= end && guard < 90) {
    res.push(getLocalDateIso(cur));
    cur.setDate(cur.getDate() + 1);
    guard += 1;
  }
  return res;
}

function renderSalesReportSubTab(subBody, parentPanelEl) {
  const from = storeAdminState.reportFrom;
  const to = storeAdminState.reportTo;
  const preset = storeAdminState.reportPreset;

  const ordersInRange = storeAdminState.orders.filter((o) => {
    if (preset === "all") return true;
    const d = String(o.tanggal || "");
    return d >= from && d <= to;
  });

  const lunas = ordersInRange.filter((o) => o.status === "selesai");
  const totalOmzet = lunas.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const totalDiskon = lunas.reduce((s, o) => s + (Number(o.diskon) || 0), 0);
  const aov = lunas.length > 0 ? Math.round(totalOmzet / lunas.length) : 0;

  const omzetOnline = lunas
    .filter((o) => o.sumber !== "pos")
    .reduce((s, o) => s + (Number(o.total) || 0), 0);
  const omzetPos = lunas
    .filter((o) => o.sumber === "pos")
    .reduce((s, o) => s + (Number(o.total) || 0), 0);

  // Metode bayar breakdown
  const methodTotals = { qris: { omzet: 0, count: 0 }, transfer: { omzet: 0, count: 0 }, tunai: { omzet: 0, count: 0 } };
  for (const o of lunas) {
    const m = String(o.metode_bayar || "qris").toLowerCase();
    if (!methodTotals[m]) methodTotals[m] = { omzet: 0, count: 0 };
    methodTotals[m].omzet += Number(o.total) || 0;
    methodTotals[m].count += 1;
  }

  // Top produk terjual
  const prodStats = new Map();
  for (const o of lunas) {
    for (const it of (o.items || [])) {
      const key = it.nama || it.product_id || "Item";
      const prev = prodStats.get(key) || { nama: key, qty: 0, omzet: 0 };
      prev.qty += Number(it.qty) || 1;
      prev.omzet += Number(it.subtotal) || (Number(it.harga) || 0) * (Number(it.qty) || 1);
      prodStats.set(key, prev);
    }
  }
  const topProducts = [...prodStats.values()].sort((a, b) => b.omzet - a.omzet).slice(0, 8);
  const maxProdOmzet = Math.max(1, ...topProducts.map((p) => p.omzet));

  // Daily chart dates
  const chartFrom = preset === "all" ? shiftSalesDateIso(-29) : from;
  const chartTo = preset === "all" ? getLocalDateIso() : to;
  const dates = buildSalesDateList(chartFrom, chartTo);
  const dailyOnline = new Map(dates.map((d) => [d, 0]));
  const dailyPos = new Map(dates.map((d) => [d, 0]));

  for (const o of lunas) {
    const d = o.tanggal;
    if (!dailyOnline.has(d)) continue;
    if (o.sumber === "pos") dailyPos.set(d, (dailyPos.get(d) || 0) + (Number(o.total) || 0));
    else dailyOnline.set(d, (dailyOnline.get(d) || 0) + (Number(o.total) || 0));
  }
  const maxDailyRev = Math.max(1, ...dates.map((d) => (dailyOnline.get(d) || 0) + (dailyPos.get(d) || 0)));
  const labelStep = dates.length > 16 ? Math.ceil(dates.length / 8) : dates.length > 10 ? 2 : 1;

  subBody.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>📊 Laporan Penjualan Asix Store &amp; POS</h2>
        <p class="admin-sub" style="margin-bottom:0;">Analisis omzet lunas gabungan Online Store + Kasir POS, breakdown metode bayar, dan produk terlaris.</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="btnExportPeriodSalesCsv">📥 Export CSV Periode Ini</button>
    </div>

    <!-- Filter Periode Penjualan -->
    <div class="analytics-filter-bar">
      <div class="filter-chips">
        <button type="button" class="filter-chip ${preset === "today" ? "active" : ""}" data-rep-preset="today">Hari Ini</button>
        <button type="button" class="filter-chip ${preset === "7d" ? "active" : ""}" data-rep-preset="7d">7 Hari</button>
        <button type="button" class="filter-chip ${preset === "30d" ? "active" : ""}" data-rep-preset="30d">30 Hari</button>
        <button type="button" class="filter-chip ${preset === "month" ? "active" : ""}" data-rep-preset="month">Bulan Ini</button>
        <button type="button" class="filter-chip ${preset === "all" ? "active" : ""}" data-rep-preset="all">Semua</button>
      </div>
      <form id="formSalesDateRange" class="date-range-form">
        <label>Dari: <input id="inpSalesFrom" type="date" value="${escapeHtml(from)}" required /></label>
        <label>Sampai: <input id="inpSalesTo" type="date" value="${escapeHtml(to)}" required /></label>
        <button type="submit" class="btn btn-primary btn-xs">Terapkan</button>
      </form>
    </div>

    <!-- 4 KPI Penjualan -->
    <div class="kpi-accent-grid">
      <div class="kpi-card kpi-green">
        <small>OMZET LUNAS</small>
        <strong style="font-size:21px;">${formatRupiah(totalOmzet)}</strong>
        <span>Diskon diberikan: ${formatRupiah(totalDiskon)}</span>
      </div>
      <div class="kpi-card kpi-blue">
        <small>TRANSAKSI LUNAS</small>
        <strong>${lunas.length}</strong>
        <span>Dari total ${ordersInRange.length} pesanan masuk</span>
      </div>
      <div class="kpi-card kpi-orange">
        <small>ONLINE vs KASIR POS</small>
        <strong style="font-size:17px;">${formatRupiah(omzetOnline)}</strong>
        <span>Kasir POS: ${formatRupiah(omzetPos)}</span>
      </div>
      <div class="kpi-card kpi-purple">
        <small>RATA-RATA TRANSAKSI</small>
        <strong style="font-size:20px;">${formatRupiah(aov)}</strong>
        <span>Average Order Value (AOV)</span>
      </div>
    </div>

    <!-- Grafik Omzet Harian -->
    <div class="chart-card" style="margin-bottom:18px;">
      <div class="chart-card-head">
        <div>
          <h3>Grafik Omzet Lunas Harian (Online vs Kasir POS)</h3>
          <small>Puncak harian: ${formatRupiah(maxDailyRev === 1 && totalOmzet === 0 ? 0 : maxDailyRev)}</small>
        </div>
        <div class="chart-legend">
          <span><i class="leg-dot leg-pub"></i> Online Store</span>
          <span><i class="leg-dot leg-mbr"></i> Kasir POS</span>
        </div>
      </div>
      <div class="bar-chart-stage">
        ${dates
          .map((d, idx) => {
            const vOn = dailyOnline.get(d) || 0;
            const vPos = dailyPos.get(d) || 0;
            const hOn = totalOmzet > 0 ? Math.round((vOn / maxDailyRev) * 100) : 0;
            const hPos = totalOmzet > 0 ? Math.round((vPos / maxDailyRev) * 100) : 0;
            const showLbl = idx % labelStep === 0 || idx === dates.length - 1;
            return `
              <div class="bar-col" title="${d}: Online ${formatRupiah(vOn)} | POS ${formatRupiah(vPos)}">
                <div class="bar-stack-track">
                  <div class="bar-seg bar-seg-mbr" style="height:${hPos}%;"></div>
                  <div class="bar-seg bar-seg-pub" style="height:${hOn}%;"></div>
                </div>
                <span class="bar-lbl">${showLbl ? d.slice(5) : ""}</span>
              </div>
            `;
          })
          .join("")}
      </div>
    </div>

    <!-- Breakdown Metode Bayar & Produk Terlaris -->
    <div class="charts-grid-2">
      <div class="ranking-card">
        <h3>💳 Breakdown Metode Pembayaran</h3>
        ${Object.entries(methodTotals)
          .map(([mKey, info]) => {
            const pct = totalOmzet > 0 ? Math.round((info.omzet / totalOmzet) * 100) : 0;
            const labels = { qris: "📱 QRIS", transfer: "🏦 Transfer Bank", tunai: "💵 Tunai / Cash" };
            return `
              <div class="rank-bar-item">
                <div class="rank-bar-meta">
                  <span>${labels[mKey] || mKey.toUpperCase()} (${info.count}x)</span>
                  <strong>${formatRupiah(info.omzet)} (${pct}%)</strong>
                </div>
                <div class="progress-bar-track">
                  <div class="progress-bar-fill" style="width:${pct}%;"></div>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>

      <div class="ranking-card">
        <h3>🏆 Produk &amp; Modul Terlaris</h3>
        ${
          topProducts.length === 0
            ? `<p class="ranking-empty">Belum ada transaksi lunas pada periode ini.</p>`
            : topProducts
                .map((p) => `
                  <div class="rank-bar-item">
                    <div class="rank-bar-meta">
                      <span>${escapeHtml(p.nama)} (${p.qty} terjual)</span>
                      <strong>${formatRupiah(p.omzet)}</strong>
                    </div>
                    <div class="progress-bar-track">
                      <div class="progress-bar-fill" style="width:${Math.round((p.omzet / maxProdOmzet) * 100)}%;"></div>
                    </div>
                  </div>
                `)
                .join("")
        }
      </div>
    </div>
  `;

  document.getElementById("btnExportPeriodSalesCsv")?.addEventListener("click", () => {
    exportOrdersCsv(ordersInRange);
  });

  subBody.querySelectorAll("[data-rep-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.dataset.repPreset;
      storeAdminState.reportPreset = p;
      storeAdminState.reportTo = getLocalDateIso();
      if (p === "today") storeAdminState.reportFrom = storeAdminState.reportTo;
      else if (p === "7d") storeAdminState.reportFrom = shiftSalesDateIso(-6);
      else if (p === "30d") storeAdminState.reportFrom = shiftSalesDateIso(-29);
      else if (p === "month") storeAdminState.reportFrom = `${storeAdminState.reportTo.slice(0, 7)}-01`;
      renderSalesReportSubTab(subBody, parentPanelEl);
    });
  });

  document.getElementById("formSalesDateRange")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = document.getElementById("inpSalesFrom").value;
    const t = document.getElementById("inpSalesTo").value;
    if (!f || !t || f > t) {
      showToast("Rentang tanggal tidak valid.", "error");
      return;
    }
    storeAdminState.reportPreset = "custom";
    storeAdminState.reportFrom = f;
    storeAdminState.reportTo = t;
    renderSalesReportSubTab(subBody, parentPanelEl);
  });
}
