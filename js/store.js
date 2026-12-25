// =============================================================================
// ASIX STUDIO OFFICIAL — Panel Asix Store (Kerangka Tahap 1 -> Penuh di Tahap 4)
// =============================================================================

import { getSiteSettings } from "./theme.js";
import { buildWaLink, escapeHtml } from "./utils.js";

export async function renderStorePage(mountEl) {
  const settings = getSiteSettings();
  const waHref = buildWaLink(settings.wa_number, "Halo Admin ASIX STUDIO, saya tertarik dengan produk digital di Asix Store.");

  mountEl.innerHTML = `
    <section class="stage-placeholder-page">
      <div class="container">
        <div class="stage-card">
          <span class="eyebrow-pill">🛒 Asix Store • Tahap 4</span>
          <h1>Toko Produk Digital Terintegrasi</h1>
          <p>
            Etalase produk digital, drawer keranjang, checkout hybrid (QRIS/Transfer + upload bukti ke Cloudinary + pesan otomatis ke WA <strong>${escapeHtml(settings.wa_number)}</strong>), mode link eksternal, lacak pesanan, dan cetak invoice akan diaktifkan penuh pada <strong>Tahap 4</strong>.
          </p>
          <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
            <a href="#/" class="btn btn-secondary">← Kembali ke Home</a>
            <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">Tanya Produk via WA ↗</a>
          </div>
        </div>
      </div>
    </section>
  `;
}
