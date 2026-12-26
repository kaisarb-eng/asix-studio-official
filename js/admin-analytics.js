// =============================================================================
// ASIX STUDIO OFFICIAL — Modul Super Admin: Log Aktivitas & Dashboard Trafik (V6)
// Filter Durasi (Hari Ini, 7 Hari, 30 Hari, Custom Dari-Sampai), 4 KPI,
// 2 Grafik Batang Harian, Modul Teratas, Top Member, & Klik Beli per Produk/Modul
// =============================================================================

import {
  fetchAnalyticsEventsAdmin,
  fetchAllModuls,
  fetchAllProducts,
  fetchTrafficSummary
} from "./firebase.js";
import { getLocalDateIso } from "./analytics.js";
import { escapeHtml, formatDateShort, showToast } from "./utils.js";

const FIRESTORE_RULES_ADDON = `    // 11. Analytics Summary (Counter kunjungan publik opsional di Home)
    match /analytics_summary/{docId} {
      allow read, create, update: if true;
      allow delete: if isSuperAdmin();
    }

    // 12. Analytics Events (Log Aktivitas & Trafik: publik/member tulis, hanya Super Admin baca/hapus)
    match /analytics_events/{eventId} {
      allow create: if true;
      allow read, update, delete: if isSuperAdmin();
    }`;

function shiftDateIso(daysDelta) {
  const d = new Date();
  d.setDate(d.getDate() + daysDelta);
  return getLocalDateIso(d);
}

function buildDateRangeList(fromIso, toIso) {
  const result = [];
  const start = new Date(`${fromIso}T00:00:00`);
  const end = new Date(`${toIso}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [getLocalDateIso()];
  }
  const cur = new Date(start);
  let guard = 0;
  while (cur <= end && guard < 90) {
    result.push(getLocalDateIso(cur));
    cur.setDate(cur.getDate() + 1);
    guard += 1;
  }
  return result;
}

const analyticsState = {
  preset: "7d", // today | 7d | 30d | custom
  fromDate: shiftDateIso(-6),
  toDate: getLocalDateIso(),
  events: [],
  moduls: [],
  products: [],
  summary: { total_visits: 0, public_visits: 0, member_visits: 0 }
};

export async function renderAnalyticsAdminTab(panelEl) {
  panelEl.innerHTML = `
    <div class="page-loading" style="min-height:240px;">
      <div class="spinner"></div>
      <p>Memuat Log Aktivitas &amp; Laporan Trafik...</p>
    </div>
  `;

  try {
    const [events, moduls, products, summary] = await Promise.all([
      fetchAnalyticsEventsAdmin(),
      fetchAllModuls(),
      fetchAllProducts(),
      fetchTrafficSummary()
    ]);

    analyticsState.events = events;
    analyticsState.moduls = moduls;
    analyticsState.products = products;
    analyticsState.summary = summary;

    paintAnalyticsView(panelEl);
  } catch (err) {
    const isPerm = String(err.code || err.message || "").includes("permission");
    panelEl.innerHTML = `
      <div class="form-section">
        <span class="eyebrow-pill">🔒 Konfigurasi 1x di Firebase Rules</span>
        <h2 style="margin-top:10px;">Aktifkan Akses Log Aktivitas &amp; Trafik</h2>
        <p class="admin-sub" style="margin-bottom:14px;">
          ${
            isPerm
              ? "Firestore Security Rules Anda belum menyertakan izin untuk koleksi baru <code>analytics_events</code> dan <code>analytics_summary</code>. Tambahkan 2 blok aturan berikut ke <strong>Firebase Console → Cloud Firestore → Rules</strong> lalu klik <strong>Publish</strong>."
              : `Gagal memuat data log aktivitas: ${escapeHtml(err.message)}`
          }
        </p>
        <pre class="rules-code-preview">${escapeHtml(FIRESTORE_RULES_ADDON)}</pre>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;">
          <button type="button" class="btn btn-primary btn-sm" id="btnCopyRulesAddon">📋 Salin 2 Blok Rules Ini</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnRetryAnalyticsLoad">🔄 Cek Ulang Setelah Publish</button>
        </div>
      </div>
    `;

    document.getElementById("btnCopyRulesAddon")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(FIRESTORE_RULES_ADDON);
        showToast("Blok Security Rules berhasil disalin! Tempel tepat sebelum 2 kurung kurawal penutup di Firebase Rules.", "success", 4500);
      } catch {
        showToast("Silakan blok teks rules secara manual untuk menyalin.", "info");
      }
    });

    document.getElementById("btnRetryAnalyticsLoad")?.addEventListener("click", () => {
      renderAnalyticsAdminTab(panelEl);
    });
  }
}

function paintAnalyticsView(panelEl) {
  const from = analyticsState.fromDate;
  const to = analyticsState.toDate;
  const dates = buildDateRangeList(from, to);

  // Filter events by chosen date range
  const inRange = analyticsState.events.filter((ev) => {
    const d = String(ev.date || "");
    return d >= from && d <= to;
  });

  // KPI metrics
  const visitEvents = inRange.filter((e) => e.type === "visit");
  const publicVisits = visitEvents.filter((e) => e.visitor_type !== "member").length;
  const memberVisits = visitEvents.filter((e) => e.visitor_type === "member").length;
  const totalVisitsRange = visitEvents.length;

  const loginEvents = inRange.filter((e) => e.type === "login");
  const uniqueActiveMembers = new Set(
    inRange.filter((e) => e.visitor_type === "member" && e.user_email).map((e) => e.user_email)
  ).size;

  const clickEvents = inRange.filter((e) => e.type !== "visit" && e.type !== "login");
  const buyEvents = inRange.filter((e) => e.type === "buy_click" || e.type === "order_created");

  // Daily series for 2 Bar Charts
  const dailyVisitsPub = new Map(dates.map((d) => [d, 0]));
  const dailyVisitsMbr = new Map(dates.map((d) => [d, 0]));
  const dailyClicks = new Map(dates.map((d) => [d, 0]));

  for (const ev of inRange) {
    const d = ev.date;
    if (!dailyClicks.has(d)) continue;
    if (ev.type === "visit") {
      if (ev.visitor_type === "member") {
        dailyVisitsMbr.set(d, (dailyVisitsMbr.get(d) || 0) + 1);
      } else {
        dailyVisitsPub.set(d, (dailyVisitsPub.get(d) || 0) + 1);
      }
    } else if (ev.type !== "login") {
      dailyClicks.set(d, (dailyClicks.get(d) || 0) + 1);
    }
  }

  const maxDailyVisit = Math.max(
    1,
    ...dates.map((d) => (dailyVisitsPub.get(d) || 0) + (dailyVisitsMbr.get(d) || 0))
  );
  const maxDailyClick = Math.max(1, ...dates.map((d) => dailyClicks.get(d) || 0));

  // Ranking 1: Modul & Halaman Teratas
  const topTargetMap = new Map();
  for (const ev of inRange) {
    if (["modul_view", "materi_view", "content_view"].includes(ev.type)) {
      const key = ev.target_label || ev.target_id || "Lainnya";
      topTargetMap.set(key, (topTargetMap.get(key) || 0) + 1);
    }
  }
  const topTargets = [...topTargetMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const maxTargetCount = Math.max(1, ...(topTargets.map((t) => t[1])));

  // Ranking 2: Top Member Teraktif
  const memberActionMap = new Map();
  for (const ev of inRange) {
    if (ev.visitor_type === "member" && ev.user_email) {
      const prev = memberActionMap.get(ev.user_email) || { name: ev.user_name || ev.user_email, count: 0 };
      prev.count += 1;
      memberActionMap.set(ev.user_email, prev);
    }
  }
  const topMembers = [...memberActionMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Ranking 3: Klik Beli per Modul / Produk
  const buyByTarget = new Map();
  let otherBuys = 0;
  const catalogItems = [
    ...analyticsState.moduls.map((m) => ({ id: m.id, name: m.nama_modul })),
    ...analyticsState.products.map((p) => ({ id: p.id, name: p.nama }))
  ];
  const catalogIdSet = new Set(catalogItems.map((i) => i.id));

  for (const ev of buyEvents) {
    if (ev.target_id && catalogIdSet.has(ev.target_id)) {
      buyByTarget.set(ev.target_id, (buyByTarget.get(ev.target_id) || 0) + 1);
    } else {
      otherBuys += 1;
    }
  }

  const buyRankingRows = catalogItems
    .map((item) => ({ ...item, count: buyByTarget.get(item.id) || 0 }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const labelStep = dates.length > 16 ? Math.ceil(dates.length / 8) : dates.length > 10 ? 2 : 1;

  panelEl.innerHTML = `
    <div class="admin-header-row">
      <div>
        <h2>📈 Log Aktivitas &amp; Laporan Trafik</h2>
        <p class="admin-sub" style="margin-bottom:0;">
          Pantau kunjungan publik, keaktifan member, modul favorit, dan klik beli. Total kunjungan kumulatif: <strong>${analyticsState.summary.total_visits.toLocaleString("id-ID")}</strong>.
        </p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" id="btnRefreshAnalytics">🔄 Muat Ulang</button>
    </div>

    <!-- Filter Durasi (Persis Gaya Asix Academy) -->
    <div class="analytics-filter-bar">
      <div class="filter-chips">
        <button type="button" class="filter-chip ${analyticsState.preset === "today" ? "active" : ""}" data-ana-preset="today">Hari Ini</button>
        <button type="button" class="filter-chip ${analyticsState.preset === "7d" ? "active" : ""}" data-ana-preset="7d">7 Hari</button>
        <button type="button" class="filter-chip ${analyticsState.preset === "30d" ? "active" : ""}" data-ana-preset="30d">30 Hari</button>
      </div>
      <form id="formAnaDateRange" class="date-range-form">
        <label>Dari: <input id="inpAnaFrom" type="date" value="${escapeHtml(from)}" required /></label>
        <label>Sampai: <input id="inpAnaTo" type="date" value="${escapeHtml(to)}" required /></label>
        <button type="submit" class="btn btn-primary btn-xs">Terapkan</button>
      </form>
    </div>

    <!-- 4 KPI Cards dengan Aksen Warna -->
    <div class="kpi-accent-grid">
      <div class="kpi-card kpi-orange">
        <small>TOTAL KUNJUNGAN</small>
        <strong>${totalVisitsRange}</strong>
        <span>Publik: ${publicVisits} • Member: ${memberVisits}</span>
      </div>
      <div class="kpi-card kpi-blue">
        <small>TOTAL KLIK &amp; AKSI</small>
        <strong>${clickEvents.length}</strong>
        <span>Buka modul, materi &amp; konten</span>
      </div>
      <div class="kpi-card kpi-green">
        <small>MEMBER AKTIF / LOGIN</small>
        <strong>${uniqueActiveMembers}</strong>
        <span>Total login: ${loginEvents.length}x</span>
      </div>
      <div class="kpi-card kpi-purple">
        <small>KLIK BELI &amp; CHECKOUT</small>
        <strong>${buyEvents.length}</strong>
        <span>Academy + Asix Store</span>
      </div>
    </div>

    <!-- 2 Grafik Batang Harian -->
    <div class="charts-grid-2">
      <div class="chart-card">
        <div class="chart-card-head">
          <div>
            <h3>Kunjungan per Hari (Publik vs Member)</h3>
            <small>Sesi kunjungan unik per tanggal</small>
          </div>
          <div class="chart-legend">
            <span><i class="leg-dot leg-pub"></i> Publik</span>
            <span><i class="leg-dot leg-mbr"></i> Member</span>
          </div>
        </div>
        <div class="bar-chart-stage">
          ${dates
            .map((d, idx) => {
              const pub = dailyVisitsPub.get(d) || 0;
              const mbr = dailyVisitsMbr.get(d) || 0;
              const tot = pub + mbr;
              const hPub = Math.round((pub / maxDailyVisit) * 100);
              const hMbr = Math.round((mbr / maxDailyVisit) * 100);
              const showLbl = idx % labelStep === 0 || idx === dates.length - 1;
              return `
                <div class="bar-col" title="${d}: ${pub} Publik, ${mbr} Member (Total ${tot})">
                  <div class="bar-stack-track">
                    <div class="bar-seg bar-seg-mbr" style="height:${hMbr}%;"></div>
                    <div class="bar-seg bar-seg-pub" style="height:${hPub}%;"></div>
                  </div>
                  <span class="bar-lbl">${showLbl ? d.slice(5) : ""}</span>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>

      <div class="chart-card">
        <div class="chart-card-head">
          <div>
            <h3>Aktivitas &amp; Klik per Hari</h3>
            <small>Semua aksi non-login &amp; non-kunjungan</small>
          </div>
          <span class="code-chip">Maks: ${maxDailyClick}</span>
        </div>
        <div class="bar-chart-stage">
          ${dates
            .map((d, idx) => {
              const val = dailyClicks.get(d) || 0;
              const pct = Math.round((val / maxDailyClick) * 100);
              const showLbl = idx % labelStep === 0 || idx === dates.length - 1;
              return `
                <div class="bar-col" title="${d}: ${val} aksi">
                  <div class="bar-stack-track">
                    <div class="bar-seg bar-seg-click" style="height:${pct}%;"></div>
                  </div>
                  <span class="bar-lbl">${showLbl ? d.slice(5) : ""}</span>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    </div>

    <!-- 3 Kartu Ranking -->
    <div class="rankings-grid-3">
      <div class="ranking-card">
        <h3>🏆 Modul &amp; Konten Teratas</h3>
        ${
          topTargets.length === 0
            ? `<p class="ranking-empty">Belum ada aktivitas buka modul/konten pada periode ini.</p>`
            : topTargets
                .map(([label, cnt]) => `
                  <div class="rank-bar-item">
                    <div class="rank-bar-meta">
                      <span>${escapeHtml(label)}</span>
                      <strong>${cnt}</strong>
                    </div>
                    <div class="progress-bar-track">
                      <div class="progress-bar-fill" style="width:${Math.round((cnt / maxTargetCount) * 100)}%;"></div>
                    </div>
                  </div>
                `)
                .join("")
        }
      </div>

      <div class="ranking-card">
        <h3>🔥 Top Member Teraktif</h3>
        ${
          topMembers.length === 0
            ? `<p class="ranking-empty">Belum ada aktivitas member pada periode ini.</p>`
            : topMembers
                .map((m, i) => `
                  <div class="rank-member-row">
                    <span class="rank-num-circle rank-${i + 1}">${i + 1}</span>
                    <span class="rank-member-name">${escapeHtml(m.name)}</span>
                    <strong>${m.count} aksi</strong>
                  </div>
                `)
                .join("")
        }
      </div>

      <div class="ranking-card">
        <h3>🛒 Klik Beli per Modul / Produk</h3>
        ${
          buyRankingRows.length === 0
            ? `<p class="ranking-empty">Belum ada katalog modul/produk.</p>`
            : `
              <div class="rank-buy-list">
                ${buyRankingRows
                  .map((item) => `
                    <div class="rank-buy-row">
                      <span class="code-chip">${escapeHtml(item.id)}</span>
                      <span class="rank-buy-name">${escapeHtml(item.name)}</span>
                      <strong>${item.count}</strong>
                    </div>
                  `)
                  .join("")}
                ${otherBuys > 0 ? `<div class="rank-buy-row rank-buy-other"><span>Klik beli / checkout lainnya</span><strong>${otherBuys}</strong></div>` : ""}
              </div>
            `
        }
      </div>
    </div>

    <!-- Riwayat Aktivitas Terbaru (15 Baris Terakhir) -->
    <div class="form-section" style="margin-top:18px;margin-bottom:0;">
      <h3>🕒 Aktivitas Terbaru (${Math.min(15, inRange.length)} dari ${inRange.length} log)</h3>
      ${
        inRange.length === 0
          ? `<p class="ranking-empty" style="margin:0;">Belum ada log aktivitas tercatat pada rentang tanggal ini.</p>`
          : `
            <div class="activity-feed-list">
              ${inRange
                .slice(0, 15)
                .map((ev) => `
                  <div class="activity-feed-row">
                    <span class="code-chip">${escapeHtml(ev.type || "aksi")}</span>
                    <span class="pill-status ${ev.visitor_type === "member" ? "pill-aktif" : "pill-preview"}">
                      ${ev.visitor_type === "member" ? "Member" : "Publik"}
                    </span>
                    <strong class="activity-user">${escapeHtml(ev.user_name || "Pengunjung")}</strong>
                    <span class="activity-target">${escapeHtml(ev.target_label || ev.target_id || "")}</span>
                    <small class="activity-time">${escapeHtml(formatDateShort(ev.created_at) || ev.date)}</small>
                  </div>
                `)
                .join("")}
            </div>
          `
      }
    </div>
  `;

  document.getElementById("btnRefreshAnalytics")?.addEventListener("click", () => {
    renderAnalyticsAdminTab(panelEl);
  });

  panelEl.querySelectorAll("[data-ana-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.dataset.anaPreset;
      analyticsState.preset = p;
      analyticsState.toDate = getLocalDateIso();
      if (p === "today") analyticsState.fromDate = analyticsState.toDate;
      else if (p === "7d") analyticsState.fromDate = shiftDateIso(-6);
      else if (p === "30d") analyticsState.fromDate = shiftDateIso(-29);
      paintAnalyticsView(panelEl);
    });
  });

  document.getElementById("formAnaDateRange")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = document.getElementById("inpAnaFrom").value;
    const t = document.getElementById("inpAnaTo").value;
    if (!f || !t || f > t) {
      showToast("Rentang tanggal tidak valid (Dari harus <= Sampai).", "error");
      return;
    }
    analyticsState.preset = "custom";
    analyticsState.fromDate = f;
    analyticsState.toDate = t;
    paintAnalyticsView(panelEl);
  });
}
