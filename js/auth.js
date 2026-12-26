// =============================================================================
// ASIX STUDIO OFFICIAL — Autentikasi Google OAuth Whitelist & Role Management
// =============================================================================

import {
  auth,
  onAuthStateChanged,
  loginWithGoogleWhitelist,
  fetchMemberProfile,
  logoutGoogle
} from "./firebase.js";
import { getSiteSettings } from "./theme.js";
import { trackEvent, trackSessionVisit } from "./analytics.js";
import { escapeHtml, showToast, openModal, closeModal, buildWaLink } from "./utils.js";

const authState = {
  ready: false,
  user: null,
  member: null
};

const listeners = new Set();

export function getAuthState() {
  return authState;
}

export function isSuperAdmin() {
  return Boolean(authState.member && authState.member.status === "aktif" && authState.member.role === "super_admin");
}

export function isActiveMember() {
  return Boolean(authState.member && authState.member.status === "aktif");
}

export function subscribeAuth(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function notifyAuthListeners() {
  renderAuthHeader();
  const sheetAdminLink = document.getElementById("sheetAdminLink");
  if (sheetAdminLink) {
    sheetAdminLink.hidden = !isSuperAdmin();
  }
  listeners.forEach((fn) => {
    try {
      fn(authState);
    } catch (e) {
      console.error("Auth listener error:", e);
    }
  });
}

function showNotWhitelistedModal(message) {
  const settings = getSiteSettings();
  const waUrl = buildWaLink(
    settings.wa_number,
    "Halo Admin ASIX STUDIO, saya ingin mendaftar / mengaktifkan akun Member Asix Academy."
  );

  openModal({
    title: "Akses Khusus Member Terdaftar",
    bodyHtml: `
      <p style="margin:0;color:var(--text-soft);font-size:14.5px;line-height:1.65;">
        ${escapeHtml(message)}
      </p>
    `,
    footerHtml: `
      <a href="#/academy" class="btn btn-secondary btn-sm" id="btnModalGoAcademy">Lihat Kelas Academy</a>
      <a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Hubungi Admin via WA ↗</a>
    `
  });

  document.getElementById("btnModalGoAcademy")?.addEventListener("click", () => closeModal());
}

export async function triggerGoogleLogin() {
  try {
    const { user, member } = await loginWithGoogleWhitelist();
    authState.user = user;
    authState.member = member;
    authState.ready = true;
    trackEvent({ type: "login", targetId: "google_auth", targetLabel: "Login Google", member });
    trackSessionVisit(member);
    showToast(`Selamat datang kembali, ${member.nama || "Member Asix"}!`, "success");
    notifyAuthListeners();
    return member;
  } catch (err) {
    if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") {
      return null;
    }
    if (err.code === "asix/not-whitelisted" || err.code === "asix/member-inactive") {
      showNotWhitelistedModal(err.message);
      return null;
    }
    showToast(`Gagal masuk: ${err.message}`, "error");
    return null;
  }
}

export async function triggerLogout() {
  await logoutGoogle();
  authState.user = null;
  authState.member = null;
  showToast("Berhasil keluar dari akun.", "info");
  notifyAuthListeners();
}

function renderAuthHeader() {
  const slot = document.getElementById("authHeaderSlot");
  if (!slot) return;

  if (!authState.member) {
    slot.innerHTML = `
      <button id="btnLoginHeader" class="btn btn-primary btn-sm btn-google" type="button">
        <span class="g-dot" aria-hidden="true">G</span>
        <span>Masuk dengan Google</span>
      </button>
    `;
    document.getElementById("btnLoginHeader")?.addEventListener("click", triggerGoogleLogin);
    return;
  }

  const m = authState.member;
  const initial = (m.nama || m.email || "A").trim().charAt(0).toUpperCase();
  const roleLabel = m.role === "super_admin" ? "Super Admin" : "Member Aktif";
  const avatarHtml = m.photoURL
    ? `<img class="user-avatar" src="${escapeHtml(m.photoURL)}" alt="${escapeHtml(m.nama)}" referrerpolicy="no-referrer" />`
    : `<span class="user-avatar">${escapeHtml(initial)}</span>`;

  slot.innerHTML = `
    <button id="btnUserChip" class="user-chip" type="button" aria-expanded="false">
      ${avatarHtml}
      <span class="user-chip-name">${escapeHtml(m.nama || "Member")}</span>
    </button>
    <div id="userDropdownMenu" class="user-menu" hidden>
      <div class="user-menu-head">
        <strong>${escapeHtml(m.nama || "Member Asix")}</strong>
        <small>${escapeHtml(m.email || "")}</small>
        <span class="role-badge">${escapeHtml(roleLabel)}</span>
      </div>
      ${isSuperAdmin() ? `<button type="button" class="user-menu-item" id="btnMenuGoAdmin">🔒 Panel Super Admin</button>` : ""}
      <button type="button" class="user-menu-item" id="btnMenuGoAcademy">🎓 Kelas Asix Academy</button>
      <button type="button" class="user-menu-item danger" id="btnMenuLogout">🚪 Keluar</button>
    </div>
  `;

  const chip = document.getElementById("btnUserChip");
  const menu = document.getElementById("userDropdownMenu");

  chip?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = menu.hidden;
    menu.hidden = !isHidden;
    chip.setAttribute("aria-expanded", String(isHidden));
  });

  document.getElementById("btnMenuGoAdmin")?.addEventListener("click", () => {
    menu.hidden = true;
    window.location.hash = "#/admin";
  });

  document.getElementById("btnMenuGoAcademy")?.addEventListener("click", () => {
    menu.hidden = true;
    window.location.hash = "#/academy";
  });

  document.getElementById("btnMenuLogout")?.addEventListener("click", async () => {
    menu.hidden = true;
    await triggerLogout();
    if (window.location.hash.startsWith("#/admin")) {
      window.location.hash = "#/";
    }
  });
}

document.addEventListener("click", () => {
  const menu = document.getElementById("userDropdownMenu");
  if (menu && !menu.hidden) menu.hidden = true;
});

/**
 * Inisialisasi listener sesi auth Firebase sekali saat aplikasi mulai.
 */
export function initAuthObserver() {
  renderAuthHeader();

  return new Promise((resolve) => {
    let firstResolved = false;

    onAuthStateChanged(auth, async (user) => {
      if (!user) {
        authState.user = null;
        authState.member = null;
        authState.ready = true;
        notifyAuthListeners();
      } else {
        try {
          const member = await fetchMemberProfile(user.email, user.photoURL || "");
          if (member && member.status === "aktif") {
            authState.user = user;
            authState.member = member;
          } else {
            await logoutGoogle();
            authState.user = null;
            authState.member = null;
          }
        } catch (err) {
          console.warn("Cek profil member gagal:", err);
          authState.user = null;
          authState.member = null;
        }
        authState.ready = true;
        notifyAuthListeners();
      }

      if (!firstResolved) {
        firstResolved = true;
        resolve(authState);
      }
    });
  });
}
