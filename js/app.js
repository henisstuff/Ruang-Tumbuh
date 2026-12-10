/* =====================================================================
   RUANG TUMBUH — logika aplikasi
   Struktur sama dengan versi awal; bagian yang diperbaiki diberi
   komentar "FIX:" supaya mudah dicari.
   ===================================================================== */

/* =====================================================================
   0. UTILITAS
   ===================================================================== */

// FIX: semua teks dari pengguna/API dilewatkan ke esc() sebelum masuk innerHTML
function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// FIX: id yang dipakai di onclick hanya boleh huruf/angka/-/_ (mencegah injeksi lewat file import)
function cleanId(id, prefix) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id)
    ? id
    : `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const arr = (v) => (Array.isArray(v) ? v : []);
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

const MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function getTodayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getRelativeDateStr(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return getTodayStr(d);
}

function daysBetween(aStr, bStr) {
  const a = new Date(aStr + 'T00:00:00');
  const b = new Date(bStr + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}

function formatRp(n) {
  const v = Number(n || 0);
  return (v < 0 ? '−Rp ' : 'Rp ') + Math.abs(v).toLocaleString('id-ID');
}

function fmtClock(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function fmtDur(sec) {
  return `${Math.floor(sec / 60)} mnt ${sec % 60} dtk`;
}

// FIX: pace tidak lagi bisa tampil 5'60"
function fmtPace(minPerKm) {
  if (!Number.isFinite(minPerKm) || minPerKm <= 0) return `--'--"`;
  let totalSec = Math.round(minPerKm * 60);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}'${String(s).padStart(2, '0')}"`;
}

function showToast(msg) {
  const box = document.getElementById('toast-container');
  if (!box) return;
  const item = document.createElement('div');
  item.className = 'bg-cobalt text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-lg text-center border border-white/25 animate-pop';
  item.textContent = msg;
  while (box.children.length >= 2) box.firstElementChild.remove(); // maksimal 2 toast sekaligus
  box.appendChild(item);
  setTimeout(() => {
    item.style.opacity = '0';
    item.style.transition = 'opacity 0.25s';
    setTimeout(() => item.remove(), 250);
  }, 2800);
}

function emptyState(text) {
  return `<p class="text-[11px] text-inkMuted text-center py-3">${esc(text)}</p>`;
}

/* =====================================================================
   1. PWA: SERVICE WORKER, INSTALL & NOTIFIKASI
   ===================================================================== */
let deferredInstallPrompt = null;
let swReg = null;
const DEV_MODE = new URLSearchParams(location.search).has('dev');

// FIX: manifest & ikon sekarang file sungguhan (manifest.json, icons/).
// Service worker membuat aplikasi bisa dibuka offline dan dipakai untuk notifikasi.
async function initPwa() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    try {
      swReg = await navigator.serviceWorker.register('sw.js');
    } catch (e) {
      console.warn('Service worker gagal didaftarkan:', e);
    }
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    document.getElementById('btn-pwa-install')?.classList.remove('hidden');
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    document.getElementById('btn-pwa-install')?.classList.add('hidden');
    showToast('📲 Ruang Tumbuh terpasang di layar utama!');
  });
}

async function triggerPwaInstall() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  document.getElementById('btn-pwa-install')?.classList.add('hidden');
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

// FIX: di Android, `new Notification()` ditolak browser. Notifikasi harus lewat service worker.
async function showAppNotification(title, body) {
  try {
    const reg = swReg || (navigator.serviceWorker && (await navigator.serviceWorker.getRegistration()));
    if (reg) {
      await reg.showNotification(title, {
        body,
        icon: 'icons/icon-192.png',
        badge: 'icons/icon-192.png',
        tag: 'ruang-tumbuh-sholat',
        renotify: true
      });
      return;
    }
  } catch (e) { /* lanjut ke cara lama */ }
  try { new Notification(title, { body }); } catch (e) { /* tidak didukung */ }
}

/* =====================================================================
   2. STATE, DATA BAWAAN & PENYIMPANAN
   ===================================================================== */
const STORAGE_KEY = 'ruang_tumbuh_cafe_v1';
const SURAH_CACHE_KEY = 'ruang_tumbuh_surah_list_v1';

const SEED_HAFALAN = {
  id: 'haf-ikhlas',
  title: 'QS. Al-Ikhlas',
  category: 'Surat Pendek',
  sourceKey: 'surah:112',
  verses: [
    { num: 1, arabic: 'قُلْ هُوَ اللَّهُ أَحَدٌ', latin: 'Qul huwallāhu aḥad', meaning: 'Katakanlah (Muhammad), "Dialah Allah, Yang Maha Esa."' },
    { num: 2, arabic: 'اللَّهُ الصَّمَدُ', latin: 'Allāhuṣ-ṣamad', meaning: 'Allah tempat meminta segala sesuatu.' },
    { num: 3, arabic: 'لَمْ يَلِدْ وَلَمْ يُولَدْ', latin: 'Lam yalid wa lam yūlad', meaning: '(Allah) tidak beranak dan tidak pula diperanakkan.' },
    { num: 4, arabic: 'وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ', latin: 'Wa lam yakul lahū kufuwan aḥad', meaning: 'Dan tidak ada sesuatu yang setara dengan Dia.' }
  ]
};

// FIX: pengguna baru tidak lagi mendapat saldo/olahraga/berat badan palsu.
// Hanya ada satu dompet "Tunai" Rp 0 dan contoh hafalan Al-Ikhlas.
function defaultState() {
  return {
    schema: 2,
    prayerTimes: { Subuh: '04:16', Dzuhur: '11:50', Ashar: '15:15', Maghrib: '18:03', Isya: '19:17' },
    prayerLocationName: 'Banten (perkiraan)',
    prayerDate: '',
    prayerNotifEnabled: false,
    notifiedPrayers: { date: '', names: [] },
    sholatLogs: {},
    hafalanList: [JSON.parse(JSON.stringify(SEED_HAFALAN))],
    dzikir: { activePresetIdx: 0, target: 33, count: 0, todayDate: getTodayStr(), todayTotal: 0 },
    personalDoa: [],
    customBacaanList: [],
    finance: {
      accounts: [{ id: 'acc-tunai', name: 'Tunai', balance: 0, color: '#D9822B' }],
      transactions: [],
      budgets: [],
      bills: [],
      goals: [],
      wishlist: []
    },
    fisik: { heightCm: 165, voyageIdx: 0, voyageStartKm: 0, workouts: [], weights: [] },
    lastBackupDate: null,
    legacySeedChecked: false
  };
}

let state = defaultState();

// FIX: satu fungsi normalisasi untuk loadState DAN importDataJson.
// Semua bagian dicek tipenya, id dibersihkan, angka dipastikan angka.
function normalizeState(raw) {
  const d = defaultState();
  const r = obj(raw);
  const f = obj(r.finance);
  const fs = obj(r.fisik);
  const dz = obj(r.dzikir);

  const verses = (v) => arr(v).map((x, i) => ({
    num: num(x?.num, i + 1),
    arabic: String(x?.arabic ?? ''),
    latin: String(x?.latin ?? ''),
    meaning: String(x?.meaning ?? ''),
    audio: typeof x?.audio === 'string' && /^https:\/\//.test(x.audio) ? x.audio : ''
  }));

  return {
    schema: 2,
    prayerTimes: { ...d.prayerTimes, ...obj(r.prayerTimes) },
    prayerLocationName: String(r.prayerLocationName || d.prayerLocationName),
    prayerDate: String(r.prayerDate || ''),
    prayerNotifEnabled: !!r.prayerNotifEnabled,
    notifiedPrayers: { date: String(obj(r.notifiedPrayers).date || ''), names: arr(obj(r.notifiedPrayers).names) },
    sholatLogs: obj(r.sholatLogs),
    hafalanList: arr(r.hafalanList ?? d.hafalanList).map(h => ({
      id: cleanId(h?.id, 'haf'),
      title: String(h?.title || 'Hafalan'),
      category: String(h?.category || 'Hafalan'),
      sourceKey: String(h?.sourceKey || ''),
      verses: verses(h?.verses)
    })),
    dzikir: {
      activePresetIdx: Math.min(DZIKIR_PRESETS.length - 1, Math.max(0, num(dz.activePresetIdx))),
      target: [0, 33, 100].includes(num(dz.target, 33)) ? num(dz.target, 33) : 33,
      count: num(dz.count),
      todayDate: String(dz.todayDate || getTodayStr()),
      todayTotal: num(dz.todayTotal)
    },
    personalDoa: arr(r.personalDoa).map(x => ({
      id: cleanId(x?.id, 'doa'),
      title: String(x?.title || ''),
      body: String(x?.body || ''),
      date: String(x?.date || getTodayStr()),
      granted: !!x?.granted,
      grantedDate: x?.grantedDate ? String(x.grantedDate) : null
    })),
    customBacaanList: arr(r.customBacaanList).map(x => ({
      id: cleanId(x?.id, 'cb'),
      mode: x?.mode === 'sunah' ? 'sunah' : 'wajib',
      step: String(x?.step || 'Bacaan Custom'),
      title: String(x?.title || ''),
      arabic: String(x?.arabic || ''),
      latin: String(x?.latin || '-'),
      meaning: String(x?.meaning || '-')
    })),
    finance: {
      accounts: (r.finance ? arr(f.accounts) : d.finance.accounts).map(a => ({
        id: cleanId(a?.id, 'acc'),
        name: String(a?.name || 'Rekening'),
        balance: num(a?.balance),
        color: /^#[0-9A-Fa-f]{6}$/.test(a?.color) ? a.color : '#1456B8'
      })),
      transactions: arr(f.transactions).map(t => ({
        id: cleanId(t?.id, 'tx'),
        type: ['expense', 'income', 'transfer'].includes(t?.type) ? t.type : 'expense',
        amount: Math.abs(num(t?.amount)),
        category: String(t?.category || ''),
        accountId: t?.accountId ? String(t.accountId) : '',
        toAccountId: t?.toAccountId ? String(t.toAccountId) : '',
        billId: t?.billId ? String(t.billId) : '',
        note: String(t?.note || ''),
        date: /^\d{4}-\d{2}-\d{2}$/.test(t?.date) ? t.date : getTodayStr()
      })),
      budgets: arr(f.budgets).map(b => ({ id: cleanId(b?.id, 'bg'), category: String(b?.category || ''), limit: num(b?.limit) })).filter(b => b.limit > 0),
      bills: arr(f.bills).map(b => ({
        id: cleanId(b?.id, 'bl'), name: String(b?.name || ''), amount: num(b?.amount),
        dueDay: Math.min(31, Math.max(1, num(b?.dueDay, 20))), paidMonth: b?.paidMonth ? String(b.paidMonth) : null
      })),
      goals: arr(f.goals).map(g => ({ id: cleanId(g?.id, 'gl'), name: String(g?.name || ''), target: num(g?.target), current: num(g?.current) })).filter(g => g.target > 0),
      wishlist: arr(f.wishlist).map(w => ({ id: cleanId(w?.id, 'wl'), name: String(w?.name || ''), price: num(w?.price) }))
    },
    fisik: {
      heightCm: Math.min(230, Math.max(100, num(fs.heightCm, 165))),
      voyageIdx: Math.min(VOYAGE_ROUTES.length - 1, Math.max(0, num(fs.voyageIdx))),
      voyageStartKm: Math.max(0, num(fs.voyageStartKm)),
      workouts: arr(fs.workouts).map(w => ({
        id: cleanId(w?.id, 'wo'),
        type: String(w?.type || 'Olahraga'),
        duration: Math.max(1, num(w?.duration, 1)),
        durationSec: w?.durationSec ? num(w.durationSec) : null,
        distanceKm: Math.max(0, num(w?.distanceKm)),
        calories: w?.calories == null ? null : num(w.calories),
        feeling: String(w?.feeling || ''),
        date: /^\d{4}-\d{2}-\d{2}$/.test(w?.date) ? w.date : getTodayStr(),
        simulated: !!w?.simulated,
        coords: Array.isArray(w?.coords)
          ? w.coords.filter(p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1])).map(p => [+p[0], +p[1]])
          : null
      })),
      weights: arr(fs.weights)
        .map(w => ({ date: /^\d{4}-\d{2}-\d{2}$/.test(w?.date) ? w.date : getTodayStr(), kg: num(w?.kg) }))
        .filter(w => w.kg > 0)
        .sort((a, b) => a.date.localeCompare(b.date))
    },
    lastBackupDate: r.lastBackupDate ? String(r.lastBackupDate) : null,
    legacySeedChecked: !!r.legacySeedChecked
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      // versi lama menyimpan customBacaanList di luar state; normalizeState sudah membacanya
      state = normalizeState(parsed);
      if (!parsed.schema) state.legacySeedChecked = false;
    } else {
      state = defaultState();
      state.legacySeedChecked = true;
      saveState();
    }
  } catch (e) {
    console.error('Data rusak, memakai data kosong:', e);
    state = defaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error('Save error:', e);
    showToast('⚠️ Gagal menyimpan. Memori browser mungkin penuh — coba Export JSON.');
  }
}

// FIX: versi lama mengisi data contoh (saldo, transaksi, olahraga, berat badan) sebagai data asli.
// Saat pertama kali dibuka di versi ini, tawarkan untuk menghapus data contoh yang belum diubah.
function offerLegacySeedCleanup() {
  if (state.legacySeedChecked) return;
  state.legacySeedChecked = true;
  saveState();

  const f = state.finance;
  const seedAcc = { 'acc-1': ['Bank Utama', 4250000], 'acc-2': ['E-Wallet', 480000], 'acc-3': ['Tabungan', 7500000], 'acc-4': ['Tunai', 220000] };
  const seedWeights = [57.2, 56.6, 56.1];
  const found = {
    tx: f.transactions.filter(t => t.id === 'tx-1' && t.note === 'Kopi susu & roti'),
    acc: f.accounts.filter(a => seedAcc[a.id] && seedAcc[a.id][0] === a.name),
    budgets: f.budgets.filter(b => ['bg-1', 'bg-2'].includes(b.id)),
    bills: f.bills.filter(b => b.id === 'bl-1'),
    goals: f.goals.filter(g => g.id === 'gl-1'),
    wish: f.wishlist.filter(w => w.id === 'wl-1'),
    wo: state.fisik.workouts.filter(w => w.id === 'wo-seed-1'),
    doa: state.personalDoa.filter(d => d.id === 'doa-1' && d.title === 'Kelancaran Ibadah & Rezeki Berkah'),
    wt: state.fisik.weights.length === 3 && state.fisik.weights.every((w, i) => w.kg === seedWeights[i])
  };
  const count = found.tx.length + found.acc.length + found.budgets.length + found.bills.length + found.goals.length + found.wish.length + found.wo.length + found.doa.length + (found.wt ? 3 : 0);
  if (!count) return;

  setTimeout(() => {
    const ok = confirm(
      'Ditemukan data contoh dari versi lama (saldo rekening contoh, transaksi kopi, jalan pagi, berat badan, dll).\n\n' +
      'Hapus data contoh itu? Data yang kamu buat sendiri tidak ikut terhapus.\n\n' +
      'Catatan: rekening contoh (Bank Utama, E-Wallet, Tabungan, Tunai) juga dihapus. Kalau kamu sudah memakainya sungguhan, pilih Batal.'
    );
    if (!ok) return;
    const ids = (list) => new Set(list.map(x => x.id));
    const accIds = ids(found.acc);
    f.transactions = f.transactions.filter(t => !ids(found.tx).has(t.id));
    f.accounts = f.accounts.filter(a => !accIds.has(a.id));
    if (!f.accounts.length) f.accounts.push({ id: 'acc-tunai', name: 'Tunai', balance: 0, color: '#D9822B' });
    f.budgets = f.budgets.filter(b => !ids(found.budgets).has(b.id));
    f.bills = f.bills.filter(b => !ids(found.bills).has(b.id));
    f.goals = f.goals.filter(g => !ids(found.goals).has(g.id));
    f.wishlist = f.wishlist.filter(w => !ids(found.wish).has(w.id));
    state.fisik.workouts = state.fisik.workouts.filter(w => !ids(found.wo).has(w.id));
    state.personalDoa = state.personalDoa.filter(d => !ids(found.doa).has(d.id));
    if (found.wt) state.fisik.weights = [];
    state.fisik.voyageStartKm = 0;
    saveState();
    renderAll();
    showToast('🧹 Data contoh dihapus.');
  }, 600);
}

/* =====================================================================
   3. KONTEN STATIS
   ===================================================================== */
const DZIKIR_PRESETS = [
  { label: 'Subhanallah', arabic: 'سُبْحَانَ اللَّهِ', latin: 'Subḥānallāh', meaning: 'Maha Suci Allah' },
  { label: 'Alhamdulillah', arabic: 'الْحَمْدُ لِلَّهِ', latin: 'Alḥamdulillāh', meaning: 'Segala puji bagi Allah' },
  { label: 'Allahu Akbar', arabic: 'اللَّهُ أَكْبَرُ', latin: 'Allāhu Akbar', meaning: 'Allah Maha Besar' },
  { label: 'Istighfar', arabic: 'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ', latin: 'Astaghfirullāhal-‘aẓīm', meaning: 'Aku memohon ampun kepada Allah Yang Maha Agung' },
  { label: 'Sholawat', arabic: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ', latin: 'Allāhumma ṣalli ‘alā Muḥammad', meaning: 'Ya Allah, limpahkanlah shalawat atas Nabi Muhammad' }
];

const DOA_PILIHAN_DATA = [
  { title: 'Doa Ketenangan Hati & Kelapangan Urusan', arabic: 'رَبِّ اشْرَحْ لِي صَدْرِي وَيَسِّرْ لِي أَمْرِي', latin: 'Rabbisyraḥ lī ṣadrī wa yassir lī amrī', meaning: 'Ya Tuhanku, lapangkanlah dadaku, dan mudahkanlah untukku urusanku.' },
  { title: 'Doa Kebaikan Dunia & Akhirat', arabic: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذابَ النَّارِ', latin: 'Rabbanā ātinā fid-dunyā ḥasanatan wa fil-ākhirati ḥasanatan wa qinā ‘ażāban-nār', meaning: 'Ya Tuhan kami, berilah kami kebaikan di dunia dan kebaikan di akhirat, serta lindungilah kami dari azab neraka.' },
  { title: 'Doa Rezeki Halal & Berkah', arabic: 'اللَّهُمَّ اكْفِنِي بِحَلَالِكَ عَنْ حَرَامِكَ وَأَغْنِنِي بِفَضْلِكَ عَمَّنْ سِوَاكَ', latin: 'Allāhummakfinī biḥalālika ‘an ḥarāmika wa aghninī bifaḍlika ‘amman siwāk', meaning: 'Ya Allah, cukupkanlah aku dengan rezeki-Mu yang halal dari yang haram, dan kayakanlah aku dengan karunia-Mu dari selain-Mu.' },
  { title: 'Doa Memohon Ilmu yang Bermanfaat', arabic: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا وَرِزْقًا طَيِّبًا وَعَمَلًا مُتَقَبَّلًا', latin: 'Allāhumma innī as’aluka ‘ilman nāfi‘an wa rizqan ṭayyiban wa ‘amalan mutaqabbalā', meaning: 'Ya Allah, sungguh aku memohon kepada-Mu ilmu yang bermanfaat, rezeki yang baik, dan amal yang diterima.' }
];

const BACAAN_SHOLAT_DATA = [
  { step: '1. Takbiratul Ihram', title: 'Takbir Pembuka Sholat', arabic: 'اللَّهُ أَكْبَرُ', latin: 'Allāhu Akbar', meaning: 'Allah Maha Besar.' },
  { step: '2. Doa Iftitah', title: 'Doa Pembuka Setelah Takbir', arabic: 'اللَّهُ أَكْبَرُ كَبِيرًا وَالْحَمْدُ لِلَّهِ كَثِيرًا وَسُبْحَانَ اللَّهِ بُكْرَةً وَأَصِيلًا', latin: 'Allāhu akbaru kabīrā, wal-ḥamdu lillāhi kaṡīrā, wa subḥānallāhi bukrataw wa aṣīlā', meaning: 'Allah Maha Besar dengan sebesar-besarnya, segala puji bagi Allah dengan pujian yang banyak, dan Maha Suci Allah pada waktu pagi dan petang.' },
  { step: '3. Bacaan Ruku’', title: 'Tasbih Saat Ruku’ (3×)', arabic: 'سُبْحَانَ رَبِّيَ الْعَظِيمِ وَبِحَمْدِهِ', latin: 'Subḥāna rabbiyal-‘aẓīmi wa biḥamdih', meaning: 'Maha Suci Tuhanku Yang Maha Agung dan segala puji bagi-Nya.' },
  { step: '4. Bacaan I’tidal', title: 'Bangkit dari Ruku’', arabic: 'سَمِعَ اللَّهُ لِمَنْ حَمِدَهُ · رَبَّنَا وَلَكَ الْحَمْدُ حَمْدًا كَثِيرًا طَيِّبًا مُبَارَكًا فِيهِ', latin: 'Sami‘allāhu liman ḥamidah · Rabbanā wa lakal-ḥamdu ḥamdan kaṡīran ṭayyiban mubārakan fīh', meaning: 'Allah mendengar orang yang memuji-Nya. Ya Tuhan kami, bagi-Mu segala puji yang banyak, baik, dan penuh berkah.' },
  { step: '5. Bacaan Sujud', title: 'Tasbih Saat Sujud (3×)', arabic: 'سُبْحَانَ رَبِّيَ الْأَعْلَى وَبِحَمْدِهِ', latin: 'Subḥāna rabbiyal-a‘lā wa biḥamdih', meaning: 'Maha Suci Tuhanku Yang Maha Tinggi dan segala puji bagi-Nya.' },
  { step: '6. Duduk di Antara Dua Sujud', title: 'Doa Iftirasy', arabic: 'رَبِّ اغْفِرْ لِي وَارْحَمْنِي وَاجْبُرْنِي وَارْفَعْنِي وَارْزُقْنِي وَاهْدِنِي وَعَافِنِي وَاعْفُ عَنِّي', latin: 'Rabbighfirlī warḥamnī wajburnī warfa‘nī warzuqnī wahdinī wa ‘āfinī wa‘fu ‘annī', meaning: 'Ya Tuhanku, ampunilah aku, rahmatilah aku, cukupkanlah aku, angkatlah derajatku, berilah aku rezeki, berilah aku petunjuk, sehatkanlah aku, dan maafkanlah aku.' },
  { step: '7. Tasyahud Akhir & Sholawat', title: 'Tahiyat Akhir Sebelum Salam', arabic: 'التَّحِيَّاتُ الْمُبَارَكَاتُ الصَّلَوَاتُ الطَّيِّبَاتُ لِلَّهِ، السَّلَامُ عَلَيْكَ أَيُّهَا النَّبِيُّ وَرَحْمَةُ اللَّهِ وَبَرَكَاتُهُ، السَّلَامُ عَلَيْنَا وَعَلَى عِبَادِ اللَّهِ الصَّالِحِينَ، أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ وَأَشْهَدُ أَنَّ مُحَمَّدًا رَسُولُ اللَّهِ', latin: 'At-taḥiyyātul-mubārakātuṣ-ṣalawātuṭ-ṭayyibātu lillāh, as-salāmu ‘alaika ayyuhan-nabiyyu wa raḥmatullāhi wa barakātuh, as-salāmu ‘alainā wa ‘alā ‘ibādillāhiṣ-ṣāliḥīn, asyhadu allā ilāha illallāh wa asyhadu anna Muḥammadar rasūlullāh', meaning: 'Segala kehormatan, keberkahan, rahmat, dan kebaikan adalah milik Allah. Semoga keselamatan, rahmat Allah dan berkah-Nya tercurah atasmu wahai Nabi. Semoga keselamatan tercurah atas kami dan hamba-hamba Allah yang saleh. Aku bersaksi tiada Tuhan selain Allah dan Nabi Muhammad adalah utusan Allah.' },
  { step: '8. Salam', title: 'Penutup Sholat (Menoleh Kanan & Kiri)', arabic: 'السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللَّهِ', latin: 'As-salāmu ‘alaikum wa raḥmatullāh', meaning: 'Semoga keselamatan dan rahmat Allah terlimpah atas kalian.' }
];

// FIX: kartu kosong ditandai `placeholder`, tidak lagi memakai teks Arab "tambahkan doamu di sini".
// Begitu kamu menambah doa dengan kelompok yang sama (mis. "Sholat Dhuha"), kartu kosongnya hilang.
const DOA_SHOLAT_SUNAH_DATA = [
  { step: 'Sholat Dhuha', title: 'Doa Setelah Sholat Dhuha', placeholder: true, meaning: 'Ruang untuk menyimpan doa setelah Sholat Dhuha.' },
  { step: 'Sholat Tahajud', title: 'Doa Sholat Tahajud', placeholder: true, meaning: 'Ruang untuk menyimpan doa sepertiga malam terakhir.' },
  { step: 'Sholat Istikharah', title: 'Doa Sholat Istikharah', placeholder: true, meaning: 'Ruang untuk menyimpan doa memohon petunjuk pilihan terbaik.' },
  { step: 'Sholat Witir', title: 'Dzikir & Doa Setelah Witir', arabic: 'سُبْحَانَ الْمَلِكِ الْقُدُّوسِ', latin: 'Subḥānal-malikil-quddūs (3×)', meaning: 'Maha Suci Raja Yang Maha Kudus.' }
];

const SURAH_FALLBACK = [
  [1, 'Al-Fatihah'], [93, 'Ad-Duha'], [94, 'Al-Insyirah'], [97, 'Al-Qadr'], [103, 'Al-Asr'],
  [108, 'Al-Kautsar'], [112, 'Al-Ikhlas'], [113, 'Al-Falaq'], [114, 'An-Nas']
];

const VOYAGE_ROUTES = [
  { title: 'Serang → Pantai Anyer (40 km)', targetKm: 40 },
  { title: 'Serang → Jakarta Pusat (85 km)', targetKm: 85 },
  { title: 'Pelabuhan Merak → Bakauheni (30 km)', targetKm: 30 },
  { title: 'Keliling Selat Sunda (150 km)', targetKm: 150 }
];

const EXPENSE_CATS = ['Makan & Minum', 'Transport', 'Belanja', 'Tagihan', 'Sedekah & Infaq', 'Kesehatan', 'Pendidikan', 'Lainnya'];
const INCOME_CATS = ['Gaji', 'Bonus / THR', 'Hadiah', 'Pemasukan Lain'];

// FIX: panduan Gerak 5 Menit sekarang berganti tiap menit (sebelumnya selalu langkah 1)
const FIVE_MIN_STEPS = [
  { name: 'Peregangan Leher & Bahu', tip: 'Putar bahu perlahan ke belakang dan tarik napas dalam.' },
  { name: 'Peregangan Lengan & Dada', tip: 'Rentangkan tangan ke samping, buka dada, tahan 10 detik, ulangi.' },
  { name: 'Putar Pinggang', tip: 'Tangan di pinggang, putar perlahan searah lalu berlawanan jarum jam.' },
  { name: 'Jalan di Tempat', tip: 'Angkat lutut bergantian dengan ritme santai, ayunkan tangan.' },
  { name: 'Pendinginan', tip: 'Tarik napas panjang, regangkan betis dan paha depan, lalu rileks.' }
];

/* =====================================================================
   4. VARIABEL UI
   ===================================================================== */
let activeBacaanMode = 'wajib';
let bacaanView = [];
let customBacaanTarget = null; // null = simpan ke Rencana Hafalan, 'wajib'/'sunah' = simpan ke daftar Bacaan
let currentTab = 'beranda';
let calendarViewDate = new Date();
let activeMemoHafalanId = null;
let memoRevealedTokens = {};
let memoAudio = null;
let txType = 'expense';
let selectedAccColor = '#1456B8';
let selectedWorkoutFeeling = 'Segar banget ✨';
let showAllTx = false;
let fiveMinTimerInterval = null;
let fiveMinRemainingSec = 300;
let fiveMinRunning = false;
let prayerFetchInFlight = false;

let liveMap = null;
let savedRouteMap = null;
let gpsWatchId = null;
let gpsTimerInterval = null;
let gpsSimInterval = null;
let gpsUsedSimulation = false;
let isGpsTracking = false;
let gpsStartMs = 0;
let gpsCoords = [];
let gpsLastFix = null;
let gpsPolyline = null;
let gpsMarker = null;
let wakeLock = null;
let selectedDetailRouteId = null;
let lastStravaCardDataUrl = null;

const ESRI_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const ESRI_ATTR = 'Tiles &copy; Esri';

/* =====================================================================
   5. NAVIGASI & MODAL
   ===================================================================== */
function switchTab(tabName) {
  currentTab = tabName;
  document.querySelectorAll('.tab-view').forEach(el => el.classList.add('hidden'));
  document.getElementById(`tab-${tabName}`)?.classList.remove('hidden');

  document.querySelectorAll('.nav-pill').forEach(btn => {
    btn.className = btn.dataset.nav === tabName
      ? 'nav-pill flex flex-col items-center justify-center py-1.5 rounded-full bg-white text-cobalt font-extrabold transition'
      : 'nav-pill flex flex-col items-center justify-center py-1.5 rounded-full text-white/80 font-semibold transition';
  });

  if (tabName === 'fisik') {
    setTimeout(() => {
      initLiveGpsMap();
      liveMap?.invalidateSize(); // FIX: peta yang dibuat saat tab tersembunyi perlu diukur ulang
    }, 100);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openQuickEntry(pillar) {
  if (pillar === 'ibadah') { switchTab('ibadah'); setIbadahSubtab('sholat'); }
  else if (pillar === 'finance') openAddTransactionModal();
  else if (pillar === 'fisik') switchTab('fisik');
}

function setIbadahSubtab(sub) {
  document.querySelectorAll('.ib-sub-view').forEach(el => el.classList.add('hidden'));
  document.getElementById(`ibview-${sub}`)?.classList.remove('hidden');
  document.querySelectorAll('.ib-sub-btn').forEach(btn => {
    btn.className = btn.dataset.ibsub === sub
      ? 'ib-sub-btn py-2 rounded-full bg-cobalt text-white transition'
      : 'ib-sub-btn py-2 rounded-full text-inkMuted transition';
  });
}

function setFinanceSubtab(sub) {
  document.querySelectorAll('.fin-sub-view').forEach(el => el.classList.add('hidden'));
  document.getElementById(`finview-${sub}`)?.classList.remove('hidden');
  document.querySelectorAll('.fin-sub-btn').forEach(btn => {
    btn.className = btn.dataset.finsub === sub
      ? 'fin-sub-btn py-2 rounded-full bg-cobalt text-white transition'
      : 'fin-sub-btn py-2 rounded-full text-inkMuted transition';
  });
}

function openModal(id) {
  document.getElementById(id)?.classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
  if (id === 'modal-5min') stop5MinTimer();
  if (id === 'modal-memo-card') { memoAudio?.pause(); window.speechSynthesis?.cancel(); }
}

// FIX: modal bisa ditutup dengan ketuk area gelap atau tombol Esc
function initModalDismiss() {
  document.querySelectorAll('[id^="modal-"]').forEach(m => {
    m.addEventListener('click', (e) => { if (e.target === m) closeModal(m.id); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = [...document.querySelectorAll('[id^="modal-"]')].filter(m => !m.classList.contains('hidden'));
    if (open.length) closeModal(open[open.length - 1].id);
  });
}

/* =====================================================================
   6. JAM, JADWAL SHOLAT & PENGINGAT
   ===================================================================== */
const PRAYER_ORDER = ['Subuh', 'Dzuhur', 'Ashar', 'Maghrib', 'Isya'];

function prayerDateObj(name, base = new Date()) {
  const [hh, mm] = (state.prayerTimes[name] || '00:00').split(':').map(Number);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), hh, mm, 0);
}

function updateLiveClock() {
  const now = new Date();
  const clockEl = document.getElementById('home-live-clock');
  const dateEl = document.getElementById('home-greeting-date');
  if (clockEl) clockEl.textContent = fmtClock(now);
  if (dateEl) dateEl.textContent = `${DAYS_ID[now.getDay()]}, ${now.getDate()} ${MONTHS_ID[now.getMonth()]} ${now.getFullYear()}`;

  // FIX: jadwal sholat diperbarui otomatis saat ganti hari (aplikasi yang dibiarkan terbuka semalaman)
  const today = getTodayStr(now);
  if (state.prayerDate !== today && !prayerFetchInFlight) detectLocationAndPrayerTimes(false);

  let nextPrayer = null;
  let nextAt = null;
  for (const name of PRAYER_ORDER) {
    const dt = prayerDateObj(name, now);
    if (dt > now) { nextPrayer = name; nextAt = dt; break; }
  }
  if (!nextPrayer) {
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    nextPrayer = 'Subuh';
    nextAt = prayerDateObj('Subuh', tomorrow);
  }
  const diffSec = Math.max(0, Math.floor((nextAt - now) / 1000));
  const hLeft = Math.floor(diffSec / 3600);
  const mLeft = Math.floor((diffSec % 3600) / 60);
  const nextTextEl = document.getElementById('home-next-prayer-text');
  const nextCdEl = document.getElementById('home-next-prayer-countdown');
  if (nextTextEl) nextTextEl.textContent = `${nextPrayer} ${state.prayerTimes[nextPrayer]} · sholat berikutnya`;
  if (nextCdEl) nextCdEl.textContent = hLeft > 0 ? `${hLeft}j ${mLeft}m lagi` : `${mLeft}m lagi`;

  if (state.prayerNotifEnabled) checkPrayerNotifications(now);
}

// FIX: sebelumnya hanya dicek saat detik tepat == 0, sehingga bisa terlewat.
// Sekarang setiap waktu sholat yang masuk dalam 3 menit terakhir dan belum diberi tahu akan dinotifikasi.
function checkPrayerNotifications(now) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const today = getTodayStr(now);
  if (state.notifiedPrayers.date !== today) state.notifiedPrayers = { date: today, names: [] };
  for (const name of PRAYER_ORDER) {
    const at = prayerDateObj(name, now);
    const diff = now - at;
    if (diff >= 0 && diff < 3 * 60 * 1000 && !state.notifiedPrayers.names.includes(name)) {
      state.notifiedPrayers.names.push(name);
      saveState();
      showAppNotification(`🕌 Waktu Sholat ${name}`, `Sudah masuk waktu ${name} (${state.prayerTimes[name]}).`);
    }
  }
}

function updatePrayerLocationLabels(extra = '') {
  const homeLoc = document.getElementById('home-prayer-loc');
  const ibLoc = document.getElementById('ibadah-loc-subtitle');
  if (homeLoc) homeLoc.textContent = `Jadwal Sholat · ${state.prayerLocationName}${extra}`;
  if (ibLoc) ibLoc.textContent = `Jadwal sholat real-time · ${state.prayerLocationName}${extra}`;
}

async function detectLocationAndPrayerTimes(manual = false) {
  if (prayerFetchInFlight) return;
  prayerFetchInFlight = true;

  const fetchAladhan = async (lat, lon, label) => {
    try {
      const d = new Date();
      const dateStr = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
      const res = await fetch(`https://api.aladhan.com/v1/timings/${dateStr}?latitude=${lat}&longitude=${lon}&method=20`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      const t = json?.data?.timings;
      if (!t) throw new Error('Format jadwal tidak dikenal');
      state.prayerTimes = {
        Subuh: t.Fajr.slice(0, 5), Dzuhur: t.Dhuhr.slice(0, 5), Ashar: t.Asr.slice(0, 5),
        Maghrib: t.Maghrib.slice(0, 5), Isya: t.Isha.slice(0, 5)
      };
      state.prayerLocationName = label;
      state.prayerDate = getTodayStr();
      saveState();
      renderSholatList();
      updatePrayerLocationLabels();
      if (manual) showToast(`📍 Jadwal sholat diperbarui (${label})`);
    } catch (e) {
      // FIX: kegagalan tidak lagi diam saja
      state.prayerDate = getTodayStr(); // jangan coba ulang tiap detik; tombol GPS tetap bisa dipakai
      updatePrayerLocationLabels(' · offline');
      if (manual) showToast('⚠️ Gagal mengambil jadwal sholat. Cek koneksi internet.');
    } finally {
      prayerFetchInFlight = false;
    }
  };

  if ('geolocation' in navigator) {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(4);
        const lon = pos.coords.longitude.toFixed(4);
        fetchAladhan(lat, lon, `Lokasi GPS (${lat}, ${lon})`);
      },
      (err) => {
        if (manual && err.code === 1) showToast('📍 Izin lokasi ditolak. Memakai lokasi perkiraan (Banten).');
        fetchAladhan(-6.12, 106.15, 'Banten (perkiraan)');
      },
      { timeout: 8000, maximumAge: 30 * 60 * 1000 }
    );
  } else {
    fetchAladhan(-6.12, 106.15, 'Banten (perkiraan)');
  }
}

async function togglePrayerNotification() {
  if (!('Notification' in window)) return showToast('Browser ini tidak mendukung notifikasi.');
  if (!state.prayerNotifEnabled) {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      state.prayerNotifEnabled = true;
      saveState();
      updateNotifUi();
      showToast('🔔 Pengingat aktif selama aplikasi terbuka/berjalan di latar.');
    } else {
      showToast('⚠️ Izin notifikasi belum diizinkan.');
    }
  } else {
    state.prayerNotifEnabled = false;
    saveState();
    updateNotifUi();
    showToast('🔕 Pengingat sholat dimatikan.');
  }
}

function updateNotifUi() {
  const icon = document.getElementById('prayer-notif-icon');
  const txt = document.getElementById('prayer-notif-text');
  if (icon) icon.textContent = state.prayerNotifEnabled ? '🔔' : '🔕';
  if (txt) txt.textContent = state.prayerNotifEnabled ? 'Aktif' : 'Pengingat';
}

/* =====================================================================
   7. KALENDER MINI
   ===================================================================== */
function shiftCalendarMonth(delta) {
  calendarViewDate = new Date(calendarViewDate.getFullYear(), calendarViewDate.getMonth() + delta, 1);
  document.getElementById('calendar-day-summary').classList.add('hidden');
  renderMiniCalendar();
}

function renderMiniCalendar() {
  const year = calendarViewDate.getFullYear();
  const month = calendarViewDate.getMonth();
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  document.getElementById('cal-month-title').textContent = `${MONTHS_ID[month]} ${year}`;

  const firstDay = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = getTodayStr();

  let html = '';
  for (let i = 0; i < firstDay; i++) html += `<div class="h-9"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${prefix}-${String(d).padStart(2, '0')}`;
    const hasIb = Object.values(state.sholatLogs[dStr] || {}).some(v => v?.status === 'done');
    const hasFin = state.finance.transactions.some(t => t.date === dStr);
    const hasFis = state.fisik.workouts.some(w => w.date === dStr) || state.fisik.weights.some(w => w.date === dStr);
    const isToday = dStr === today;
    html += `
      <button onclick="selectMiniCalendarDay('${dStr}')" class="h-9 rounded-xl ${isToday ? 'bg-cobaltSoft ring-2 ring-cobalt font-extrabold text-cobalt' : 'bg-cream hover:bg-cobaltSoft/60 text-ink font-semibold'} text-xs flex flex-col items-center justify-center transition" aria-label="${d} ${MONTHS_ID[month]}">
        <span>${d}</span>
        <span class="flex items-center gap-0.5 mt-0.5 h-1.5">
          ${hasIb ? '<span class="w-1.5 h-1.5 rounded-full bg-cobalt"></span>' : ''}
          ${hasFin ? '<span class="w-1.5 h-1.5 rounded-full bg-coral"></span>' : ''}
          ${hasFis ? '<span class="w-1.5 h-1.5 rounded-full bg-sage"></span>' : ''}
        </span>
      </button>`;
  }
  document.getElementById('mini-calendar-grid').innerHTML = html;
}

function selectMiniCalendarDay(dStr) {
  const box = document.getElementById('calendar-day-summary');
  const [y, m, d] = dStr.split('-');
  const niceDate = `${Number(d)} ${MONTHS_ID[Number(m) - 1]} ${y}`;
  const doneSholat = Object.entries(state.sholatLogs[dStr] || {}).filter(([, v]) => v?.status === 'done').map(([k]) => k);
  const txs = state.finance.transactions.filter(t => t.date === dStr);
  const wos = state.fisik.workouts.filter(w => w.date === dStr);
  const wt = state.fisik.weights.find(w => w.date === dStr);

  box.classList.remove('hidden');
  if (!doneSholat.length && !txs.length && !wos.length && !wt) {
    box.innerHTML = `<p class="text-inkMuted">📅 <b>${niceDate}</b> — Belum ada catatan aktivitas.</p>`;
    return;
  }
  const spent = txs.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  box.innerHTML = `
    <p class="font-bold text-cobalt">📅 Jejak ${niceDate}</p>
    ${doneSholat.length ? `<p>• <b>Ibadah:</b> Sholat ${esc(doneSholat.join(', '))}</p>` : ''}
    ${txs.length ? `<p>• <b>Finance:</b> ${txs.length} transaksi${spent ? ` · keluar ${formatRp(spent)}` : ''}</p>` : ''}
    ${wos.length ? `<p>• <b>Fisik:</b> ${wos.map(w => `${esc(w.type)} (${w.duration} mnt)`).join(', ')}</p>` : ''}
    ${wt ? `<p>• <b>Timbang:</b> ${wt.kg} kg</p>` : ''}`;
}

/* =====================================================================
   8. TRACKING SHOLAT
   ===================================================================== */
function startSholat(name) {
  const today = getTodayStr();
  if (!state.sholatLogs[today]) state.sholatLogs[today] = {};
  const now = new Date();
  state.sholatLogs[today][name] = { status: 'running', startStr: fmtClock(now), startTs: now.getTime(), endStr: null, durationText: '' };
  saveState();
  renderSholatList();
  renderMiniCalendar();
  showToast(`🕌 Mulai sholat ${name}`);
}

function finishSholat(name) {
  // FIX: sholat yang dimulai sebelum tengah malam (mis. Isya 23.58) tetap bisa diselesaikan
  const today = getTodayStr();
  const yesterday = getRelativeDateStr(-1);
  let item = state.sholatLogs[today]?.[name];
  if (item?.status !== 'running' && state.sholatLogs[yesterday]?.[name]?.status === 'running') item = state.sholatLogs[yesterday][name];
  if (!item) return;
  const now = new Date();
  const durSec = Math.max(1, Math.floor((now.getTime() - item.startTs) / 1000));
  item.status = 'done';
  item.endStr = fmtClock(now);
  item.durationText = fmtDur(durSec);
  saveState();
  renderSholatList();
  renderMiniCalendar();
  showToast(`✅ Alhamdulillah, ${name} selesai (${item.durationText})`);
}

function resetSholat(name) {
  const today = getTodayStr();
  if (!state.sholatLogs[today]?.[name]) return;
  if (!confirm(`Hapus catatan sholat ${name} hari ini?`)) return;
  delete state.sholatLogs[today][name];
  saveState();
  renderSholatList();
  renderMiniCalendar();
}

function renderSholatList() {
  const today = getTodayStr();
  const yesterday = getRelativeDateStr(-1);
  const logs = state.sholatLogs[today] || {};
  const list = [
    { name: 'Subuh', icon: '🌅' }, { name: 'Dzuhur', icon: '☀️' }, { name: 'Ashar', icon: '🌤️' },
    { name: 'Maghrib', icon: '🌇' }, { name: 'Isya', icon: '🌙' }
  ];
  const doneCount = list.filter(x => logs[x.name]?.status === 'done').length;
  document.getElementById('sholat-progress-summary').textContent = `${doneCount} / 5 Waktu Selesai`;

  document.getElementById('sholat-list-container').innerHTML = list.map(p => {
    let rec = logs[p.name];
    if (!rec && state.sholatLogs[yesterday]?.[p.name]?.status === 'running') rec = state.sholatLogs[yesterday][p.name];
    const sched = esc(state.prayerTimes[p.name] || '--:--');
    if (rec?.status === 'done') {
      return `
        <div class="bg-sageSoft/80 border border-sage/30 rounded-2xl p-3.5 flex items-center justify-between gap-2">
          <div class="flex items-center gap-3">
            <span class="text-xl">${p.icon}</span>
            <div>
              <div class="flex items-center gap-2">
                <span class="font-bold text-sm text-ink">${p.name}</span>
                <span class="text-[10px] font-bold bg-white text-cobalt px-2 py-0.5 rounded-full">${sched}</span>
              </div>
              <p class="text-[11px] font-semibold text-sage mt-0.5 tabular-nums">${esc(rec.startStr)} → ${esc(rec.endStr)} (${esc(rec.durationText)})</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="bg-sage text-white text-[11px] font-extrabold px-3 py-1 rounded-full">✓ Selesai</span>
            <button onclick="resetSholat('${p.name}')" class="text-inkMuted text-xs px-1.5" aria-label="Hapus catatan ${p.name}">↺</button>
          </div>
        </div>`;
    }
    if (rec?.status === 'running') {
      return `
        <div class="bg-cobaltSoft border-2 border-cobalt rounded-2xl p-3.5 flex items-center justify-between gap-2">
          <div class="flex items-center gap-3">
            <span class="text-xl">${p.icon}</span>
            <div>
              <span class="font-bold text-sm text-cobalt">${p.name} · Sedang Sholat</span>
              <p class="text-[11px] font-semibold text-ink mt-0.5">Mulai pukul ${esc(rec.startStr)}</p>
            </div>
          </div>
          <button onclick="finishSholat('${p.name}')" class="bg-sage text-white font-extrabold text-xs px-3.5 py-2 rounded-full shadow-sm">✓ Selesai</button>
        </div>`;
    }
    return `
      <div class="bg-creamCard doodle-border rounded-2xl p-3.5 flex items-center justify-between gap-2 shadow-cafe">
        <div class="flex items-center gap-3">
          <span class="text-xl">${p.icon}</span>
          <div>
            <div class="flex items-center gap-2">
              <span class="font-bold text-sm text-ink">${p.name}</span>
              <span class="text-[10px] font-bold bg-cobaltSoft text-cobalt px-2 py-0.5 rounded-full">${sched}</span>
            </div>
            <p class="text-[11px] text-inkMuted mt-0.5">Jadwal Adzan: ${sched}</p>
          </div>
        </div>
        <button onclick="startSholat('${p.name}')" class="bg-cobalt hover:bg-cobaltDark text-white font-extrabold text-xs px-4 py-2 rounded-full shadow-sm">▶ Mulai</button>
      </div>`;
  }).join('');
}

/* =====================================================================
   9. BACAAN SHOLAT & DOA SHOLAT SUNAH
   ===================================================================== */
function setBacaanMode(mode) {
  activeBacaanMode = mode;
  document.getElementById('btn-bacaan-wajib').className = mode === 'wajib' ? 'py-1.5 rounded-full bg-cobalt text-white transition' : 'py-1.5 rounded-full text-inkMuted transition';
  document.getElementById('btn-bacaan-sunah').className = mode === 'sunah' ? 'py-1.5 rounded-full bg-cobalt text-white transition' : 'py-1.5 rounded-full text-inkMuted transition';
  renderBacaanSholatModule();
}

function getBacaanBaseList() {
  const custom = state.customBacaanList.filter(x => x.mode === activeBacaanMode).map(x => ({ ...x, custom: true }));
  if (activeBacaanMode === 'wajib') return [...BACAAN_SHOLAT_DATA, ...custom];
  const filledSteps = new Set(custom.map(c => c.step.toLowerCase()));
  const base = DOA_SHOLAT_SUNAH_DATA.filter(d => !(d.placeholder && filledSteps.has(d.step.toLowerCase())));
  // letakkan doa custom tepat setelah kelompoknya
  const out = [];
  base.forEach(b => {
    out.push(b);
    custom.filter(c => c.step.toLowerCase() === b.step.toLowerCase()).forEach(c => out.push(c));
  });
  custom.filter(c => !out.includes(c)).forEach(c => out.push(c));
  return out;
}

function renderBacaanSholatModule() {
  const q = (document.getElementById('bacaan-search-input')?.value || '').toLowerCase();
  // FIX: daftar yang SEDANG TAMPIL disimpan, supaya "Latih Hafalan" mengambil item yang benar saat mencari
  bacaanView = getBacaanBaseList().filter(item =>
    [item.step, item.title, item.meaning, item.latin].some(t => String(t || '').toLowerCase().includes(q))
  );

  const container = document.getElementById('bacaan-sholat-list');
  const head = `
    <div class="flex justify-end">
      <button onclick="openAddCustomBacaanPrompt()" class="bg-cobaltSoft text-cobalt font-bold text-[11px] px-3 py-1.5 rounded-full border border-cobalt/20">
        + Tambah Bacaan / Doa ${activeBacaanMode === 'wajib' ? 'Sholat' : 'Sunah'}
      </button>
    </div>`;

  if (!bacaanView.length) {
    container.innerHTML = head + emptyState('Tidak ada bacaan yang cocok dengan pencarian.');
    return;
  }

  container.innerHTML = head + bacaanView.map((item, idx) => {
    if (item.placeholder) {
      return `
        <div class="bg-creamCard rounded-2xl p-4 border-2 border-dashed border-cobalt/25 space-y-2">
          <span class="text-[10px] font-extrabold uppercase text-coral">${esc(item.step)}</span>
          <h4 class="font-bold text-sm text-ink">${esc(item.title)}</h4>
          <p class="text-[11px] text-inkMuted leading-relaxed">${esc(item.meaning)} Belum ada teks doa tersimpan.</p>
          <button onclick="openAddCustomBacaanPrompt(${idx})" class="bg-cobalt text-white font-bold text-[11px] px-3 py-1.5 rounded-full">+ Isi Doa ${esc(item.step)}</button>
        </div>`;
    }
    return `
      <div class="bg-creamCard rounded-2xl p-4 doodle-border shadow-cafe space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <span class="text-[10px] font-extrabold uppercase text-coral">${esc(item.step)}${item.custom ? ' · Milikmu' : ''}</span>
            <h4 class="font-bold text-sm text-ink">${esc(item.title)}</h4>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button onclick="sendBacaanToMemoCard(${idx})" class="bg-cobaltSoft text-cobalt font-bold text-[10px] px-2.5 py-1 rounded-full">🧠 Latih Hafalan</button>
            ${item.custom ? `<button onclick="deleteCustomBacaan('${item.id}')" class="text-inkMuted hover:text-coral px-1.5 text-xs" aria-label="Hapus bacaan">✕</button>` : ''}
          </div>
        </div>
        <p dir="rtl" class="font-arabic text-2xl text-right text-ink leading-loose pt-1">${esc(item.arabic)}</p>
        <p class="text-xs font-bold italic text-cobalt">${esc(item.latin)}</p>
        <p class="text-[11px] text-inkMuted leading-relaxed">${esc(item.meaning)}</p>
      </div>`;
  }).join('');
}

function openAddCustomBacaanPrompt(placeholderIdx = null) {
  customBacaanTarget = activeBacaanMode;
  openAddHafalanModal({ fromBacaan: true });
  setHafalanSourceMode('custom');
  const stepInput = document.getElementById('haf-custom-step');
  const titleInput = document.getElementById('haf-custom-title');
  const ph = placeholderIdx != null ? bacaanView[placeholderIdx] : null;
  stepInput.value = ph ? ph.step : '';
  titleInput.value = ph ? ph.title : '';
}

function deleteCustomBacaan(id) {
  const item = state.customBacaanList.find(x => x.id === id);
  if (!item || !confirm(`Hapus bacaan "${item.title}"?`)) return;
  state.customBacaanList = state.customBacaanList.filter(x => x.id !== id);
  saveState();
  renderBacaanSholatModule();
}

function sendBacaanToMemoCard(idx) {
  const item = bacaanView[idx];
  if (!item || item.placeholder) return;
  // FIX: tidak membuat entri ganda bila bacaan yang sama sudah ada di Rencana Hafalan
  const key = item.custom ? `custom:${item.id}` : `bacaan:${item.step}|${item.title}`;
  const existing = state.hafalanList.find(h => h.sourceKey === key);
  if (existing) { openMemoCard(existing.id); return; }

  const id = newId('haf');
  state.hafalanList.unshift({
    id,
    title: `${item.step}: ${item.title}`,
    category: activeBacaanMode === 'wajib' ? 'Bacaan Sholat' : 'Sholat Sunah',
    sourceKey: key,
    verses: [{ num: 1, arabic: item.arabic, latin: item.latin, meaning: item.meaning, audio: '' }]
  });
  saveState();
  renderHafalanList();
  openMemoCard(id);
  showToast('🧠 Ditambahkan ke Rencana Hafalan');
}

/* =====================================================================
   10. RENCANA HAFALAN & MEMO CARD
   ===================================================================== */
function renderHafalanList() {
  const box = document.getElementById('hafalan-list-container');
  if (!state.hafalanList.length) {
    box.innerHTML = emptyState('Belum ada rencana hafalan. Ketuk "+ Rencana Hafalan" untuk mulai.');
    return;
  }
  box.innerHTML = state.hafalanList.map(h => `
    <div class="bg-creamCard doodle-border rounded-2xl p-3.5 flex items-center justify-between gap-2 shadow-cafe">
      <div class="min-w-0">
        <span class="text-[10px] font-extrabold uppercase text-coral">${esc(h.category)}</span>
        <h4 class="font-bold text-sm text-ink truncate">${esc(h.title)}</h4>
        <p class="text-[11px] text-inkMuted">${h.verses.length} ayat / bagian</p>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button onclick="openMemoCard('${h.id}')" class="bg-cobalt text-white font-bold text-xs px-3.5 py-2 rounded-full">🧠 Memo Card</button>
        <button onclick="deleteHafalanItem('${h.id}')" class="text-inkMuted hover:text-coral px-1.5 text-xs" aria-label="Hapus hafalan">✕</button>
      </div>
    </div>`).join('');
}

function openMemoCard(id) {
  activeMemoHafalanId = id;
  const item = state.hafalanList.find(h => h.id === id);
  if (!item) return;
  document.getElementById('memo-modal-title').textContent = item.title;
  reshuffleMemoMasks();
  openModal('modal-memo-card');
}

function splitLatin(text) {
  return String(text || '').trim().split(/(\s+|-)/).filter(t => t.trim().length > 0 && t !== '-');
}

function reshuffleMemoMasks() {
  const item = state.hafalanList.find(h => h.id === activeMemoHafalanId);
  if (!item) return;
  memoRevealedTokens = {};
  item.verses.forEach((v, vIdx) => {
    v.arabic.trim().split(/\s+/).forEach((_, wIdx) => {
      const hide = (wIdx % 2 === 1) || Math.random() > 0.45;
      memoRevealedTokens[`ar-${vIdx}-${wIdx}`] = !hide;
    });
    splitLatin(v.latin).forEach((_, rIdx) => {
      const hide = (rIdx > 0) || Math.random() > 0.3;
      memoRevealedTokens[`rom-${vIdx}-${rIdx}`] = !hide;
    });
  });
  renderMemoVerses();
}

function revealAllMemoItems() {
  Object.keys(memoRevealedTokens).forEach(k => { memoRevealedTokens[k] = true; });
  renderMemoVerses();
}

function toggleMemoToken(key) {
  memoRevealedTokens[key] = !memoRevealedTokens[key];
  renderMemoVerses();
}

function renderMemoVerses() {
  const item = state.hafalanList.find(h => h.id === activeMemoHafalanId);
  if (!item) return;
  document.getElementById('memo-verses-container').innerHTML = item.verses.map((v, vIdx) => {
    const arHtml = v.arabic.trim().split(/\s+/).map((w, wIdx) => {
      const key = `ar-${vIdx}-${wIdx}`;
      if (memoRevealedTokens[key] === false) {
        return `<button onclick="toggleMemoToken('${key}')" aria-label="Buka kata" class="inline-block min-w-[52px] h-10 mx-1 my-1 rounded-xl bg-cobaltSoft border-2 border-dashed border-cobalt/60 text-transparent select-none align-middle"><span aria-hidden="true">${esc(w)}</span></button>`;
      }
      return `<button onclick="toggleMemoToken('${key}')" class="inline-block px-2 py-1 mx-0.5 my-1 rounded-xl bg-sageSoft/80 text-ink font-arabic text-2xl">${esc(w)}</button>`;
    }).join('');

    const romHtml = splitLatin(v.latin).map((tok, rIdx) => {
      const key = `rom-${vIdx}-${rIdx}`;
      if (memoRevealedTokens[key] === false) {
        return `<button onclick="toggleMemoToken('${key}')" aria-label="Buka kata latin" class="inline-block min-w-[44px] h-6 mx-0.5 my-0.5 rounded-lg bg-cobaltSoft border border-dashed border-cobalt/60 text-transparent select-none align-middle text-xs"><span aria-hidden="true">${esc(tok)}</span></button>`;
      }
      return `<button onclick="toggleMemoToken('${key}')" class="inline-block px-1.5 py-0.5 mx-0.5 my-0.5 rounded-lg bg-white border border-creamBorder text-cobalt font-bold italic text-xs">${esc(tok)}</button>`;
    }).join('');

    return `
      <div class="bg-cream rounded-2xl p-3.5 border border-creamBorder space-y-2.5">
        <div class="flex items-center justify-between">
          <span class="w-6 h-6 rounded-full bg-cobalt text-white text-xs font-extrabold flex items-center justify-center">${v.num}</span>
          <button onclick="playVerseAudio(${vIdx})" class="bg-cobaltSoft text-cobalt font-bold text-[11px] px-3 py-1 rounded-full">🔊 ${v.audio ? 'Dengar Qari' : 'Dengar Ayat'}</button>
        </div>
        <div dir="rtl" class="text-right leading-loose">${arHtml}</div>
        <div class="bg-white/60 rounded-xl p-2 border border-creamBorder flex flex-wrap items-center gap-0.5">${romHtml}</div>
        <p class="text-[11px] text-inkMuted">${esc(v.meaning)}</p>
      </div>`;
  }).join('');
}

// FIX: pakai rekaman qari dari equran.id bila ada; suara sintesis hanya cadangan
function playVerseAudio(vIdx) {
  const item = state.hafalanList.find(h => h.id === activeMemoHafalanId);
  const v = item?.verses[vIdx];
  if (!v) return;
  memoAudio?.pause();
  window.speechSynthesis?.cancel();

  if (v.audio) {
    memoAudio = new Audio(v.audio);
    memoAudio.play()
      .then(() => showToast('🔊 Memutar bacaan qari...'))
      .catch(() => showToast('⚠️ Audio qari butuh koneksi internet.'));
    return;
  }
  if (!('speechSynthesis' in window)) return showToast('⚠️ Perangkat ini tidak bisa memutar suara.');
  const voices = window.speechSynthesis.getVoices();
  const arVoice = voices.find(vo => vo.lang && vo.lang.toLowerCase().startsWith('ar'));
  if (voices.length && !arVoice) return showToast('⚠️ Suara bahasa Arab tidak tersedia di perangkat ini.');
  const u = new SpeechSynthesisUtterance(v.arabic);
  u.lang = 'ar-SA';
  if (arVoice) u.voice = arVoice;
  u.rate = 0.85;
  window.speechSynthesis.speak(u);
  showToast('🔊 Suara sintesis (bukan qari) — pelafalan bisa kurang tepat.');
}

async function loadSurahOptions() {
  const sel = document.getElementById('haf-surah-select');
  if (!sel || sel.options.length > 0) return;
  const fill = (list) => {
    sel.innerHTML = list.map(([n, name, ayat]) => `<option value="${n}">${n}. ${esc(name)}${ayat ? ` (${ayat} ayat)` : ''}</option>`).join('');
    sel.value = '112';
  };
  // FIX: daftar lengkap 114 surat (disimpan untuk offline); daftar pendek dipakai bila gagal
  try {
    const cached = JSON.parse(localStorage.getItem(SURAH_CACHE_KEY) || 'null');
    if (Array.isArray(cached) && cached.length === 114) return fill(cached);
  } catch (e) { /* abaikan */ }
  fill(SURAH_FALLBACK);
  try {
    const res = await fetch('https://equran.id/api/v2/surat');
    const json = await res.json();
    const list = arr(json?.data).map(s => [s.nomor, String(s.namaLatin), s.jumlahAyat]);
    if (list.length === 114) {
      localStorage.setItem(SURAH_CACHE_KEY, JSON.stringify(list));
      sel.innerHTML = '';
      fill(list);
    }
  } catch (e) { /* tetap pakai daftar pendek */ }
}

function openAddHafalanModal(opts = {}) {
  if (!opts.fromBacaan) {
    customBacaanTarget = null;
    setHafalanSourceMode('quran');
  }
  document.getElementById('haf-custom-step-wrap').classList.toggle('hidden', !opts.fromBacaan);
  document.getElementById('haf-custom-save-btn').textContent = opts.fromBacaan
    ? `Simpan ke Daftar ${customBacaanTarget === 'sunah' ? 'Doa Sunah' : 'Bacaan Sholat'}`
    : 'Simpan ke Rencana Hafalan';
  ['haf-custom-title', 'haf-custom-arabic', 'haf-custom-latin', 'haf-custom-meaning'].forEach(id => { document.getElementById(id).value = ''; });
  loadSurahOptions();
  openModal('modal-add-hafalan');
}

function setHafalanSourceMode(mode) {
  const isQuran = mode === 'quran';
  document.getElementById('haf-form-quran').classList.toggle('hidden', !isQuran);
  document.getElementById('haf-form-custom').classList.toggle('hidden', isQuran);
  document.getElementById('haf-src-quran').className = isQuran ? 'py-1.5 rounded-full bg-cobalt text-white' : 'py-1.5 rounded-full text-inkMuted';
  document.getElementById('haf-src-custom').className = !isQuran ? 'py-1.5 rounded-full bg-cobalt text-white' : 'py-1.5 rounded-full text-inkMuted';
}

async function addSurahFromApi() {
  const numVal = document.getElementById('haf-surah-select').value;
  const key = `surah:${numVal}`;
  const existing = state.hafalanList.find(h => h.sourceKey === key);
  if (existing) {
    closeModal('modal-add-hafalan');
    showToast('Surat ini sudah ada di Rencana Hafalan.');
    return openMemoCard(existing.id);
  }
  const btn = document.getElementById('btn-fetch-surah');
  btn.disabled = true;
  btn.textContent = '⏳ Mengambil ayat...';
  try {
    const res = await fetch(`https://equran.id/api/v2/surat/${encodeURIComponent(numVal)}`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    const ayat = arr(json?.data?.ayat);
    if (!ayat.length) throw new Error('Data kosong');
    // FIX: semua ayat diambil (sebelumnya dipotong 12), plus audio qari Misyari Rasyid (kode "05")
    state.hafalanList.unshift({
      id: newId('haf'),
      title: `QS. ${json.data.namaLatin}`,
      category: "Al-Qur'an",
      sourceKey: key,
      verses: ayat.map(a => {
        const audioObj = obj(a.audio);
        const audio = audioObj['05'] || Object.values(audioObj)[0] || '';
        return { num: a.nomorAyat, arabic: String(a.teksArab || ''), latin: String(a.teksLatin || ''), meaning: String(a.teksIndonesia || ''), audio: /^https:\/\//.test(audio) ? audio : '' };
      })
    });
    saveState();
    renderHafalanList();
    closeModal('modal-add-hafalan');
    showToast(`✅ QS. ${json.data.namaLatin} (${ayat.length} ayat) ditambahkan!`);
  } catch (e) {
    showToast('❌ Gagal mengambil surat. Cek koneksi internet.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Simpan & Buat Memo Card';
  }
}

// FIX: dari tab Hafalan → hanya masuk Rencana Hafalan.
// Dari tab Bacaan → hanya masuk daftar Bacaan (lalu bisa dilatih lewat "Latih Hafalan"). Tidak dobel lagi.
function addCustomHafalan() {
  const title = document.getElementById('haf-custom-title').value.trim();
  const arabic = document.getElementById('haf-custom-arabic').value.trim();
  const latin = document.getElementById('haf-custom-latin').value.trim();
  const meaning = document.getElementById('haf-custom-meaning').value.trim();
  const step = document.getElementById('haf-custom-step').value.trim();
  if (!title || !arabic) return showToast('⚠️ Judul dan teks Arab wajib diisi.');

  if (customBacaanTarget) {
    state.customBacaanList.unshift({
      id: newId('cb'), mode: customBacaanTarget, step: step || 'Bacaan Custom',
      title, arabic, latin: latin || '-', meaning: meaning || '-'
    });
  } else {
    state.hafalanList.unshift({
      id: newId('haf'), title, category: 'Bacaan Sholat / Doa', sourceKey: '',
      verses: [{ num: 1, arabic, latin: latin || '-', meaning: meaning || '-', audio: '' }]
    });
  }
  saveState();
  renderHafalanList();
  renderBacaanSholatModule();
  closeModal('modal-add-hafalan');
  showToast('✅ Bacaan berhasil disimpan!');
}

function deleteHafalanItem(id) {
  const item = state.hafalanList.find(h => h.id === id);
  if (!item || !confirm(`Hapus "${item.title}" dari Rencana Hafalan?`)) return;
  state.hafalanList = state.hafalanList.filter(h => h.id !== id);
  saveState();
  renderHafalanList();
}

/* =====================================================================
   11. TASBIH, JURNAL DOA & DOA PILIHAN
   ===================================================================== */
// FIX: reset harian dilakukan SEBELUM menambah hitungan (ketukan pertama hari baru tidak hilang)
function ensureDzikirDay() {
  const today = getTodayStr();
  if (state.dzikir.todayDate !== today) {
    state.dzikir.todayDate = today;
    state.dzikir.todayTotal = 0;
  }
}

function renderDzikirCounter() {
  ensureDzikirDay();
  const active = DZIKIR_PRESETS[state.dzikir.activePresetIdx] || DZIKIR_PRESETS[0];
  document.getElementById('dzikir-presets-bar').innerHTML = DZIKIR_PRESETS.map((p, idx) => `
    <button onclick="selectDzikirPreset(${idx})" class="shrink-0 text-[11px] font-bold px-3 py-1.5 rounded-full border ${idx === state.dzikir.activePresetIdx ? 'bg-cobalt text-white border-cobalt' : 'bg-creamCard text-ink border-creamBorder'}">${p.label}</button>
  `).join('');
  document.getElementById('dzikir-arabic').textContent = active.arabic;
  document.getElementById('dzikir-latin').textContent = active.latin;
  document.getElementById('dzikir-meaning').textContent = active.meaning;
  document.getElementById('dzikir-current-count').textContent = state.dzikir.count;
  document.getElementById('dzikir-target-label').textContent = state.dzikir.target > 0 ? `dari ${state.dzikir.target}` : 'bebas';
  document.getElementById('dzikir-today-total').textContent = state.dzikir.todayTotal;
  // FIX: tombol target ikut menyesuaikan pilihan yang tersimpan
  document.querySelectorAll('.dtarget-btn').forEach(btn => {
    btn.className = Number(btn.dataset.dtarget) === state.dzikir.target
      ? 'dtarget-btn px-3 py-1 rounded-full bg-cobalt text-white'
      : 'dtarget-btn px-3 py-1 rounded-full bg-cream border border-creamBorder text-ink';
  });
}

function renderDzikirAndDoa() {
  renderDzikirCounter();
  renderJurnalDoaList();
  renderDoaPilihan();
}

function selectDzikirPreset(idx) {
  state.dzikir.activePresetIdx = idx;
  state.dzikir.count = 0;
  saveState();
  renderDzikirCounter();
}

function setDzikirTarget(t) {
  state.dzikir.target = t;
  saveState();
  renderDzikirCounter();
}

function tapDzikirCounter() {
  ensureDzikirDay();
  state.dzikir.count++;
  state.dzikir.todayTotal++;
  if (navigator.vibrate) navigator.vibrate(20);
  if (state.dzikir.target > 0 && state.dzikir.count === state.dzikir.target) {
    if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    showToast(`✨ Target ${state.dzikir.target}× tercapai!`);
  }
  saveState();
  renderDzikirCounter(); // FIX: tidak lagi merender ulang jurnal & doa pilihan setiap ketukan
}

function resetDzikirCounter() {
  state.dzikir.count = 0;
  saveState();
  renderDzikirCounter();
}

function setDoaTabMode(mode) {
  const isJ = mode === 'jurnal';
  document.getElementById('btn-doa-mode-jurnal').className = isJ ? 'py-1.5 rounded-full bg-cobalt text-white transition' : 'py-1.5 rounded-full text-inkMuted transition';
  document.getElementById('btn-doa-mode-pilihan').className = !isJ ? 'py-1.5 rounded-full bg-cobalt text-white transition' : 'py-1.5 rounded-full text-inkMuted transition';
  document.getElementById('doa-jurnal-panel').classList.toggle('hidden', !isJ);
  document.getElementById('doa-pilihan-panel').classList.toggle('hidden', isJ);
}

function savePersonalDoa() {
  const title = document.getElementById('jurnal-doa-title').value.trim();
  const body = document.getElementById('jurnal-doa-body').value.trim();
  if (!title || !body) return showToast('⚠️ Isi judul dan isi doamu dulu ya.');
  state.personalDoa.unshift({ id: newId('doa'), title, body, date: getTodayStr(), granted: false, grantedDate: null });
  document.getElementById('jurnal-doa-title').value = '';
  document.getElementById('jurnal-doa-body').value = '';
  saveState();
  renderJurnalDoaList();
  showToast('🤲 Doamu tersimpan!');
}

function togglePersonalDoaGranted(id) {
  const item = state.personalDoa.find(d => d.id === id);
  if (!item) return;
  item.granted = !item.granted;
  item.grantedDate = item.granted ? getTodayStr() : null;
  saveState();
  renderJurnalDoaList();
  if (item.granted) showToast('✨ Alhamdulillah, doa ditandai terkabul!');
}

function deletePersonalDoa(id) {
  const item = state.personalDoa.find(d => d.id === id);
  if (!item || !confirm(`Hapus doa "${item.title}" dari jurnal?`)) return;
  state.personalDoa = state.personalDoa.filter(d => d.id !== id);
  saveState();
  renderJurnalDoaList();
}

function renderJurnalDoaList() {
  const box = document.getElementById('jurnal-doa-list');
  if (!state.personalDoa.length) { box.innerHTML = emptyState('Jurnal doamu masih kosong.'); return; }
  box.innerHTML = state.personalDoa.map(d => `
    <div class="rounded-2xl p-4 doodle-border shadow-cafe space-y-2 ${d.granted ? 'bg-sageSoft/60' : 'bg-creamCard'}">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <span class="text-[10px] font-bold text-inkMuted">${esc(d.date)}</span>
          <h4 class="font-bold text-sm text-ink">${esc(d.title)}</h4>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button onclick="togglePersonalDoaGranted('${d.id}')" class="text-[10px] font-extrabold px-2.5 py-1 rounded-full ${d.granted ? 'bg-sage text-white' : 'bg-cobaltSoft text-cobalt'}">
            ${d.granted ? `✓ Terkabul (${esc(d.grantedDate)})` : '🤲 Tandai Terkabul'}
          </button>
          <button onclick="deletePersonalDoa('${d.id}')" class="text-inkMuted hover:text-coral px-1 text-xs" aria-label="Hapus doa">✕</button>
        </div>
      </div>
      <p class="text-xs text-ink/90 leading-relaxed whitespace-pre-line">${esc(d.body)}</p>
    </div>`).join('');
}

function renderDoaPilihan() {
  const q = (document.getElementById('doa-pilihan-search')?.value || '').toLowerCase();
  const filtered = DOA_PILIHAN_DATA.filter(d => d.title.toLowerCase().includes(q) || d.meaning.toLowerCase().includes(q));
  document.getElementById('doa-pilihan-list').innerHTML = filtered.length ? filtered.map(d => `
    <div class="bg-creamCard rounded-2xl p-4 doodle-border shadow-cafe space-y-1.5">
      <h4 class="font-bold text-xs text-cobalt">${esc(d.title)}</h4>
      <p dir="rtl" class="font-arabic text-xl text-right text-ink leading-loose">${esc(d.arabic)}</p>
      <p class="text-[11px] font-semibold italic text-inkMuted">${esc(d.latin)}</p>
      <p class="text-[11px] text-ink">"${esc(d.meaning)}"</p>
    </div>`).join('') : emptyState('Tidak ada doa yang cocok.');
}

/* =====================================================================
   12. FINANCE
   ===================================================================== */
function accName(id) {
  return state.finance.accounts.find(a => a.id === id)?.name || '(rekening dihapus)';
}

function renderFinanceModule() {
  const F = state.finance;
  const total = F.accounts.reduce((s, a) => s + Number(a.balance || 0), 0);
  document.getElementById('fin-total-balance').textContent = formatRp(total);

  document.getElementById('accounts-grid').innerHTML = F.accounts.map(a => `
    <div onclick="openAccountModal('${a.id}')" class="rounded-2xl p-3.5 text-white shadow-cafe cursor-pointer active:scale-95 transition flex flex-col justify-between min-h-[90px]" style="background-color:${a.color}">
      <div class="flex items-center justify-between gap-1">
        <span class="text-xs font-bold truncate">${esc(a.name)}</span>
        <span class="text-[10px] bg-white/20 px-1.5 py-0.5 rounded-full">✎</span>
      </div>
      <p class="text-sm font-extrabold tabular-nums mt-2">${formatRp(a.balance)}</p>
      ${a.balance < 0 ? '<p class="text-[10px] font-bold bg-white/25 rounded-full px-2 mt-1 self-start">Saldo minus</p>' : ''}
    </div>`).join('');

  // Grafik 7 hari
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const dStr = getRelativeDateStr(-i);
    const sum = F.transactions.filter(t => t.type === 'expense' && t.date === dStr).reduce((s, t) => s + t.amount, 0);
    days.push({ label: dStr.slice(8), sum });
  }
  const maxVal = Math.max(1, ...days.map(x => x.sum));
  document.getElementById('fin-7day-total').textContent = formatRp(days.reduce((s, x) => s + x.sum, 0));
  // FIX: hari tanpa pengeluaran tidak lagi tampil seperti ada batang 10%
  document.getElementById('fin-bar-chart').innerHTML = days.map(d => `
    <div class="flex-1 flex flex-col items-center gap-1 h-full justify-end" title="${formatRp(d.sum)}">
      ${d.sum > 0
        ? `<div class="w-4 bg-coral rounded-full" style="height:${Math.max(6, Math.round((d.sum / maxVal) * 100))}%"></div>`
        : `<div class="w-4 h-1 bg-creamBorder rounded-full"></div>`}
      <span class="text-[9px] font-bold text-inkMuted">${d.label}</span>
    </div>`).join('');

  // Riwayat mutasi
  const txSorted = [...F.transactions].sort((a, b) => b.date.localeCompare(a.date));
  const txShown = showAllTx ? txSorted : txSorted.slice(0, 20);
  document.getElementById('fin-transactions-list').innerHTML = (txShown.length ? txShown.map(tx => {
    let title, sub, amount, color;
    if (tx.type === 'transfer') {
      title = `⇄ Transfer${tx.note ? ` · ${esc(tx.note)}` : ''}`;
      sub = `${esc(tx.date)} · ${esc(accName(tx.accountId))} → ${esc(accName(tx.toAccountId))}`;
      amount = formatRp(tx.amount);
      color = 'text-cobalt';
    } else {
      const isExp = tx.type === 'expense';
      title = `${esc(tx.category)}${tx.note ? ` · ${esc(tx.note)}` : ''}`;
      sub = `${esc(tx.date)} · ${esc(accName(tx.accountId))}`;
      amount = `${isExp ? '−' : '+'}${formatRp(tx.amount)}`;
      color = isExp ? 'text-coral' : 'text-sage';
    }
    return `
      <div class="bg-cream rounded-xl p-2.5 border border-creamBorder flex items-center justify-between gap-2 text-xs">
        <div class="min-w-0">
          <p class="font-bold text-ink truncate">${title}</p>
          <p class="text-[10px] text-inkMuted truncate">${sub}</p>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <span class="font-extrabold tabular-nums ${color}">${amount}</span>
          <button onclick="deleteTransaction('${tx.id}')" class="text-inkMuted hover:text-coral px-1" aria-label="Hapus transaksi">✕</button>
        </div>
      </div>`;
  }).join('') : emptyState('Belum ada transaksi.'))
    + (txSorted.length > 20 ? `<button onclick="showAllTx=!showAllTx; renderFinanceModule()" class="w-full text-[11px] font-bold text-cobalt py-1">${showAllTx ? 'Tampilkan lebih sedikit' : `Lihat semua (${txSorted.length})`}</button>` : '');

  const curMonth = getTodayStr().slice(0, 7);

  // Budget
  document.getElementById('fin-budgets-list').innerHTML = F.budgets.length ? F.budgets.map(b => {
    const spent = F.transactions.filter(t => t.type === 'expense' && t.category.toLowerCase() === b.category.toLowerCase() && t.date.startsWith(curMonth)).reduce((s, t) => s + t.amount, 0);
    const rawPct = Math.round((spent / b.limit) * 100);
    const over = rawPct > 100;
    return `
      <div class="bg-cream rounded-xl p-2.5 border border-creamBorder space-y-1 text-xs">
        <div class="flex justify-between items-center font-bold gap-2">
          <span class="truncate">${esc(b.category)}</span>
          <span class="flex items-center gap-1 shrink-0"><span class="${over ? 'text-coral' : 'text-cobalt'}">${formatRp(spent)} / ${formatRp(b.limit)}</span>
          <button onclick="deleteFinItem('budgets','${b.id}')" class="text-inkMuted hover:text-coral px-1" aria-label="Hapus budget">✕</button></span>
        </div>
        <div class="w-full h-2 bg-white rounded-full overflow-hidden"><div class="h-full ${over ? 'bg-coral' : 'bg-cobalt'} rounded-full" style="width:${Math.min(100, rawPct)}%"></div></div>
        ${over ? `<p class="text-[10px] font-bold text-coral">Lewat ${formatRp(spent - b.limit)} dari batas (${rawPct}%)</p>` : ''}
      </div>`;
  }).join('') : emptyState('Belum ada batas anggaran.');

  // Tagihan
  document.getElementById('fin-bills-list').innerHTML = F.bills.length ? [...F.bills].sort((a, b) => a.dueDay - b.dueDay).map(b => {
    const paid = b.paidMonth === curMonth;
    return `
      <div class="bg-cream rounded-xl p-2.5 border border-creamBorder flex items-center justify-between text-xs gap-2">
        <div class="min-w-0"><p class="font-bold truncate">${esc(b.name)}</p><p class="text-[10px] text-inkMuted">Tgl ${b.dueDay} · ${formatRp(b.amount)}</p></div>
        <div class="flex items-center gap-1 shrink-0">
          ${paid
            ? `<span class="px-3 py-1 rounded-full font-extrabold text-[11px] bg-sage text-white">✓ Lunas</span>`
            : `<button onclick="openPayBillModal('${b.id}')" class="px-3 py-1 rounded-full font-extrabold text-[11px] bg-coral text-white">Bayar</button>`}
          <button onclick="deleteFinItem('bills','${b.id}')" class="text-inkMuted hover:text-coral px-1" aria-label="Hapus tagihan">✕</button>
        </div>
      </div>`;
  }).join('') : emptyState('Belum ada tagihan rutin.');

  // Goals
  document.getElementById('fin-goals-list').innerHTML = F.goals.length ? F.goals.map(g => {
    const pct = Math.min(100, Math.round((g.current / g.target) * 100));
    return `
      <div class="bg-cream rounded-xl p-2.5 border border-creamBorder space-y-1.5 text-xs">
        <div class="flex justify-between items-center gap-2">
          <div class="min-w-0"><p class="font-bold truncate">${esc(g.name)}</p><p class="text-[10px] text-inkMuted">${formatRp(g.current)} / ${formatRp(g.target)} · ${pct}%</p></div>
          <div class="flex items-center gap-1 shrink-0">
            <button onclick="openGoalDepositModal('${g.id}')" class="bg-cobalt text-white text-[10px] font-bold px-2.5 py-1 rounded-full">+ Setor</button>
            <button onclick="deleteFinItem('goals','${g.id}')" class="text-inkMuted hover:text-coral px-1" aria-label="Hapus goal">✕</button>
          </div>
        </div>
        <div class="w-full h-2 bg-white rounded-full overflow-hidden"><div class="h-full bg-sage rounded-full" style="width:${pct}%"></div></div>
      </div>`;
  }).join('') : emptyState('Belum ada target tabungan.');

  // Wishlist
  document.getElementById('fin-wishlist-list').innerHTML = F.wishlist.length ? F.wishlist.map(w => `
    <div class="bg-cream rounded-xl p-2.5 border border-creamBorder flex items-center justify-between text-xs gap-2">
      <div class="min-w-0"><p class="font-bold truncate">${esc(w.name)}</p><p class="text-[10px] text-inkMuted">${formatRp(w.price)}</p></div>
      <button onclick="completeWishlist('${w.id}')" class="text-sage font-bold text-[11px] shrink-0">✓ Tercapai</button>
    </div>`).join('') : emptyState('Wishlist masih kosong.');
}

function categoryOptions(type) {
  if (type === 'income') return INCOME_CATS;
  const fromBudgets = state.finance.budgets.map(b => b.category).filter(c => !EXPENSE_CATS.some(e => e.toLowerCase() === c.toLowerCase()));
  return [...EXPENSE_CATS, ...fromBudgets];
}

function fillTxCategories() {
  document.getElementById('tx-category').innerHTML = categoryOptions(txType).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
}

function openAddTransactionModal() {
  if (!state.finance.accounts.length) return showToast('Tambahkan rekening dulu di tab Finance.');
  document.getElementById('tx-account').innerHTML = state.finance.accounts.map(a => `<option value="${a.id}">${esc(a.name)} (${formatRp(a.balance)})</option>`).join('');
  document.getElementById('tx-amount').value = '';
  document.getElementById('tx-note').value = '';
  document.getElementById('tx-date').value = getTodayStr();
  setTxType(txType);
  openModal('modal-transaction');
  setTimeout(() => document.getElementById('tx-amount').focus(), 50);
}

// FIX: kategori menyesuaikan jenis (tidak bisa lagi "Gaji" sebagai pengeluaran)
function setTxType(t) {
  txType = t;
  document.getElementById('tx-type-expense').className = t === 'expense' ? 'py-1.5 rounded-full bg-coral text-white' : 'py-1.5 rounded-full text-inkMuted';
  document.getElementById('tx-type-income').className = t === 'income' ? 'py-1.5 rounded-full bg-sage text-white' : 'py-1.5 rounded-full text-inkMuted';
  fillTxCategories();
}

function saveTransaction() {
  const amount = Number(document.getElementById('tx-amount').value);
  if (!Number.isFinite(amount) || amount <= 0) return showToast('⚠️ Isi nominal transaksi.');
  const category = document.getElementById('tx-category').value;
  const accountId = document.getElementById('tx-account').value;
  const note = document.getElementById('tx-note').value.trim();
  const date = document.getElementById('tx-date').value || getTodayStr();
  const acc = state.finance.accounts.find(a => a.id === accountId);
  if (!acc) return showToast('⚠️ Pilih rekening.');

  // FIX: pengeluaran melebihi saldo tidak lagi dibulatkan diam-diam ke 0
  if (txType === 'expense' && amount > acc.balance) {
    const ok = confirm(`Saldo ${acc.name} hanya ${formatRp(acc.balance)}.\nTetap catat pengeluaran ${formatRp(amount)}? Saldo akan menjadi ${formatRp(acc.balance - amount)}.`);
    if (!ok) return;
  }
  acc.balance += txType === 'expense' ? -amount : amount;
  state.finance.transactions.unshift({ id: newId('tx'), type: txType, amount, category, accountId, note, date });
  saveState();
  closeModal('modal-transaction');
  renderFinanceModule();
  renderMiniCalendar();
  showToast('💳 Transaksi tersimpan!');
}

// FIX: transaksi bisa dihapus, dan saldo rekening dikembalikan
function deleteTransaction(id) {
  const F = state.finance;
  const tx = F.transactions.find(t => t.id === id);
  if (!tx) return;
  const label = tx.type === 'transfer' ? `transfer ${formatRp(tx.amount)}` : `${tx.category} ${formatRp(tx.amount)}`;
  if (!confirm(`Hapus ${label} (${tx.date})?\nSaldo rekening akan dikembalikan.`)) return;
  const from = F.accounts.find(a => a.id === tx.accountId);
  if (tx.type === 'expense' && from) from.balance += tx.amount;
  if (tx.type === 'income' && from) from.balance -= tx.amount;
  if (tx.type === 'transfer') {
    const to = F.accounts.find(a => a.id === tx.toAccountId);
    if (from) from.balance += tx.amount;
    if (to) to.balance -= tx.amount;
  }
  if (tx.billId) {
    const bill = F.bills.find(b => b.id === tx.billId);
    if (bill && bill.paidMonth === tx.date.slice(0, 7)) bill.paidMonth = null;
  }
  F.transactions = F.transactions.filter(t => t.id !== id);
  saveState();
  renderFinanceModule();
  renderMiniCalendar();
  showToast('🗑️ Transaksi dihapus.');
}

function openAccountModal(id = null) {
  const del = document.getElementById('btn-delete-acc');
  const a = id ? state.finance.accounts.find(x => x.id === id) : null;
  document.getElementById('modal-acc-title').textContent = a ? 'Edit Rekening' : 'Tambah Rekening';
  document.getElementById('acc-edit-id').value = a ? a.id : '';
  document.getElementById('acc-name-input').value = a ? a.name : '';
  document.getElementById('acc-balance-input').value = a ? a.balance : '0';
  del.classList.toggle('hidden', !a);
  pickAccountColor(a?.color || '#1456B8');
  openModal('modal-account');
}

// FIX: lingkaran warna terpilih sekarang ikut berpindah
function pickAccountColor(hex) {
  selectedAccColor = hex;
  document.querySelectorAll('.acc-color-dot').forEach(dot => {
    dot.classList.toggle('ring-2', dot.dataset.color === hex);
    dot.classList.toggle('ring-offset-2', dot.dataset.color === hex);
    dot.classList.toggle('ring-ink', dot.dataset.color === hex);
  });
}

function saveAccountModal() {
  const id = document.getElementById('acc-edit-id').value;
  const name = document.getElementById('acc-name-input').value.trim();
  const balance = Number(document.getElementById('acc-balance-input').value) || 0;
  if (!name) return showToast('⚠️ Isi nama rekening.');
  if (id) {
    const a = state.finance.accounts.find(x => x.id === id);
    if (a) { a.name = name; a.balance = balance; a.color = selectedAccColor; }
  } else {
    state.finance.accounts.push({ id: newId('acc'), name, balance, color: selectedAccColor });
  }
  saveState();
  closeModal('modal-account');
  renderFinanceModule();
  showToast('✅ Rekening disimpan!');
}

function deleteEditingAccount() {
  const id = document.getElementById('acc-edit-id').value;
  const a = state.finance.accounts.find(x => x.id === id);
  if (!a) return;
  if (state.finance.accounts.length <= 1) return showToast('Minimal harus ada 1 rekening.');
  const used = state.finance.transactions.filter(t => t.accountId === id || t.toAccountId === id).length;
  const msg = `Hapus rekening "${a.name}" (saldo ${formatRp(a.balance)})?` + (used ? `\n\n${used} transaksi lama tetap tersimpan, tapi rekeningnya akan tertulis "(rekening dihapus)".` : '');
  if (!confirm(msg)) return;
  state.finance.accounts = state.finance.accounts.filter(x => x.id !== id);
  saveState();
  closeModal('modal-account');
  renderFinanceModule();
}

function openTransferModal() {
  if (state.finance.accounts.length < 2) return showToast('Butuh minimal 2 rekening untuk transfer.');
  const opts = state.finance.accounts.map(a => `<option value="${a.id}">${esc(a.name)} (${formatRp(a.balance)})</option>`).join('');
  document.getElementById('tf-from-select').innerHTML = opts;
  document.getElementById('tf-to-select').innerHTML = opts;
  document.getElementById('tf-to-select').selectedIndex = 1;
  document.getElementById('tf-amount-input').value = '';
  openModal('modal-transfer');
}

function executeAccountTransfer() {
  const fromId = document.getElementById('tf-from-select').value;
  const toId = document.getElementById('tf-to-select').value;
  const amt = Number(document.getElementById('tf-amount-input').value);
  if (fromId === toId) return showToast('⚠️ Pilih 2 rekening yang berbeda.');
  if (!Number.isFinite(amt) || amt <= 0) return showToast('⚠️ Isi nominal yang valid.');
  const f = state.finance.accounts.find(a => a.id === fromId);
  const t = state.finance.accounts.find(a => a.id === toId);
  if (!f || !t) return;
  // FIX: transfer melebihi saldo DITOLAK (sebelumnya membuat uang dari nol)
  if (amt > f.balance) return showToast(`⚠️ Saldo ${f.name} tidak cukup (${formatRp(f.balance)}).`);
  f.balance -= amt;
  t.balance += amt;
  // FIX: transfer tercatat di riwayat mutasi (tidak dihitung sebagai pengeluaran)
  state.finance.transactions.unshift({ id: newId('tx'), type: 'transfer', amount: amt, category: 'Transfer', accountId: fromId, toAccountId: toId, note: '', date: getTodayStr() });
  saveState();
  closeModal('modal-transfer');
  renderFinanceModule();
  renderMiniCalendar();
  showToast(`⇄ Transfer ${formatRp(amt)} berhasil!`);
}

/* --- Modal serbaguna: budget, tagihan, goal, wishlist, bayar tagihan, setor goal --- */
const INPUT_CLS = 'w-full bg-cream border border-creamBorder rounded-xl px-3 py-2.5 outline-none';

function openFinExtra(kind, title, fieldsHtml, extraId = '') {
  document.getElementById('fin-extra-kind').value = kind;
  document.getElementById('fin-extra-kind').dataset.ref = extraId;
  document.getElementById('fin-extra-title').textContent = title;
  document.getElementById('fin-extra-fields').innerHTML = fieldsHtml;
  openModal('modal-fin-extra');
}

function openAddBudgetModal() {
  openFinExtra('budget', '+ Batas Anggaran', `
    <select id="fe-f1" class="${INPUT_CLS} font-bold">${EXPENSE_CATS.map(c => `<option>${esc(c)}</option>`).join('')}</select>
    <input type="number" id="fe-f2" inputmode="numeric" placeholder="Limit Bulanan (Rp)" class="${INPUT_CLS}" />`);
}

function openAddBillModal() {
  openFinExtra('bill', '+ Tagihan Rutin', `
    <input type="text" id="fe-f1" placeholder="Nama Tagihan (mis: Listrik)" class="${INPUT_CLS}" />
    <input type="number" id="fe-f2" inputmode="numeric" placeholder="Nominal (Rp)" class="${INPUT_CLS}" />
    <input type="number" id="fe-f3" inputmode="numeric" min="1" max="31" placeholder="Tanggal Jatuh Tempo (1-31)" value="20" class="${INPUT_CLS}" />`);
}

function openAddGoalModal() {
  openFinExtra('goal', '+ Target Tabungan', `
    <input type="text" id="fe-f1" placeholder="Nama Goal (mis: Liburan)" class="${INPUT_CLS}" />
    <input type="number" id="fe-f2" inputmode="numeric" placeholder="Target Dana (Rp)" class="${INPUT_CLS}" />`);
}

function openAddWishlistModal() {
  openFinExtra('wishlist', '+ Wishlist Belanja', `
    <input type="text" id="fe-f1" placeholder="Nama Barang" class="${INPUT_CLS}" />
    <input type="number" id="fe-f2" inputmode="numeric" placeholder="Perkiraan Harga (Rp)" class="${INPUT_CLS}" />`);
}

// FIX: bayar tagihan bisa memilih rekening (sebelumnya selalu rekening pertama)
function openPayBillModal(billId) {
  const b = state.finance.bills.find(x => x.id === billId);
  if (!b) return;
  openFinExtra('paybill', `Bayar ${b.name}`, `
    <p class="text-inkMuted">Nominal: <b class="text-ink">${formatRp(b.amount)}</b></p>
    <label class="block font-bold text-inkMuted">Bayar dari rekening</label>
    <select id="fe-f1" class="${INPUT_CLS} font-bold">${state.finance.accounts.map(a => `<option value="${a.id}">${esc(a.name)} (${formatRp(a.balance)})</option>`).join('')}</select>`, billId);
}

function openGoalDepositModal(goalId) {
  const g = state.finance.goals.find(x => x.id === goalId);
  if (!g) return;
  openFinExtra('goaldeposit', `Setor ke ${g.name}`, `
    <input type="number" id="fe-f2" inputmode="numeric" placeholder="Nominal setoran (Rp)" value="100000" class="${INPUT_CLS}" />
    <p class="text-[10px] text-inkMuted">Hanya mencatat progres goal. Kalau uangnya dipindah ke rekening tabungan, catat juga lewat ⇄ Transfer.</p>`, goalId);
}

function saveFinExtra() {
  const kindEl = document.getElementById('fin-extra-kind');
  const kind = kindEl.value;
  const ref = kindEl.dataset.ref;
  const f1 = (document.getElementById('fe-f1')?.value || '').trim();
  const f2 = Number(document.getElementById('fe-f2')?.value) || 0;
  const f3 = Number(document.getElementById('fe-f3')?.value);
  const F = state.finance;

  if (kind === 'paybill') {
    const b = F.bills.find(x => x.id === ref);
    const acc = F.accounts.find(a => a.id === f1);
    const m = getTodayStr().slice(0, 7);
    if (!b || !acc || b.paidMonth === m) return closeModal('modal-fin-extra');
    if (b.amount > acc.balance && !confirm(`Saldo ${acc.name} hanya ${formatRp(acc.balance)}. Tetap bayar? Saldo akan minus.`)) return;
    b.paidMonth = m;
    acc.balance -= b.amount;
    F.transactions.unshift({ id: newId('tx'), type: 'expense', amount: b.amount, category: 'Tagihan', accountId: acc.id, billId: b.id, note: b.name, date: getTodayStr() });
    saveState(); closeModal('modal-fin-extra'); renderFinanceModule(); renderMiniCalendar();
    return showToast(`✅ Tagihan ${b.name} dibayar dari ${acc.name}!`);
  }
  if (kind === 'goaldeposit') {
    const g = F.goals.find(x => x.id === ref);
    if (!g || f2 <= 0) return showToast('⚠️ Isi nominal setoran.');
    g.current += f2;
    saveState(); closeModal('modal-fin-extra'); renderFinanceModule();
    return showToast(g.current >= g.target ? `🎉 Goal ${g.name} tercapai!` : `+${formatRp(f2)} ke ${g.name}`);
  }

  // FIX: validasi dengan pesan, tidak diam saja
  if (!f1) return showToast('⚠️ Nama/kategori wajib diisi.');
  if (kind !== 'wishlist' && f2 <= 0) return showToast('⚠️ Nominal harus lebih dari 0.');
  if (kind === 'bill' && !(f3 >= 1 && f3 <= 31)) return showToast('⚠️ Tanggal jatuh tempo harus 1–31.');

  if (kind === 'budget') {
    const existing = F.budgets.find(b => b.category.toLowerCase() === f1.toLowerCase());
    if (existing) existing.limit = f2;
    else F.budgets.push({ id: newId('bg'), category: f1, limit: f2 });
  }
  if (kind === 'bill') F.bills.push({ id: newId('bl'), name: f1, amount: f2, dueDay: Math.round(f3), paidMonth: null });
  if (kind === 'goal') F.goals.push({ id: newId('gl'), name: f1, target: f2, current: 0 });
  if (kind === 'wishlist') F.wishlist.push({ id: newId('wl'), name: f1, price: f2 });

  saveState();
  closeModal('modal-fin-extra');
  renderFinanceModule();
  showToast('✅ Tersimpan!');
}

function deleteFinItem(listName, id) {
  const list = state.finance[listName];
  const item = list?.find(x => x.id === id);
  if (!item) return;
  const label = item.name || item.category;
  if (!confirm(`Hapus "${label}"?`)) return;
  state.finance[listName] = list.filter(x => x.id !== id);
  saveState();
  renderFinanceModule();
}

function completeWishlist(id) {
  const w = state.finance.wishlist.find(x => x.id === id);
  if (!w || !confirm(`Tandai "${w.name}" sudah tercapai? Item akan dihapus dari wishlist.`)) return;
  state.finance.wishlist = state.finance.wishlist.filter(x => x.id !== id);
  saveState();
  renderFinanceModule();
  showToast('🎉 Wishlist tercapai!');
}

/* =====================================================================
   13. FISIK: PETA & REKAM RUTE GPS
   ===================================================================== */
function makeTileLayer() {
  return L.tileLayer(ESRI_TILES, { attribution: ESRI_ATTR, maxZoom: 19 });
}

function initLiveGpsMap() {
  if (liveMap || !window.L) return;
  const el = document.getElementById('live-route-map');
  if (!el) return;
  liveMap = L.map('live-route-map', { zoomControl: false }).setView([-6.1200, 106.1503], 15);
  makeTileLayer().addTo(liveMap);
  gpsMarker = L.circleMarker([-6.1200, 106.1503], { radius: 7, color: '#FFFDF8', weight: 2, fillColor: '#C85A53', fillOpacity: 1 }).addTo(liveMap);
}

function calcHaversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function routeDistanceKm(coords) {
  let sum = 0;
  for (let i = 1; i < coords.length; i++) sum += calcHaversineKm(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
  return sum;
}

function updateLiveGpsUi() {
  const distKm = routeDistanceKm(gpsCoords);
  const elapsedSec = isGpsTracking ? Math.max(0, Math.floor((Date.now() - gpsStartMs) / 1000)) : 0;
  const hh = Math.floor(elapsedSec / 3600);
  const mm = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');
  document.getElementById('gps-live-dist').textContent = `${distKm.toFixed(2)} km`;
  document.getElementById('gps-live-time').textContent = hh ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`;
  document.getElementById('gps-live-pace').textContent = distKm >= 0.05 ? fmtPace((elapsedSec / 60) / distKm) : `--'--"`;
}

function pushGpsPoint(lat, lon) {
  gpsCoords.push([lat, lon]);
  if (liveMap) {
    if (!gpsPolyline) gpsPolyline = L.polyline(gpsCoords, { color: '#1456B8', weight: 5 }).addTo(liveMap);
    else gpsPolyline.setLatLngs(gpsCoords);
    gpsMarker?.setLatLng([lat, lon]);
    liveMap.panTo([lat, lon]);
  }
  updateLiveGpsUi();
}

// FIX: saring titik GPS yang tidak akurat / meloncat, supaya jarak tidak bertambah saat diam
const GPS_MAX_ACCURACY_M = 30;
const GPS_MIN_STEP_KM = 0.005;   // 5 meter
const GPS_MAX_SPEED_MS = 15;     // ±54 km/jam, di atas itu dianggap loncatan sinyal

function handleGpsFix(pos) {
  const { latitude: lat, longitude: lon, accuracy } = pos.coords;
  const statusEl = document.getElementById('gps-status-text');
  if (accuracy > GPS_MAX_ACCURACY_M) {
    statusEl.textContent = `📡 Menunggu sinyal GPS lebih akurat (±${Math.round(accuracy)} m)...`;
    return;
  }
  statusEl.textContent = `🔴 Merekam rute · akurasi ±${Math.round(accuracy)} m · biarkan layar menyala`;
  if (gpsLastFix) {
    const stepKm = calcHaversineKm(gpsLastFix.lat, gpsLastFix.lon, lat, lon);
    const dtSec = Math.max(1, (pos.timestamp - gpsLastFix.t) / 1000);
    if (stepKm < GPS_MIN_STEP_KM) return;
    if ((stepKm * 1000) / dtSec > GPS_MAX_SPEED_MS) return;
  }
  gpsLastFix = { lat, lon, t: pos.timestamp };
  pushGpsPoint(lat, lon);
}

function handleGpsError(err) {
  const statusEl = document.getElementById('gps-status-text');
  if (err.code === 1) {
    statusEl.textContent = '⚠️ Izin lokasi ditolak. Aktifkan izin lokasi untuk browser/aplikasi ini.';
    showToast('⚠️ Izin lokasi ditolak.');
  } else if (err.code === 2) {
    statusEl.textContent = '📡 Sinyal GPS belum ditemukan. Coba di area terbuka.';
  } else {
    statusEl.textContent = '📡 GPS lambat merespons, masih mencoba...';
  }
}

// FIX: minta layar tetap menyala selama merekam (Wake Lock API), karena browser
// menghentikan GPS saat layar terkunci
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener?.('release', () => { wakeLock = null; });
    }
  } catch (e) { /* tidak didukung / ditolak */ }
}

function releaseWakeLock() {
  try { wakeLock?.release(); } catch (e) { /* abaikan */ }
  wakeLock = null;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && isGpsTracking && !wakeLock) requestWakeLock();
});

function startGpsRouteTracking() {
  if (!('geolocation' in navigator) && !DEV_MODE) return showToast('⚠️ Perangkat ini tidak mendukung GPS.');
  initLiveGpsMap();
  isGpsTracking = true;
  gpsStartMs = Date.now();
  gpsCoords = [];
  gpsLastFix = null;
  gpsUsedSimulation = false;
  if (gpsPolyline && liveMap) { liveMap.removeLayer(gpsPolyline); gpsPolyline = null; }

  document.getElementById('gps-idle-controls').classList.add('hidden');
  document.getElementById('gps-active-controls').classList.remove('hidden');
  // FIX: tombol simulasi hanya muncul di mode pengembang (buka dengan ?dev=1)
  document.getElementById('btn-sim-gps').classList.toggle('hidden', !DEV_MODE);
  document.getElementById('gps-status-text').textContent = '📡 Mencari sinyal GPS...';

  gpsTimerInterval = setInterval(updateLiveGpsUi, 1000);
  requestWakeLock();
  if ('geolocation' in navigator) {
    gpsWatchId = navigator.geolocation.watchPosition(handleGpsFix, handleGpsError, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  }
}

function toggleSimulatedWalk() {
  if (gpsSimInterval) {
    clearInterval(gpsSimInterval);
    gpsSimInterval = null;
    showToast('⏸ Simulasi jalan dijeda');
    return;
  }
  gpsUsedSimulation = true;
  if (gpsCoords.length === 0) pushGpsPoint(-6.1200, 106.1503);
  showToast('⚡ Simulasi aktif (tidak dihitung ke pelayaran)');
  gpsSimInterval = setInterval(() => {
    const last = gpsCoords[gpsCoords.length - 1];
    pushGpsPoint(last[0] + (Math.random() * 0.0007 - 0.0001), last[1] + (Math.random() * 0.0008 + 0.0002));
  }, 1200);
}

function stopGpsTracking() {
  isGpsTracking = false;
  if (gpsWatchId !== null) navigator.geolocation.clearWatch(gpsWatchId);
  gpsWatchId = null;
  clearInterval(gpsTimerInterval);
  clearInterval(gpsSimInterval);
  gpsSimInterval = null;
  releaseWakeLock();
  document.getElementById('gps-idle-controls').classList.remove('hidden');
  document.getElementById('gps-active-controls').classList.add('hidden');
  document.getElementById('btn-sim-gps').classList.add('hidden');
  document.getElementById('gps-status-text').textContent = 'Siap melacak jalan kaki, lari, atau bersepeda';
}

function cancelGpsRouteTracking() {
  if (gpsCoords.length > 1 && !confirm('Batalkan rekaman? Rute yang sudah terekam akan dibuang.')) return;
  stopGpsTracking();
  gpsCoords = [];
  if (gpsPolyline && liveMap) { liveMap.removeLayer(gpsPolyline); gpsPolyline = null; }
  updateLiveGpsUi();
}

function finishAndSaveGpsRoute() {
  const distKm = Number(routeDistanceKm(gpsCoords).toFixed(2));
  // FIX: rute kosong tidak lagi disimpan sebagai 0,25 km palsu
  if (gpsCoords.length < 2 || distKm < 0.02) {
    if (confirm('Rute belum terekam (jarak hampir 0 km).\n\nOK = buang sesi ini\nBatal = lanjut merekam')) {
      stopGpsTracking();
      gpsCoords = [];
      updateLiveGpsUi();
    }
    return;
  }
  const durSec = Math.max(1, Math.round((Date.now() - gpsStartMs) / 1000));
  const savedCoords = gpsCoords.slice();
  const simulated = gpsUsedSimulation;
  stopGpsTracking();

  const newWo = {
    id: newId('wo'),
    type: (simulated ? '(Simulasi) ' : '') + (distKm >= 3 ? 'Lari / Jalan Rute GPS' : 'Jalan Kaki Rute GPS'),
    duration: Math.max(1, Math.round(durSec / 60)),
    durationSec: durSec,
    distanceKm: distKm,
    calories: null,
    feeling: 'Segar banget ✨',
    date: getTodayStr(),
    simulated,
    coords: savedCoords
  };
  state.fisik.workouts.unshift(newWo);
  saveState();
  renderFisikModule();
  renderMiniCalendar();
  showToast(`🎉 Rute (${newWo.distanceKm} km) tersimpan!`);
  openSavedRouteDetail(newWo.id);
}

/* =====================================================================
   14. FISIK: PELAYARAN, GERAK 5 MENIT, OLAHRAGA, BERAT BADAN
   ===================================================================== */
function realWorkouts() {
  return state.fisik.workouts.filter(w => !w.simulated);
}

function totalRealKm() {
  return realWorkouts().reduce((s, w) => s + Number(w.distanceKm || 0), 0);
}

// FIX: ganti rute = pelayaran baru, progres dihitung dari 0 (bukan dari total sepanjang masa)
function cycleVoyageDestination() {
  const next = VOYAGE_ROUTES[((state.fisik.voyageIdx || 0) + 1) % VOYAGE_ROUTES.length];
  if (!confirm(`Mulai pelayaran baru: ${next.title}?\nProgres rute ini dimulai dari 0 km.`)) return;
  state.fisik.voyageIdx = ((state.fisik.voyageIdx || 0) + 1) % VOYAGE_ROUTES.length;
  state.fisik.voyageStartKm = totalRealKm();
  saveState();
  renderFisikModule();
}

function update5MinUi() {
  const elapsed = 300 - fiveMinRemainingSec;
  const stepIdx = Math.min(FIVE_MIN_STEPS.length - 1, Math.floor(elapsed / 60));
  const step = FIVE_MIN_STEPS[stepIdx];
  const m = String(Math.floor(fiveMinRemainingSec / 60)).padStart(2, '0');
  const s = String(fiveMinRemainingSec % 60).padStart(2, '0');
  document.getElementById('five-min-clock').textContent = `${m}:${s}`;
  document.getElementById('five-min-step-badge').textContent = `Gerakan ${stepIdx + 1} / ${FIVE_MIN_STEPS.length} · ${step.name}`;
  document.getElementById('five-min-instruction').textContent = step.tip;
}

function openQuick5MinModal() {
  stop5MinTimer();
  fiveMinRemainingSec = 300;
  update5MinUi();
  document.getElementById('btn-5min-toggle').textContent = '▶ Mulai 5 Menit';
  openModal('modal-5min');
}

function toggle5MinTimer() {
  if (fiveMinRunning) {
    stop5MinTimer();
    document.getElementById('btn-5min-toggle').textContent = '▶ Lanjutkan';
    return;
  }
  fiveMinRunning = true;
  document.getElementById('btn-5min-toggle').textContent = '⏸ Jeda';
  fiveMinTimerInterval = setInterval(() => {
    fiveMinRemainingSec = Math.max(0, fiveMinRemainingSec - 1);
    const prevStep = Math.floor((300 - fiveMinRemainingSec - 1) / 60);
    const curStep = Math.floor((300 - fiveMinRemainingSec) / 60);
    if (curStep !== prevStep && fiveMinRemainingSec > 0 && navigator.vibrate) navigator.vibrate(150);
    update5MinUi();
    if (fiveMinRemainingSec <= 0) complete5MinWorkout(true);
  }, 1000);
}

function stop5MinTimer() {
  fiveMinRunning = false;
  clearInterval(fiveMinTimerInterval);
  fiveMinTimerInterval = null;
}

// FIX: durasi yang dicatat = waktu yang benar-benar dijalani
function complete5MinWorkout(auto = false) {
  const elapsed = 300 - fiveMinRemainingSec;
  if (!auto && elapsed < 30 && !confirm('Timer belum berjalan (kurang dari 30 detik). Tetap catat 5 menit gerak?')) return;
  stop5MinTimer();
  const minutes = elapsed < 30 ? 5 : Math.max(1, Math.round(elapsed / 60));
  state.fisik.workouts.unshift({
    id: newId('wo'), type: 'Gerak Ringan 5 Menit ⚡', duration: minutes, durationSec: null,
    distanceKm: 0, calories: null, feeling: 'Lumayan gerak 🌱', date: getTodayStr(), simulated: false, coords: null
  });
  saveState();
  closeModal('modal-5min');
  renderFisikModule();
  renderMiniCalendar();
  showToast(`⚡ Mantap! Gerak ${minutes} menit tercatat!`);
}

function openAddWorkoutModal() {
  pickWorkoutFeeling(selectedWorkoutFeeling);
  openModal('modal-workout');
}

function pickWorkoutFeeling(val) {
  selectedWorkoutFeeling = val;
  document.querySelectorAll('.wo-feel-btn').forEach(btn => {
    btn.className = btn.textContent.includes(val.split(' ')[0])
      ? 'wo-feel-btn py-2 rounded-xl bg-cobalt text-white'
      : 'wo-feel-btn py-2 rounded-xl bg-cream border border-creamBorder';
  });
}

function saveWorkout() {
  const type = document.getElementById('wo-type').value.trim() || 'Olahraga';
  const duration = Math.max(1, Number(document.getElementById('wo-duration').value) || 30);
  const distRaw = document.getElementById('wo-distance').value.trim();
  const calRaw = document.getElementById('wo-calories').value.trim();
  const dist = distRaw ? Number(distRaw) : 0;
  if (!Number.isFinite(dist) || dist < 0 || dist > 300) return showToast('⚠️ Jarak tidak valid.');
  state.fisik.workouts.unshift({
    id: newId('wo'), type, duration, durationSec: null, distanceKm: dist,
    calories: calRaw ? Number(calRaw) : null, feeling: selectedWorkoutFeeling, date: getTodayStr(), simulated: false, coords: null
  });
  saveState();
  closeModal('modal-workout');
  renderFisikModule();
  renderMiniCalendar();
  showToast(`🏃 ${type} (${duration} mnt) tersimpan!`);
}

function deleteWorkout(id, ev) {
  ev?.stopPropagation();
  const w = state.fisik.workouts.find(x => x.id === id);
  if (!w || !confirm(`Hapus "${w.type}" (${w.date})?`)) return;
  state.fisik.workouts = state.fisik.workouts.filter(x => x.id !== id);
  state.fisik.voyageStartKm = Math.min(state.fisik.voyageStartKm, totalRealKm());
  saveState();
  renderFisikModule();
  renderMiniCalendar();
}

function renderWeightHistory() {
  const box = document.getElementById('weight-history');
  if (!box) return;
  const list = [...state.fisik.weights].reverse().slice(0, 30);
  box.innerHTML = list.length ? `<p class="font-bold text-inkMuted">Riwayat timbang</p>` + list.map(w => `
    <div class="flex items-center justify-between bg-cream rounded-lg px-3 py-1.5 border border-creamBorder">
      <span class="text-inkMuted">${esc(w.date)}</span>
      <span class="flex items-center gap-2"><b class="text-ink">${w.kg} kg</b>
      <button onclick="deleteWeight('${w.date}')" class="text-inkMuted hover:text-coral" aria-label="Hapus">✕</button></span>
    </div>`).join('') : '';
}

function openAddWeightModal() {
  const last = state.fisik.weights[state.fisik.weights.length - 1];
  document.getElementById('wt-kg').value = last ? last.kg : '';
  renderWeightHistory();
  openModal('modal-weight');
}

// FIX: tinggi badan punya modal sendiri (sebelumnya harus ikut menyimpan berat badan)
function openHeightSettingModal() {
  document.getElementById('ht-cm').value = state.fisik.heightCm || 165;
  openModal('modal-height');
}

function saveHeight() {
  const h = parseInt(document.getElementById('ht-cm').value, 10);
  if (!(h >= 100 && h <= 230)) return showToast('⚠️ Tinggi badan 100–230 cm.');
  state.fisik.heightCm = h;
  saveState();
  closeModal('modal-height');
  renderFisikModule();
  showToast(`📏 Tinggi ${h} cm disimpan.`);
}

function saveWeightLog() {
  const kg = parseFloat(document.getElementById('wt-kg').value);
  if (!(kg >= 20 && kg <= 250)) return showToast('⚠️ Berat badan 20–250 kg.');
  const today = getTodayStr();
  const existing = state.fisik.weights.find(w => w.date === today);
  if (existing) existing.kg = kg;
  else state.fisik.weights.push({ date: today, kg });
  state.fisik.weights.sort((a, b) => a.date.localeCompare(b.date));
  saveState();
  closeModal('modal-weight');
  renderFisikModule();
  renderMiniCalendar();
  showToast(`⚖️ Berat badan ${kg} kg tercatat!`);
}

function deleteWeight(date) {
  if (!confirm(`Hapus catatan timbang tanggal ${date}?`)) return;
  state.fisik.weights = state.fisik.weights.filter(w => w.date !== date);
  saveState();
  renderWeightHistory();
  renderFisikModule();
  renderMiniCalendar();
}

function renderFisikModule() {
  const route = VOYAGE_ROUTES[state.fisik.voyageIdx || 0];
  const voyageKm = Math.max(0, totalRealKm() - (state.fisik.voyageStartKm || 0));
  const pct = Math.min(100, Math.round((voyageKm / route.targetKm) * 100));
  document.getElementById('voyage-route-title').textContent = route.title;
  document.getElementById('voyage-total-km').textContent = `${voyageKm.toFixed(1)} km`;
  document.getElementById('voyage-pct-label').textContent = `${pct}% tercapai`;
  document.getElementById('voyage-progress-bar').style.width = `${Math.max(4, pct)}%`;
  document.getElementById('voyage-ship-marker').style.left = `${Math.min(88, Math.max(2, pct - 4))}%`;
  document.getElementById('voyage-milestone-hint').textContent = pct >= 100
    ? '🏝️ Kapalmu sudah berlabuh! Ganti rute untuk pelayaran baru.'
    : `Sisa ${(route.targetKm - voyageKm).toFixed(1)} km lagi menuju tujuan.`;

  const cutDate = getRelativeDateStr(-6);
  const weekWorkouts = realWorkouts().filter(w => w.date >= cutDate);
  const weekMins = weekWorkouts.reduce((s, w) => s + Number(w.duration || 0), 0);
  document.getElementById('fisik-weekly-minutes').textContent = `${weekWorkouts.length} / 3 sesi · ${weekMins} menit`;
  let stampsHtml = '';
  for (let i = 1; i <= 3; i++) {
    const done = i <= weekWorkouts.length;
    stampsHtml += `<div class="rounded-xl py-2.5 text-center border ${done ? 'bg-sageSoft border-sage text-sage font-extrabold' : 'bg-cream border-dashed border-creamBorder text-inkMuted font-semibold'} text-xs">${done ? `✓ Sesi ${i}` : `Sesi ${i}`}</div>`;
  }
  document.getElementById('fisik-weekly-stamps').innerHTML = stampsHtml;

  document.getElementById('fisik-height-label').textContent = state.fisik.heightCm || 165;
  const weights = state.fisik.weights;
  if (weights.length) {
    const latest = weights[weights.length - 1];
    const hm = (state.fisik.heightCm || 165) / 100;
    document.getElementById('fisik-bmi-summary').textContent = `Berat terakhir: ${latest.kg} kg · BMI: ${(latest.kg / (hm * hm)).toFixed(1)}`;
  } else {
    document.getElementById('fisik-bmi-summary').textContent = 'Berat terakhir: -- kg · BMI: --';
  }

  const svg = document.getElementById('weight-trend-svg');
  const recentW = weights.slice(-7);
  if (recentW.length >= 2) {
    const vals = recentW.map(w => w.kg);
    const minW = Math.min(...vals) - 1;
    const maxW = Math.max(...vals) + 1;
    const pts = recentW.map((w, i) => ({ x: 20 + (i / (recentW.length - 1)) * 260, y: 68 - ((w.kg - minW) / (maxW - minW)) * 48, kg: w.kg }));
    svg.innerHTML = `
      <polyline fill="none" stroke="#1456B8" stroke-width="2.5" stroke-linecap="round" points="${pts.map(p => `${p.x},${p.y}`).join(' ')}" />
      ${pts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#C85A53"/><text x="${p.x}" y="${p.y - 7}" text-anchor="middle" fill="#1456B8" font-size="9" font-weight="bold">${p.kg}</text>`).join('')}`;
  } else {
    svg.innerHTML = `<text x="150" y="45" text-anchor="middle" fill="#5D6E8E" font-size="10">Catat berat minimal 2 kali untuk melihat grafik</text>`;
  }

  const list = state.fisik.workouts;
  document.getElementById('fisik-workouts-list').innerHTML = list.length ? list.map(w => {
    const hasMap = w.coords && w.coords.length >= 2;
    return `
      <div ${hasMap ? `onclick="openSavedRouteDetail('${w.id}')"` : ''} class="bg-cream rounded-xl p-3 border border-creamBorder flex items-center justify-between gap-2 ${hasMap ? 'cursor-pointer hover:border-cobalt' : ''}">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <p class="font-bold text-xs text-ink truncate">${esc(w.type)}</p>
            ${hasMap ? `<span class="text-[9px] font-extrabold bg-cobaltSoft text-cobalt px-2 py-0.5 rounded-full shrink-0">📍 Peta</span>` : ''}
            ${w.simulated ? `<span class="text-[9px] font-extrabold bg-coralSoft text-coral px-2 py-0.5 rounded-full shrink-0">tidak dihitung</span>` : ''}
          </div>
          <p class="text-[10px] text-inkMuted mt-0.5">${esc(w.date)}${w.distanceKm ? ` · ${w.distanceKm} km` : ''}${w.calories ? ` · ${w.calories} kkal` : ''}</p>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <span class="bg-sageSoft text-sage font-extrabold text-xs px-2.5 py-1 rounded-full">${w.duration} mnt</span>
          <button onclick="deleteWorkout('${w.id}', event)" class="text-inkMuted hover:text-coral px-1 text-xs" aria-label="Hapus olahraga">✕</button>
        </div>
      </div>`;
  }).join('') : emptyState('Belum ada catatan olahraga. Mulai dari Gerak 5 Menit!');
}

function workoutPace(wo) {
  if (!wo.distanceKm) return `--'--"`;
  const minutes = wo.durationSec ? wo.durationSec / 60 : wo.duration;
  return fmtPace(minutes / wo.distanceKm);
}

function openSavedRouteDetail(woId) {
  const wo = state.fisik.workouts.find(w => w.id === woId);
  if (!wo || !wo.coords || wo.coords.length < 2) return;
  selectedDetailRouteId = woId;
  document.getElementById('rd-title').textContent = wo.type;
  document.getElementById('rd-date').textContent = wo.date;
  document.getElementById('rd-stats').innerHTML = `
    <div><p class="text-[10px] text-inkMuted font-bold">Jarak</p><p class="font-extrabold text-cobalt">${wo.distanceKm} km</p></div>
    <div class="border-x border-creamBorder"><p class="text-[10px] text-inkMuted font-bold">Durasi</p><p class="font-extrabold text-ink">${wo.duration} mnt</p></div>
    <div><p class="text-[10px] text-inkMuted font-bold">Pace</p><p class="font-extrabold text-coral">${workoutPace(wo)}</p></div>`;
  openModal('modal-route-detail');

  setTimeout(() => {
    if (!window.L) return;
    if (savedRouteMap) { savedRouteMap.remove(); savedRouteMap = null; }
    const pts = wo.coords;
    savedRouteMap = L.map('saved-route-map', { zoomControl: false }).setView(pts[0], 15);
    makeTileLayer().addTo(savedRouteMap);
    const poly = L.polyline(pts, { color: '#1456B8', weight: 5 }).addTo(savedRouteMap);
    L.circleMarker(pts[0], { radius: 6, color: '#FFF', weight: 2, fillColor: '#3E8E63', fillOpacity: 1 }).addTo(savedRouteMap);
    L.circleMarker(pts[pts.length - 1], { radius: 6, color: '#FFF', weight: 2, fillColor: '#C85A53', fillOpacity: 1 }).addTo(savedRouteMap);
    savedRouteMap.fitBounds(poly.getBounds(), { padding: [24, 24] });
  }, 120);
}

async function generateStravaRouteCard() {
  const wo = state.fisik.workouts.find(w => w.id === selectedDetailRouteId);
  if (!wo || !wo.coords || wo.coords.length < 2) return;

  // FIX: pastikan font sudah termuat sebelum digambar ke canvas
  try { await Promise.all([document.fonts.load('bold 42px "Patrick Hand"'), document.fonts.load('800 42px "Plus Jakarta Sans"')]); } catch (e) { /* lanjut */ }

  const W = 900, H = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#FBF7EF'); grad.addColorStop(0.65, '#DCE9FB'); grad.addColorStop(1, '#1456B8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#FFFDF8';
  ctx.beginPath(); ctx.roundRect(60, 65, 780, 990, 40); ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1456B8';
  ctx.font = 'bold 42px "Patrick Hand", cursive, sans-serif';
  ctx.fillText(`🏴‍☠️ ${wo.type}`.slice(0, 40), 105, 145);
  ctx.fillStyle = '#5D6E8E';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${wo.date} · Ruang Tumbuh`, 105, 185);

  const box = { x: 105, y: 220, w: 690, h: 520, pad: 60 };
  ctx.fillStyle = '#EBF2FD';
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 28); ctx.fill();

  // FIX: proyeksi rute menjaga perbandingan bentuk (koreksi cos lintang), tidak lagi gepeng
  const pts = wo.coords;
  const midLat = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const kx = Math.cos(midLat * Math.PI / 180);
  const xs = pts.map(p => p[1] * kx);
  const ys = pts.map(p => p[0]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const spanX = Math.max(1e-6, maxX - minX), spanY = Math.max(1e-6, maxY - minY);
  const scale = Math.min((box.w - box.pad * 2) / spanX, (box.h - box.pad * 2) / spanY);
  const offX = box.x + (box.w - spanX * scale) / 2;
  const offY = box.y + (box.h - spanY * scale) / 2;
  const mapped = pts.map((p, i) => ({ x: offX + (xs[i] - minX) * scale, y: offY + (maxY - ys[i]) * scale }));

  ctx.strokeStyle = '#1456B8';
  ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  mapped.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  ctx.fillStyle = '#3E8E63';
  ctx.beginPath(); ctx.arc(mapped[0].x, mapped[0].y, 14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#C85A53';
  ctx.beginPath(); ctx.arc(mapped[mapped.length - 1].x, mapped[mapped.length - 1].y, 14, 0, Math.PI * 2); ctx.fill();

  const stats = [
    { label: 'JARAK', val: `${wo.distanceKm} km` },
    { label: 'DURASI', val: `${wo.duration} mnt` },
    { label: 'PACE', val: workoutPace(wo) }
  ];
  ctx.textAlign = 'center';
  stats.forEach((st, i) => {
    const cx = 215 + i * 235;
    ctx.fillStyle = '#5D6E8E';
    ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(st.label, cx, 815);
    ctx.fillStyle = '#1456B8';
    ctx.font = '800 42px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(st.val, cx, 868);
  });
  ctx.fillStyle = '#C85A53';
  ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('⛵ Pelayaran Fisik · Ruang Tumbuh', W / 2, 995);

  lastStravaCardDataUrl = canvas.toDataURL('image/png');
  document.getElementById('strava-share-preview-img').src = lastStravaCardDataUrl;
  openModal('modal-strava-share');
}

async function downloadStravaRouteCard() {
  if (!lastStravaCardDataUrl) return;
  const fileName = `rute-fisik-${getTodayStr()}.png`;
  // Di HP, coba menu Bagikan (bisa langsung simpan ke galeri / kirim ke WA)
  try {
    const blob = await (await fetch(lastStravaCardDataUrl)).blob();
    const file = new File([blob], fileName, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Rute Ruang Tumbuh' });
      return;
    }
  } catch (e) {
    if (e?.name === 'AbortError') return;
  }
  const a = document.createElement('a');
  a.href = lastStravaCardDataUrl;
  a.download = fileName;
  a.click();
  showToast('✅ Kartu rute PNG diunduh!');
}

/* =====================================================================
   15. PENGATURAN, BACKUP, IMPORT & RESET
   ===================================================================== */
function hasUserData() {
  return state.finance.transactions.length > 0 || state.fisik.workouts.length > 0 ||
    Object.keys(state.sholatLogs).length > 0 || state.personalDoa.length > 0 || state.fisik.weights.length > 0;
}

// FIX: pengingat backup (data hanya ada di HP ini)
function renderBackupInfo() {
  const info = document.getElementById('backup-last-info');
  const banner = document.getElementById('backup-reminder');
  const bText = document.getElementById('backup-reminder-text');
  const last = state.lastBackupDate;
  if (info) info.textContent = last ? `Backup terakhir: ${last}` : 'Belum pernah backup.';
  const age = last ? daysBetween(last, getTodayStr()) : Infinity;
  const show = hasUserData() && age >= 7;
  banner?.classList.toggle('hidden', !show);
  if (bText) bText.textContent = last ? `Backup terakhir ${age} hari lalu. Data hanya tersimpan di HP ini.` : 'Data hanya tersimpan di HP ini. Simpan cadangan JSON sekarang.';
}

function openSettingsModal() {
  const st = document.getElementById('pwa-status');
  if (st) {
    st.textContent = isStandalone()
      ? '✓ Sudah terpasang sebagai aplikasi.'
      : location.protocol === 'file:'
        ? '⚠️ File dibuka langsung dari penyimpanan. Upload ke hosting (https) supaya bisa di-install, GPS & notifikasi jalan.'
        : '';
  }
  renderBackupInfo();
  openModal('modal-settings');
}

function exportDataJson() {
  state.lastBackupDate = getTodayStr();
  saveState();
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ruang-tumbuh-backup-${getTodayStr()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  renderBackupInfo();
  showToast('💾 File backup JSON diunduh!');
}

// FIX: file dicek dan dinormalisasi dulu, dan minta konfirmasi sebelum mengganti data
function importDataJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    let parsed;
    try {
      parsed = JSON.parse(e.target.result);
    } catch (err) {
      return showToast('❌ File bukan JSON yang valid.');
    }
    if (!parsed || typeof parsed !== 'object' || (!parsed.finance && !parsed.fisik && !parsed.hafalanList && !parsed.sholatLogs)) {
      return showToast('❌ File ini bukan backup Ruang Tumbuh.');
    }
    const next = normalizeState(parsed);
    const summary = `${next.finance.accounts.length} rekening, ${next.finance.transactions.length} transaksi, ${next.fisik.workouts.length} olahraga, ${next.hafalanList.length} hafalan`;
    if (!confirm(`Pulihkan data dari file ini?\n(${summary})\n\nSemua data di HP ini akan DIGANTI dengan isi file.`)) return;
    next.legacySeedChecked = true;
    state = next;
    saveState();
    renderAll();
    closeModal('modal-settings');
    showToast('✅ Data berhasil dipulihkan!');
  };
  reader.readAsText(file);
}

function resetAllData() {
  if (!confirm('Hapus SEMUA data Ruang Tumbuh di HP ini?\nRekening, transaksi, hafalan, jurnal doa, olahraga, dan berat badan akan hilang.')) return;
  if (!confirm('Yakin? Tindakan ini tidak bisa dibatalkan. Export JSON dulu kalau masih perlu.')) return;
  if (isGpsTracking) stopGpsTracking();
  state = defaultState();
  state.legacySeedChecked = true;
  saveState();
  renderAll();
  closeModal('modal-settings');
  showToast('🗑️ Semua data dihapus. Mulai dari awal!');
}

/* =====================================================================
   16. RENDER & MULAI
   ===================================================================== */
function renderAll() {
  updateLiveClock();
  updateNotifUi();
  updatePrayerLocationLabels();
  renderMiniCalendar();
  renderSholatList();
  renderBacaanSholatModule();
  renderHafalanList();
  renderDzikirAndDoa();
  renderFinanceModule();
  renderFisikModule();
  renderBackupInfo();
}

window.addEventListener('DOMContentLoaded', () => {
  initPwa();
  loadState();
  initModalDismiss();
  renderAll();
  detectLocationAndPrayerTimes(false);
  offerLegacySeedCleanup();
  setInterval(updateLiveClock, 1000);
});
