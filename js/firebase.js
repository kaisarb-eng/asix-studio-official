// =============================================================================
// ASIX STUDIO OFFICIAL — Inisialisasi Firebase Auth & Cloud Firestore (Tahap 2A)
// =============================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

import { FIREBASE_CONFIG, DEFAULT_SITE_SETTINGS } from "./config.js";

export const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/**
 * Login Google + pengecekan ketat whitelist koleksi `members`.
 */
export async function loginWithGoogleWhitelist() {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  const email = (user.email || "").trim().toLowerCase();

  if (!email) {
    await signOut(auth);
    throw new Error("Akun Google tidak memiliki alamat email yang valid.");
  }

  const memberRef = doc(db, "members", email);
  const memberSnap = await getDoc(memberRef);

  if (!memberSnap.exists()) {
    await signOut(auth);
    const err = new Error(
      "Email Gmail ini belum terdaftar atau belum aktif sebagai Member Asix. Silakan pilih kelas di Asix Academy atau hubungi Admin via WA."
    );
    err.code = "asix/not-whitelisted";
    throw err;
  }

  const memberData = memberSnap.data();
  if (memberData.status !== "aktif") {
    await signOut(auth);
    const err = new Error(
      "Email Gmail ini belum terdaftar atau belum aktif sebagai Member Asix. Silakan pilih kelas di Asix Academy atau hubungi Admin via WA."
    );
    err.code = "asix/member-inactive";
    throw err;
  }

  try {
    await updateDoc(memberRef, { last_login: serverTimestamp() });
  } catch (e) {
    console.warn("Info: gagal update last_login:", e);
  }

  return {
    user,
    member: {
      id: memberSnap.id,
      photoURL: user.photoURL || "",
      ...memberData
    }
  };
}

export async function fetchMemberProfile(email, photoURL = "") {
  const normalized = (email || "").trim().toLowerCase();
  if (!normalized) return null;
  const memberSnap = await getDoc(doc(db, "members", normalized));
  if (!memberSnap.exists()) return null;
  return {
    id: memberSnap.id,
    photoURL,
    ...memberSnap.data()
  };
}

export async function logoutGoogle() {
  await signOut(auth);
}

/**
 * Membaca settings/site_config dari Firestore dan menggabungkan dengan default aman.
 */
export async function fetchSiteSettings() {
  try {
    const snap = await getDoc(doc(db, "settings", "site_config"));
    if (!snap.exists()) return { ...DEFAULT_SITE_SETTINGS };
    const data = snap.data();
    return {
      ...DEFAULT_SITE_SETTINGS,
      ...data,
      promo_video: {
        ...DEFAULT_SITE_SETTINGS.promo_video,
        ...(data.promo_video || {})
      },
      running_text: Array.isArray(data.running_text) && data.running_text.length > 0
        ? data.running_text
        : DEFAULT_SITE_SETTINGS.running_text
    };
  } catch (err) {
    console.warn("Gagal baca site_config, memakai default:", err);
    return { ...DEFAULT_SITE_SETTINGS };
  }
}

export async function saveSiteSettings(payload) {
  await setDoc(
    doc(db, "settings", "site_config"),
    {
      ...payload,
      updated_at: serverTimestamp()
    },
    { merge: true }
  );
}

/**
 * Helper baca data publik aman (selalu patuh Security Rules & bebas composite index).
 */
export async function fetchPublicCollection(colName, filterField = null, filterVal = null) {
  try {
    const colRef = collection(db, colName);
    const q = filterField ? query(colRef, where(filterField, "==", filterVal)) : colRef;
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.warn(`Info query ${colName}:`, err.code || err.message);
    return [];
  }
}

// =============================================================================
// CRUD SUPER ADMIN — MEMBERS (1 PINTU)
// =============================================================================

export async function fetchAllMembers() {
  const snap = await getDocs(collection(db, "members"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => {
      if (a.role === "super_admin" && b.role !== "super_admin") return -1;
      if (b.role === "super_admin" && a.role !== "super_admin") return 1;
      return String(a.member_id || a.email || "").localeCompare(String(b.member_id || b.email || ""));
    });
}

export async function saveMemberDoc(emailId, data, isNew = false) {
  const normalized = String(emailId || "").trim().toLowerCase();
  if (!normalized) throw new Error("Alamat Gmail wajib diisi.");

  const payload = {
    member_id: data.member_id,
    nama: data.nama,
    email: normalized,
    whatsapp: data.whatsapp || "",
    role: data.role === "super_admin" ? "super_admin" : "member",
    status: data.status === "nonaktif" ? "nonaktif" : "aktif",
    modul_ids: Array.isArray(data.modul_ids) ? data.modul_ids : [],
    updated_at: serverTimestamp()
  };

  if (isNew) {
    payload.created_at = serverTimestamp();
  }

  await setDoc(doc(db, "members", normalized), payload, { merge: true });
}

export async function deleteMemberDoc(emailId) {
  const normalized = String(emailId || "").trim().toLowerCase();
  if (!normalized) return;
  await deleteDoc(doc(db, "members", normalized));
}

// =============================================================================
// CRUD SUPER ADMIN — MODULS & MATERIS (ASIX ACADEMY)
// =============================================================================

export async function fetchAllModuls() {
  const snap = await getDocs(collection(db, "moduls"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999));
}

export async function saveModulDoc(modulId, data, isNew = false) {
  const payload = {
    nama_modul: data.nama_modul,
    deskripsi: data.deskripsi || "",
    preview_text: data.preview_text || "",
    cover_url: data.cover_url || "",
    harga_normal: Number(data.harga_normal) || 0,
    harga_promo: Number(data.harga_promo) || 0,
    checkout_url: data.checkout_url || "",
    urutan: Number(data.urutan) || 1,
    status: data.status === "nonaktif" ? "nonaktif" : "aktif",
    updated_at: serverTimestamp()
  };

  if (isNew) {
    payload.created_at = serverTimestamp();
    payload.curriculum_summary = [];
    payload.total_materi = 0;
    payload.preview_count = 0;
  }

  await setDoc(doc(db, "moduls", modulId), payload, { merge: true });
}

export async function deleteModulWithMateris(modulId) {
  const materis = await fetchMaterisByModul(modulId);
  await Promise.all(materis.map((m) => deleteDoc(doc(db, "materis", m.id))));
  await deleteDoc(doc(db, "moduls", modulId));
}

export async function fetchAllMateris() {
  const snap = await getDocs(collection(db, "materis"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function fetchMaterisByModul(modulId) {
  const q = query(collection(db, "materis"), where("modul_id", "==", modulId));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999));
}

/**
 * Menyinkronkan ringkasan kurikulum publik (TANPA URL & deskripsi privat) ke dokumen modul
 * agar pengunjung publik tetap melihat daftar bab & judul terkunci sambil menjaga URL aman di Security Rules.
 */
export async function syncModulCurriculumSummary(modulId) {
  if (!modulId) return;
  const materis = await fetchMaterisByModul(modulId);
  const activeMateris = materis.filter((m) => m.status !== "nonaktif");

  const summary = activeMateris.map((m) => ({
    id: m.id,
    bagian: m.bagian || "Bab Utama",
    judul: m.judul || "Tanpa Judul",
    tipe: m.tipe || "video",
    urutan: Number(m.urutan) || 1,
    is_preview: Boolean(m.is_preview),
    created_ms: typeof m.created_at?.toMillis === "function" ? m.created_at.toMillis() : Date.now()
  }));

  await setDoc(
    doc(db, "moduls", modulId),
    {
      curriculum_summary: summary,
      total_materi: activeMateris.length,
      preview_count: activeMateris.filter((m) => m.is_preview).length,
      updated_at: serverTimestamp()
    },
    { merge: true }
  );
}

export async function saveMateriDoc(materiId, data, isNew = false) {
  const payload = {
    modul_id: data.modul_id,
    bagian: data.bagian || "Bab 1: Pengenalan",
    judul: data.judul,
    tipe: data.tipe || "video",
    url: data.url || "",
    deskripsi: data.deskripsi || "",
    urutan: Number(data.urutan) || 1,
    is_preview: Boolean(data.is_preview),
    status: data.status === "nonaktif" ? "nonaktif" : "aktif",
    updated_at: serverTimestamp()
  };

  if (isNew) {
    payload.created_at = serverTimestamp();
  }

  await setDoc(doc(db, "materis", materiId), payload, { merge: true });
  await syncModulCurriculumSummary(data.modul_id);
}

export async function deleteMateriDoc(materiId, modulId) {
  await deleteDoc(doc(db, "materis", materiId));
  if (modulId) {
    await syncModulCurriculumSummary(modulId);
  }
}

export async function swapSortOrder(colName, itemA, itemB, modulIdForSync = null) {
  const orderA = Number(itemA.urutan) || 1;
  const orderB = Number(itemB.urutan) || 2;
  const newOrderA = orderB === orderA ? orderA + 1 : orderB;
  const newOrderB = orderA;

  await Promise.all([
    updateDoc(doc(db, colName, itemA.id), { urutan: newOrderA, updated_at: serverTimestamp() }),
    updateDoc(doc(db, colName, itemB.id), { urutan: newOrderB, updated_at: serverTimestamp() })
  ]);

  if (colName === "materis" && modulIdForSync) {
    await syncModulCurriculumSummary(modulIdForSync);
  }
}

export {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
  onAuthStateChanged
};
