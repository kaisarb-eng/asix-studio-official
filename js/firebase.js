// =============================================================================
// ASIX STUDIO OFFICIAL — Inisialisasi Firebase Auth & Cloud Firestore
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

export {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  serverTimestamp,
  onAuthStateChanged
};
