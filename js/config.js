// =============================================================================
// ASIX STUDIO OFFICIAL — Konfigurasi Terpusat (Tahap 1)
// =============================================================================

export const APP_CONFIG = {
  brandName: "ASIX STUDIO",
  appTitle: "ASIX STUDIO Official",
  domain: "https://asix-studio.pages.dev",
  whatsappDisplay: "0851-1314-8357",
  whatsappNumber: "6285113148357",
  version: "2.0.3-v6.3"
};

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDTBw7cJVNfpjkW-AolZkGx3w2WPoH5C40",
  authDomain: "asix-studio-official.firebaseapp.com",
  projectId: "asix-studio-official",
  storageBucket: "asix-studio-official.firebasestorage.app",
  messagingSenderId: "483409735912",
  appId: "1:483409735912:web:631e268f7f99765c7cd95d"
};

export const CLOUDINARY_CONFIG = {
  cloudName: "gfiadepi",
  uploadPreset: "asix_studio_unsigned",
  maxFileSizeKB: 200,
  maxWidthPx: 1280
};

export const THEME_PRESETS = {
  "asix-orange-dark": {
    label: "Asix Orange Dark",
    primary: "#f97316",
    accent: "#fb923c",
    bgBase: "#070b14",
    bgElevated: "#0d1424"
  },
  "ocean-glass": {
    label: "Ocean Glass",
    primary: "#0ea5e9",
    accent: "#38bdf8",
    bgBase: "#06131f",
    bgElevated: "#0b1d2e"
  },
  "emerald-studio": {
    label: "Emerald Studio",
    primary: "#10b981",
    accent: "#34d399",
    bgBase: "#051410",
    bgElevated: "#0b221b"
  },
  "royal-violet": {
    label: "Royal Violet",
    primary: "#8b5cf6",
    accent: "#c084fc",
    bgBase: "#0c0819",
    bgElevated: "#150f29"
  }
};

export const DEFAULT_SITE_SETTINGS = {
  brand_name: "ASIX STUDIO",
  logo_url: "",
  wa_number: "0851-1314-8357",
  jam_layanan: "Senin - Minggu, 08.00 - 21.00 WIB",
  theme_preset: "asix-orange-dark",
  primary_color: "#f97316",
  accent_color: "#fb923c",
  hero_style: "split",
  hero_animation: "wave-loop",
  hero_title: "Bangun Skill AI & Web App Modern Bersama ASIX STUDIO",
  hero_subtitle: "Ekosistem belajar terstruktur Asix Academy, toko produk digital Asix Store, dan koleksi tools siap pakai dalam satu pintu.",
  promo_video: {
    enabled: true,
    youtube_url: "",
    badge_text: "🎬 Cuplikan Singkat ASIX STUDIO",
    title: "Kenalan dengan Ekosistem ASIX STUDIO",
    description: "Tonton cuplikan singkat bagaimana Asix Academy, Asix Store, dan koleksi Skill AI kami membantu kamu membangun karya digital lebih cepat.",
    cta_text: "Yuk Mulai Belajar",
    cta_target: "academy",
    auto_rotate: true,
    mute_default: true,
    videos: []
  },
  running_text: [
    "Selamat datang di ASIX STUDIO Official — Ekosistem Belajar AI & Web App Modern",
    "Akses Modul Asix Academy, Produk Digital Asix Store, dan Tools Siap Pakai dalam 1 Website",
    "Butuh bantuan atau konsultasi kelas? Chat WhatsApp resmi 0851-1314-8357"
  ],
  qris_url: "",
  bank_info: "",
  show_traffic_home: false,
  traffic_offset: 0,
  join_mode: "external",
  join_url: "https://lynk.id/asix_studio",
  join_modul_id: ""
};
