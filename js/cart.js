// =============================================================================
// ASIX STUDIO OFFICIAL — Keranjang Belanja Global Asix Store (Tahap 4)
// =============================================================================

import { escapeHtml, formatRupiah, normalizeImageUrl, showToast } from "./utils.js";

const CART_STORAGE_KEY = "asix_store_cart_v1";
const listeners = new Set();
let checkoutHandler = null;

function readStorage() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

let cartItems = readStorage();

function persist() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
  } catch {}
  syncCartBadge();
  syncFloatingCartBar();
  listeners.forEach((fn) => {
    try { fn(cartItems); } catch {}
  });
}

export function registerCheckoutHandler(fn) {
  checkoutHandler = fn;
}

export function subscribeCart(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getCartItems() {
  return cartItems.map((i) => ({ ...i }));
}

export function getCartCount() {
  return cartItems.reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
}

export function getCartTotal() {
  return cartItems.reduce((sum, item) => sum + (Number(item.harga) || 0) * (Number(item.qty) || 1), 0);
}

export function syncCartBadge() {
  const badge = document.getElementById("cartBadge");
  if (!badge) return;
  const count = getCartCount();
  badge.textContent = String(count);
  badge.style.display = count > 0 ? "inline-flex" : "none";
}

export function addToCart(product, qty = 1) {
  if (!product || !product.id) return;
  const unitPrice = Number(product.harga_promo) > 0
    ? Number(product.harga_promo)
    : Number(product.harga_normal) || 0;

  const existing = cartItems.find((i) => i.product_id === product.id);
  if (existing) {
    existing.qty = Math.min(99, (Number(existing.qty) || 1) + qty);
  } else {
    cartItems.push({
      product_id: product.id,
      nama: product.nama || "Produk Digital",
      kategori: product.kategori || "Produk Digital",
      harga: unitPrice,
      cover_url: product.cover_url || "",
      akses_url: product.akses_url || "",
      qty: Math.max(1, qty)
    });
  }
  persist();
  showToast(`"${product.nama}" ditambahkan ke keranjang!`, "success", 2400);
}

export function updateCartQty(productId, delta) {
  const idx = cartItems.findIndex((i) => i.product_id === productId);
  if (idx === -1) return;
  const nextQty = (Number(cartItems[idx].qty) || 1) + delta;
  if (nextQty <= 0) {
    cartItems.splice(idx, 1);
  } else {
    cartItems[idx].qty = Math.min(99, nextQty);
  }
  persist();
}

export function removeCartItem(productId) {
  cartItems = cartItems.filter((i) => i.product_id !== productId);
  persist();
}

export function clearCart() {
  cartItems = [];
  persist();
}

export function syncFloatingCartBar() {
  const root = document.getElementById("floatingCartBarRoot");
  if (!root) return;

  const count = getCartCount();
  const total = getCartTotal();
  const routeHash = String(window.location.hash || "#/").trim().toLowerCase();
  const onAdmin = routeHash.startsWith("#/admin");
  const drawerOpen = Boolean(document.getElementById("cartDrawerRoot")?.firstElementChild);
  const modalOpen =
    Boolean(document.getElementById("globalModalRoot")?.firstElementChild) ||
    Boolean(document.getElementById("imageLightboxOverlay")) ||
    document.body.classList.contains("modal-open");
  const moreSheet = document.getElementById("mobileMoreSheet");
  const moreSheetOpen = Boolean(moreSheet && !moreSheet.hidden);

  if (count <= 0 || onAdmin || drawerOpen || modalOpen || moreSheetOpen) {
    root.hidden = true;
    document.body.classList.remove("has-floating-cart");
    return;
  }

  const labelItem = `${count} item di keranjang`;
  const existingTotal = root.querySelector(".floating-cart-total");
  const existingCount = root.querySelector(".floating-cart-count");
  const existingMeta = root.querySelector(".floating-cart-meta small");

  if (!root.hidden && existingTotal && existingCount && existingMeta) {
    existingCount.textContent = String(count);
    existingMeta.textContent = labelItem;
    existingTotal.textContent = formatRupiah(total);
    document.body.classList.add("has-floating-cart");
    return;
  }

  root.innerHTML = `
    <div class="floating-cart-bar" role="region" aria-label="Ringkasan Keranjang Asix Store">
      <button type="button" class="floating-cart-info" id="btnFloatingCartOpen" title="Lihat isi keranjang">
        <span class="floating-cart-icon" aria-hidden="true">
          🛒
          <span class="floating-cart-count">${count}</span>
        </span>
        <span class="floating-cart-meta">
          <small>${escapeHtml(labelItem)}</small>
          <span class="floating-cart-total">${formatRupiah(total)}</span>
        </span>
      </button>
      <button type="button" class="btn btn-primary floating-cart-cta" id="btnFloatingCartCheckout">
        Lanjut Checkout →
      </button>
    </div>
  `;

  root.hidden = false;
  document.body.classList.add("has-floating-cart");

  document.getElementById("btnFloatingCartOpen")?.addEventListener("click", openCartDrawer);
  document.getElementById("btnFloatingCartCheckout")?.addEventListener("click", () => {
    if (typeof checkoutHandler === "function") {
      checkoutHandler();
    } else {
      window.location.hash = "#/store/checkout";
    }
  });
}

window.addEventListener("asix:modal-change", () => syncFloatingCartBar());
window.addEventListener("hashchange", () => syncFloatingCartBar());

export function closeCartDrawer() {
  const root = document.getElementById("cartDrawerRoot");
  if (root) root.innerHTML = "";
  syncFloatingCartBar();
}

export function openCartDrawer() {
  const root = document.getElementById("cartDrawerRoot");
  if (!root) return;

  const items = getCartItems();
  const total = getCartTotal();

  root.innerHTML = `
    <div class="drawer-backdrop" id="cartDrawerBackdrop"></div>
    <aside class="cart-drawer" role="dialog" aria-modal="true" aria-label="Keranjang Belanja Asix Store">
      <div class="cart-drawer-head">
        <div>
          <strong>🛒 Keranjang Asix Store</strong>
          <small>${getCartCount()} item dipilih</small>
        </div>
        <button type="button" class="icon-btn-ghost" id="btnCloseCartDrawer" aria-label="Tutup">✕</button>
      </div>

      <div class="cart-drawer-body">
        ${
          items.length === 0
            ? `
              <div class="empty-state-box" style="margin-top:24px;">
                <strong>Keranjang masih kosong</strong>
                <p>Pilih produk digital di Asix Store untuk mulai checkout cepat.</p>
                <a href="#/store" class="btn btn-primary btn-sm" id="btnEmptyCartGoStore">Jelajahi Asix Store →</a>
              </div>
            `
            : items
                .map((item) => {
                  const thumb = normalizeImageUrl(item.cover_url);
                  return `
                    <div class="cart-row">
                      <div class="cart-row-thumb">
                        ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(item.nama)}" />` : "⚡"}
                      </div>
                      <div class="cart-row-info">
                        <strong>${escapeHtml(item.nama)}</strong>
                        <small>${escapeHtml(item.kategori)}</small>
                        <div class="cart-row-price">${formatRupiah(item.harga)}</div>
                      </div>
                      <div class="cart-row-controls">
                        <div class="qty-stepper">
                          <button type="button" data-cart-dec="${escapeHtml(item.product_id)}" aria-label="Kurangi">−</button>
                          <span>${item.qty}</span>
                          <button type="button" data-cart-inc="${escapeHtml(item.product_id)}" aria-label="Tambah">+</button>
                        </div>
                        <button type="button" class="cart-del-link" data-cart-del="${escapeHtml(item.product_id)}">Hapus</button>
                      </div>
                    </div>
                  `;
                })
                .join("")
        }
      </div>

      ${
        items.length > 0
          ? `
            <div class="cart-drawer-foot">
              <div class="cart-total-row">
                <span>Total Pembayaran</span>
                <strong>${formatRupiah(total)}</strong>
              </div>
              <button type="button" class="btn btn-primary" id="btnProceedCheckout" style="width:100%;">
                ⚡ Lanjut Checkout →
              </button>
              <button type="button" class="btn btn-ghost btn-xs" id="btnClearCartAll" style="width:100%;">
                Kosongkan Keranjang
              </button>
            </div>
          `
          : ""
      }
    </aside>
  `;

  document.getElementById("cartDrawerBackdrop")?.addEventListener("click", closeCartDrawer);
  document.getElementById("btnCloseCartDrawer")?.addEventListener("click", closeCartDrawer);
  document.getElementById("btnEmptyCartGoStore")?.addEventListener("click", closeCartDrawer);

  root.querySelectorAll("[data-cart-inc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      updateCartQty(btn.dataset.cartInc, 1);
      openCartDrawer();
    });
  });

  root.querySelectorAll("[data-cart-dec]").forEach((btn) => {
    btn.addEventListener("click", () => {
      updateCartQty(btn.dataset.cartDec, -1);
      openCartDrawer();
    });
  });

  root.querySelectorAll("[data-cart-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      removeCartItem(btn.dataset.cartDel);
      openCartDrawer();
    });
  });

  document.getElementById("btnClearCartAll")?.addEventListener("click", () => {
    clearCart();
    openCartDrawer();
  });

  document.getElementById("btnProceedCheckout")?.addEventListener("click", () => {
    closeCartDrawer();
    if (typeof checkoutHandler === "function") {
      checkoutHandler();
    } else {
      window.location.hash = "#/store/checkout";
    }
  });

  syncFloatingCartBar();
}
