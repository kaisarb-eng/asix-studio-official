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

/**
 * Modal global reusable (mendukung size: "md" | "lg" & tombol ESC).
 */
export function openModal({ title = "Informasi", bodyHtml = "", footerHtml = "", size = "md" }) {
  const root = document.getElementById("globalModalRoot");
  if (!root) return { close: () => {} };

  closeModal();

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
    if (e.key === "Escape") closeModal();
  };
  document.addEventListener("keydown", activeEscHandler);

  closeBtn?.addEventListener("click", closeModal);
  overlay?.addEventListener("click", (e) => {
    if (e.target === overlay) closeModal();
  });

  return { close: closeModal };
}

export function closeModal() {
  if (activeEscHandler) {
    document.removeEventListener("keydown", activeEscHandler);
    activeEscHandler = null;
  }
  const root = document.getElementById("globalModalRoot");
  if (root) root.innerHTML = "";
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
  const escaped = escapeHtml(raw || "");
  const linked = escaped.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer" class="rich-link">$1</a>'
  );
  return linked.replace(/\r?\n/g, "<br/>");
}
