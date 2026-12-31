// =============================================================================
// ASIX STUDIO OFFICIAL — Asix Store Publik Penuh (Tahap 4)
// Katalog Produk Digital, Detail Produk, Checkout Hybrid (QRIS / Transfer Bank
// + Upload Bukti Cloudinary + Konfirmasi WA Otomatis), Lacak Pesanan & Invoice A4
// =============================================================================

import { APP_CONFIG } from "./config.js";
import { getSiteSettings } from "./theme.js";

const STORE_BASE_DOMAIN = String(APP_CONFIG.domain || "https://asix-studio.pages.dev").replace(/\/+$/, "");
const STORE_DOMAIN_HOST = STORE_BASE_DOMAIN.replace(/^https?:\/\//i, "");
import { trackEvent } from "./analytics.js";
import { isActiveMember, isSuperAdmin, getAuthState } from "./auth.js";
import {
  fetchAllProducts,
  fetchPublicCollection,
  createStoreOrder,
  fetchOrderByCode,
  fetchMyOrders
} from "./firebase.js";
import { uploadImageToStorage } from "./storage.js";
import {
  getCartItems,
  getCartTotal,
  addToCart,
  clearCart,
  openCartDrawer,
  registerCheckoutHandler
} from "./cart.js";
import {
  escapeHtml,
  formatRupiah,
  formatBytes,
  formatDateIndo,
  normalizeImageUrl,
  formatRichTextHtml,
  generateOrderCode,
  buildWaLink,
  showToast,
  openModal,
  closeModal
} from "./utils.js";

const RECENT_ORDERS_KEY = "asix_recent_order_codes";

const ORDER_STATUS_META = {
  menunggu_verifikasi: { label: "⏳ Menunggu Verifikasi", cls: "pill-pending" },
  diproses: { label: "⚙️ Sedang Diproses", cls: "pill-preview" },
  selesai: { label: "✅ Selesai / Lunas", cls: "pill-aktif" },
  dibatalkan: { label: "❌ Dibatalkan", cls: "pill-nonaktif" }
};

const storeState = {
  subTab: "catalog", // catalog | track
  search: "",
  kategori: "semua",
  products: [],
  trackedOrder: null,
  trackQuery: ""
};

function saveRecentOrderCode(code) {
  try {
    const prev = JSON.parse(localStorage.getItem(RECENT_ORDERS_KEY) || "[]");
    const next = [code, ...prev.filter((c) => c !== code)].slice(0, 5);
    localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
  } catch {}
}

function getRecentOrderCodes() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_ORDERS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getEffectivePrice(p) {
  const promo = Number(p.harga_promo) || 0;
  const normal = Number(p.harga_normal) || 0;
  return promo > 0 ? promo : normal;
}

function buildImageDownloadUrl(rawUrl) {
  const url = String(rawUrl || "").trim();
  if (!url) return "";
  // Sisipkan fl_attachment untuk aset Cloudinary agar langsung auto-download
  if (/^https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//i.test(url) && !/\/fl_attachment(\/|,)/i.test(url)) {
    return url.replace(/\/image\/upload\//i, "/image/upload/fl_attachment/");
  }
  return url;
}

function renderStorePriceHtml(p) {
  const normal = Number(p.harga_normal) || 0;
  const promo = Number(p.harga_promo) || 0;
  if (normal > 0 && promo > 0 && promo < normal) {
    return `
      <span class="price-strike">${formatRupiah(normal)}</span>
      <span class="price-now">${formatRupiah(promo)}</span>
    `;
  }
  const finalPrice = promo || normal;
  return `<span class="price-now">${finalPrice > 0 ? formatRupiah(finalPrice) : "Gratis"}</span>`;
}

// Daftarkan handler checkout agar bisa dipanggil langsung dari Drawer Keranjang halaman mana pun
registerCheckoutHandler(() => {
  openCheckoutModal();
});

// =============================================================================
// ENTRY POINT: #/store, #/store/lacak, #/store/checkout, #/store/:productId
// =============================================================================

export async function renderStorePage(mountEl, subParam = "") {
  mountEl.innerHTML = `
    <div class="container page-loading">
      <div class="spinner"></div>
      <p>Memuat Asix Store...</p>
    </div>
  `;

  try {
    const [allProducts, allModuls] = await Promise.all([
      fetchAllProducts(),
      fetchPublicCollection("moduls")
    ]);
    const activeRegularProducts = allProducts.filter((p) => p.status !== "nonaktif");
    const academyStoreItems = allModuls
      .filter((m) => m.status !== "nonaktif" && m.show_in_store === true)
      .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999))
      .map((m) => {
        const paymentMode = m.payment_mode === "pos" ? "pos" : "lynk";
        const hasExternal = paymentMode === "lynk" && Boolean(String(m.checkout_url || "").trim());
        return {
          id: m.id,
          nama: m.nama_modul || m.id,
          kategori: "Modul Asix Academy",
          deskripsi: m.deskripsi || "Modul belajar terstruktur ASIX STUDIO.",
          fitur_list: m.preview_text ? [m.preview_text] : [],
          cover_url: m.cover_url || "",
          infografis_url: m.infografis_url || "",
          harga_normal: Number(m.harga_normal) || 0,
          harga_promo: Number(m.harga_promo) || 0,
          checkout_mode: hasExternal ? "external" : "internal",
          external_url: hasExternal ? m.checkout_url : "",
          akses_url: `${STORE_BASE_DOMAIN}/#/academy/${encodeURIComponent(m.id)}`,
          modul_id_terkait: m.id,
          isAcademyModul: true,
          payment_mode: paymentMode,
          urutan: Number(m.urutan) || 999
        };
      });

    const activeProducts = [...activeRegularProducts, ...academyStoreItems];
    storeState.products = activeProducts;

    const paramLower = String(subParam || "").toLowerCase();
    if (paramLower === "lacak" || paramLower.startsWith("ord-")) {
      storeState.subTab = "track";
      if (paramLower.startsWith("ord-")) {
        storeState.trackQuery = subParam.toUpperCase();
        storeState.trackedOrder = await fetchOrderByCode(storeState.trackQuery);
      }
    } else if (paramLower === "checkout") {
      storeState.subTab = "catalog";
    } else if (!subParam) {
      storeState.subTab = "catalog";
    }

    renderStoreShell(mountEl);

    if (paramLower === "checkout") {
      openCheckoutModal();
    } else if (subParam && paramLower !== "lacak" && !paramLower.startsWith("ord-")) {
      const targetProd = activeProducts.find((p) => p.id === subParam);
      if (targetProd) {
        openProductDetailModal(targetProd);
      }
    }
  } catch (err) {
    console.error("Store load error:", err);
    mountEl.innerHTML = `
      <section class="stage-placeholder-page">
        <div class="container">
          <div class="stage-card">
            <span class="eyebrow-pill">⚠️ Gagal Memuat</span>
            <h1>Kendala Koneksi Asix Store</h1>
            <p>${escapeHtml(err.message)}</p>
            <button type="button" class="btn btn-primary btn-sm" id="btnRetryStore">Coba Lagi</button>
          </div>
        </div>
      </section>
    `;
    document.getElementById("btnRetryStore")?.addEventListener("click", () => {
      renderStorePage(mountEl, subParam);
    });
  }
}

function renderStoreShell(mountEl) {
  const settings = getSiteSettings();
  const adminMode = isSuperAdmin();

  mountEl.innerHTML = `
    <section class="content-hub-section">
      <div class="container">
        <div class="academy-banner">
          <div>
            <span class="eyebrow-pill">🛒 Asix Store Official</span>
            <h1>Toko Produk Digital &amp; Template Siap Pakai</h1>
            <p>
              Skill AI, template web app hybrid white-label, dan aset kreator resmi ASIX STUDIO.
              Checkout instan via QRIS/Transfer Bank dengan lacak pesanan &amp; invoice digital.
            </p>
          </div>
          <div class="academy-banner-actions" style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btnStoreOpenCart" class="btn btn-primary btn-sm">🛒 Buka Keranjang</button>
            ${
              adminMode
                ? `<a href="#/admin" class="btn btn-secondary btn-sm">⚙️ Kelola Produk</a>`
                : `<a href="${escapeHtml(buildWaLink(settings.wa_number, "Halo Admin ASIX STUDIO, saya ingin konsultasi produk di Asix Store."))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">💬 Tanya Admin</a>`
            }
          </div>
        </div>

        <div class="store-subtabs">
          <button type="button" class="filter-chip ${storeState.subTab === "catalog" ? "active" : ""}" data-store-tab="catalog">
            🛍️ Katalog Produk (${storeState.products.length})
          </button>
          <button type="button" class="filter-chip ${storeState.subTab === "track" ? "active" : ""}" data-store-tab="track">
            🔍 Lacak Pesanan &amp; Invoice
          </button>
        </div>

        <div id="storeTabViewport"></div>
      </div>
    </section>
  `;

  document.getElementById("btnStoreOpenCart")?.addEventListener("click", openCartDrawer);

  mountEl.querySelectorAll("[data-store-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      storeState.subTab = btn.dataset.storeTab;
      renderStoreShell(mountEl);
    });
  });

  const viewport = document.getElementById("storeTabViewport");
  if (storeState.subTab === "track") {
    renderTrackOrderTab(viewport);
  } else {
    renderCatalogTab(viewport);
  }
}

// =============================================================================
// SUB-TAB 1: KATALOG PRODUK DIGITAL
// =============================================================================

function renderCatalogTab(viewport) {
  const products = storeState.products;
  const categories = [...new Set(products.map((p) => p.kategori).filter(Boolean))];

  viewport.innerHTML = `
    <div class="academy-filter-bar">
      <input id="inpStoreSearch" class="academy-search-input" type="search" placeholder="Cari produk, template, atau skill AI..." value="${escapeHtml(storeState.search)}" />
      <div class="filter-chips" id="storeCatChips">
        <button type="button" class="filter-chip ${storeState.kategori === "semua" ? "active" : ""}" data-cat="semua">Semua (${products.length})</button>
        ${categories
          .map((cat) => `<button type="button" class="filter-chip ${storeState.kategori === cat ? "active" : ""}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`)
          .join("")}
      </div>
    </div>

    <div id="storeProductsGrid" class="cards-grid-3"></div>
  `;

  const paintProducts = () => {
    const grid = document.getElementById("storeProductsGrid");
    if (!grid) return;

    const q = storeState.search.trim().toLowerCase();
    const filtered = products.filter((p) => {
      if (storeState.kategori !== "semua" && p.kategori !== storeState.kategori) return false;
      if (!q) return true;
      return `${p.id} ${p.nama || ""} ${p.kategori || ""} ${p.deskripsi || ""}`.toLowerCase().includes(q);
    });

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="empty-state-box" style="grid-column:1 / -1;">
          <strong>${products.length === 0 ? "Etalase Asix Store Sedang Disiapkan" : "Produk tidak ditemukan"}</strong>
          <p>${
            products.length === 0
              ? isSuperAdmin()
                ? "Buka <strong>Panel Super Admin → Store &amp; Kasir POS → Kelola Produk</strong> untuk menambahkan produk digital pertama Anda."
                : "Katalog produk digital ASIX STUDIO akan segera hadir di sini. Hubungi Admin via WhatsApp untuk pemesanan cepat."
              : "Coba ubah kata kunci pencarian atau pilih kategori Semua."
          }</p>
          ${isSuperAdmin() && products.length === 0 ? `<a href="#/admin" class="btn btn-primary btn-sm" style="margin-top:10px;">+ Tambah Produk di Admin</a>` : ""}
        </div>
      `;
      return;
    }

    grid.innerHTML = filtered
      .map((p) => {
        const coverSrc = normalizeImageUrl(p.cover_url);
        const isExt = p.checkout_mode === "external" && Boolean(p.external_url);
        const coverHtml = coverSrc
          ? `<img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(p.nama)}" loading="lazy" />`
          : `<div class="cover-placeholder"><span class="cover-icon">⚡</span><span>${escapeHtml(p.nama)}</span></div>`;

        return `
          <article class="media-card">
            <div class="media-cover">
              ${coverHtml}
            </div>
            <div class="media-body">
              <h3>${escapeHtml(p.nama)}</h3>
              <p>${escapeHtml((p.deskripsi || "").slice(0, 140))}${(p.deskripsi || "").length > 140 ? "…" : ""}</p>
              <div class="price-row">${renderStorePriceHtml(p)}</div>
              <div class="content-card-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-view-prod="${escapeHtml(p.id)}">Detail</button>
                ${
                  isExt
                    ? `<a href="${escapeHtml(p.external_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Beli Sekarang ↗</a>`
                    : `<button type="button" class="btn btn-primary btn-sm" data-add-cart="${escapeHtml(p.id)}">+ Keranjang</button>`
                }
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    grid.querySelectorAll("[data-view-prod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = products.find((p) => p.id === btn.dataset.viewProd);
        if (found) openProductDetailModal(found);
      });
    });

    grid.querySelectorAll("[data-add-cart]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = products.find((p) => p.id === btn.dataset.addCart);
        if (found) {
          addToCart(found, 1);
          trackEvent({ type: "buy_click", targetId: found.id, targetLabel: found.nama, member: getAuthState().member });
        }
      });
    });
  };

  document.getElementById("inpStoreSearch")?.addEventListener("input", (e) => {
    storeState.search = e.target.value;
    paintProducts();
  });

  document.querySelectorAll("#storeCatChips .filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      storeState.kategori = chip.dataset.cat;
      document.querySelectorAll("#storeCatChips .filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      paintProducts();
    });
  });

  paintProducts();
}

function openProductDetailModal(product) {
  const coverSrc = normalizeImageUrl(product.cover_url);
  const rawInfoSrc = normalizeImageUrl(product.infografis_url || "");
  const infoSrc = rawInfoSrc && !/^(javascript|data|vbscript):/i.test(rawInfoSrc) ? rawInfoSrc : "";
  const infoDownloadUrl = infoSrc ? buildImageDownloadUrl(infoSrc) : "";
  const isExt = product.checkout_mode === "external" && Boolean(product.external_url);
  const features = Array.isArray(product.fitur_list) ? product.fitur_list.filter(Boolean) : [];

  openModal({
    title: product.nama || "Detail Produk",
    size: "lg",
    bodyHtml: `
      ${coverSrc ? `<div class="reader-cover-wrap"><img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(product.nama)}" /></div>` : ""}
      <div class="reader-meta-pills">
        <span class="code-chip">${escapeHtml(product.id)}</span>
        <span class="badge badge-member">${escapeHtml(product.kategori || "Produk Digital")}</span>
        <span class="badge ${isExt ? "" : "badge-public"}">${isExt ? "↗ Checkout Link Eksternal" : "⚡ Checkout Hybrid Asix Store"}</span>
      </div>
      <div class="price-row" style="margin-bottom:14px;">${renderStorePriceHtml(product)}</div>
      <div class="reader-content-body">${formatRichTextHtml(product.deskripsi || "Produk digital resmi dari ASIX STUDIO.")}</div>
      ${
        features.length > 0
          ? `
            <div style="margin-top:14px;">
              <strong style="font-size:13.5px;display:block;margin-bottom:8px;">✦ Yang Anda Dapatkan:</strong>
              <ul class="rich-ul" style="margin:0;">
                ${features.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}
              </ul>
            </div>
          `
          : ""
      }
      ${
        infoSrc
          ? `
            <div class="checkout-summary-box" style="margin-top:16px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
                <strong style="font-size:13.5px;">📘 Infografis &amp; Panduan Singkat</strong>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <a href="${escapeHtml(infoSrc)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-xs">🔍 Perbesar ↗</a>
                  <a href="${escapeHtml(infoDownloadUrl)}" target="_blank" rel="noopener noreferrer" download class="btn btn-primary btn-xs">⬇️ Unduh Gambar</a>
                </div>
              </div>
              <a href="${escapeHtml(infoSrc)}" target="_blank" rel="noopener noreferrer" title="Klik untuk memperbesar infografis" style="display:block;border-radius:10px;overflow:hidden;border:1px solid var(--border-glass);">
                <img src="${escapeHtml(infoSrc)}" alt="Infografis ${escapeHtml(product.nama)}" loading="lazy" style="width:100%;max-height:520px;object-fit:contain;display:block;margin:0 auto;background:rgba(0,0,0,0.18);" />
              </a>
            </div>
          `
          : ""
      }
    `,
    footerHtml: isExt
      ? `
          ${product.isAcademyModul ? `<a href="#/academy/${encodeURIComponent(product.id)}" class="btn btn-secondary btn-sm" id="btnDetailPreviewModul">👁️ Preview Kelas</a>` : `<button type="button" class="btn btn-ghost btn-sm" id="btnCloseProdDetail">Tutup</button>`}
          <a href="${escapeHtml(product.external_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">⚡ Beli di Lynk.id ↗</a>
        `
      : `
          ${product.isAcademyModul ? `<a href="#/academy/${encodeURIComponent(product.id)}" class="btn btn-ghost btn-sm" id="btnDetailPreviewModul">👁️ Preview Kelas</a>` : ""}
          <button type="button" class="btn btn-secondary btn-sm" id="btnDetailAddCart">+ Keranjang</button>
          <button type="button" class="btn btn-primary btn-sm" id="btnDetailBuyNow">⚡ Beli Sekarang</button>
        `
  });

  document.getElementById("btnCloseProdDetail")?.addEventListener("click", closeModal);
  document.getElementById("btnDetailPreviewModul")?.addEventListener("click", closeModal);
  document.getElementById("btnDetailAddCart")?.addEventListener("click", () => {
    addToCart(product, 1);
    closeModal();
  });
  document.getElementById("btnDetailBuyNow")?.addEventListener("click", () => {
    addToCart(product, 1);
    closeModal();
    openCheckoutModal();
  });
}

// =============================================================================
// CHECKOUT HYBRID MODAL (QRIS / TRANSFER + UPLOAD BUKTI CLOUDINARY + WA + INVOICE)
// =============================================================================

export function openCheckoutModal() {
  const items = getCartItems();
  if (items.length === 0) {
    showToast("Keranjang belanja masih kosong. Pilih produk dulu ya!", "info");
    return;
  }

  const total = getCartTotal();
  const settings = getSiteSettings();
  const member = getAuthState().member;
  const qrisSrc = normalizeImageUrl(settings.qris_url || "");
  const bankInfo = String(settings.bank_info || "").trim();

  let selectedMethod = qrisSrc ? "qris" : "transfer";
  let uploadedProofUrl = "";

  openModal({
    title: "⚡ Checkout Asix Store",
    size: "lg",
    bodyHtml: `
      <form id="formStoreCheckout">
        <!-- Ringkasan Item -->
        <div class="checkout-summary-box">
          <div class="checkout-summary-head">
            <strong>Ringkasan Pesanan (${items.length} produk)</strong>
            <strong style="color:var(--accent);">${formatRupiah(total)}</strong>
          </div>
          <div class="checkout-summary-list">
            ${items
              .map((i) => `
                <div class="checkout-summary-row">
                  <span>${escapeHtml(i.nama)} × ${i.qty}</span>
                  <span>${formatRupiah(i.harga * i.qty)}</span>
                </div>
              `)
              .join("")}
          </div>
        </div>

        <!-- Data Pembeli -->
        <div class="form-grid-2">
          <div class="field">
            <label for="coNama">Nama Lengkap *</label>
            <input id="coNama" type="text" value="${escapeHtml(member?.nama || "")}" placeholder="Nama Anda" required />
          </div>
          <div class="field">
            <label for="coWa">No. WhatsApp Aktif *</label>
            <input id="coWa" type="text" value="${escapeHtml(member?.whatsapp || "")}" placeholder="0812-xxxx-xxxx" required />
          </div>
        </div>

        <div class="field">
          <label for="coEmail">Email Gmail Aktif (Untuk Akses Produk &amp; Lacak Riwayat) *</label>
          <input id="coEmail" type="email" value="${escapeHtml(member?.email || "")}" placeholder="nama@gmail.com" required />
        </div>

        <!-- Metode Pembayaran -->
        <div class="field">
          <label>Metode Pembayaran</label>
          <div class="pay-method-tabs" id="payMethodTabs">
            <button type="button" class="filter-chip ${selectedMethod === "qris" ? "active" : ""}" data-pay="qris">📱 QRIS Official</button>
            <button type="button" class="filter-chip ${selectedMethod === "transfer" ? "active" : ""}" data-pay="transfer">🏦 Transfer Bank</button>
          </div>
        </div>

        <div id="payMethodInfoBox" class="pay-info-box"></div>

        <!-- Upload Bukti Bayar ke Cloudinary -->
        <div class="field">
          <label>Upload Bukti Pembayaran (Opsional saat checkout, bisa juga kirim via WA)</label>
          <div class="upload-inline">
            <div class="cover-upload-preview" id="coProofPreview" style="width:110px;">Belum ada bukti</div>
            <div>
              <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                📤 Pilih Screenshot Bukti Bayar
                <input id="inpCoProofFile" type="file" accept="image/*" style="display:none;" />
              </label>
              <div id="coProofStatus" class="field-hint" style="margin-top:6px;">Otomatis dikompres &lt; 200 KB ke Cloudinary.</div>
            </div>
          </div>
        </div>

        <div class="field" style="margin-bottom:0;">
          <label for="coCatatan">Catatan Tambahan (Opsional)</label>
          <input id="coCatatan" type="text" placeholder="Contoh: Request nama toko/brand atau catatan lainnya..." />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-ghost btn-sm" id="btnCancelCo">Batal</button>
      <button type="submit" form="formStoreCheckout" class="btn btn-primary btn-sm" id="btnSubmitCo">✅ Buat Pesanan (${formatRupiah(total)})</button>
    `
  });

  const paintPaymentInfo = () => {
    const box = document.getElementById("payMethodInfoBox");
    if (!box) return;
    if (selectedMethod === "qris") {
      if (qrisSrc) {
        box.innerHTML = `
          <div class="qris-checkout-card">
            <img src="${escapeHtml(qrisSrc)}" alt="QRIS Resmi ASIX STUDIO" class="qris-img-preview" />
            <div>
              <strong>Scan QRIS Resmi ${escapeHtml(settings.brand_name)}</strong>
              <p>Nominal transfer: <strong>${formatRupiah(total)}</strong></p>
              <a href="${escapeHtml(qrisSrc)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-xs">🔍 Perbesar / Simpan QRIS ↗</a>
            </div>
          </div>
        `;
      } else {
        box.innerHTML = `
          <p style="margin:0;font-size:13.5px;color:var(--text-soft);">
            Gambar QRIS belum diunggah Admin. Silakan pilih <strong>Transfer Bank</strong> atau konfirmasi ke WhatsApp resmi <strong>${escapeHtml(settings.wa_number)}</strong> setelah membuat pesanan.
          </p>
        `;
      }
    } else {
      if (bankInfo) {
        box.innerHTML = `
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <div>
              <strong style="display:block;margin-bottom:4px;">🏦 Rekening Transfer Resmi</strong>
              <div style="font-size:13.5px;color:var(--text-soft);white-space:pre-line;">${escapeHtml(bankInfo)}</div>
              <div style="margin-top:6px;font-size:13px;">Total transfer: <strong style="color:var(--accent);">${formatRupiah(total)}</strong></div>
            </div>
            <button type="button" class="btn btn-secondary btn-xs" id="btnCopyBankInfo">📋 Salin Info Rekening</button>
          </div>
        `;
        document.getElementById("btnCopyBankInfo")?.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(bankInfo);
            showToast("Info rekening berhasil disalin!", "success");
          } catch {}
        });
      } else {
        box.innerHTML = `
          <p style="margin:0;font-size:13.5px;color:var(--text-soft);">
            Info rekening transfer sedang disiapkan Admin. Silakan klik <strong>Buat Pesanan</strong> lalu konfirmasi ke WhatsApp resmi <strong>${escapeHtml(settings.wa_number)}</strong> untuk mendapatkan nomor rekening.
          </p>
        `;
      }
    }
  };

  paintPaymentInfo();

  document.querySelectorAll("#payMethodTabs [data-pay]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedMethod = btn.dataset.pay;
      document.querySelectorAll("#payMethodTabs [data-pay]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      paintPaymentInfo();
    });
  });

  document.getElementById("inpCoProofFile")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById("coProofStatus");
    const previewEl = document.getElementById("coProofPreview");
    if (statusEl) statusEl.textContent = "Mengompres & upload bukti bayar...";
    try {
      const res = await uploadImageToStorage(file);
      uploadedProofUrl = res.url;
      if (previewEl) previewEl.innerHTML = `<img src="${escapeHtml(res.url)}" alt="Bukti Bayar" />`;
      if (statusEl) statusEl.textContent = `✓ Bukti terunggah (${formatBytes(res.compressedBytes)})`;
      showToast("Bukti pembayaran berhasil diunggah!", "success");
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      showToast(err.message, "error");
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("btnCancelCo")?.addEventListener("click", closeModal);

  document.getElementById("formStoreCheckout")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnSubmitCo");
    btn.disabled = true;
    btn.textContent = "Memproses Pesanan...";

    const orderId = generateOrderCode("ORD");
    const pembeli_nama = document.getElementById("coNama").value.trim();
    const pembeli_wa = document.getElementById("coWa").value.trim();
    const pembeli_email = document.getElementById("coEmail").value.trim().toLowerCase();
    const catatan = document.getElementById("coCatatan").value.trim();

    try {
      const orderRecord = await createStoreOrder(orderId, {
        sumber: "online",
        pembeli_nama,
        pembeli_email,
        pembeli_wa,
        catatan,
        items: items.map((i) => ({
          product_id: i.product_id,
          nama: i.nama,
          harga: Number(i.harga) || 0,
          qty: Number(i.qty) || 1,
          subtotal: (Number(i.harga) || 0) * (Number(i.qty) || 1),
          akses_url: i.akses_url || ""
        })),
        subtotal: total,
        diskon: 0,
        total,
        metode_bayar: selectedMethod,
        bukti_url: uploadedProofUrl,
        status: "menunggu_verifikasi"
      });

      clearCart();
      saveRecentOrderCode(orderId);
      trackEvent({
        type: "order_created",
        targetId: orderId,
        targetLabel: `Checkout Store (${items.length} item)`,
        member: getAuthState().member
      });
      showToast(`Pesanan ${orderId} berhasil dibuat!`, "success", 4000);
      openOrderSuccessModal(orderRecord);
    } catch (err) {
      showToast(`Gagal membuat pesanan: ${err.message}`, "error");
      btn.disabled = false;
      btn.textContent = `✅ Buat Pesanan (${formatRupiah(total)})`;
    }
  });
}

function buildOrderWaMessage(order, brandName) {
  const itemLines = (order.items || [])
    .map((i, idx) => `${idx + 1}. ${i.nama} (${i.qty}x) = ${formatRupiah(i.subtotal || i.harga * i.qty)}`)
    .join("\n");
  return [
    `Halo Admin ${brandName}, saya sudah membuat pesanan di Asix Store:`,
    "",
    `Kode Pesanan: ${order.order_id || order.id}`,
    `Nama: ${order.pembeli_nama}`,
    `Email: ${order.pembeli_email}`,
    `Metode Bayar: ${String(order.metode_bayar || "qris").toUpperCase()}`,
    "",
    "Rincian Item:",
    itemLines,
    "",
    `Total: ${formatRupiah(order.total)}`,
    order.bukti_url ? `Bukti Pembayaran: ${order.bukti_url}` : "Bukti pembayaran akan saya kirimkan di chat ini.",
    order.catatan ? `Catatan: ${order.catatan}` : "",
    "",
    "Mohon dibantu verifikasinya ya, terima kasih!"
  ].filter(Boolean).join("\n");
}

function openOrderSuccessModal(order) {
  const settings = getSiteSettings();
  const waHref = buildWaLink(settings.wa_number, buildOrderWaMessage(order, settings.brand_name));
  const code = order.order_id || order.id;

  openModal({
    title: "🎉 Pesanan Berhasil Dibuat!",
    size: "lg",
    bodyHtml: `
      <div style="text-align:center;padding:8px 0 16px;">
        <div class="order-code-hero">${escapeHtml(code)}</div>
        <p style="margin:10px 0 0;font-size:14px;color:var(--text-soft);">
          Simpan kode pesanan di atas untuk melacak status verifikasi dan mengunduh produk digital Anda.
        </p>
      </div>

      <div class="checkout-summary-box">
        <div class="checkout-summary-row"><span>Pembeli</span><strong>${escapeHtml(order.pembeli_nama)}</strong></div>
        <div class="checkout-summary-row"><span>Email</span><strong>${escapeHtml(order.pembeli_email)}</strong></div>
        <div class="checkout-summary-row"><span>Metode</span><strong>${escapeHtml(String(order.metode_bayar || "").toUpperCase())}</strong></div>
        <div class="checkout-summary-row"><span>Total</span><strong style="color:var(--accent);">${formatRupiah(order.total)}</strong></div>
      </div>

      <div class="modal-action-stack">
        <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary modal-btn-full">
          💬 Konfirmasi via WA (${escapeHtml(settings.wa_number)}) ↗
        </a>
        <div class="modal-action-pair">
          <button type="button" class="btn btn-secondary btn-sm" id="btnSuccessPrintInv">🧾 Invoice A4</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnSuccessTrackNow">🔍 Lacak Pesanan</button>
        </div>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-ghost btn-sm" id="btnCloseSuccessModal">Selesai</button>`
  });

  document.getElementById("btnCloseSuccessModal")?.addEventListener("click", closeModal);
  document.getElementById("btnSuccessPrintInv")?.addEventListener("click", () => printOrderInvoiceA4(order));
  document.getElementById("btnSuccessTrackNow")?.addEventListener("click", () => {
    closeModal();
    window.location.hash = `#/store/${encodeURIComponent(code)}`;
  });
}

// =============================================================================
// SUB-TAB 2: LACAK PESANAN PUBLIK & RIWAYAT PESANAN MEMBER
// =============================================================================

async function renderTrackOrderTab(viewport) {
  const recentCodes = getRecentOrderCodes();
  const loggedIn = isActiveMember();
  const memberEmail = (getAuthState().member?.email || "").toLowerCase();

  viewport.innerHTML = `
    <div class="track-order-card">
      <h2>🔍 Lacak Status Pesanan</h2>
      <p style="margin:4px 0 16px;font-size:14px;color:var(--text-muted);">
        Masukkan kode pesanan Anda (contoh: <code>ORD-261226-ABCD</code>) untuk melihat status pembayaran, mencetak invoice, atau mengakses link produk setelah terverifikasi lunas.
      </p>

      <form id="formTrackOrder" class="track-search-row">
        <input id="inpTrackOrderCode" class="academy-search-input" type="text" style="max-width:none;flex:1;" placeholder="Masukkan kode pesanan ORD-..." value="${escapeHtml(storeState.trackQuery)}" required />
        <button type="submit" class="btn btn-primary" id="btnTrackSearch">🔍 Lacak Sekarang</button>
      </form>

      ${
        recentCodes.length > 0
          ? `
            <div style="margin-top:12px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px;color:var(--text-muted);">
              <span>Terakhir di perangkat ini:</span>
              ${recentCodes.map((c) => `<button type="button" class="code-chip" style="border:none;cursor:pointer;" data-quick-code="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join("")}
            </div>
          `
          : ""
      }

      <div id="trackResultBox" style="margin-top:20px;"></div>
    </div>

    ${
      loggedIn
        ? `
          <div class="track-order-card" style="margin-top:20px;">
            <h3 style="margin:0 0 6px;">📋 Riwayat Pesanan Saya (${escapeHtml(memberEmail)})</h3>
            <p style="margin:0 0 14px;font-size:13.5px;color:var(--text-muted);">Pesanan yang menggunakan alamat Gmail akun Anda tampil otomatis di bawah ini.</p>
            <div id="myOrdersHistoryBox" class="admin-list">
              <div style="font-size:13.5px;color:var(--text-muted);">Memuat riwayat pesanan...</div>
            </div>
          </div>
        `
        : ""
    }
  `;

  const paintTrackResult = (order, searchedCode = "") => {
    const box = document.getElementById("trackResultBox");
    if (!box) return;

    if (!searchedCode && !order) {
      box.innerHTML = "";
      return;
    }

    if (!order) {
      box.innerHTML = `
        <div class="empty-state-box">
          <strong>Kode Pesanan "${escapeHtml(searchedCode)}" Tidak Ditemukan</strong>
          <p>Pastikan penulisan kode pesanan persis (tanpa spasi tambahan). Jika butuh bantuan, hubungi Admin via WhatsApp.</p>
        </div>
      `;
      return;
    }

    const stMeta = ORDER_STATUS_META[order.status] || { label: order.status, cls: "pill-locked" };
    const isCompleted = order.status === "selesai";
    const settings = getSiteSettings();
    const waHref = buildWaLink(settings.wa_number, buildOrderWaMessage(order, settings.brand_name));

    box.innerHTML = `
      <div class="tracked-order-detail">
        <div class="tracked-head">
          <div>
            <span class="code-chip">${escapeHtml(order.order_id || order.id)}</span>
            <h3 style="margin:6px 0 2px;">${escapeHtml(order.pembeli_nama || "Pelanggan")}</h3>
            <small style="color:var(--text-muted);">${escapeHtml(order.pembeli_email || "")} • ${escapeHtml(formatDateIndo(order.tanggal || ""))}</small>
          </div>
          <span class="pill-status ${stMeta.cls}">${stMeta.label}</span>
        </div>

        <div class="checkout-summary-box" style="margin-top:14px;">
          ${(order.items || [])
            .map((item) => `
              <div class="checkout-summary-row" style="align-items:center;padding:6px 0;">
                <div>
                  <strong>${escapeHtml(item.nama)}</strong> <small style="color:var(--text-muted);">× ${item.qty}</small>
                  ${
                    isCompleted && item.akses_url
                      ? `<div style="margin-top:4px;"><a href="${escapeHtml(item.akses_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-xs">🚀 Akses / Unduh Produk ↗</a></div>`
                      : ""
                  }
                </div>
                <strong>${formatRupiah(item.subtotal || item.harga * item.qty)}</strong>
              </div>
            `)
            .join("")}
          <div class="checkout-summary-row" style="padding-top:10px;margin-top:8px;border-top:1px solid var(--border-glass);">
            <strong>Total Pembayaran (${escapeHtml(String(order.metode_bayar || "").toUpperCase())})</strong>
            <strong style="color:var(--accent);font-size:16px;">${formatRupiah(order.total)}</strong>
          </div>
        </div>

        ${
          !isCompleted
            ? `<p style="margin:12px 0 0;font-size:13px;color:var(--text-muted);">
                 ℹ️ Tautan akses produk digital otomatis terbuka di sini setelah Admin memverifikasi pembayaran Anda menjadi <strong>Selesai / Lunas</strong>.
               </p>`
            : ""
        }

        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;">
          <button type="button" class="btn btn-secondary btn-sm" id="btnTrackedPrintInvoice">🧾 Cetak / Simpan Invoice A4</button>
          ${
            !isCompleted
              ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">💬 Konfirmasi Pembayaran via WA ↗</a>`
              : ""
          }
        </div>
      </div>
    `;

    document.getElementById("btnTrackedPrintInvoice")?.addEventListener("click", () => {
      printOrderInvoiceA4(order);
    });
  };

  const runSearch = async (codeRaw) => {
    const code = String(codeRaw || "").trim().toUpperCase();
    if (!code) return;
    storeState.trackQuery = code;
    const inp = document.getElementById("inpTrackOrderCode");
    if (inp) inp.value = code;

    const box = document.getElementById("trackResultBox");
    if (box) box.innerHTML = `<div style="font-size:13.5px;color:var(--text-muted);">Mencari pesanan ${escapeHtml(code)}...</div>`;

    try {
      const found = await fetchOrderByCode(code);
      storeState.trackedOrder = found;
      if (found) saveRecentOrderCode(code);
      paintTrackResult(found, code);
    } catch (err) {
      showToast(`Gagal melacak pesanan: ${err.message}`, "error");
      paintTrackResult(null, code);
    }
  };

  document.getElementById("formTrackOrder")?.addEventListener("submit", (e) => {
    e.preventDefault();
    runSearch(document.getElementById("inpTrackOrderCode").value);
  });

  viewport.querySelectorAll("[data-quick-code]").forEach((btn) => {
    btn.addEventListener("click", () => runSearch(btn.dataset.quickCode));
  });

  if (storeState.trackedOrder || storeState.trackQuery) {
    paintTrackResult(storeState.trackedOrder, storeState.trackQuery);
  }

  // Muat riwayat pesanan member yang sedang login
  if (loggedIn && memberEmail) {
    const historyBox = document.getElementById("myOrdersHistoryBox");
    const myOrders = await fetchMyOrders(memberEmail);
    if (!historyBox) return;

    if (myOrders.length === 0) {
      historyBox.innerHTML = `<div class="empty-state-box"><strong>Belum ada riwayat pesanan</strong><p>Pesanan yang Anda buat di Asix Store akan otomatis tercatat di sini.</p></div>`;
    } else {
      historyBox.innerHTML = myOrders
        .map((ord) => {
          const st = ORDER_STATUS_META[ord.status] || { label: ord.status, cls: "pill-locked" };
          return `
            <article class="admin-item-card">
              <div class="admin-item-info">
                <div class="admin-item-title-row">
                  <span class="code-chip">${escapeHtml(ord.order_id || ord.id)}</span>
                  <strong>${formatRupiah(ord.total)}</strong>
                  <span class="pill-status ${st.cls}">${st.label}</span>
                </div>
                <div class="admin-meta-row">
                  <span>📅 ${escapeHtml(formatDateIndo(ord.tanggal || ""))}</span>
                  <span>📦 ${(ord.items || []).length} item</span>
                </div>
              </div>
              <div class="admin-item-actions">
                <button type="button" class="btn btn-secondary btn-xs" data-open-my-order="${escapeHtml(ord.id)}">👁️ Detail</button>
                <button type="button" class="btn btn-ghost btn-xs" data-print-my-order="${escapeHtml(ord.id)}">🧾 Invoice</button>
              </div>
            </article>
          `;
        })
        .join("");

      historyBox.querySelectorAll("[data-open-my-order]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const found = myOrders.find((o) => o.id === btn.dataset.openMyOrder);
          if (found) {
            storeState.trackedOrder = found;
            storeState.trackQuery = found.order_id || found.id;
            paintTrackResult(found, storeState.trackQuery);
            document.getElementById("trackResultBox")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        });
      });

      historyBox.querySelectorAll("[data-print-my-order]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const found = myOrders.find((o) => o.id === btn.dataset.printMyOrder);
          if (found) printOrderInvoiceA4(found);
        });
      });
    }
  }
}

// =============================================================================
// UTILITAS BUKA PRINT POPUP STABIL (BLOB URL — BEBAS MACET KLIK BERKALI-KALI)
// =============================================================================

function openPrintableBlobWindow(html, features = "width=840,height=900") {
  try {
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const blobUrl = URL.createObjectURL(blob);
    const w = window.open(blobUrl, "_blank", features);
    if (!w) {
      URL.revokeObjectURL(blobUrl);
      showToast("Pop-up diblokir browser. Izinkan pop-up untuk mencetak.", "error");
      return null;
    }
    w.focus();
    setTimeout(() => {
      try { URL.revokeObjectURL(blobUrl); } catch {}
    }, 120000);
    return w;
  } catch (err) {
    showToast(`Gagal membuka jendela cetak: ${err.message}`, "error");
    return null;
  }
}

// =============================================================================
// FORMAT TEKS STRUK THERMAL 58MM UNTUK WHATSAPP (MONOSPACE ```...```)
// =============================================================================

function padThermalRow(left, right, width = 32) {
  const l = String(left || "");
  const r = String(right || "");
  const space = Math.max(1, width - l.length - r.length);
  return l + " ".repeat(space) + r;
}

function centerThermalText(text, width = 32) {
  const s = String(text || "").trim();
  if (s.length >= width) return s;
  const pad = Math.floor((width - s.length) / 2);
  return " ".repeat(pad) + s;
}

/**
 * Menghasilkan pesan WhatsApp bergaya struk thermal 58mm (monospace rapi).
 */
export function buildThermalWaText(order, includeTrackLink = true) {
  const settings = getSiteSettings();
  const brand = (settings.brand_name || "ASIX STUDIO").toUpperCase();
  const waAdmin = settings.wa_number || "0851-1314-8357";
  const code = order.order_id || order.id || "ORD";
  const tanggal = formatDateIndo(order.tanggal || new Date().toISOString().slice(0, 10));
  const stMeta = ORDER_STATUS_META[order.status] || { label: order.status || "Lunas" };
  const cleanStatus = stMeta.label.replace(/^[^a-zA-Z0-9]+\s*/, "");
  const W = 32;
  const sep = "-".repeat(W);

  const lines = [
    centerThermalText(brand, W),
    centerThermalText("Asix Selalu Itu Keren", W),
    centerThermalText(`WA: ${waAdmin}`, W),
    sep,
    padThermalRow("Kode", code, W),
    padThermalRow("Tgl", tanggal, W),
    padThermalRow("Pembeli", String(order.pembeli_nama || "Pelanggan").slice(0, 19), W),
    padThermalRow("Bayar", String(order.metode_bayar || "TUNAI").toUpperCase(), W),
    padThermalRow("Status", cleanStatus.slice(0, 20), W),
    sep
  ];

  for (const item of (order.items || [])) {
    const name = String(item.nama || "Produk").slice(0, W);
    const qty = Number(item.qty) || 1;
    const price = Number(item.harga) || 0;
    const sub = Number(item.subtotal) || price * qty;
    lines.push(name);
    lines.push(padThermalRow(`${qty} x ${formatRupiah(price)}`, formatRupiah(sub), W));
  }

  lines.push(sep);
  lines.push(padThermalRow("Subtotal", formatRupiah(order.subtotal || order.total), W));
  if (Number(order.diskon) > 0) {
    lines.push(padThermalRow("Diskon", `-${formatRupiah(order.diskon)}`, W));
  }
  lines.push(padThermalRow("TOTAL", formatRupiah(order.total), W));

  if (Number(order.bayar_tunai) > 0) {
    lines.push(padThermalRow("Diterima", formatRupiah(order.bayar_tunai), W));
    lines.push(padThermalRow("Kembali", formatRupiah(order.kembalian || 0), W));
  }

  if (order.catatan) {
    lines.push(sep);
    lines.push(`Catatan: ${String(order.catatan).slice(0, 80)}`);
  }

  lines.push(sep);
  lines.push(centerThermalText("Terima kasih!", W));
  lines.push(centerThermalText(STORE_DOMAIN_HOST, W));

  const codeBlock = "```\n" + lines.join("\n") + "\n```";

  if (!includeTrackLink) return codeBlock;

  const trackUrl = `${STORE_BASE_DOMAIN}/#/store/${encodeURIComponent(code)}`;
  return [
    codeBlock,
    "",
    `Cek status, invoice & akses produk:`,
    trackUrl
  ].join("\n");
}

// =============================================================================
// UNDUH GAMBAR STRUK THERMAL 58MM (PNG TAJAM SIAP TEMPEL DI WA)
// =============================================================================

export function downloadOrderReceiptPng(order) {
  try {
    const settings = getSiteSettings();
    const brand = (settings.brand_name || "ASIX STUDIO").toUpperCase();
    const waAdmin = settings.wa_number || "0851-1314-8357";
    const code = order.order_id || order.id || "ORD";
    const tanggal = formatDateIndo(order.tanggal || new Date().toISOString().slice(0, 10));
    const stMeta = ORDER_STATUS_META[order.status] || { label: order.status || "Lunas" };
    const cleanStatus = stMeta.label.replace(/^[^a-zA-Z0-9]+\s*/, "");

    // Susun baris teks struk
    const rows = [];
    rows.push({ type: "centerBold", text: brand, size: 28 });
    rows.push({ type: "center", text: "Asix Selalu Itu Keren", size: 20 });
    rows.push({ type: "center", text: `WA: ${waAdmin}`, size: 20 });
    rows.push({ type: "dash" });
    rows.push({ type: "pair", left: "Kode", right: code, boldRight: true });
    rows.push({ type: "pair", left: "Tgl", right: tanggal });
    rows.push({ type: "pair", left: "Pembeli", right: String(order.pembeli_nama || "Pelanggan").slice(0, 22) });
    rows.push({ type: "pair", left: "Bayar", right: String(order.metode_bayar || "TUNAI").toUpperCase() });
    rows.push({ type: "pair", left: "Status", right: cleanStatus });
    rows.push({ type: "dash" });

    for (const item of (order.items || [])) {
      const qty = Number(item.qty) || 1;
      const price = Number(item.harga) || 0;
      const sub = Number(item.subtotal) || price * qty;
      rows.push({ type: "itemName", text: String(item.nama || "Produk") });
      rows.push({ type: "pair", left: `${qty} x ${formatRupiah(price)}`, right: formatRupiah(sub) });
    }

    rows.push({ type: "dash" });
    rows.push({ type: "pair", left: "Subtotal", right: formatRupiah(order.subtotal || order.total) });
    if (Number(order.diskon) > 0) {
      rows.push({ type: "pair", left: "Diskon", right: `-${formatRupiah(order.diskon)}` });
    }
    rows.push({ type: "grand", left: "TOTAL", right: formatRupiah(order.total) });

    if (Number(order.bayar_tunai) > 0) {
      rows.push({ type: "pair", left: "Diterima", right: formatRupiah(order.bayar_tunai) });
      rows.push({ type: "pair", left: "Kembali", right: formatRupiah(order.kembalian || 0) });
    }

    if (order.catatan) {
      rows.push({ type: "dash" });
      rows.push({ type: "wrap", text: `Catatan: ${order.catatan}` });
    }

    rows.push({ type: "dash" });
    rows.push({ type: "center", text: "Terima kasih!", size: 20 });
    rows.push({ type: "centerBold", text: STORE_DOMAIN_HOST, size: 19 });

    const W = 640;
    const padX = 42;
    const padY = 44;
    const lineH = 34;

    // Hitung tinggi dinamis (termasuk text wrap)
    const measureCanvas = document.createElement("canvas");
    const mCtx = measureCanvas.getContext("2d");
    const wrapLines = (text, maxWidth, font) => {
      mCtx.font = font;
      const words = String(text || "").split(/\s+/);
      const out = [];
      let cur = "";
      for (const w of words) {
        const test = cur ? `${cur} ${w}` : w;
        if (mCtx.measureText(test).width > maxWidth && cur) {
          out.push(cur);
          cur = w;
        } else {
          cur = test;
        }
      }
      if (cur) out.push(cur);
      return out.length ? out : [""];
    };

    const expanded = [];
    for (const r of rows) {
      if (r.type === "itemName") {
        const wls = wrapLines(r.text, W - padX * 2, '700 21px "Courier New", monospace');
        wls.forEach((l) => expanded.push({ type: "leftBold", text: l }));
      } else if (r.type === "wrap") {
        const wls = wrapLines(r.text, W - padX * 2, '400 20px "Courier New", monospace');
        wls.forEach((l) => expanded.push({ type: "left", text: l }));
      } else {
        expanded.push(r);
      }
    }

    const totalH = padY * 2 + expanded.reduce((acc, r) => acc + (r.type === "dash" ? 24 : r.type === "grand" ? 42 : lineH), 0);

    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = totalH;
    const ctx = canvas.getContext("2d");

    // Kertas putih bersih dengan bingkai tipis rapi
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, totalH);
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, W - 4, totalH - 4);

    let y = padY + 22;
    ctx.fillStyle = "#0f172a";

    for (const r of expanded) {
      if (r.type === "centerBold") {
        ctx.font = `700 ${r.size || 24}px "Courier New", monospace`;
        ctx.textAlign = "center";
        ctx.fillText(r.text, W / 2, y);
        y += lineH;
      } else if (r.type === "center") {
        ctx.font = `400 ${r.size || 20}px "Courier New", monospace`;
        ctx.textAlign = "center";
        ctx.fillText(r.text, W / 2, y);
        y += lineH;
      } else if (r.type === "dash") {
        ctx.save();
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(padX, y - 10);
        ctx.lineTo(W - padX, y - 10);
        ctx.stroke();
        ctx.restore();
        y += 24;
      } else if (r.type === "pair") {
        ctx.font = '400 20px "Courier New", monospace';
        ctx.textAlign = "left";
        ctx.fillText(r.left, padX, y);
        ctx.font = `${r.boldRight ? "700" : "400"} 20px "Courier New", monospace`;
        ctx.textAlign = "right";
        ctx.fillText(r.right, W - padX, y);
        y += lineH;
      } else if (r.type === "grand") {
        ctx.font = '700 25px "Courier New", monospace';
        ctx.textAlign = "left";
        ctx.fillText(r.left, padX, y + 4);
        ctx.textAlign = "right";
        ctx.fillText(r.right, W - padX, y + 4);
        y += 42;
      } else if (r.type === "leftBold") {
        ctx.font = '700 21px "Courier New", monospace';
        ctx.textAlign = "left";
        ctx.fillText(r.text, padX, y);
        y += lineH;
      } else if (r.type === "left") {
        ctx.font = '400 20px "Courier New", monospace';
        ctx.textAlign = "left";
        ctx.fillText(r.text, padX, y);
        y += lineH;
      }
    }

    const dataUrl = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `Struk-58mm-${code}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Gambar struk ${code}.png diunduh! Siap kirim ke WA.`, "success");
  } catch (err) {
    showToast(`Gagal membuat PNG struk: ${err.message}`, "error");
  }
}

// =============================================================================
// CETAK / SIMPAN INVOICE A4 BERSIH (BLOB URL — STABIL KLIK BERKALI-KALI)
// =============================================================================

export function printOrderInvoiceA4(order) {
  const settings = getSiteSettings();
  const code = order.order_id || order.id || "ORD";
  const stMeta = ORDER_STATUS_META[order.status] || { label: order.status || "Menunggu Verifikasi" };
  const logoSrc = normalizeImageUrl(settings.logo_url || "");

  const rowsHtml = (order.items || [])
    .map((item, idx) => `
      <tr>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:center;">${idx + 1}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;"><strong>${escapeHtml(item.nama)}</strong></td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:center;">${Number(item.qty) || 1}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:right;">${formatRupiah(item.harga)}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:right;"><strong>${formatRupiah(item.subtotal || item.harga * item.qty)}</strong></td>
      </tr>
    `)
    .join("");

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Invoice ${escapeHtml(code)} — ${escapeHtml(settings.brand_name)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; padding: 32px; background: #fff; }
    .inv-wrap { max-width: 760px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 14px; padding: 30px; }
    .inv-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 18px; margin-bottom: 22px; gap: 16px; }
    .brand-box { display: flex; align-items: center; gap: 12px; }
    .brand-box img { width: 48px; height: 48px; border-radius: 10px; object-fit: cover; }
    .inv-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 22px; font-size: 13.5px; }
    table { width: 100%; border-collapse: collapse; font-size: 13.5px; margin-bottom: 20px; }
    th { background: #f1f5f9; padding: 10px; text-align: left; border-bottom: 2px solid #cbd5e1; }
    .tot-box { display: flex; justify-content: flex-end; }
    .tot-inner { width: 280px; font-size: 14px; }
    .tot-row { display: flex; justify-content: space-between; padding: 6px 0; }
    .tot-grand { border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 10px; font-size: 17px; font-weight: 800; }
    .inv-foot { margin-top: 28px; padding-top: 14px; border-top: 1px dashed #cbd5e1; font-size: 12.5px; color: #475569; display: flex; justify-content: space-between; }
    .no-print { margin-bottom: 16px; text-align: right; display: flex; justify-content: flex-end; gap: 8px; }
    .no-print button { padding: 10px 18px; border: none; border-radius: 8px; background: #0f172a; color: #fff; font-weight: 700; cursor: pointer; }
    @media print { .no-print { display: none; } body { padding: 0; } .inv-wrap { border: none; } }
  </style>
</head>
<body>
  <div class="no-print">
    <button type="button" id="btnPrintNow">🖨️ Cetak / Simpan PDF</button>
    <button type="button" id="btnCloseWin" style="background:#e2e8f0;color:#0f172a;">Tutup</button>
  </div>
  <div class="inv-wrap">
    <div class="inv-head">
      <div class="brand-box">
        ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="Logo" />` : ""}
        <div>
          <h1 style="margin:0;font-size:20px;">${escapeHtml(settings.brand_name)} OFFICIAL</h1>
          <div style="font-size:12.5px;color:#475569;">Asix Selalu Itu Keren • WhatsApp: ${escapeHtml(settings.wa_number)}</div>
        </div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:22px;font-weight:800;letter-spacing:0.04em;">INVOICE</div>
        <div style="font-family:monospace;font-size:14px;font-weight:700;">${escapeHtml(code)}</div>
        <div style="font-size:12.5px;color:#475569;">Tanggal: ${escapeHtml(formatDateIndo(order.tanggal || new Date().toISOString().slice(0, 10)))}</div>
      </div>
    </div>

    <div class="inv-meta">
      <div>
        <strong style="display:block;margin-bottom:4px;color:#475569;font-size:12px;">DITAGIHKAN KEPADA</strong>
        <strong>${escapeHtml(order.pembeli_nama || "Pelanggan")}</strong><br/>
        Email: ${escapeHtml(order.pembeli_email || "-")}<br/>
        WhatsApp: ${escapeHtml(order.pembeli_wa || "-")}
      </div>
      <div style="text-align:right;">
        <strong style="display:block;margin-bottom:4px;color:#475569;font-size:12px;">STATUS &amp; PEMBAYARAN</strong>
        <strong>${escapeHtml(stMeta.label)}</strong><br/>
        Metode: ${escapeHtml(String(order.metode_bayar || "QRIS").toUpperCase())}<br/>
        Sumber: ${order.sumber === "pos" ? "Kasir POS" : "Asix Store Online"}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:40px;text-align:center;">No</th>
          <th>Produk Digital</th>
          <th style="width:60px;text-align:center;">Qty</th>
          <th style="width:120px;text-align:right;">Harga</th>
          <th style="width:130px;text-align:right;">Subtotal</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div class="tot-box">
      <div class="tot-inner">
        <div class="tot-row"><span>Subtotal</span><span>${formatRupiah(order.subtotal || order.total)}</span></div>
        ${Number(order.diskon) > 0 ? `<div class="tot-row"><span>Diskon</span><span>− ${formatRupiah(order.diskon)}</span></div>` : ""}
        <div class="tot-row tot-grand"><span>TOTAL</span><span>${formatRupiah(order.total)}</span></div>
      </div>
    </div>

    ${order.catatan ? `<div style="margin-top:16px;font-size:13px;color:#334155;"><strong>Catatan:</strong> ${escapeHtml(order.catatan)}</div>` : ""}

    <div class="inv-foot">
      <span>Terima kasih telah berbelanja di ${escapeHtml(settings.brand_name)} Official.</span>
      <span>${escapeHtml(STORE_DOMAIN_HOST)}</span>
    </div>
  </div>
  <script>
    document.getElementById("btnPrintNow").addEventListener("click", function () {
      window.focus();
      window.print();
    });
    document.getElementById("btnCloseWin").addEventListener("click", function () {
      window.close();
    });
  <\/script>
</body>
</html>`;

  openPrintableBlobWindow(html, "width=860,height=900");
}

// =============================================================================
// CETAK STRUK THERMAL 58MM (BLOB URL — STABIL DIKLIK BERKALI-KALI)
// =============================================================================

export function printOrderReceipt58mm(order) {
  const settings = getSiteSettings();
  const code = order.order_id || order.id || "POS";
  const stMeta = ORDER_STATUS_META[order.status] || { label: order.status || "Lunas" };
  const tanggal = formatDateIndo(order.tanggal || new Date().toISOString().slice(0, 10));

  const itemsHtml = (order.items || [])
    .map((item) => `
      <div class="r-item">
        <div class="r-item-name">${escapeHtml(item.nama)}</div>
        <div class="r-row">
          <span>${Number(item.qty) || 1} x ${formatRupiah(item.harga)}</span>
          <span>${formatRupiah(item.subtotal || item.harga * item.qty)}</span>
        </div>
      </div>
    `)
    .join("");

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Struk 58mm ${escapeHtml(code)}</title>
  <style>
    @page { size: 58mm auto; margin: 2mm; }
    body {
      font-family: "Courier New", Courier, monospace;
      color: #000;
      background: #f1f5f9;
      margin: 0;
      padding: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .no-print { margin-bottom: 14px; display: flex; gap: 8px; }
    .no-print button {
      padding: 9px 15px; border: none; border-radius: 8px;
      background: #0f172a; color: #fff; font-weight: 700; cursor: pointer;
      font-family: system-ui, sans-serif; font-size: 13px;
    }
    .receipt {
      width: 54mm;
      background: #fff;
      padding: 10px 8px;
      font-size: 11px;
      line-height: 1.4;
      box-shadow: 0 6px 20px rgba(0,0,0,0.12);
    }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .line { border-top: 1px dashed #000; margin: 6px 0; }
    .r-row { display: flex; justify-content: space-between; gap: 6px; }
    .r-item { margin-bottom: 5px; }
    .r-item-name { font-weight: 700; word-break: break-word; }
    .grand { font-size: 13px; font-weight: 700; }
    @media print {
      body { background: #fff; padding: 0; }
      .no-print { display: none; }
      .receipt { width: 54mm; box-shadow: none; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <button type="button" id="btnPrintThermalNow">🖨️ Cetak Struk 58mm</button>
    <button type="button" id="btnCloseThermalWin" style="background:#cbd5e1;color:#0f172a;">Tutup</button>
  </div>
  <div class="receipt">
    <div class="center bold" style="font-size:13px;">${escapeHtml(settings.brand_name)}</div>
    <div class="center">Asix Selalu Itu Keren</div>
    <div class="center">WA: ${escapeHtml(settings.wa_number)}</div>
    <div class="line"></div>
    <div class="r-row"><span>Kode</span><span class="bold">${escapeHtml(code)}</span></div>
    <div class="r-row"><span>Tgl</span><span>${escapeHtml(tanggal)}</span></div>
    <div class="r-row"><span>Pembeli</span><span>${escapeHtml((order.pembeli_nama || "Pelanggan").slice(0, 18))}</span></div>
    <div class="r-row"><span>Bayar</span><span>${escapeHtml(String(order.metode_bayar || "TUNAI").toUpperCase())}</span></div>
    <div class="r-row"><span>Status</span><span>${escapeHtml(stMeta.label.replace(/^[^a-zA-Z0-9]+\s*/, ""))}</span></div>
    <div class="line"></div>
    ${itemsHtml}
    <div class="line"></div>
    <div class="r-row"><span>Subtotal</span><span>${formatRupiah(order.subtotal || order.total)}</span></div>
    ${Number(order.diskon) > 0 ? `<div class="r-row"><span>Diskon</span><span>-${formatRupiah(order.diskon)}</span></div>` : ""}
    <div class="r-row grand"><span>TOTAL</span><span>${formatRupiah(order.total)}</span></div>
    ${
      Number(order.bayar_tunai) > 0
        ? `<div class="r-row"><span>Diterima</span><span>${formatRupiah(order.bayar_tunai)}</span></div>
           <div class="r-row"><span>Kembali</span><span>${formatRupiah(order.kembalian || 0)}</span></div>`
        : ""
    }
    ${order.catatan ? `<div class="line"></div><div>Catatan: ${escapeHtml(order.catatan)}</div>` : ""}
    <div class="line"></div>
    <div class="center">Terima kasih!</div>
    <div class="center" style="font-size:10px;">${escapeHtml(STORE_DOMAIN_HOST)}</div>
  </div>
  <script>
    document.getElementById("btnPrintThermalNow").addEventListener("click", function () {
      window.focus();
      window.print();
    });
    document.getElementById("btnCloseThermalWin").addEventListener("click", function () {
      window.close();
    });
  <\/script>
</body>
</html>`;

  openPrintableBlobWindow(html, "width=400,height=660");
}
