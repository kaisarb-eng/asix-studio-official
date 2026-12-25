// =============================================================================
// ASIX STUDIO OFFICIAL — Panel Asix Academy (Kerangka Tahap 1 -> Penuh di Tahap 2)
// =============================================================================

import { isActiveMember, triggerGoogleLogin } from "./auth.js";

export async function renderAcademyPage(mountEl) {
  const loggedIn = isActiveMember();
  mountEl.innerHTML = `
    <section class="stage-placeholder-page">
      <div class="container">
        <div class="stage-card">
          <span class="eyebrow-pill">🎓 Asix Academy (LMS) • Tahap 2</span>
          <h1>Katalog &amp; Ruang Belajar Asix Academy</h1>
          <p>
            Kerangka halaman Asix Academy sudah siap! Pada <strong>Tahap 2</strong>, halaman ini akan menampilkan katalog modul lengkap, pemutar materi (YouTube, Drive, File, Link, Teks), mode preview publik, keamanan akses materi, dan progress belajar real-time.
          </p>
          <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
            <a href="#/" class="btn btn-secondary">← Kembali ke Home</a>
            ${
              loggedIn
                ? `<span class="badge badge-public" style="padding:10px 16px;">✓ Akun Member Terverifikasi</span>`
                : `<button id="btnAcademyLogin" class="btn btn-primary" type="button">Masuk dengan Google</button>`
            }
          </div>
        </div>
      </div>
    </section>
  `;

  document.getElementById("btnAcademyLogin")?.addEventListener("click", triggerGoogleLogin);
}
