// =============================================================================
// ASIX STUDIO OFFICIAL — Halaman Home Publik
// Hero 3 Preset, Video Promo YouTube API (Autoplay Mute + Toggle Suara),
// Sorotan Academy/Store/Library/Today, Marquee Testimoni & FAQ Accordion
// =============================================================================

import { getSiteSettings } from "./theme.js";
import { isActiveMember, isSuperAdmin, getAuthState } from "./auth.js";
import { fetchPublicCollection, fetchContentsForUser, fetchTrafficSummary } from "./firebase.js";
import { escapeHtml, formatRupiah, extractYouTubeId, normalizeImageUrl, formatRichTextHtml, showToast } from "./utils.js";
import { openTestimonialModal } from "./content.js";
import { addToCart } from "./cart.js";
import { trackEvent } from "./analytics.js";

let showcaseTimer = null;
let ytPlayerInstance = null;
let ytApiLoadingPromise = null;

// Data placeholder elegan apabila koleksi Firestore belum diisi di Tahap 2-4
const SAMPLE_MODULS = [
  {
    id: "MOD-SAMPLE-1",
    nama_modul: "Fundamental AI Content & Prompting",
    deskripsi: "Kuasai alur produksi konten visual & video AI pendek dari ide sampai siap upload.",
    harga_normal: 249000,
    harga_promo: 149000,
    cover_url: "",
    isSample: true
  },
  {
    id: "MOD-SAMPLE-2",
    nama_modul: "Bangun Web App Hybrid Tanpa Ribet",
    deskripsi: "Rancang aplikasi web modern dengan database real-time, PWA, dan deploy instan ke Vercel.",
    harga_normal: 349000,
    harga_promo: 199000,
    cover_url: "",
    isSample: true
  },
  {
    id: "MOD-SAMPLE-3",
    nama_modul: "Otomasi Workflow & Produk Digital",
    deskripsi: "Ubah keahlian teknis menjadi template white-label dan aset digital siap jual.",
    harga_normal: 299000,
    harga_promo: 179000,
    cover_url: "",
    isSample: true
  }
];

const SAMPLE_PRODUCTS = [
  {
    id: "PRD-SAMPLE-1",
    nama: "Bundle Skill AI Asix Studio",
    kategori: "Skill AI",
    deskripsi: "Paket skill siap pakai untuk riset konten, naskah video pendek, dan arsitektur web app.",
    harga_normal: 199000,
    harga_promo: 99000,
    cover_url: "",
    isSample: true
  },
  {
    id: "PRD-SAMPLE-2",
    nama: "Template Web App UMKM & POS",
    kategori: "Template Web App",
    deskripsi: "Template kasir, katalog produk, QRIS, dan cetak struk 58mm/A4 siap kustomisasi.",
    harga_normal: 299000,
    harga_promo: 149000,
    cover_url: "",
    isSample: true
  },
  {
    id: "PRD-SAMPLE-3",
    nama: "Starter Kit Konten Kreator AI",
    kategori: "Aset & Video",
    deskripsi: "Koleksi blueprint storyboard, preset motion, dan panduan produksi tutorial cepat.",
    harga_normal: 149000,
    harga_promo: 79000,
    cover_url: "",
    isSample: true
  }
];

const SAMPLE_LIBRARY = [
  {
    id: "LIB-1",
    judul: "Panduan Memilih Stack Web App Cepat & Gratis",
    ringkasan: "Perbandingan ringkas arsitektur modern untuk website bisnis dan portal member.",
    kategori: "Panduan",
    akses: "publik",
    cover_url: ""
  },
  {
    id: "LIB-2",
    judul: "Blueprint Prompt Visual Konsisten 9:16",
    ringkasan: "Struktur prompt adegan Hook, Isi, dan CTA agar karakter visual tetap konsisten.",
    kategori: "AI Prompt",
    akses: "member_only",
    cover_url: ""
  },
  {
    id: "LIB-3",
    judul: "Checklist Launch Aplikasi PWA di HP",
    ringkasan: "Langkah verifikasi icon, manifest, dan performa ringan sebelum rilis ke pengguna.",
    kategori: "Web App",
    akses: "publik",
    cover_url: ""
  }
];

const SAMPLE_TODAY = [
  {
    id: "TDY-1",
    judul: "Selamat Datang di Website Resmi ASIX STUDIO Official",
    ringkasan: "Kini Asix Academy, Asix Store, Library, dan Tools hadir menyatu dalam satu domain cepat.",
    kategori: "Pengumuman",
    akses: "publik",
    cover_url: ""
  },
  {
    id: "TDY-2",
    judul: "Sistem Login Google Whitelist Resmi Aktif",
    ringkasan: "Member cukup klik Masuk dengan Google tanpa repot menghafal password tambahan.",
    kategori: "Update Sistem",
    akses: "publik",
    cover_url: ""
  },
  {
    id: "TDY-3",
    judul: "Roadmap Rilis Modul & Katalog Produk Digital",
    ringkasan: "Pantau terus halaman Asix Today untuk info rilis modul baru dan promo bundle eksklusif.",
    kategori: "Roadmap",
    akses: "publik",
    cover_url: ""
  }
];

const SAMPLE_TESTIMONIALS = [
  {
    nama: "Raka Pratama",
    asal: "Kreator & Pemilik UMKM",
    isi: "Materi di Asix Academy runtut banget. Dari yang awalnya bingung mulai dari mana, sekarang sudah punya web app sendiri yang live di Vercel."
  },
  {
    nama: "Dina Lestari",
    asal: "Digital Marketer",
    isi: "Koleksi tools dan template di ASIX STUDIO menghemat waktu kerja berjam-jam. Tinggal sesuaikan dengan kebutuhan brand langsung jalan."
  },
  {
    nama: "Budi Santoso",
    asal: "Freelance Developer",
    isi: "Suka banget sama arsitekturnya yang bersih dan cepat. Support dari tim ASIX STUDIO juga responsif setiap ada kendala."
  }
];

const SAMPLE_FAQS = [
  {
    pertanyaan: "Bagaimana cara mengakses kelas di Asix Academy?",
    jawaban: "Pengunjung bisa melihat katalog kelas dan materi preview secara gratis. Untuk membuka seluruh materi penuh, silakan daftar kelas dan login menggunakan tombol Masuk di pojok kanan atas memakai email Gmail yang telah diaktifkan Admin."
  },
  {
    pertanyaan: "Apakah saya perlu membuat password baru untuk login?",
    jawaban: "Tidak perlu. ASIX STUDIO Official menggunakan Google Sign-In OAuth resmi yang langsung memverifikasi akun Gmail terdaftar Anda sehingga lebih aman dan praktis."
  },
  {
    pertanyaan: "Bagaimana cara membeli produk digital di Asix Store?",
    jawaban: "Pilih produk digital yang diinginkan di menu Asix Store, tambahkan ke keranjang, lalu selesaikan checkout melalui QRIS atau transfer bank dan konfirmasi langsung ke WhatsApp resmi 0851-1314-8357."
  },
  {
    pertanyaan: "Apakah website ini bisa dibuka dan diinstal di HP?",
    jawaban: "Ya! Tampilan ASIX STUDIO Official sudah dirancang responsif untuk laptop maupun HP (dilengkapi Bottom Navigation) serta mendukung instalasi sebagai PWA."
  },
  {
    pertanyaan: "Jika butuh bantuan, ke mana saya harus menghubungi Admin?",
    jawaban: "Anda dapat langsung menghubungi WhatsApp resmi ASIX STUDIO di nomor 0851-1314-8357 pada jam layanan Senin–Minggu pukul 08.00–21.00 WIB."
  }
];

function buildAnimatedHeadlineHtml(titleText, animType) {
  const safeText = titleText || "Bangun Skill AI & Web App Modern Bersama ASIX STUDIO";
  if (animType === "wave-loop") {
    const words = safeText.split(/\s+/).filter(Boolean);
    const total = words.length;
    return words
      .map((word, idx) => {
        const isAccent = idx >= Math.max(0, total - 2);
        return `<span class="hero-word ${isAccent ? "hero-word-accent" : ""}" style="--wi:${idx}">${escapeHtml(word)}</span>`;
      })
      .join(" ");
  }
  return escapeHtml(safeText);
}

function buildAsixTaglinePillHtml() {
  const words = ["Asix", "Selalu", "Itu", "Keren"];
  const inner = words
    .map((w, i) => `<span class="tl-word" style="--ti:${i}">${w}</span>`)
    .join(" ");
  return `<span class="asix-tagline-badge" aria-label="Asix Selalu Itu Keren">✦ ${inner}</span>`;
}

function renderHeroSection(settings, counts) {
  const style = settings.hero_style || "split";
  const anim = settings.hero_animation || "wave-loop";
  const titleHtml = buildAnimatedHeadlineHtml(settings.hero_title, anim);
  const subtitle = escapeHtml(settings.hero_subtitle);

  if (style === "spotlight") {
    return `
      <section class="hero-section">
        <div class="container">
          <div class="hero-spotlight">
            <div class="hero-eyebrow-row"><span class="eyebrow-pill"><span class="pulse-dot"></span> ASIX STUDIO Official</span>${buildAsixTaglinePillHtml()}</div>
            <h1 class="hero-title anim-${escapeHtml(anim)}">${titleHtml}</h1>
            <p class="hero-subtitle">${subtitle}</p>
            <div class="hero-cta-row">
              <a href="#/academy" class="btn btn-primary">Yuk Mulai Belajar →</a>
              <a href="#/store" class="btn btn-secondary">Beli Produk Digital</a>
            </div>
            <div class="spotlight-cards">
              <a href="#/academy" class="spotlight-mini">
                <span class="badge badge-member">🎓 Asix Academy</span>
                <strong>Belajar Terstruktur &amp; Praktis</strong>
                <p>Materi video, file praktik, dan pelacakan progres belajar real-time.</p>
              </a>
              <a href="#/store" class="spotlight-mini">
                <span class="badge badge-public">🛒 Asix Store</span>
                <strong>Produk Digital Siap Pakai</strong>
                <p>Skill AI, template web app hybrid, dan aset kreator siap deploy.</p>
              </a>
              <a href="#/tools" class="spotlight-mini">
                <span class="badge badge-member">🛠️ Library &amp; Tools</span>
                <strong>Referensi &amp; Utilitas Resmi</strong>
                <p>Akses panduan publik hingga tools eksklusif khusus Member Asix.</p>
              </a>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  if (style === "bento") {
    return `
      <section class="hero-section">
        <div class="container">
          <div class="hero-bento">
            <div class="bento-main">
              <div class="hero-eyebrow-row"><span class="eyebrow-pill"><span class="pulse-dot"></span> ASIX STUDIO Official</span>${buildAsixTaglinePillHtml()}</div>
              <h1 class="hero-title anim-${escapeHtml(anim)}">${titleHtml}</h1>
              <p class="hero-subtitle">${subtitle}</p>
              <div class="hero-cta-row">
                <a href="#/academy" class="btn btn-primary">Yuk Mulai Belajar →</a>
                <a href="#/store" class="btn btn-secondary">Beli Produk Digital</a>
              </div>
            </div>
            <div class="bento-side">
              <a href="#/academy" class="bento-tile">
                <span class="bento-num">${counts.moduls || "11+"}</span>
                <div>
                  <strong>Modul Asix Academy</strong>
                  <small>Preview publik &amp; progres otomatis</small>
                </div>
              </a>
              <a href="#/store" class="bento-tile">
                <span class="bento-num">${counts.products || "10+"}</span>
                <div>
                  <strong>Produk Digital</strong>
                  <small>Skill AI &amp; template siap jual</small>
                </div>
              </a>
              <a href="#/tools" class="bento-tile wide">
                <strong>Asix Serba-Serbi</strong>
                <small>Berbagai Tools &amp; Game Siap Pakai</small>
              </a>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  // Default: PRESET 1 — SPLIT SHOWCASE
  return `
    <section class="hero-section">
      <div class="container">
        <div class="hero-split">
          <div>
            <div class="hero-eyebrow-row"><span class="eyebrow-pill"><span class="pulse-dot"></span> ASIX STUDIO Official</span>${buildAsixTaglinePillHtml()}</div>
            <h1 class="hero-title anim-${escapeHtml(anim)}">${titleHtml}</h1>
            <p class="hero-subtitle">${subtitle}</p>
            <div class="hero-cta-row">
              <a href="#/academy" class="btn btn-primary">Yuk Mulai Belajar →</a>
              <a href="#/store" class="btn btn-secondary">Beli Produk Digital</a>
            </div>
            <div class="hero-metrics">
              <div class="hero-metric">
                <strong>Belajar dari Nol</strong>
                <span>Panduan langkah demi langkah</span>
              </div>
              <div class="hero-metric">
                <strong>Akses Selamanya</strong>
                <span>Sekali daftar tanpa langganan</span>
              </div>
              <div class="hero-metric">
                <strong>Update Materi Rutin</strong>
                <span>Kurikulum selalu diperbarui</span>
              </div>
            </div>
          </div>

          <div class="showcase-stage" id="heroShowcaseStage">
            <div id="heroShowcaseContent" class="showcase-slides"></div>
            <div class="showcase-dots" id="heroShowcaseDots">
              <button type="button" class="showcase-dot active" data-slide="0" aria-label="Slide 1"></button>
              <button type="button" class="showcase-dot" data-slide="1" aria-label="Slide 2"></button>
              <button type="button" class="showcase-dot" data-slide="2" aria-label="Slide 3"></button>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

function mountSplitShowcaseCarousel() {
  const container = document.getElementById("heroShowcaseContent");
  if (!container) return;

  const slides = [
    {
      tag: "🎓 Asix Academy (LMS)",
      title: "Kurikulum AI & Web App Terstruktur",
      desc: "Akses materi video, modul praktik, mode preview publik, serta checklist progres belajar otomatis di setiap perangkat.",
      ctaText: "Jelajahi Modul →",
      ctaHref: "#/academy"
    },
    {
      tag: "🛒 Asix Store Terintegrasi",
      title: "Skill AI & Template Web App Siap Pakai",
      desc: "Checkout cepat via QRIS/Transfer dalam satu website lengkap dengan kode lacak pesanan dan invoice digital.",
      ctaText: "Buka Asix Store →",
      ctaHref: "#/store"
    },
    {
      tag: "🛠️ Library, Today & Tools",
      title: "Pusat Referensi & Update Resmi ASIX",
      desc: "Baca artikel publik gratis hingga koleksi tools dan skill eksklusif khusus Member Asix yang selalu diperbarui.",
      ctaText: "Lihat Asix Tools →",
      ctaHref: "#/tools"
    }
  ];

  let activeIdx = 0;

  const renderSlide = (idx) => {
    const s = slides[idx];
    container.innerHTML = `
      <div>
        <span class="showcase-tag">${escapeHtml(s.tag)}</span>
        <h3 class="showcase-card-title">${escapeHtml(s.title)}</h3>
        <p class="showcase-card-desc">${escapeHtml(s.desc)}</p>
      </div>
      <div>
        <a href="${s.ctaHref}" class="btn btn-secondary btn-sm">${escapeHtml(s.ctaText)}</a>
      </div>
    `;
    document.querySelectorAll("#heroShowcaseDots .showcase-dot").forEach((dot, i) => {
      dot.classList.toggle("active", i === idx);
    });
  };

  renderSlide(0);

  document.querySelectorAll("#heroShowcaseDots .showcase-dot").forEach((dot) => {
    dot.addEventListener("click", () => {
      activeIdx = Number(dot.dataset.slide) || 0;
      renderSlide(activeIdx);
    });
  });

  if (showcaseTimer) clearInterval(showcaseTimer);
  showcaseTimer = setInterval(() => {
    if (!document.getElementById("heroShowcaseContent")) {
      clearInterval(showcaseTimer);
      return;
    }
    activeIdx = (activeIdx + 1) % slides.length;
    renderSlide(activeIdx);
  }, 5200);
}

function resolveActivePromoVideos(settings) {
  const pv = settings?.promo_video || {};
  const rawList = Array.isArray(pv.videos) ? pv.videos : [];
  const active = [];

  for (let i = 0; i < rawList.length; i++) {
    const slot = rawList[i];
    if (!slot || slot.active === false) continue;
    const vid = extractYouTubeId(slot.url || "");
    if (!vid) continue;
    active.push({
      slotIndex: i + 1,
      url: slot.url || "",
      videoId: vid,
      label: String(slot.label || "").trim() || `Video ${active.length + 1}`,
      title: String(slot.title || "").trim() || pv.title || "Kenalan dengan Ekosistem ASIX STUDIO"
    });
  }

  // Backward-compatible fallback ke field lama promo_video.youtube_url
  if (active.length === 0) {
    const legacyId = extractYouTubeId(pv.youtube_url || "");
    if (legacyId) {
      active.push({
        slotIndex: 1,
        url: pv.youtube_url || "",
        videoId: legacyId,
        label: "Video Utama",
        title: pv.title || "Kenalan dengan Ekosistem ASIX STUDIO"
      });
    }
  }

  return active.slice(0, 3);
}

function renderPromoVideoSection(settings) {
  const pv = settings.promo_video || {};
  if (pv.enabled === false) return "";

  const activeVideos = resolveActivePromoVideos(settings);
  const firstVideo = activeVideos[0] || null;
  const muteDefault = pv.mute_default !== false;
  const targetRoute = pv.cta_target ? `#/${pv.cta_target.replace(/^#?\/?/, "")}` : "#/academy";
  const badgeText = String(pv.badge_text ?? "").trim();
  const ctaText = pv.cta_text || "Yuk Mulai Belajar";
  const title = firstVideo?.title || pv.title || "Kenalan dengan Ekosistem ASIX STUDIO";
  const desc = pv.description || "Tonton cuplikan singkat bagaimana Asix Academy, Asix Store, dan koleksi Skill AI kami membantu kamu berkarya lebih cepat.";

  const tabsHtml = activeVideos.length > 1
    ? `
      <div class="promo-video-tabs ${activeVideos.length === 2 ? "tabs-count-2" : ""}" id="promoVideoTabs" role="tablist" aria-label="Pilih Video Hero">
        ${activeVideos
          .map((v, idx) => `
            <button type="button" class="promo-video-tab ${idx === 0 ? "active" : ""}" data-promo-idx="${idx}" role="tab" aria-selected="${idx === 0 ? "true" : "false"}">
              <span class="promo-tab-thumb">
                <img src="https://img.youtube.com/vi/${encodeURIComponent(v.videoId)}/hqdefault.jpg" alt="${escapeHtml(v.label)}" loading="lazy" />
                <span class="promo-tab-badge" aria-hidden="true">${idx === 0 ? "▶" : String(idx + 1)}</span>
              </span>
              <span class="promo-tab-meta">
                <strong>${escapeHtml(v.label)}</strong>
                <small>${escapeHtml(v.title)}</small>
              </span>
            </button>
          `)
          .join("")}
      </div>
    `
    : "";

  return `
    <section class="promo-video-section">
      <div class="container">
        <div class="promo-video-shell">
          <div class="promo-video-col">
            <div class="video-frame-16x9">
              ${
                firstVideo
                  ? `
                    <div id="ytPromoPlayer" data-ytid="${escapeHtml(firstVideo.videoId)}"></div>
                    <button id="btnTogglePromoSound" class="sound-toggle-btn" type="button" aria-label="${muteDefault ? "Nyalakan Suara" : "Matikan Suara"}" title="${muteDefault ? "Nyalakan Suara" : "Matikan Suara"}">
                      ${muteDefault ? "🔇" : "🔊"}
                    </button>
                  `
                  : `
                    <div class="video-placeholder-stage">
                      <div class="play-emblem" aria-hidden="true">▶</div>
                      <strong>Video Promosi ASIX STUDIO (16:9)</strong>
                      <p>
                        Slot 3 video YouTube Auto-Next sudah siap.
                        ${isSuperAdmin() ? 'Klik <strong>Pengaturan Admin</strong> untuk menempelkan 1 sampai 3 link YouTube.' : 'Segera hadir cuplikan video terbaru dari ASIX STUDIO.'}
                      </p>
                    </div>
                  `
              }
            </div>
            ${tabsHtml}
          </div>

          <div class="promo-copy">
            ${badgeText ? `<span class="eyebrow-pill">${escapeHtml(badgeText)}</span>` : ""}
            <h2 id="promoVideoTitle">${escapeHtml(title)}</h2>
            <p>${escapeHtml(desc)}</p>
            <div style="display:flex;flex-wrap:wrap;gap:10px;">
              <a href="${escapeHtml(targetRoute)}" class="btn btn-primary btn-sm">${escapeHtml(ctaText)} →</a>
              ${isSuperAdmin() ? `<a href="#/admin" class="btn btn-ghost btn-sm">⚙️ Atur Video</a>` : ""}
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

function loadYouTubeIframeAPI() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiLoadingPromise) return ytApiLoadingPromise;

  ytApiLoadingPromise = new Promise((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevCallback === "function") prevCallback();
      resolve(window.YT);
    };
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(tag);
  });

  return ytApiLoadingPromise;
}

async function mountYouTubePromoPlayer(settings) {
  const host = document.getElementById("ytPromoPlayer");
  const toggleBtn = document.getElementById("btnTogglePromoSound");
  if (!host || !toggleBtn) return;

  const pv = settings?.promo_video || {};
  const activeVideos = resolveActivePromoVideos(settings);
  if (activeVideos.length === 0) return;

  const autoRotate = pv.auto_rotate !== false;
  let isMuted = pv.mute_default !== false;
  let currentIdx = 0;
  let manualPauseAuto = false;

  if (ytPlayerInstance && typeof ytPlayerInstance.destroy === "function") {
    try { ytPlayerInstance.destroy(); } catch {}
    ytPlayerInstance = null;
  }

  const updateActiveUi = (idx) => {
    const item = activeVideos[idx];
    if (!item) return;
    const titleEl = document.getElementById("promoVideoTitle");
    if (titleEl) titleEl.textContent = item.title;

    document.querySelectorAll("#promoVideoTabs .promo-video-tab").forEach((btn, i) => {
      const isAct = i === idx;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", String(isAct));
      const badge = btn.querySelector(".promo-tab-badge");
      if (badge) badge.textContent = isAct ? "▶" : String(i + 1);
    });
  };

  const syncSoundBtn = () => {
    toggleBtn.textContent = isMuted ? "🔇" : "🔊";
    toggleBtn.title = isMuted ? "Nyalakan Suara" : "Matikan Suara";
    toggleBtn.setAttribute("aria-label", isMuted ? "Nyalakan Suara" : "Matikan Suara");
  };

  const playSlotIndex = (idx, isManual = false) => {
    if (idx < 0 || idx >= activeVideos.length) return;
    currentIdx = idx;
    if (isManual) manualPauseAuto = true;
    updateActiveUi(idx);

    if (ytPlayerInstance && typeof ytPlayerInstance.loadVideoById === "function") {
      ytPlayerInstance.loadVideoById(activeVideos[idx].videoId);
      if (isMuted && typeof ytPlayerInstance.mute === "function") {
        ytPlayerInstance.mute();
      } else if (!isMuted && typeof ytPlayerInstance.unMute === "function") {
        ytPlayerInstance.unMute();
      }
    }
  };

  document.querySelectorAll("#promoVideoTabs .promo-video-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetIdx = Number(btn.dataset.promoIdx) || 0;
      playSlotIndex(targetIdx, true);
    });
  });

  const YT = await loadYouTubeIframeAPI();
  if (!document.getElementById("ytPromoPlayer")) return;

  const firstId = activeVideos[0].videoId;

  ytPlayerInstance = new YT.Player("ytPromoPlayer", {
    videoId: firstId,
    playerVars: {
      autoplay: 1,
      mute: isMuted ? 1 : 0,
      controls: 1,
      rel: 0,
      modestbranding: 1,
      playsinline: 1
    },
    events: {
      onReady: (event) => {
        if (isMuted) {
          event.target.mute();
        } else {
          event.target.unMute();
        }
        syncSoundBtn();
        event.target.playVideo();
      },
      onStateChange: (event) => {
        if (event.data === YT.PlayerState.ENDED) {
          if (activeVideos.length === 1) {
            event.target.playVideo();
            return;
          }
          if (autoRotate && !manualPauseAuto) {
            const nextIdx = (currentIdx + 1) % activeVideos.length;
            playSlotIndex(nextIdx, false);
          }
        }
      }
    }
  });

  toggleBtn.addEventListener("click", () => {
    if (!ytPlayerInstance || typeof ytPlayerInstance.unMute !== "function") return;
    if (isMuted) {
      ytPlayerInstance.unMute();
      ytPlayerInstance.setVolume(100);
      ytPlayerInstance.playVideo();
      isMuted = false;
    } else {
      ytPlayerInstance.mute();
      isMuted = true;
    }
    syncSoundBtn();
  });
}

function renderCoverHtml(coverUrl, fallbackIcon, fallbackLabel) {
  const src = normalizeImageUrl(coverUrl);
  if (src) {
    return `<img src="${escapeHtml(src)}" alt="${escapeHtml(fallbackLabel)}" loading="lazy" />`;
  }
  return `
    <div class="cover-placeholder">
      <span class="cover-icon" aria-hidden="true">${fallbackIcon}</span>
      <span>${escapeHtml(fallbackLabel)}</span>
    </div>
  `;
}

function renderModulsBlock(moduls) {
  const list = (moduls.length > 0 ? moduls : SAMPLE_MODULS).slice(0, 6);
  const usingSample = moduls.length === 0;
  const member = getAuthState().member;
  const ownedSet = new Set(Array.isArray(member?.modul_ids) ? member.modul_ids : []);
  const adminMode = isSuperAdmin();

  return `
    <section class="home-section">
      <div class="container">
        <div class="section-head">
          <div>
            <span class="eyebrow-pill">🎓 Asix Academy</span>
            <h2>Modul Belajar</h2>
            <p>${usingSample ? "Pratinjau katalog kelas — tambahkan modul di Panel Super Admin agar langsung tampil di sini." : "Pelajari langkah demi langkah dengan progres belajar tersimpan otomatis."}</p>
          </div>
          <a href="#/academy" class="btn btn-secondary btn-sm">Lihat Semua Modul →</a>
        </div>

        <div class="cards-grid-3">
          ${list
            .map((m) => {
              const owned = !usingSample && (adminMode || ownedSet.has(m.id));
              const targetUrl = usingSample ? "#/academy" : `#/academy/${encodeURIComponent(m.id)}`;
              const previewCount = Number(m.preview_count) || 0;
              return `
                <article class="media-card">
                  <div class="media-cover">
                    ${renderCoverHtml(m.cover_url, "🎓", m.nama_modul)}
                    <div class="cover-badges">
                      ${
                        usingSample
                          ? `<span class="badge badge-locked">✦ Pratinjau</span>`
                          : owned
                            ? `<span class="badge badge-public">✓ Dimiliki</span>`
                            : `<span class="badge badge-locked">🔒 Terkunci</span>`
                      }
                      ${!usingSample && !owned && previewCount > 0 ? `<span class="badge badge-member">👁️ ${previewCount} Preview</span>` : ""}
                    </div>
                  </div>
                  <div class="media-body">
                    <h3>${escapeHtml(m.nama_modul)}</h3>
                    <p>${escapeHtml(m.deskripsi || "Modul terstruktur ASIX STUDIO.")}</p>
                    <div class="price-row">
                      ${
                        Number(m.harga_normal) > 0 && Number(m.harga_promo) > 0 && Number(m.harga_promo) < Number(m.harga_normal)
                          ? `<span class="price-strike">${formatRupiah(m.harga_normal)}</span>
                             <span class="price-now">${formatRupiah(m.harga_promo)}</span>`
                          : `<span class="price-now">${Number(m.harga_promo || m.harga_normal) > 0 ? formatRupiah(m.harga_promo || m.harga_normal) : "Gratis"}</span>`
                      }
                    </div>
                    <a href="${targetUrl}" class="btn btn-primary btn-sm">
                      ${owned ? "Lanjut Belajar →" : "Preview &amp; Beli Modul"}
                    </a>
                  </div>
                </article>
              `;
            })
            .join("")}
        </div>
      </div>
    </section>
  `;
}

function buildCardsMarqueeHtml(cardsHtmlList = [], { reverse = false } = {}) {
  if (cardsHtmlList.length < 2) {
    return `<div class="cards-grid-3">${cardsHtmlList.join("")}</div>`;
  }
  // Pastikan tiap separuh lintasan minimal 5 kartu agar seamless loop di layar lebar 1380px
  const repeats = Math.max(1, Math.ceil(5 / cardsHtmlList.length));
  const halfItems = [];
  for (let i = 0; i < repeats; i++) {
    halfItems.push(...cardsHtmlList);
  }
  const durationSec = Math.max(22, Math.round((halfItems.length * 282) / 50));
  const groupHtml = halfItems.join("");
  const dirClass = reverse ? " cards-marquee-reverse" : "";

  return `
    <div class="cards-marquee-wrap">
      <div class="cards-marquee-track${dirClass}" style="--cards-marquee-duration:${durationSec}s;">
        <div class="cards-marquee-group">${groupHtml}</div>
        <div class="cards-marquee-group" aria-hidden="true">${groupHtml}</div>
      </div>
    </div>
  `;
}

function mapAcademyModulToHomeStoreItem(m) {
  const paymentMode = m.payment_mode === "pos" ? "pos" : "lynk";
  const hasExternal = paymentMode === "lynk" && Boolean(String(m.checkout_url || "").trim());
  return {
    id: m.id,
    nama: m.nama_modul || m.id,
    kategori: "Modul Asix Academy",
    deskripsi: m.deskripsi || m.preview_text || "Modul belajar terstruktur ASIX STUDIO.",
    cover_url: m.cover_url || "",
    harga_normal: Number(m.harga_normal) || 0,
    harga_promo: Number(m.harga_promo) || 0,
    checkout_mode: hasExternal ? "external" : "internal",
    external_url: hasExternal ? m.checkout_url : "",
    akses_url: `#/academy/${encodeURIComponent(m.id)}`,
    isAcademyModul: true
  };
}

function renderStoreBlock(products) {
  const list = (products.length > 0 ? products : SAMPLE_PRODUCTS).slice(0, 12);
  const usingSample = products.length === 0;

  const cards = list.map((p) => {
    const isExt = !usingSample && p.checkout_mode === "external" && Boolean(p.external_url);
    const detailHref = usingSample ? "#/store" : `#/store/${encodeURIComponent(p.id)}`;
    return `
      <article class="media-card">
        <div class="media-cover">
          ${renderCoverHtml(p.cover_url, p.isAcademyModul ? "🎓" : "⚡", p.nama)}
        </div>
        <div class="media-body">
          <h3>${escapeHtml(p.nama)}</h3>
          <p>${escapeHtml((p.deskripsi || "Produk digital resmi ASIX STUDIO.").slice(0, 120))}${(p.deskripsi || "").length > 120 ? "…" : ""}</p>
          <div class="price-row">
            ${
              Number(p.harga_normal) > 0 && Number(p.harga_promo) > 0 && Number(p.harga_promo) < Number(p.harga_normal)
                ? `<span class="price-strike">${formatRupiah(p.harga_normal)}</span>
                   <span class="price-now">${formatRupiah(p.harga_promo)}</span>`
                : `<span class="price-now">${Number(p.harga_promo || p.harga_normal) > 0 ? formatRupiah(p.harga_promo || p.harga_normal) : "Gratis"}</span>`
            }
          </div>
          <div class="content-card-actions">
            <a href="${detailHref}" class="btn btn-secondary btn-sm">Detail</a>
            ${
              usingSample
                ? `<a href="#/store" class="btn btn-primary btn-sm">Buka Store →</a>`
                : isExt
                  ? `<a href="${escapeHtml(p.external_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Beli ↗</a>`
                  : `<button type="button" class="btn btn-primary btn-sm" data-home-add-cart="${escapeHtml(p.id)}">+ Keranjang</button>`
            }
          </div>
        </div>
      </article>
    `;
  });

  return `
    <section class="home-section home-section-marquee">
      <div class="container">
        <div class="section-head">
          <div>
            <span class="eyebrow-pill">🛒 Asix Store</span>
            <h2>Produk Digital Terpopuler</h2>
            <p>${usingSample ? "Pratinjau etalase — tambahkan produk digital di Panel Super Admin agar langsung tampil di sini." : "Skill AI, template web app, dan aset siap pakai tanpa pindah website."}</p>
          </div>
          <a href="#/store" class="btn btn-secondary btn-sm">Buka Asix Store →</a>
        </div>

        ${buildCardsMarqueeHtml(cards, { reverse: false })}
      </div>
    </section>
  `;
}

function renderContentStrip({ badge, title, subtitle, route, items, icon, marquee = false, reverse = false }) {
  const limit = marquee ? 12 : 3;
  const hideOverlayBadges = route === "library" || route === "tools";
  const cards = items.slice(0, limit).map((item) => {
    const isMemberOnly = item.akses === "member_only";
    const badgesHtml = hideOverlayBadges
      ? ""
      : `
          <div class="cover-badges">
            <span class="badge">${escapeHtml(item.kategori || "Info")}</span>
            <span class="badge ${isMemberOnly ? "badge-member" : "badge-public"}">
              ${isMemberOnly ? "🔒 Khusus Member" : "🌐 Publik"}
            </span>
          </div>
        `;
    return `
      <article class="media-card">
        <div class="media-cover">
          ${renderCoverHtml(item.cover_url, icon, item.judul)}
          ${badgesHtml}
        </div>
        <div class="media-body">
          <h3>${escapeHtml(item.judul)}</h3>
          <p>${escapeHtml(item.ringkasan || "")}</p>
          <a href="#/${route}/${encodeURIComponent(item.id)}" class="btn btn-ghost btn-sm">Baca Selengkapnya →</a>
        </div>
      </article>
    `;
  });

  return `
    <section class="home-section${marquee ? " home-section-marquee" : ""}">
      <div class="container">
        <div class="section-head">
          <div>
            <span class="eyebrow-pill">${badge}</span>
            <h2>${escapeHtml(title)}</h2>
            <p>${escapeHtml(subtitle)}</p>
          </div>
          <a href="#/${route}" class="btn btn-secondary btn-sm">Lihat Semua →</a>
        </div>
        ${marquee ? buildCardsMarqueeHtml(cards, { reverse }) : `<div class="cards-grid-3">${cards.join("")}</div>`}
      </div>
    </section>
  `;
}

function renderTestimonialsBlock(testimonials) {
  const list = testimonials.length > 0 ? testimonials : SAMPLE_TESTIMONIALS;
  const useMarquee = list.length >= 3;

  const cardsHtml = list
    .map((t) => `
      <article class="testi-card">
        <p class="testi-quote">“${escapeHtml(t.isi)}”</p>
        <div class="testi-author">
          <strong>${escapeHtml(t.nama)}</strong>
          <small>${escapeHtml(t.asal || "Member Asix")}</small>
        </div>
      </article>
    `)
    .join("");

  return `
    <section class="home-section">
      <div class="container">
        <div class="section-head">
          <div>
            <span class="eyebrow-pill">💬 Kata Mereka</span>
            <h2>Testimoni Member Asix</h2>
            <p>Pengalaman nyata dari rekan-rekan yang bertumbuh bersama ASIX STUDIO.</p>
          </div>
          ${
            isActiveMember()
              ? `<button id="btnHomeWriteTesti" class="btn btn-primary btn-sm" type="button">✍️ Tulis Testimoni</button>`
              : ""
          }
        </div>

        ${
          useMarquee
            ? `<div class="testi-marquee-wrap"><div class="testi-marquee-track">${cardsHtml}${cardsHtml}</div></div>`
            : `<div class="testi-grid">${cardsHtml}</div>`
        }
      </div>
    </section>
  `;
}

function renderFaqBlock(faqs) {
  const list = (faqs.length > 0 ? faqs : SAMPLE_FAQS).slice(0, 5);

  return `
    <section class="home-section">
      <div class="container">
        <div class="section-head">
          <div>
            <span class="eyebrow-pill">❓ Pertanyaan Umum</span>
            <h2>FAQ ASIX STUDIO</h2>
            <p>Jawaban cepat untuk hal-hal yang paling sering ditanyakan.</p>
          </div>
          <a href="#/faq" class="btn btn-secondary btn-sm">Lihat Semua FAQ →</a>
        </div>

        <div class="faq-list" id="homeFaqList">
          ${list
            .map((f, idx) => `
              <div class="faq-item ${idx === 0 ? "open" : ""}">
                <button type="button" class="faq-trigger" aria-expanded="${idx === 0 ? "true" : "false"}">
                  <span>${escapeHtml(f.pertanyaan)}</span>
                  <span class="faq-chevron" aria-hidden="true">▾</span>
                </button>
                <div class="faq-answer">
                  <div class="faq-answer-inner">${formatRichTextHtml(f.jawaban)}</div>
                </div>
              </div>
            `)
            .join("")}
        </div>
      </div>
    </section>
  `;
}

function renderPublicTrafficStrip(settings, trafficSummary, counts) {
  if (!settings.show_traffic_home) return "";
  const totalVisits = (Number(trafficSummary?.total_visits) || 0) + (Number(settings.traffic_offset) || 0);
  return `
    <section class="home-section" style="padding-top:10px;padding-bottom:12px;">
      <div class="container">
        <div class="home-traffic-strip">
          <div class="home-traffic-item">
            <strong>${totalVisits.toLocaleString("id-ID")}+</strong>
            <span>Total Kunjungan</span>
          </div>
          <div class="home-traffic-item">
            <strong>${counts.moduls || 0}</strong>
            <span>Modul Asix Academy</span>
          </div>
          <div class="home-traffic-item">
            <strong>${counts.products || 0}</strong>
            <span>Produk Digital Store</span>
          </div>
          <div class="home-traffic-item">
            <strong>${counts.contents || 0}+</strong>
            <span>Library, Today &amp; Tools</span>
          </div>
        </div>
      </div>
    </section>
  `;
}

export function cleanupHomeView() {
  if (showcaseTimer) {
    clearInterval(showcaseTimer);
    showcaseTimer = null;
  }
  if (ytPlayerInstance && typeof ytPlayerInstance.destroy === "function") {
    try { ytPlayerInstance.destroy(); } catch {}
    ytPlayerInstance = null;
  }
}

export async function renderHomePage(mountEl) {
  cleanupHomeView();
  const settings = getSiteSettings();

  // Muat data publik secara paralel (bebas error permission & composite index)
  const [modulsRaw, productsRaw, contentsRaw, testiRaw, faqsRaw, trafficSummary] = await Promise.all([
    fetchPublicCollection("moduls"),
    fetchPublicCollection("products"),
    fetchContentsForUser(isActiveMember()),
    fetchPublicCollection("testimonials", "status", "terbit"),
    fetchPublicCollection("faqs"),
    settings.show_traffic_home ? fetchTrafficSummary() : Promise.resolve(null)
  ]);

  const moduls = modulsRaw
    .filter((m) => m.status !== "nonaktif")
    .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999));

  const baseProducts = productsRaw
    .filter((p) => p.status !== "nonaktif")
    .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999));

  const academyStoreItems = moduls
    .filter((m) => m.show_in_store === true)
    .map(mapAcademyModulToHomeStoreItem);

  const products = [...baseProducts, ...academyStoreItems];

  const libraryItems = contentsRaw.filter((c) => c.panel === "library" && c.status === "terbit");
  const todayItems = contentsRaw.filter((c) => c.panel === "today" && c.status === "terbit");

  const faqs = faqsRaw
    .filter((f) => f.status !== "nonaktif" && !f.modul_id)
    .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999));

  mountEl.innerHTML = `
    ${renderHeroSection(settings, { moduls: moduls.length, products: products.length })}
    ${renderPublicTrafficStrip(settings, trafficSummary, { moduls: moduls.length, products: products.length, contents: contentsRaw.length })}
    ${renderPromoVideoSection(settings)}
    ${renderModulsBlock(moduls)}
    ${renderStoreBlock(products)}
    ${renderContentStrip({
      badge: "📚 Asix Library",
      title: "Hasil Karya",
      subtitle: "Referensi karya member, jadikan inspirasi untuk memulai berkarya.",
      route: "library",
      items: libraryItems.length > 0 ? libraryItems : SAMPLE_LIBRARY,
      icon: "📚",
      marquee: true,
      reverse: true
    })}
    ${renderContentStrip({
      badge: "📰 Asix Today",
      title: "Update dan Info Terbaru",
      subtitle: "Kabar terbaru seputar rilis fitur, modul, dan promo ASIX STUDIO.",
      route: "today",
      items: todayItems.length > 0 ? todayItems : SAMPLE_TODAY,
      icon: "📰"
    })}
    ${renderTestimonialsBlock(testiRaw)}
    ${renderFaqBlock(faqs)}
  `;

  mountSplitShowcaseCarousel();
  mountYouTubePromoPlayer(settings);

  // FAQ Accordion interaksi
  document.querySelectorAll("#homeFaqList .faq-trigger").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = btn.closest(".faq-item");
      const isOpen = item.classList.toggle("open");
      btn.setAttribute("aria-expanded", String(isOpen));
    });
  });

  // Tombol tulis testimoni aktif penuh
  document.getElementById("btnHomeWriteTesti")?.addEventListener("click", () => {
    openTestimonialModal();
  });

  // Tombol cepat + Keranjang pada kartu produk Home
  document.querySelectorAll("[data-home-add-cart]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prod = products.find((p) => p.id === btn.dataset.homeAddCart);
      if (prod) {
        addToCart(prod, 1);
        trackEvent({ type: "buy_click", targetId: prod.id, targetLabel: prod.nama, member: getAuthState().member });
      }
    });
  });
}
