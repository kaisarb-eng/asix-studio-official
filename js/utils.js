// =============================================================================
// ASIX STUDIO OFFICIAL — Utilitas Umum, Toast, Modal, Code Generator & YouTube
// =============================================================================

export function escapeHtml(value = "") {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function formatRupiah(nominal = 0) {
  const num = Number(nominal) || 0;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(num);
}

export function formatBytes(bytes = 0) {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function normalizeWaNumber(raw = "") {
  let digits = String(raw).replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("8")) {
    digits = "62" + digits;
  }
  return digits || "6285113148357";
}

export function buildWaLink(rawNumber, message = "") {
  const wa = normalizeWaNumber(rawNumber);
  const query = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${wa}${query}`;
}

/**
 * Membuat kode urut otomatis anti-bentrok (misal MBR-0001, MOD-001, MAT-0001).
 */
export function generateNextCode(existingCodes = [], prefix = "MBR-", padLen = 4) {
  let maxNum = 0;
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rx = new RegExp(`^${escaped}(\\d+)$`, "i");

  for (const code of existingCodes) {
    const match = String(code || "").trim().match(rx);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(padLen, "0")}`;
}

/**
 * Format Firestore Timestamp atau Date ke teks ringkas Indonesia.
 */
export function formatDateShort(ts) {
  if (!ts) return "—";
  let dateObj = null;
  if (typeof ts?.toDate === "function") {
    dateObj = ts.toDate();
  } else if (ts instanceof Date) {
    dateObj = ts;
  } else if (typeof ts === "string" || typeof ts === "number") {
    dateObj = new Date(ts);
  }
  if (!dateObj || Number.isNaN(dateObj.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(dateObj);
}

/**
 * Ekstrak YouTube Video ID dari berbagai format URL YouTube.
 */
export function extractYouTubeId(url = "") {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, "");

    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0] || "";
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : "";
    }

    if (host.includes("youtube.com")) {
      const v = parsed.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

      const parts = parsed.pathname.split("/").filter(Boolean);
      const markerIdx = parts.findIndex((p) => ["embed", "shorts", "live"].includes(p));
      if (markerIdx !== -1 && parts[markerIdx + 1]) {
        const candidate = parts[markerIdx + 1];
        return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : "";
      }
    }
  } catch {
    return "";
  }
  return "";
}

/**
 * Notifikasi Toast ringan.
 */
export function showToast(message, type = "info", duration = 3600) {
  const root = document.getElementById("toastRoot");
  if (!root) return;

  const iconMap = {
    success: "✓",
    error: "!",
    info: "✦"
  };

  const item = document.createElement("div");
  item.className = `toast-item ${type}`;
  item.innerHTML = `<span>${iconMap[type] || "✦"}</span><span>${escapeHtml(message)}</span>`;
  root.appendChild(item);

  setTimeout(() => {
    item.style.opacity = "0";
    item.style.transform = "translateY(6px)";
    item.style.transition = "opacity 0.2s ease, transform 0.2s ease";
    setTimeout(() => item.remove(), 220);
  }, duration);
}

let activeEscHandler = null;
let activeLightboxEscHandler = null;

function notifyModalChange(open) {
  document.body?.classList.toggle("modal-open", Boolean(open));
  try {
    window.dispatchEvent(new CustomEvent("asix:modal-change", { detail: { open: Boolean(open) } }));
  } catch {}
}

function clearModalDomOnly() {
  if (activeEscHandler) {
    document.removeEventListener("keydown", activeEscHandler);
    activeEscHandler = null;
  }
  const root = document.getElementById("globalModalRoot");
  if (root) root.innerHTML = "";
}

/**
 * Modal global reusable (mendukung size: "md" | "lg" & tombol ESC).
 */
export function openModal({ title = "Informasi", bodyHtml = "", footerHtml = "", size = "md" }) {
  const root = document.getElementById("globalModalRoot");
  if (!root) return { close: () => {} };

  clearModalDomOnly();

  const sizeClass = size === "lg" ? "modal-lg" : "";

  root.innerHTML = `
    <div class="modal-overlay" id="activeModalOverlay" role="dialog" aria-modal="true">
      <div class="modal-box ${sizeClass}">
        <div class="modal-head">
          <h3>${escapeHtml(title)}</h3>
          <button type="button" class="icon-btn-ghost" id="btnCloseGlobalModal" aria-label="Tutup">✕</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer" style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border-glass);display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">${footerHtml}</div>` : ""}
      </div>
    </div>
  `;

  const overlay = document.getElementById("activeModalOverlay");
  const closeBtn = document.getElementById("btnCloseGlobalModal");

  activeEscHandler = (e) => {
    if (e.key === "Escape" && !document.getElementById("imageLightboxOverlay")) {
      closeModal();
    }
  };
  document.addEventListener("keydown", activeEscHandler);

  closeBtn?.addEventListener("click", closeModal);
  overlay?.addEventListener("click", (e) => {
    if (e.target === overlay) closeModal();
  });

  notifyModalChange(true);
  return { close: closeModal };
}

export function closeModal() {
  clearModalDomOnly();
  notifyModalChange(Boolean(document.getElementById("imageLightboxOverlay")));
}

/**
 * Lightbox perbesar gambar (dipakai untuk gambar materi Asix Academy).
 */
export function openImageLightbox(imageUrl, caption = "") {
  const src = normalizeImageUrl(imageUrl);
  if (!src) return;

  closeImageLightbox();

  const overlay = document.createElement("div");
  overlay.id = "imageLightboxOverlay";
  overlay.className = "image-lightbox-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", caption || "Pratinjau Gambar");

  overlay.innerHTML = `
    <button type="button" class="image-lightbox-close" id="btnCloseImageLightbox" aria-label="Tutup Gambar">✕</button>
    <div class="image-lightbox-box">
      <img class="image-lightbox-img" src="${escapeHtml(src)}" alt="${escapeHtml(caption || "Gambar Materi")}" />
      ${caption ? `<div class="image-lightbox-caption">${escapeHtml(caption)}</div>` : ""}
    </div>
  `;

  document.body.appendChild(overlay);

  activeLightboxEscHandler = (e) => {
    if (e.key === "Escape") closeImageLightbox();
  };
  document.addEventListener("keydown", activeLightboxEscHandler);

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeImageLightbox();
  });
  document.getElementById("btnCloseImageLightbox")?.addEventListener("click", closeImageLightbox);

  notifyModalChange(true);
}

export function closeImageLightbox() {
  if (activeLightboxEscHandler) {
    document.removeEventListener("keydown", activeLightboxEscHandler);
    activeLightboxEscHandler = null;
  }
  const existing = document.getElementById("imageLightboxOverlay");
  if (existing) existing.remove();
  const hasModal = Boolean(document.getElementById("globalModalRoot")?.firstElementChild);
  notifyModalChange(hasModal);
}

/**
 * Ekstrak ID file Google Drive dan ubah ke URL embed preview yang valid.
 */
export function buildGoogleDrivePreviewUrl(url = "") {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();

    // Google Docs / Sheets / Slides
    if (host.includes("docs.google.com")) {
      const m = parsed.pathname.match(/\/(document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)/);
      if (m) {
        return `https://docs.google.com/${m[1]}/d/${m[2]}/preview`;
      }
    }

    // Google Drive file
    if (host.includes("drive.google.com")) {
      const m = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (m && m[1]) {
        return `https://drive.google.com/file/d/${m[1]}/preview`;
      }
      const qId = parsed.searchParams.get("id");
      if (qId && /^[a-zA-Z0-9_-]+$/.test(qId)) {
        return `https://drive.google.com/file/d/${qId}/preview`;
      }
    }
  } catch {
    return trimmed;
  }

  return trimmed;
}

/**
 * Format teks multi-baris menjadi HTML aman (sanitasi XSS + tautan otomatis).
 */
export function formatRichTextHtml(raw = "") {
  const text = String(raw || "");
  if (!text.trim()) return "";

  const formatInline = (line) => {
    let s = escapeHtml(line);
    // Inline code `...`
    s = s.replace(/`([^`]+)`/g, '<code class="rich-code">$1</code>');
    // Bold **...**
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    // Italic *...* (single asterisk not surrounded by spaces)
    s = s.replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,!?]|$)/g, "$1<em>$2</em>");
    // Auto-link URLs
    s = s.replace(
      /(https?:\/\/[^\s<]+)/g,
      '<a href="$1" target="_blank" rel="noopener noreferrer" class="rich-link">$1</a>'
    );
    return s;
  };

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      out.push('<div class="rich-gap"></div>');
      continue;
    }
    if (/^-{3,}$/.test(trimmed)) {
      closeList();
      out.push('<hr class="rich-hr" />');
      continue;
    }
    if (trimmed.startsWith("### ")) {
      closeList();
      out.push(`<h4 class="rich-h4">${formatInline(trimmed.slice(4))}</h4>`);
      continue;
    }
    if (trimmed.startsWith("## ")) {
      closeList();
      out.push(`<h3 class="rich-h3">${formatInline(trimmed.slice(3))}</h3>`);
      continue;
    }
    if (/^(\*|-|•)\s+/.test(trimmed)) {
      if (!inList) {
        out.push('<ul class="rich-ul">');
        inList = true;
      }
      out.push(`<li>${formatInline(trimmed.replace(/^(\*|-|•)\s+/, ""))}</li>`);
      continue;
    }
    closeList();
    out.push(`<p class="rich-p">${formatInline(rawLine)}</p>`);
  }

  closeList();
  return out.join("");
}

/**
 * Menghasilkan kode pesanan unik format ORD-YYMMDD-XXXX.
 */
export function generateOrderCode(prefix = "ORD") {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let rand = "";
  for (let i = 0; i < 4; i++) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${yy}${mm}${dd}-${rand}`;
}

/**
 * Mengubah URL gambar Google Drive lama menjadi URL thumbnail yang bisa dirender langsung di <img>,
 * sementara URL Cloudinary atau URL gambar biasa dikembalikan apa adanya.
 */
export function normalizeImageUrl(url = "") {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase().includes("drive.google.com")) {
      const m = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const id = (m && m[1]) || parsed.searchParams.get("id");
      if (id && /^[a-zA-Z0-9_-]+$/.test(id)) {
        return `https://drive.google.com/thumbnail?id=${id}&sz=w1000`;
      }
    }
  } catch {
    return trimmed;
  }

  return trimmed;
}

/**
 * Parser CSV standar RFC-4180 (mendukung teks multi-baris, tanda kutip ganda, BOM UTF-8, & CRLF).
 */
export function parseCsvText(rawText = "") {
  let text = String(rawText || "");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"' && field.length === 0) {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r") {
        if (i + 1 < text.length && text[i + 1] === "\n") i += 1;
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const cleanRows = rows.filter((r) => r.some((cell) => String(cell).trim() !== ""));
  if (cleanRows.length === 0) return { headers: [], records: [] };

  const headers = cleanRows[0].map((h) => String(h).trim().toLowerCase());
  const records = cleanRows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = idx < r.length ? String(r[idx]).trim() : "";
    });
    return obj;
  });

  return { headers, records };
}

/**
 * Format tanggal YYYY-MM-DD menjadi label Indonesia rapi (misal 25 Des 2026).
 */
export function formatDateIndo(dateStr = "") {
  const s = String(dateStr || "").trim();
  if (!s) return "";
  const d = new Date(s.includes("T") ? s : `${s}T00:00:00`);
  if (Number.isNaN(d.getTime())) return s;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(d);
}
