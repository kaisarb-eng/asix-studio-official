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
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  increment,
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

  // Jaga kompatibilitas penuh dengan modul lama & import CSV (tidak menimpa field yang tidak dikirim)
  if (data.payment_mode !== undefined) {
    payload.payment_mode = data.payment_mode === "pos" ? "pos" : "lynk";
  }
  if (data.show_in_store !== undefined) {
    payload.show_in_store = Boolean(data.show_in_store);
  }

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

export async function saveMateriDoc(materiId, data, isNew = false, skipSync = false) {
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

  // Jaga kompatibilitas penuh dengan import CSV lama (tidak menimpa field yang tidak dikirim)
  if (data.image_url !== undefined) {
    payload.image_url = String(data.image_url || "").trim();
  }
  if (data.embed_html !== undefined) {
    payload.embed_html = Boolean(data.embed_html);
  }

  if (isNew) {
    payload.created_at = serverTimestamp();
  }

  await setDoc(doc(db, "materis", materiId), payload, { merge: true });
  if (!skipSync) {
    await syncModulCurriculumSummary(data.modul_id);
  }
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


// =============================================================================
// ASIX ACADEMY — PROGRESS BELAJAR DINAMIS & LOADER MATERI AMAN (TAHAP 2B)
// =============================================================================

/**
 * Mengambil progress belajar 1 modul untuk email tertentu (direct getDoc sesuai Rules).
 */
export async function fetchUserProgressForModul(email, modulId) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized || !modulId) {
    return { completed_materi_ids: [], updated_ms: 0 };
  }
  try {
    const snap = await getDoc(doc(db, "progress", `${normalized}__${modulId}`));
    if (!snap.exists()) return { completed_materi_ids: [], updated_ms: 0 };
    const data = snap.data();
    return {
      completed_materi_ids: Array.isArray(data.completed_materi_ids) ? data.completed_materi_ids : [],
      updated_ms: typeof data.updated_at?.toMillis === "function" ? data.updated_at.toMillis() : 0
    };
  } catch (err) {
    console.warn("Info baca progress modul:", modulId, err.code || err.message);
    return { completed_materi_ids: [], updated_ms: 0 };
  }
}

/**
 * Mengambil progress beberapa modul sekaligus via direct getDoc (100% patuh Security Rules).
 */
export async function fetchUserProgressMap(email, modulIds = []) {
  const map = new Map();
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized || !Array.isArray(modulIds) || modulIds.length === 0) return map;

  const uniqueIds = [...new Set(modulIds.filter(Boolean))];
  const results = await Promise.all(
    uniqueIds.map(async (mid) => [mid, await fetchUserProgressForModul(normalized, mid)])
  );
  results.forEach(([mid, prog]) => map.set(mid, prog));
  return map;
}

/**
 * Menyimpan daftar materi selesai untuk 1 modul (docId: {email}__{modulId}).
 */
export async function saveUserProgress(email, modulId, completedIds = []) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized || !modulId) throw new Error("Sesi login tidak valid untuk menyimpan progress.");

  const uniqueIds = [...new Set(completedIds.filter(Boolean))];
  await setDoc(
    doc(db, "progress", `${normalized}__${modulId}`),
    {
      email: normalized,
      modul_id: modulId,
      completed_materi_ids: uniqueIds,
      updated_at: serverTimestamp()
    },
    { merge: true }
  );
}

/**
 * Mengambil daftar materi lengkap untuk Pemilik Modul atau Super Admin.
 */
export async function fetchFullMaterisForOwner(modulId) {
  const q = query(collection(db, "materis"), where("modul_id", "==", modulId));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
        created_ms: typeof data.created_at?.toMillis === "function" ? data.created_at.toMillis() : 0,
        locked: false
      };
    })
    .filter((m) => m.status !== "nonaktif")
    .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999));
}

/**
 * Mengambil daftar kurikulum publik untuk pengunjung/belum beli:
 * - Judul & Bab terkunci diambil dari `modul.curriculum_summary` (tanpa URL).
 * - Materi bertanda `is_preview = true` diambil via direct `getDoc` (diizinkan Rules).
 */
export async function fetchPreviewCurriculumForGuest(modul) {
  const summary = Array.isArray(modul?.curriculum_summary) ? modul.curriculum_summary : [];

  if (summary.length > 0) {
    const sorted = [...summary].sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999));
    const previewDocs = new Map();

    const previewItems = sorted.filter((item) => item.is_preview === true);
    await Promise.all(
      previewItems.map(async (item) => {
        try {
          const snap = await getDoc(doc(db, "materis", item.id));
          if (snap.exists()) {
            const d = snap.data();
            if (d.status !== "nonaktif") {
              previewDocs.set(item.id, {
                id: snap.id,
                ...d,
                created_ms: typeof d.created_at?.toMillis === "function" ? d.created_at.toMillis() : (item.created_ms || 0),
                locked: false
              });
            }
          }
        } catch (err) {
          console.warn("Info baca materi preview:", item.id, err.code || err.message);
        }
      })
    );

    return sorted.map((item) => {
      if (item.is_preview && previewDocs.has(item.id)) {
        return previewDocs.get(item.id);
      }
      return {
        id: item.id,
        modul_id: modul.id,
        bagian: item.bagian || "Bab Utama",
        judul: item.judul || "Materi Terkunci",
        tipe: item.tipe || "video",
        urutan: Number(item.urutan) || 1,
        is_preview: false,
        url: "",
        deskripsi: "",
        created_ms: item.created_ms || 0,
        locked: true
      };
    });
  }

  // Fallback jika modul belum memiliki curriculum_summary
  try {
    const q = query(
      collection(db, "materis"),
      where("modul_id", "==", modul.id),
      where("is_preview", "==", true)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ...data,
          created_ms: typeof data.created_at?.toMillis === "function" ? data.created_at.toMillis() : 0,
          locked: false
        };
      })
      .filter((m) => m.status !== "nonaktif")
      .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999));
  } catch (err) {
    console.warn("Fallback preview materi:", err.code || err.message);
    return [];
  }
}


// =============================================================================
// TAHAP 3 — CONTENTS (LIBRARY, TODAY, TOOLS), TESTIMONIALS & FAQS
// =============================================================================

/**
 * Mengambil konten sesuai hak akses Security Rules:
 * - Member aktif / Super Admin: semua konten (publik + member_only)
 * - Pengunjung publik: hanya dokumen dengan akses == "publik"
 */
export async function fetchContentsForUser(isMemberOrAdmin = false) {
  try {
    const colRef = collection(db, "contents");
    const q = isMemberOrAdmin ? colRef : query(colRef, where("akses", "==", "publik"));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(b.tanggal || "").localeCompare(String(a.tanggal || "")));
  } catch (err) {
    console.warn("Info baca contents:", err.code || err.message);
    return [];
  }
}

export async function fetchAllContentsAdmin() {
  const snap = await getDocs(collection(db, "contents"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(b.tanggal || "").localeCompare(String(a.tanggal || "")) || String(b.id).localeCompare(String(a.id)));
}

export async function saveContentDoc(contentId, data, isNew = false) {
  const payload = {
    panel: ["library", "today", "tools"].includes(data.panel) ? data.panel : "library",
    judul: data.judul || "",
    ringkasan: data.ringkasan || "",
    isi: data.isi || "",
    cover_url: data.cover_url || "",
    link: data.link || "",
    kategori: data.kategori || "Umum",
    akses: data.akses === "member_only" ? "member_only" : "publik",
    status: data.status === "draft" ? "draft" : "terbit",
    tanggal: data.tanggal || new Date().toISOString().slice(0, 10),
    updated_at: serverTimestamp()
  };
  if (isNew) {
    payload.created_at = serverTimestamp();
  }
  await setDoc(doc(db, "contents", contentId), payload, { merge: true });
}

export async function deleteContentDoc(contentId) {
  await deleteDoc(doc(db, "contents", contentId));
}

// --- TESTIMONIALS ---

export async function fetchAllTestimonialsAdmin() {
  const snap = await getDocs(collection(db, "testimonials"));
  const rank = { pending: 0, terbit: 1, sembunyi: 2 };
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || String(b.tanggal || "").localeCompare(String(a.tanggal || "")));
}

/**
 * Member aktif mengirim testimoni baru (wajib status: 'pending' sesuai Firestore Security Rules).
 */
export async function submitMemberTestimonial({ nama, asal, isi, email }) {
  const docId = `TST-${Date.now().toString(36).toUpperCase()}`;
  await setDoc(doc(db, "testimonials", docId), {
    nama: String(nama || "").trim(),
    asal: String(asal || "").trim() || "Member Asix",
    isi: String(isi || "").trim(),
    email: String(email || "").trim().toLowerCase(),
    status: "pending",
    tanggal: new Date().toISOString().slice(0, 10),
    created_at: serverTimestamp()
  });
  return docId;
}

export async function saveTestimonialAdmin(testiId, data, isNew = false) {
  const targetStatus = ["pending", "terbit", "sembunyi"].includes(data.status) ? data.status : "terbit";
  const ref = doc(db, "testimonials", testiId);
  const basePayload = {
    nama: data.nama || "",
    asal: data.asal || "Member Asix",
    isi: data.isi || "",
    email: data.email || "",
    tanggal: data.tanggal || new Date().toISOString().slice(0, 10),
    updated_at: serverTimestamp()
  };

  // Cek apakah dokumen sudah ada. Sesuai Firestore Security Rules:
  // operasi CREATE mensyaratkan status == 'pending', sedangkan UPDATE diizinkan penuh untuk super_admin.
  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
  } catch {
    exists = false;
  }

  if (!exists) {
    await setDoc(ref, {
      ...basePayload,
      status: "pending",
      created_at: serverTimestamp()
    });
    if (targetStatus !== "pending") {
      await updateDoc(ref, {
        status: targetStatus,
        updated_at: serverTimestamp()
      });
    }
  } else {
    await setDoc(
      ref,
      {
        ...basePayload,
        status: targetStatus
      },
      { merge: true }
    );
  }
}

export async function updateTestimonialStatus(testiId, status) {
  await updateDoc(doc(db, "testimonials", testiId), {
    status,
    updated_at: serverTimestamp()
  });
}

export async function deleteTestimonialDoc(testiId) {
  await deleteDoc(doc(db, "testimonials", testiId));
}

// --- FAQS ---

export async function fetchAllFaqs() {
  const snap = await getDocs(collection(db, "faqs"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999) || String(a.id).localeCompare(String(b.id)));
}

export async function saveFaqDoc(faqId, data, isNew = false) {
  const payload = {
    modul_id: String(data.modul_id || "").trim(),
    pertanyaan: data.pertanyaan || "",
    jawaban: data.jawaban || "",
    urutan: Number(data.urutan) || 1,
    status: data.status === "nonaktif" ? "nonaktif" : "aktif",
    updated_at: serverTimestamp()
  };
  if (isNew) {
    payload.created_at = serverTimestamp();
  }
  await setDoc(doc(db, "faqs", faqId), payload, { merge: true });
}

export async function deleteFaqDoc(faqId) {
  await deleteDoc(doc(db, "faqs", faqId));
}


// =============================================================================
// TAHAP 4 — ASIX STORE: PRODUCTS & ORDERS (PATUH FIRESTORE SECURITY RULES)
// =============================================================================

export async function fetchAllProducts() {
  const snap = await getDocs(collection(db, "products"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (Number(a.urutan) || 999) - (Number(b.urutan) || 999) || String(a.id).localeCompare(String(b.id)));
}

export async function saveProductDoc(productId, data, isNew = false) {
  const payload = {
    nama: data.nama || "",
    kategori: data.kategori || "Produk Digital",
    deskripsi: data.deskripsi || "",
    fitur_list: Array.isArray(data.fitur_list) ? data.fitur_list : [],
    cover_url: data.cover_url || "",
    harga_normal: Number(data.harga_normal) || 0,
    harga_promo: Number(data.harga_promo) || 0,
    checkout_mode: data.checkout_mode === "external" ? "external" : "internal",
    external_url: data.external_url || "",
    akses_url: data.akses_url || "",
    modul_id_terkait: data.modul_id_terkait || "",
    urutan: Number(data.urutan) || 1,
    status: data.status === "nonaktif" ? "nonaktif" : "aktif",
    updated_at: serverTimestamp()
  };
  // Jaga kompatibilitas penuh dengan produk lama (tidak menimpa field yang tidak dikirim)
  if (data.infografis_url !== undefined) {
    payload.infografis_url = String(data.infografis_url || "").trim();
  }
  if (isNew) {
    payload.created_at = serverTimestamp();
  }
  await setDoc(doc(db, "products", productId), payload, { merge: true });
}

export async function deleteProductDoc(productId) {
  await deleteDoc(doc(db, "products", productId));
}

/**
 * Membuat pesanan baru dari Checkout Publik / Member (allow create: if true).
 */
export async function createStoreOrder(orderId, data) {
  const cleanId = String(orderId || "").trim().toUpperCase();
  if (!cleanId) throw new Error("Kode pesanan tidak valid.");

  const payload = {
    order_id: cleanId,
    sumber: data.sumber === "pos" ? "pos" : "online",
    pembeli_nama: String(data.pembeli_nama || "").trim(),
    pembeli_email: String(data.pembeli_email || "").trim().toLowerCase(),
    pembeli_wa: String(data.pembeli_wa || "").trim(),
    catatan: String(data.catatan || "").trim(),
    items: Array.isArray(data.items) ? data.items : [],
    subtotal: Number(data.subtotal) || 0,
    diskon: Number(data.diskon) || 0,
    total: Number(data.total) || 0,
    metode_bayar: data.metode_bayar || "qris",
    bayar_tunai: Number(data.bayar_tunai) || 0,
    kembalian: Number(data.kembalian) || 0,
    bukti_url: data.bukti_url || "",
    status: data.status || "menunggu_verifikasi",
    tanggal: new Date().toISOString().slice(0, 10),
    created_at: serverTimestamp(),
    updated_at: serverTimestamp()
  };

  await setDoc(doc(db, "orders", cleanId), payload);
  return { id: cleanId, ...payload };
}

/**
 * Melacak pesanan publik berdasarkan kode persis (direct getDoc, allow get: if true).
 */
export async function fetchOrderByCode(orderCode) {
  const cleanId = String(orderCode || "").trim().toUpperCase();
  if (!cleanId) return null;
  const snap = await getDoc(doc(db, "orders", cleanId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * Membaca riwayat pesanan milik member yang sedang login (allow list untuk pemilik email).
 */
export async function fetchMyOrders(email) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return [];
  try {
    const q = query(collection(db, "orders"), where("pembeli_email", "==", normalized));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => {
        const msA = typeof a.created_at?.toMillis === "function" ? a.created_at.toMillis() : 0;
        const msB = typeof b.created_at?.toMillis === "function" ? b.created_at.toMillis() : 0;
        return msB - msA || String(b.id).localeCompare(String(a.id));
      });
  } catch (err) {
    console.warn("Info baca riwayat pesanan:", err.code || err.message);
    return [];
  }
}


// =============================================================================
// TAHAP 5 — SUPER ADMIN ORDERS & KASIR POS MANUAL
// =============================================================================

export async function fetchAllOrdersAdmin() {
  const snap = await getDocs(collection(db, "orders"));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => {
      const msA = typeof a.created_at?.toMillis === "function" ? a.created_at.toMillis() : 0;
      const msB = typeof b.created_at?.toMillis === "function" ? b.created_at.toMillis() : 0;
      return msB - msA || String(b.tanggal || "").localeCompare(String(a.tanggal || "")) || String(b.id).localeCompare(String(a.id));
    });
}

export async function updateOrderStatusAdmin(orderId, status) {
  const allowed = ["menunggu_verifikasi", "diproses", "selesai", "dibatalkan"];
  const safeStatus = allowed.includes(status) ? status : "diproses";
  await updateDoc(doc(db, "orders", orderId), {
    status: safeStatus,
    updated_at: serverTimestamp()
  });
}

export async function deleteOrderDoc(orderId) {
  await deleteDoc(doc(db, "orders", orderId));
}


// =============================================================================
// V6 — ANALYTICS, LOG AKTIVITAS & COUNTER TRAFIK (HEMAT KUOTA & FAIL-SAFE)
// =============================================================================

export async function logAnalyticsEvent(payload) {
  try {
    await addDoc(collection(db, "analytics_events"), {
      ...payload,
      created_at: serverTimestamp()
    });
  } catch (err) {
    // Fail-safe: jangan pernah ganggu pengalaman user bila Rules belum diupdate
    console.debug("Analytics event skipped:", err.code || err.message);
  }
}

export async function incrementTrafficSummary(isMember = false) {
  try {
    const ref = doc(db, "analytics_summary", "global");
    await setDoc(
      ref,
      {
        total_visits: increment(1),
        ...(isMember ? { member_visits: increment(1) } : { public_visits: increment(1) }),
        updated_at: serverTimestamp()
      },
      { merge: true }
    );
  } catch (err) {
    console.debug("Traffic summary skipped:", err.code || err.message);
  }
}

export async function fetchTrafficSummary() {
  try {
    const snap = await getDoc(doc(db, "analytics_summary", "global"));
    if (!snap.exists()) return { total_visits: 0, public_visits: 0, member_visits: 0 };
    const d = snap.data();
    return {
      total_visits: Number(d.total_visits) || 0,
      public_visits: Number(d.public_visits) || 0,
      member_visits: Number(d.member_visits) || 0
    };
  } catch (err) {
    return { total_visits: 0, public_visits: 0, member_visits: 0 };
  }
}

export async function fetchAnalyticsEventsAdmin() {
  const snap = await getDocs(collection(db, "analytics_events"));
  return snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
        created_ms: typeof data.created_at?.toMillis === "function" ? data.created_at.toMillis() : 0
      };
    })
    .sort((a, b) => (b.created_ms || 0) - (a.created_ms || 0));
}

export {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  increment,
  query,
  where,
  serverTimestamp,
  onAuthStateChanged
};
