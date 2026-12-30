// =============================================================================
// ASIX STUDIO OFFICIAL — Pure-JS QR Code Generator & Halaman Kartu QR (#/qr)
// 100% Client-Side (Zero CORS, Offline/PWA Safe) — Siap Scan, Story WA (9:16),
// dan Kartu Cetak (4:5) dalam Format PNG Tajam
// =============================================================================

import { APP_CONFIG } from "./config.js";
import { getSiteSettings, getContrastInk } from "./theme.js";
import { escapeHtml, normalizeImageUrl, buildWaLink, showToast } from "./utils.js";

// ISO/IEC 18004 QR Code Level M Specs (Versions 1..10)
const QR_M_SPECS = {
  1:  [21,  16, 10, [[1, 16]]],
  2:  [25,  28, 16, [[1, 28]]],
  3:  [29,  44, 26, [[1, 44]]],
  4:  [33,  64, 18, [[2, 32]]],
  5:  [37,  86, 24, [[2, 43]]],
  6:  [41, 108, 16, [[4, 27]]],
  7:  [45, 124, 18, [[4, 31]]],
  8:  [49, 154, 22, [[2, 38], [2, 39]]],
  9:  [53, 182, 22, [[3, 36], [2, 37]]],
  10: [57, 216, 26, [[4, 43], [1, 44]]]
};

const ALIGN_POS = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50]
};

const FORMAT_INFO_M = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0
];

const VERSION_INFO = {
  7:  0x07c94,
  8:  0x085bc,
  9:  0x09a99,
  10: 0x0a4d3
};

// GF(256) Tables
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Array(ecLen).fill(0);
  for (const b of data) {
    const factor = b ^ rem[0];
    rem.shift();
    rem.push(0);
    for (let j = 0; j < ecLen; j++) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

/**
 * Menghasilkan matriks QR Code 2D (0 = putih, 1 = hitam) sesuai standar ISO/IEC 18004.
 */
export function generateQrMatrix(text) {
  const dataBytes = Array.from(new TextEncoder().encode(String(text || "")));

  let version = null;
  for (let v = 1; v <= 10; v++) {
    const [, totalDataCw] = QR_M_SPECS[v];
    const ccBits = v <= 9 ? 8 : 16;
    if (4 + ccBits + dataBytes.length * 8 <= totalDataCw * 8) {
      version = v;
      break;
    }
  }
  if (!version) {
    throw new Error("URL terlalu panjang untuk QR Code.");
  }

  const [size, totalDataCw, ecLen, blocksSpec] = QR_M_SPECS[version];
  const ccBits = version <= 9 ? 8 : 16;

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4);
  pushBits(dataBytes.length, ccBits);
  for (const b of dataBytes) pushBits(b, 8);

  const maxBits = totalDataCw * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const cw = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    cw.push(v);
  }

  const padBytes = [0xec, 0x11];
  let pi = 0;
  while (cw.length < totalDataCw) {
    cw.push(padBytes[pi % 2]);
    pi += 1;
  }

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const [count, dcw] of blocksSpec) {
    for (let k = 0; k < count; k++) {
      const blk = cw.slice(offset, offset + dcw);
      offset += dcw;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecLen));
    }
  }

  const interleaved = [];
  const maxDcw = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDcw; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) interleaved.push(blk[i]);
    }
  }
  for (let i = 0; i < ecLen; i++) {
    for (const blk of ecBlocks) {
      interleaved.push(blk[i]);
    }
  }

  const mat = Array.from({ length: size }, () => new Array(size).fill(-1));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

  const setFunc = (r, c, dark) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      mat[r][c] = dark ? 1 : 0;
      isFunc[r][c] = true;
    }
  };

  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r >= 0 && r < size && c >= 0 && c < size) {
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const isDark =
            inOuter &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFunc(r, c, isDark);
        }
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  const apos = ALIGN_POS[version];
  for (const r0 of apos) {
    for (const c0 of apos) {
      if ((r0 === 6 && c0 === 6) || (r0 === 6 && c0 === size - 7) || (r0 === size - 7 && c0 === 6)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const isDark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(r0 + dr, c0 + dc, isDark);
        }
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  setFunc(size - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    setFunc(size - 1 - i, 8, false);
  }

  if (version >= 7) {
    const vinfo = VERSION_INFO[version];
    for (let i = 0; i < 18; i++) {
      const bit = (vinfo >> i) & 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, Boolean(bit));
      setFunc(c, r, Boolean(bit));
    }
  }

  const dataBits = [];
  for (const byte of interleaved) {
    for (let i = 7; i >= 0; i--) {
      dataBits.push((byte >> i) & 1);
    }
  }

  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = col + dc;
        if (!isFunc[row][c]) {
          mat[row][c] = bitIdx < dataBits.length ? dataBits[bitIdx++] : 0;
        }
      }
    }
    upward = !upward;
  }

  const maskCond = (mid, r, c) => {
    switch (mid) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
      default: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
    }
  };

  const drawFormat = (grid, mid) => {
    const f = FORMAT_INFO_M[mid];
    const coords1 = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    const coords2 = [
      [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8],
      [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]
    ];
    for (let i = 0; i < 15; i++) {
      const bit = (f >> (14 - i)) & 1;
      grid[coords1[i][0]][coords1[i][1]] = bit;
      grid[coords2[i][0]][coords2[i][1]] = bit;
    }
  };

  const calcPenalty = (grid) => {
    let score = 0;
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (grid[r][c] === grid[r][c - 1]) {
          run += 1;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else {
          run = 1;
        }
      }
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (grid[r][c] === grid[r - 1][c]) {
          run += 1;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else {
          run = 1;
        }
      }
    }
    let dark = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) dark += grid[r][c];
    }
    const ratio = Math.floor(Math.abs(Math.floor((dark * 100) / (size * size)) - 50) / 5);
    return score + ratio * 10;
  };

  let bestGrid = null;
  let bestScore = Infinity;

  for (let mid = 0; mid < 8; mid++) {
    const g = mat.map((row) => row.slice());
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && maskCond(mid, r, c)) {
          g[r][c] ^= 1;
        }
      }
    }
    drawFormat(g, mid);
    const sc = calcPenalty(g);
    if (sc < bestScore) {
      bestScore = sc;
      bestGrid = g;
    }
  }

  return bestGrid;
}

/**
 * Menggambar matriks QR ke elemen canvas (digunakan untuk Mini QR Footer & Preview).
 */
export function drawQrToCanvas(canvas, text, { fgColor = "#0f172a", bgColor = "#ffffff", quiet = 2 } = {}) {
  if (!canvas) return;
  const grid = generateQrMatrix(text);
  const sz = grid.length;
  const totalMods = sz + quiet * 2;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const cell = Math.min(w, h) / totalMods;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = fgColor;
  const offsetX = (w - cell * totalMods) / 2;
  const offsetY = (h - cell * totalMods) / 2;

  for (let r = 0; r < sz; r++) {
    for (let c = 0; c < sz; c++) {
      if (grid[r][c]) {
        const x = Math.floor(offsetX + (c + quiet) * cell);
        const y = Math.floor(offsetY + (r + quiet) * cell);
        const cw = Math.ceil(offsetX + (c + quiet + 1) * cell) - x;
        const ch = Math.ceil(offsetY + (r + quiet + 1) * cell) - y;
        ctx.fillRect(x, y, cw, ch);
      }
    }
  }
}

/**
 * Render mini QR Code di Footer saat website pertama kali dimuat.
 */
export function renderFooterMiniQr() {
  const canvas = document.getElementById("footerMiniQrCanvas");
  if (!canvas) return;
  try {
    drawQrToCanvas(canvas, APP_CONFIG.domain, { fgColor: "#0b1120", bgColor: "#ffffff", quiet: 2 });
  } catch (err) {
    console.warn("Mini QR footer error:", err);
  }
}

// =============================================================================
// CANVAS DESIGNER — EXPORT KARTU QR PNG (STORY WA 9:16 & POSTER CETAK 4:5)
// =============================================================================

function loadCorsImage(url) {
  return new Promise((resolve) => {
    if (!url) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function renderBrandedQrCardCanvas(targetCanvas, { url, displayUrl = "", label, subtitle, format = "story" }) {
  const settings = getSiteSettings();
  const normHex = (h, fallback) => {
    const s = String(h || "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
    if (/^#[0-9a-fA-F]{3}$/.test(s)) return "#" + s.slice(1).split("").map((c) => c + c).join("");
    return fallback;
  };
  const primary = normHex(settings.primary_color, "#f97316");
  const accent = normHex(settings.accent_color, "#fb923c");
  const onPrimary = getContrastInk(primary);
  const brandName = settings.brand_name || "ASIX STUDIO";
  const waDisplay = settings.wa_number || "0851-1314-8357";
  const logoImg = await loadCorsImage(normalizeImageUrl(settings.logo_url || ""));

  const isStory = format === "story";
  const W = 1080;
  const H = isStory ? 1920 : 1350;
  targetCanvas.width = W;
  targetCanvas.height = H;

  const ctx = targetCanvas.getContext("2d");

  // 1. Dark Atmospheric Background + Dynamic Theme Radial Glow
  ctx.fillStyle = "#070b14";
  ctx.fillRect(0, 0, W, H);

  const glow1 = ctx.createRadialGradient(W * 0.2, H * 0.12, 20, W * 0.2, H * 0.12, W * 0.72);
  glow1.addColorStop(0, primary + "55");
  glow1.addColorStop(1, "rgba(7, 11, 20, 0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(W * 0.85, H * 0.85, 20, W * 0.85, H * 0.85, W * 0.65);
  glow2.addColorStop(0, accent + "40");
  glow2.addColorStop(1, "rgba(7, 11, 20, 0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // 2. Outer Frosted Card Frame
  const padX = 76;
  const padY = isStory ? 140 : 68;
  const cardW = W - padX * 2;
  const cardH = H - padY * 2;

  drawRoundedRect(ctx, padX, padY, cardW, cardH, 48);
  ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = primary + "66";
  ctx.stroke();

  // Top Accent Bar
  drawRoundedRect(ctx, padX + 48, padY, cardW - 96, 10, 5);
  const topGrad = ctx.createLinearGradient(padX, 0, padX + cardW, 0);
  topGrad.addColorStop(0, primary);
  topGrad.addColorStop(1, accent);
  ctx.fillStyle = topGrad;
  ctx.fill();

  let curY = padY + (isStory ? 96 : 64);

  // 3. Brand Logo Circle / Rounded Square
  const logoSize = isStory ? 132 : 108;
  const logoX = (W - logoSize) / 2;
  ctx.save();
  drawRoundedRect(ctx, logoX, curY, logoSize, logoSize, 32);
  ctx.clip();
  if (logoImg) {
    ctx.drawImage(logoImg, logoX, curY, logoSize, logoSize);
  } else {
    ctx.fillStyle = topGrad;
    ctx.fillRect(logoX, curY, logoSize, logoSize);
    ctx.fillStyle = onPrimary;
    ctx.font = `800 ${Math.round(logoSize * 0.44)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("A6", W / 2, curY + logoSize / 2 + 4);
  }
  ctx.restore();

  curY += logoSize + (isStory ? 38 : 26);

  // 4. Brand Name & Animated Tagline Pill
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f8fafc";
  ctx.font = `800 ${isStory ? 54 : 46}px "Space Grotesk", "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(`${brandName.toUpperCase()} OFFICIAL`, W / 2, curY);

  curY += isStory ? 26 : 18;
  const pillW = 450;
  const pillH = 54;
  drawRoundedRect(ctx, (W - pillW) / 2, curY, pillW, pillH, 27);
  ctx.fillStyle = topGrad;
  ctx.fill();

  ctx.fillStyle = onPrimary;
  ctx.font = `800 24px "Plus Jakarta Sans", sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillText("✦ ASIX SELALU ITU KEREN ✦", W / 2, curY + pillH / 2 + 1);

  curY += pillH + (isStory ? 54 : 34);

  // 5. Subtitle / Purpose Label
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#e2e8f0";
  ctx.font = `700 ${isStory ? 34 : 30}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(label || "SCAN QR UNTUK MASUK WEBSITE", W / 2, curY, cardW - 80);

  curY += 38;
  ctx.fillStyle = "#94a3b8";
  ctx.font = `500 ${isStory ? 24 : 21}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(subtitle || "Asix Academy • Asix Store • Asix Library • Asix Tools", W / 2, curY, cardW - 80);

  curY += isStory ? 54 : 34;

  // 6. Crisp White QR Container (High Contrast Scannable)
  const qrBoxSize = isStory ? 620 : 500;
  const qrBoxX = (W - qrBoxSize) / 2;

  ctx.save();
  ctx.shadowColor = primary + "55";
  ctx.shadowBlur = 45;
  drawRoundedRect(ctx, qrBoxX, curY, qrBoxSize, qrBoxSize, 38);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  const grid = generateQrMatrix(url);
  const sz = grid.length;
  const quiet = 3;
  const totalMods = sz + quiet * 2;
  const innerPad = 24;
  const drawArea = qrBoxSize - innerPad * 2;
  const cell = drawArea / totalMods;
  const startX = qrBoxX + innerPad;
  const startY = curY + innerPad;

  ctx.fillStyle = "#0b1120";
  for (let r = 0; r < sz; r++) {
    for (let c = 0; c < sz; c++) {
      if (grid[r][c]) {
        const x = Math.floor(startX + (c + quiet) * cell);
        const y = Math.floor(startY + (r + quiet) * cell);
        const cw = Math.ceil(startX + (c + quiet + 1) * cell) - x;
        const ch = Math.ceil(startY + (r + quiet + 1) * cell) - y;
        ctx.fillRect(x, y, cw, ch);
      }
    }
  }

  curY += qrBoxSize + (isStory ? 58 : 40);

  // 7. Domain / Clean Link Pill (Payload QR tetap URL lengkap, label teks ringkas + maxWidth anti-overflow)
  const rawLabelText = (displayUrl || url || "").replace(/^https?:\/\//, "").split("?")[0];
  const cleanUrlText = rawLabelText.length > 44 ? `${rawLabelText.slice(0, 41)}...` : rawLabelText;
  const domW = Math.min(cardW - 88, 760);
  const domH = 66;
  drawRoundedRect(ctx, (W - domW) / 2, curY, domW, domH, 20);
  ctx.fillStyle = "rgba(2, 6, 23, 0.72)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = `700 ${cleanUrlText.length > 34 ? 22 : 26}px monospace`;
  ctx.textBaseline = "middle";
  ctx.fillText(cleanUrlText, W / 2, curY + domH / 2 + 1, domW - 44);

  curY += domH + (isStory ? 44 : 28);

  // 8. Footer Info (WA Admin + Scan Guide)
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#cbd5e1";
  ctx.font = `600 ${isStory ? 26 : 22}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(`WhatsApp Admin Resmi: ${waDisplay}`, W / 2, curY, cardW - 80);

  curY += 36;
  ctx.fillStyle = "#94a3b8";
  ctx.font = `500 ${isStory ? 22 : 19}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText("Arahkan kamera HP atau Google Lens ke QR Code di atas", W / 2, curY, cardW - 80);
}

// =============================================================================
// HALAMAN QR CODE RESMI (#/qr)
// =============================================================================

export async function renderQrPage(mountEl) {
  const settings = getSiteSettings();
  const baseDomain = APP_CONFIG.domain;
  const waDirect = buildWaLink(settings.wa_number, `Halo Admin ${settings.brand_name}, saya scan dari QR Code resmi.`);

  const targets = [
    {
      key: "home",
      chip: "🏠 Website Utama",
      url: baseDomain,
      label: "SCAN QR UNTUK MASUK WEBSITE",
      subtitle: "Asix Academy • Asix Store • Asix Library • Asix Tools"
    },
    {
      key: "academy",
      chip: "🎓 Asix Academy",
      url: `${baseDomain}/#/academy`,
      label: "BELAJAR AI & WEB APP DARI NOL",
      subtitle: "Katalog Kelas & Preview Gratis Asix Academy"
    },
    {
      key: "store",
      chip: "🛒 Asix Store",
      url: `${baseDomain}/#/store`,
      label: "PRODUK DIGITAL & TEMPLATE SIAP PAKAI",
      subtitle: "Skill AI • Template Web App Hybrid • Aset Kreator"
    },
    {
      key: "wa",
      chip: "💬 WhatsApp Admin",
      url: waDirect,
      displayUrl: waDirect.split("?")[0].replace(/^https?:\/\//, ""),
      label: "CHAT WHATSAPP ADMIN RESMI",
      subtitle: `${settings.brand_name} • ${settings.wa_number}`
    }
  ];

  let selectedTarget = targets[0];
  let selectedFormat = "story"; // story (9:16) | poster (4:5)

  mountEl.innerHTML = `
    <section class="content-hub-section">
      <div class="container">
        <div class="academy-banner">
          <div>
            <span class="eyebrow-pill">📱 QR Code Resmi</span>
            <h1>Kartu QR Code ${escapeHtml(settings.brand_name)} Official</h1>
            <p>
              Scan langsung dari layar untuk masuk ke website atau chat WhatsApp resmi <strong>${escapeHtml(settings.brand_name)}</strong>, atau simpan kartu QR PNG (9:16 / 4:5) ini untuk dibagikan ke temanmu.
            </p>
          </div>
          <div class="academy-banner-actions">
            <a href="#/" class="btn btn-secondary btn-sm">← Kembali ke Home</a>
          </div>
        </div>

        <div class="qr-page-grid">
          <!-- KIRI: KONTROL & AKSI -->
          <div class="qr-controls-card">
            <h3>1. Pilih Tujuan Link QR Code</h3>
            <div class="filter-chips" id="qrTargetChips" style="margin-bottom:18px;">
              ${targets
                .map((t, i) => `<button type="button" class="filter-chip ${i === 0 ? "active" : ""}" data-qr-key="${t.key}">${t.chip}</button>`)
                .join("")}
            </div>

            <h3>2. Pilih Format Kartu PNG</h3>
            <div class="filter-chips" id="qrFormatChips" style="margin-bottom:18px;">
              <button type="button" class="filter-chip active" data-qr-fmt="story">📱 Story WA / IG (9:16)</button>
              <button type="button" class="filter-chip" data-qr-fmt="poster">🖨️ Kartu Cetak / Poster (4:5)</button>
            </div>

            <div class="qr-url-preview-box">
              <small>Tautan Tujuan QR Aktif:</small>
              <code id="qrActiveUrlText">${escapeHtml(selectedTarget.url)}</code>
            </div>

            <div class="qr-action-stack">
              <button type="button" class="btn btn-primary" id="btnDownloadQrPng" style="width:100%;">
                📥 Unduh PNG Story WA (9:16)
              </button>
              <div class="qr-action-pair">
                <button type="button" class="btn btn-secondary btn-sm" id="btnPrintQrCard">🖨️ Cetak Kartu</button>
                <button type="button" class="btn btn-secondary btn-sm" id="btnCopyQrLink">📋 Salin Link</button>
              </div>
              <button type="button" class="btn btn-ghost btn-sm" id="btnShareQrLink" style="width:100%;">
                📤 Bagikan Tautan Website
              </button>
            </div>
          </div>

          <!-- KANAN: PRATINJAU KARTU PNG REAL-TIME -->
          <div class="qr-preview-stage">
            <div class="qr-canvas-frame">
              <canvas id="qrCardPreviewCanvas"></canvas>
            </div>
            <small style="color:var(--text-muted);text-align:center;display:block;margin-top:10px;">
              Arahkan kamera HP atau Google Lens ke kartu QR di atas untuk langsung mencoba scan!
            </small>
          </div>
        </div>
      </div>
    </section>
  `;

  const previewCanvas = document.getElementById("qrCardPreviewCanvas");
  const urlTextEl = document.getElementById("qrActiveUrlText");
  const btnDownload = document.getElementById("btnDownloadQrPng");

  const redrawCard = async () => {
    if (urlTextEl) {
      urlTextEl.textContent = selectedTarget.displayUrl
        ? `https://${selectedTarget.displayUrl} (termasuk pesan otomatis saat di-scan)`
        : selectedTarget.url;
    }
    if (btnDownload) {
      btnDownload.textContent = selectedFormat === "story"
        ? "📥 Unduh PNG Story WA (9:16)"
        : "📥 Unduh PNG Kartu Cetak (4:5)";
    }
    await renderBrandedQrCardCanvas(previewCanvas, {
      url: selectedTarget.url,
      displayUrl: selectedTarget.displayUrl || "",
      label: selectedTarget.label,
      subtitle: selectedTarget.subtitle,
      format: selectedFormat
    });
  };

  document.querySelectorAll("#qrTargetChips [data-qr-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = targets.find((t) => t.key === btn.dataset.qrKey);
      if (!found) return;
      selectedTarget = found;
      document.querySelectorAll("#qrTargetChips [data-qr-key]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      redrawCard();
    });
  });

  document.querySelectorAll("#qrFormatChips [data-qr-fmt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedFormat = btn.dataset.qrFmt;
      document.querySelectorAll("#qrFormatChips [data-qr-fmt]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      redrawCard();
    });
  });

  btnDownload?.addEventListener("click", () => {
    try {
      const dataUrl = previewCanvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `QR-ASIX-STUDIO-${selectedTarget.key}-${selectedFormat}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast("Kartu QR PNG berhasil diunduh! Siap tempel di Story WA atau cetak.", "success");
    } catch (err) {
      showToast(`Gagal ekspor PNG: ${err.message}`, "error");
    }
  });

  document.getElementById("btnPrintQrCard")?.addEventListener("click", () => {
    try {
      const dataUrl = previewCanvas.toDataURL("image/png");
      const w = window.open("", "_blank", "width=700,height=900");
      if (!w) {
        showToast("Pop-up diblokir browser. Izinkan pop-up untuk mencetak.", "error");
        return;
      }
      w.document.open();
      w.document.write(`<!DOCTYPE html>
<html lang="id"><head><meta charset="UTF-8"><title>Cetak QR Code ASIX STUDIO</title>
<style>body{margin:0;padding:24px;display:flex;flex-direction:column;align-items:center;background:#fff;font-family:sans-serif;}
img{max-width:480px;width:100%;height:auto;border-radius:16px;box-shadow:0 8px 24px rgba(0,0,0,0.15);}
button{margin-bottom:16px;padding:10px 20px;border:none;border-radius:8px;background:#0f172a;color:#fff;font-weight:700;cursor:pointer;}
@media print{button{display:none;}body{padding:0;}img{max-width:100%;box-shadow:none;}}</style>
</head><body>
<button onclick="window.print()">🖨️ Cetak / Simpan PDF</button>
<img src="${dataUrl}" alt="QR Code ASIX STUDIO Official" />
</body></html>`);
      w.document.close();
    } catch (err) {
      showToast(`Gagal menyiapkan cetak: ${err.message}`, "error");
    }
  });

  document.getElementById("btnCopyQrLink")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(selectedTarget.url);
      showToast("Link berhasil disalin ke clipboard!", "success");
    } catch {
      showToast("Gagal menyalin link.", "info");
    }
  });

  document.getElementById("btnShareQrLink")?.addEventListener("click", async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${settings.brand_name} Official`,
          text: `${selectedTarget.label} — Asix Selalu Itu Keren!`,
          url: selectedTarget.url
        });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(selectedTarget.url);
      showToast("Link disalin! Tempel langsung di WhatsApp atau media sosial.", "success");
    } catch {}
  });

  await redrawCard();
}
