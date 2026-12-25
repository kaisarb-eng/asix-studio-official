// =============================================================================
// ASIX STUDIO OFFICIAL — Abstraksi Upload & Kompresi Gambar (Cloudinary)
// Semua upload gambar melewati 1 fungsi terpusat: uploadImageToStorage(file)
// =============================================================================

import { CLOUDINARY_CONFIG } from "./config.js";

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar dari perangkat."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("File yang dipilih bukan gambar yang valid."));
      img.onload = () => resolve(img);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Mengompresi gambar di browser agar ringan (< 200 KB) sebelum dikirim ke Cloudinary.
 */
export async function compressImageClientSide(
  file,
  maxWidth = CLOUDINARY_CONFIG.maxWidthPx,
  maxSizeKB = CLOUDINARY_CONFIG.maxFileSizeKB
) {
  if (!file || !file.type.startsWith("image/")) {
    throw new Error("Harap pilih file gambar (JPG, PNG, atau WebP).");
  }

  const img = await loadImageFromFile(file);
  let targetWidth = img.naturalWidth || img.width;
  let targetHeight = img.naturalHeight || img.height;

  if (targetWidth > maxWidth) {
    const ratio = maxWidth / targetWidth;
    targetWidth = maxWidth;
    targetHeight = Math.round(targetHeight * ratio);
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const maxBytes = maxSizeKB * 1024;
  let mimeType = "image/webp";
  let quality = 0.82;
  let blob = await canvasToBlob(canvas, mimeType, quality);

  // Fallback ke JPEG jika browser lama tidak mendukung encoding WebP
  if (!blob || blob.type !== "image/webp") {
    mimeType = "image/jpeg";
    blob = await canvasToBlob(canvas, mimeType, quality);
  }

  // Turunkan kualitas bertahap bila ukuran masih di atas target maxSizeKB
  while (blob && blob.size > maxBytes && quality > 0.35) {
    quality = Number((quality - 0.12).toFixed(2));
    blob = await canvasToBlob(canvas, mimeType, quality);
  }

  // Jika masih besar, perkecil dimensi 75% sekali lagi
  if (blob && blob.size > maxBytes && targetWidth > 720) {
    canvas.width = Math.round(targetWidth * 0.75);
    canvas.height = Math.round(targetHeight * 0.75);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    blob = await canvasToBlob(canvas, mimeType, 0.72);
  }

  if (!blob) {
    throw new Error("Proses kompresi gambar gagal di browser.");
  }

  const ext = mimeType === "image/webp" ? "webp" : "jpg";
  const baseName = (file.name || "asix-upload").replace(/\.[^.]+$/, "");
  return new File([blob], `${baseName}.${ext}`, { type: mimeType });
}

/**
 * Fungsi terpusat untuk upload gambar ke Cloudinary Unsigned Preset.
 */
export async function uploadImageToStorage(file) {
  const originalBytes = file.size;
  const compressedFile = await compressImageClientSide(file);
  const compressedBytes = compressedFile.size;

  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/image/upload`;
  const formData = new FormData();
  formData.append("file", compressedFile);
  formData.append("upload_preset", CLOUDINARY_CONFIG.uploadPreset);

  const response = await fetch(endpoint, {
    method: "POST",
    body: formData
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const msg = payload?.error?.message || `HTTP ${response.status} dari Cloudinary`;
    throw new Error(`Upload Cloudinary gagal: ${msg}`);
  }

  return {
    url: payload.secure_url,
    publicId: payload.public_id,
    width: payload.width,
    height: payload.height,
    format: payload.format,
    originalBytes,
    compressedBytes,
    uploadedBytes: payload.bytes
  };
}
