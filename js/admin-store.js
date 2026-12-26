// =============================================================================
// ASIX STUDIO OFFICIAL — Modul Super Admin Store (Tahap 4: CRUD Produk Digital
// Aktif Penuh; Sub-tab Verifikasi Pesanan Online & Kasir POS Manual -> Tahap 5)
// =============================================================================

import {
  fetchAllProducts,
  saveProductDoc,
  deleteProductDoc,
  fetchAllModuls,
  swapSortOrder
} from "./firebase.js";
import { uploadImageToStorage } from "./storage.js";
import {
  escapeHtml,
  formatRupiah,
  formatBytes,
  normalizeImageUrl,
  generateNextCode,
  showToast,
  openModal,
  closeModal
} from "./utils.js";

const storeAdminState = {
  subTab: "products", // products | orders | pos
  products: [],
  moduls: [],
  search: "",
  statusFilter: "semua"
};

export async function renderStoreAdminTab(panelEl) {
  const [products, moduls] = await Promise.all([
    fetchAllProducts(),
    fetchAllModuls()
  ]);

  storeAdminState.products = products;
  storeAdminState.moduls = moduls;

  panelEl.innerHTML = `
    <div class="admin-subtabs" id="storeAdminSubtabs">
      <button type="button" class="admin-subtab-btn ${storeAdminState.subTab === "products" ? "active" : ""}" data-st-tab="products">
        📦 Kelola Produk (${products.length})
      </button>
      <button type="button" class="admin-subtab-btn ${storeAdminState.subTab === "orders" ? "active" : ""}" data-st-tab="orders">
        📋 Pesanan Online (Tahap 5)
      </button>
      <button type="button" class="admin-subtab-btn ${storeAdminState.subTab === "pos" ? "active" : ""}" data-st-tab="pos">
        🧾 Kasir / POS Manual (Tahap 5)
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
    subBody.innerHTML = `
      <span class="eyebrow-pill">🚀 Aktif Penuh di Tahap 5 (Penutup)</span>
      <h2 style="margin-top:12px;">Verifikasi Pesanan Online Asix Store</h2>
      <p class="admin-sub">Di Tahap 5, semua pesanan dari checkout publik akan tampil di sini lengkap dengan preview bukti transfer, tombol 1-klik <strong>Verifikasi Lunas</strong> (membuka link akses digital &amp; bisa sekaligus aktivasi modul member), serta cetak Invoice A4 / Struk 58mm.</p>
    `;
  } else {
    subBody.innerHTML = `
      <span class="eyebrow-pill">🚀 Aktif Penuh di Tahap 5 (Penutup)</span>
      <h2 style="margin-top:12px;">Kasir / POS Manual ASIX STUDIO</h2>
      <p class="admin-sub">Di Tahap 5, Admin dapat mencatat penjualan langsung (via WA/DM/Offline), memberi diskon nominal/persen, mencetak Struk Thermal 58mm maupun Invoice A4, dan melihat laporan omzet gabungan Online + POS.</p>
    `;
  }
}

function renderProductsCrudSubTab(subBody, parentPanelEl) {
  subBody.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>Kelola Produk Digital Asix Store</h2>
        <p class="admin-sub" style="margin-bottom:0;">Tambahkan produk digital dengan mode <strong>Checkout Internal</strong> (QRIS/Transfer) atau <strong>Link Eksternal</strong> (Lynk.id, dll). Jangan lupa atur QRIS &amp; Rekening Bank di tab <strong>⚙️ Pengaturan &amp; Tema</strong>.</p>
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
