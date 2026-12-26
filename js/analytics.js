// =============================================================================
// ASIX STUDIO OFFICIAL — Client Analytics & Activity Logger (V6)
// Anti-spam per sesi browser, hemat kuota Firestore, 100% non-blocking fail-safe
// =============================================================================

import { logAnalyticsEvent, incrementTrafficSummary } from "./firebase.js";

const VISITOR_KEY = "asix_visitor_uid_v1";
const SESSION_PUBLIC_KEY = "asix_visit_logged_pub";
const SESSION_MEMBER_KEY = "asix_visit_logged_mbr";

export function getLocalDateIso(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getOrCreateVisitorId() {
  try {
    let vid = localStorage.getItem(VISITOR_KEY);
    if (!vid) {
      vid = `VIS-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`.toUpperCase();
      localStorage.setItem(VISITOR_KEY, vid);
    }
    return vid;
  } catch {
    return `VIS-${Date.now().toString(36)}`;
  }
}

/**
 * Mencatat kunjungan 1x per sesi browser (memisahkan publik vs member).
 */
export function trackSessionVisit(member = null) {
  try {
    const isMember = Boolean(member && member.email);
    const today = getLocalDateIso();

    if (isMember) {
      const key = `${SESSION_MEMBER_KEY}_${today}_${member.email.toLowerCase()}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");

      // Jika sesi ini belum pernah tercatat sebagai kunjungan publik hari ini, naikkan total counter
      const pubKey = `${SESSION_PUBLIC_KEY}_${today}`;
      if (!sessionStorage.getItem(pubKey)) {
        sessionStorage.setItem(pubKey, "1");
        incrementTrafficSummary(true);
      }

      logAnalyticsEvent({
        date: today,
        type: "visit",
        visitor_type: "member",
        visitor_id: member.email.toLowerCase(),
        user_name: member.nama || member.email,
        user_email: member.email.toLowerCase(),
        target_id: "home",
        target_label: "Kunjungan Member"
      });
    } else {
      const pubKey = `${SESSION_PUBLIC_KEY}_${today}`;
      if (sessionStorage.getItem(pubKey)) return;
      sessionStorage.setItem(pubKey, "1");

      incrementTrafficSummary(false);
      logAnalyticsEvent({
        date: today,
        type: "visit",
        visitor_type: "publik",
        visitor_id: getOrCreateVisitorId(),
        user_name: "Pengunjung Publik",
        user_email: "",
        target_id: "home",
        target_label: "Kunjungan Publik"
      });
    }
  } catch {}
}

/**
 * Mencatat interaksi penting: login, modul_view, materi_view, content_view, buy_click, order_created.
 */
export function trackEvent({ type = "click", targetId = "", targetLabel = "", member = null } = {}) {
  try {
    const isMember = Boolean(member && member.email);
    const email = isMember ? member.email.toLowerCase() : "";
    logAnalyticsEvent({
      date: getLocalDateIso(),
      type,
      visitor_type: isMember ? "member" : "publik",
      visitor_id: isMember ? email : getOrCreateVisitorId(),
      user_name: isMember ? (member.nama || email) : "Pengunjung Publik",
      user_email: email,
      target_id: String(targetId || "").slice(0, 64),
      target_label: String(targetLabel || targetId || type).slice(0, 120)
    });
  } catch {}
}
