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
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

import { FIREBASE_CONFIG } from "./config.js";

export const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: "select_account"
});

/**
 * Login Google + verifikasi ketat whitelist koleksi `members` di Firestore.
 * Jika email tidak terdaftar atau status bukan 'aktif', sesi otomatis dikeluarkan.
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
      `Email Gmail (${email}) belum terdaftar sebagai Member Asix. Silakan pilih kelas di Asix Academy atau hubungi Admin via WA.`
    );
    err.code = "asix/not-whitelisted";
    throw err;
  }

  const memberData = memberSnap.data();
  if (memberData.status !== "aktif") {
    await signOut(auth);
    const err = new Error(
      `Akun (${email}) saat ini berstatus "${memberData.status || "nonaktif"}". Silakan hubungi Admin ASIX STUDIO via WA.`
    );
    err.code = "asix/member-inactive";
    throw err;
  }

  // Catat waktu login terakhir (diizinkan oleh Firestore Security Rules)
  try {
    await updateDoc(memberRef, {
      last_login: serverTimestamp()
    });
  } catch (updateErr) {
    console.warn("Gagal memperbarui last_login:", updateErr);
  }

  return {
    user,
    member: {
      id: memberSnap.id,
      ...memberData
    }
  };
}

/**
 * Cek profil member untuk sesi login yang sudah ada di browser.
 */
export async function fetchMemberProfile(email) {
  const normalized = (email || "").trim().toLowerCase();
  if (!normalized) return null;
  const memberSnap = await getDoc(doc(db, "members", normalized));
  if (!memberSnap.exists()) return null;
  return {
    id: memberSnap.id,
    ...memberSnap.data()
  };
}

export async function logoutGoogle() {
  await signOut(auth);
}

export {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  onAuthStateChanged
};
