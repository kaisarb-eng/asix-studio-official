// =============================================================================
// ASIX STUDIO OFFICIAL — Utilitas Umum, Toast, Modal & Parser YouTube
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
 * Ekstrak YouTube Video ID dari berbagai format URL YouTube (watch, youtu.be, shorts, embed).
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

/**
 * Modal global reusable.
 */
export function openModal({ title = "Informasi", bodyHtml = "", footerHtml = "" }) {
  const root = document.getElementById("globalModalRoot");
  if (!root) return;

  root.innerHTML = `
    <div class="modal-overlay" id="activeModalOverlay" role="dialog" aria-modal="true">
      <div class="modal-box">
        <div class="modal-head">
          <h3>${escapeHtml(title)}</h3>
          <button type="button" class="icon-btn-ghost" id="btnCloseGlobalModal" aria-label="Tutup">✕</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer" style="margin-top:18px;display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">${footerHtml}</div>` : ""}
      </div>
    </div>
  `;

  const overlay = document.getElementById("activeModalOverlay");
  const closeBtn = document.getElementById("btnCloseGlobalModal");
  const close = () => { root.innerHTML = ""; };

  closeBtn?.addEventListener("click", close);
  overlay?.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });

  return { close };
}

export function closeModal() {
  const root = document.getElementById("globalModalRoot");
  if (root) root.innerHTML = "";
}
