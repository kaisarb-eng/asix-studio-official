// =============================================================================
// ASIX STUDIO OFFICIAL — Library, Today, Tools & FAQ (Penuh di Tahap 3)
// =============================================================================

import { getSiteSettings } from "./theme.js";
import { buildWaLink, escapeHtml } from "./utils.js";

const PANEL_META = {
  library: {
    pill: "📚 Asix Library • Tahap 3",
    title: "Pusat Referensi & Panduan Visual",
    desc: "Kartu visual dengan cover gambar, pencarian kategori, serta saklar akses Publik vs Khusus Member akan diaktifkan penuh di Tahap 3."
  },
  today: {
    pill: "📰 Asix Today • Tahap 3",
    title: "Update, Berita & Rilis Terbaru",
    desc: "Informasi rilis modul baru, pengumuman ekosistem ASIX STUDIO, dan update promo akan hadir lengkap dengan cover visual di Tahap 3."
  },
  tools: {
    pill: "🛠️ Asix Tools • Tahap 3",
    title: "Koleksi Tools & Skill AI Resmi",
    desc: "Pengganti Asix Others untuk menampung koleksi Skill AI, template, dan utilitas pendukung dengan kontrol akses Publik vs Khusus Member."
  },
  faq: {
    pill: "❓ FAQ • Tahap 3",
    title: "Pusat Bantuan & Pertanyaan Umum",
    desc: "Pencarian teks, filter chip (Semua, Umum, per Modul), serta panduan lengkap tersedia di Tahap 3. Untuk sementara Anda dapat membaca 5 FAQ utama di halaman Home atau langsung chat Admin."
  }
};

export async function renderContentPanel(mountEl, panelKey = "library") {
  const meta = PANEL_META[panelKey] || PANEL_META.library;
  const settings = getSiteSettings();
  const waHref = buildWaLink(settings.wa_number, `Halo Admin ASIX STUDIO, saya ingin bertanya tentang ${meta.title}.`);

  mountEl.innerHTML = `
    <section class="stage-placeholder-page">
      <div class="container">
        <div class="stage-card">
          <span class="eyebrow-pill">${meta.pill}</span>
          <h1>${escapeHtml(meta.title)}</h1>
          <p>${escapeHtml(meta.desc)}</p>
          <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
            <a href="#/" class="btn btn-secondary">← Kembali ke Home</a>
            <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">Chat Admin WA ↗</a>
          </div>
        </div>
      </div>
    </section>
  `;
}
