(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view');

// ---------- penyimpanan ringan (aman bila diblokir) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* abaikan */ } }
};
const prefersDark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
let settings = Object.assign({ theme: prefersDark ? 'dark' : 'light', fs: 18, notes: 0 }, store.get('settings', {}));

function applySettings() {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.style.setProperty('--fs', settings.fs + 'px');
  $$('[data-theme]', $('#sheet')).forEach((b) => b.classList.toggle('on', b.dataset.theme === settings.theme));
  $$('[data-notes]', $('#sheet')).forEach((b) => b.classList.toggle('on', +b.dataset.notes === settings.notes));
  const meta = $('meta[name=theme-color]');
  if (meta) meta.content = { light: '#14532d', sepia: '#f4ecd8', dark: '#101512' }[settings.theme];
  $$('details.note').forEach((d) => { d.open = !!settings.notes; });
  store.set('settings', settings);
}

// ---------- data ----------
const cacheJSON = new Map();
async function getJSON(url) {
  if (!cacheJSON.has(url)) {
    cacheJSON.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); })
      .catch((e) => { cacheJSON.delete(url); throw e; }));
  }
  return cacheJSON.get(url);
}
const getIndex = () => getJSON('data/index.json');
const getSurah = (id) => getJSON('data/surah-' + id + '.json');

// ---------- render teks ----------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ARR = '\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF';
const AR_RE = new RegExp('[' + ARR + '][' + ARR + '\\u200c\\u200d\\s]*', 'g');
function inline(s) {
  let h = esc(s)
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
  return h.replace(AR_RE, (m) => {
    const t = m.replace(/\s+$/, '');
    return '<span class="ar" dir="rtl" lang="ar">' + t + '</span>' + m.slice(t.length);
  });
}

function ayahHTML(a) {
  const m = a.match(/^(.*?)\s*\((\d+)\)\s*$/);
  if (!m) return esc(a);
  const n = m[2].replace(/\d/g, (d) => String.fromCharCode(0x0660 + +d));
  return esc(m[1]) + ' <span class="vn">\uFD3F' + n + '\uFD3E</span>';
}
function block(b) {
  if (b.t === 'q') return '<blockquote>' + inline(b.x) + '</blockquote>';
  let m;
  if ((m = b.x.match(/^\*\*([^*]+)\*\*$/))) return '<h4>' + inline(m[1]) + '</h4>';
  if (/^\*[^*]+\*$/.test(b.x)) return '<p class="say">' + inline(b.x) + '</p>';
  return '<p>' + inline(b.x) + '</p>';
}
function highlight(root, terms) {
  if (!terms.length) return;
  const re = new RegExp('(' + terms.map(termPattern).join('|') + ')', 'gi');
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (w.nextNode()) nodes.push(w.currentNode);
  nodes.forEach((n) => {
    re.lastIndex = 0;
    if (!re.test(n.nodeValue)) return;
    re.lastIndex = 0;
    const holder = document.createElement('span');
    holder.innerHTML = esc(n.nodeValue).replace(re, '<mark>$1</mark>');
    n.replaceWith(...holder.childNodes);
  });
}
const APOS = "['’‘`ʿʾ]*";
function termPattern(t) {
  return [...t].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(APOS);
}

// ---------- toast ----------
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, ms);
}

// ---------- router ----------
const bar = { title: $('#bar-title'), back: $('#back') };
function setBar(title, canBack) {
  bar.title.textContent = title;
  bar.back.hidden = !canBack;
  document.title = (canBack ? title + ' — ' : '') + 'Tafsir Berlapis';
}
let navDepth = 0;
window.addEventListener('hashchange', () => { navDepth++; route(); });
bar.back.addEventListener('click', () => {
  if (navDepth > 0) history.back(); else location.hash = '#/';
});
$('#btn-find').addEventListener('click', () => { location.hash = '#/cari/'; });

async function route() {
  const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
  window.scrollTo(0, 0);
  try {
    if (parts[0] === 's' && parts[1]) await viewSurah(parts[1], parts[2] != null ? +parts[2] : null, parts[3] || '');
    else if (parts[0] === 'cari') await viewSearch(parts.slice(1).join('/'));
    else if (parts[0] === 'tentang') viewAbout();
    else await viewHome();
  } catch (e) {
    setBar('Tidak bisa dimuat', true);
    view.innerHTML = '<div class="empty">Berkas ini belum tersimpan di perangkat dan tidak ada koneksi.<br>Buka lagi saat online sekali, lalu tekan <b>Aa → Unduh ulang semua untuk offline</b>.</div>';
  }
  view.focus({ preventScroll: true });
}

const HAJI = [
  ["Al-Baqarah 125–127", "Ka'bah, Maqam Ibrahim, membangun Rumah", '002', 339],
  ["Al-Baqarah 158", "Shafa dan Marwah, haji dan umrah", '002', 413],
  ["Al-Baqarah 196", "Sempurnakan haji dan umrah, ihshar, tamattu'", '002', 517],
  ["Al-Baqarah 197", "Bulan haji, rafats-fusuq-jidal, bekal takwa", '002', 521],
  ["Al-Baqarah 198–202", "Berdagang, Arafah, ifadhah, dzikir setelah manasik", '002', 524],
  ["Ali 'Imran 96–97", "Rumah pertama, tanda nyata, kewajiban haji", '003', 84],
  ["Al-Hajj 25–29", "Seruan haji, thawaf di Rumah yang Atiq", '022', 13],
  ["Al-Hajj 30–37", "Syiar, hadyu, takwa hati", '022', 17],
  ["Al-Fath 27", "Mimpi Rasulullah \ufdfa dan masuk Masjidil Haram", '048', 17],
];

// ---------- beranda ----------
async function viewHome() {
  const idx = await getIndex();
  setBar('Tafsir Berlapis', false);
  const last = store.get('last', null);
  const groups = [
    ['Pembuka', idx.filter((s) => s.n === 1)],
    ["Juz 'Amma · An-Naba' sampai An-Nas", idx.filter((s) => s.n >= 78)],
    ['Surat sebelum Juz Amma · Ash-Shaff sampai An-Nazi\u2019at tidak termasuk', []],
  ];
  const before = idx.filter((s) => s.n > 1 && s.n < 78 && s.kind !== 'pilihan');
  const pilihan = idx.filter((s) => s.kind === 'pilihan');
  const item = (s) => `<a class="item" href="#/s/${s.id}" data-n="${s.n}" data-name="${esc(s.name.toLowerCase())}">
    <span class="num">${s.kind === 'muqaddimat' ? 'م' : s.n}</span>
    <span class="nm">${esc(s.name)}<small>${s.segs} segmen${s.kind === 'adaptif' ? ' · gaya naratif' : s.kind === 'pilihan' ? ' · ayat pilihan' : s.kind === 'muqaddimat' ? ' · bahasa ringan' : ''}</small></span>
    <span class="ara" lang="ar">${s.ar.replace(/^سُورَةُ\s*|^سورة\s*/, '')}</span></a>`;
  view.innerHTML = `
    <h1>Tafsir Berlapis</h1>
    <p class="lead">Ringkasan At-Tahrir wa at-Tanwir karya Ibnu Asyur dalam bahasa Indonesia. Al-Fatihah, Juz Amma, dan ayat-ayat haji &amp; umrah pilihan. Bisa dibaca tanpa internet.</p>
    <div class="banner"><b>Draf.</b> Belum diperiksa Ustadz. Teksnya <b>ringkasan prosa</b>, bukan terjemahan penuh. Tanda ⚠️ menandai hadits, atsar, dan nukilan yang belum diverifikasi. <a href="#/tentang">Selengkapnya</a></div>
    ${last ? `<a class="resume" href="#/s/${last.id}/${last.seg}">Lanjutkan membaca<small>${esc(last.name)}${last.title ? ' · ' + esc(last.title) : ''}</small></a>` : ''}
    <form class="search" id="home-search"><input id="q" type="search" placeholder="Cari surat atau isi tafsir…" autocomplete="off" enterkeyhint="search"></form>
    <div id="lists">
      ${idx.some((s) => s.kind === 'muqaddimat') ? `<div class="group">Muqaddimat (pengantar kitab)</div><div class="list">${idx.filter((s) => s.kind === 'muqaddimat').map(item).join('')}</div>` : ''}
      <div class="group">Pembuka</div><div class="list">${idx.filter((s) => s.n === 1).map(item).join('')}</div>
      <div class="group">Pintasan ayat haji &amp; umrah</div><div class="list">${HAJI.map(([t, sub, id, i]) => `<a class="item" href="#/s/${id}/${i}" data-n="" data-name="${esc((t + ' ' + sub).toLowerCase())}"><span class="num">&#x2192;</span><span class="nm">${esc(t)}<small>${esc(sub)}</small></span><span class="ara"></span></a>`).join('')}</div>
      <div class="group">Juz 'Amma</div><div class="list">${idx.filter((s) => s.n >= 78).map(item).join('')}</div>
      <div class="group">Surat lain yang sudah tersedia</div><div class="list">${before.map(item).join('')}</div>
    </div>`;
  void groups;
  const q = $('#q');
  q.addEventListener('input', () => {
    const v = q.value.trim().toLowerCase();
    $$('.item', view).forEach((a) => {
      const hit = !v || a.dataset.n === v || a.dataset.name.includes(v);
      a.style.display = hit ? '' : 'none';
    });
  });
  $('#home-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = q.value.trim();
    if (v) location.hash = '#/cari/' + encodeURIComponent(v);
  });
}

// ---------- pembaca ----------
async function viewSurah(id, seg, q) {
  const [s, idx] = await Promise.all([getSurah(id), getIndex()]);
  setBar(s.name, true);
  const adaptif = s.kind === 'adaptif';
  const segs = s.sections.filter((x) => x.type === 'segment');
  const intro = s.sections.find((x) => x.type === 'intro');
  const purpose = s.sections.find((x) => x.type === 'purpose');
  const verify = s.sections.find((x) => x.type === 'verify');
  const pos = idx.findIndex((x) => x.id === s.id);
  const prev = idx[pos - 1], next = idx[pos + 1];
  const nNotes = segs.reduce((a, g) => a + (g.notes ? g.notes.length : 0), 0) + (verify ? verify.blocks.length : 0);

  let h = `<div class="surah-head"><div class="big" lang="ar">${s.ar}</div><h1>${esc(s.name)}</h1></div>
    <div class="src">${esc(s.source.replace(/\s*\(Shamela[^)]*\)/, ''))}</div>
    <div class="banner">${s.kind === 'muqaddimat'
      ? '<b>Draf, ringkasan ringan.</b> Ini muqaddimat (pengantar) Ibnu Asyur dalam bahasa sederhana, bukan terjemahan penuh. Hadits dan atsar hanya ditandai ⚠️, tidak dinilai. Uraian akidah dan mazhab adalah penilaian Ibnu Asyur, bukan fatwa. Belum diperiksa Ustadz.'
      : s.kind === 'pilihan'
      ? '<b>Draf, ayat pilihan.</b> Hanya ayat haji dan umrah yang dipilih, bukan seluruh surat. Isinya terjemahan dekat dari Ibnu Asyur (lebih rinci daripada ringkasan), dengan kata-kata penjelas ringan dari saya. Hadits dan atsar hanya ditandai ⚠️, tidak dinilai. Belum diperiksa Ustadz.'
      : adaptif
      ? '<b>Draf, gaya naratif.</b> Ini narasi adaptif dari 22 segmen, bukan terjemahan penuh. Tiga butir masih menunggu pengecekan ke teks Arab.'
      : '<b>Draf, ringkasan prosa.</b> Isinya merangkum Ibnu Asyur dan sebagian bagian hanya diparafrasekan. Hadits dan atsar hanya ditandai ⚠️, tidak dinilai.'}</div>`;
  if (segs.length > 3) {
    h += `<details class="toc"><summary>Daftar segmen (${segs.length})</summary>` +
      segs.map((g, i) => `<a href="#/s/${s.id}/${i}">${esc(g.title)}</a>`).join('') + '</details>';
  }
  if (purpose) h += `<details class="fold" open><summary>Tujuan surat</summary>${purpose.blocks.map(block).join('')}</details>`;
  if (intro) h += `<details class="fold"><summary>Pengantar surat</summary>${intro.blocks.map(block).join('')}</details>`;

  segs.forEach((g, i) => {
    if (g.part) h += `<div class="part">${esc(g.part)}</div>`;
    h += `<section class="seg" id="seg-${i}" data-i="${i}"><h2 class="seg-h">${esc(g.title)}</h2>`;
    if (g.ref) h += `<div class="seg-ref">${inline(g.ref)}</div>`;
    g.ayat.forEach((a) => { h += `<div class="ayat" lang="ar" dir="rtl">${ayahHTML(a)}</div>`; });
    h += g.blocks.map(block).join('');
    if (g.notes && g.notes.length) {
      h += `<details class="note"><summary>⚠️ Catatan verifikasi (${g.notes.length})</summary>${g.notes.map((n) => '<p>' + inline(n) + '</p>').join('')}</details>`;
    }
    h += '</section>';
  });
  if (verify && verify.blocks.length) {
    h += `<details class="fold note-all"><summary>⚠️ Catatan verifikasi surat (${verify.blocks.length})</summary><div class="note-body">${verify.blocks.map((b) => '<p style="font:.88rem/1.6 var(--ui)">' + inline(b.x) + '</p>').join('')}</div></details>`;
  }
  h += `<div class="pager">
    <a ${prev ? `href="#/s/${prev.id}"` : 'hidden'}>‹ ${prev ? esc(prev.name) : ''}</a>
    <a ${next ? `href="#/s/${next.id}"` : 'hidden'}>${next ? esc(next.name) : ''} ›</a></div>`;
  void nNotes;
  view.innerHTML = h;
  $$('details.note', view).forEach((d) => { d.open = !!settings.notes; });

  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  if (seg != null && !Number.isNaN(seg)) {
    const el = $('#seg-' + seg);
    if (el) {
      if (terms.length) highlight(el, terms);
      requestAnimationFrame(() => {
        el.scrollIntoView({ block: 'start' });
        el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800);
      });
    }
  }
  // simpan posisi baca
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((ents) => {
      ents.forEach((en) => {
        if (!en.isIntersecting) return;
        const i = +en.target.dataset.i;
        store.set('last', { id: s.id, name: s.name, seg: i, title: segs[i].title.replace(/^Segmen \d+ — /, '') });
      });
    }, { rootMargin: '-35% 0px -60% 0px' });
    $$('section.seg', view).forEach((el) => io.observe(el));
  }
}

// ---------- pencarian ----------
let docs = null;
async function buildDocs(onProgress) {
  if (docs) return docs;
  const idx = await getIndex();
  const out = [];
  let k = 0;
  for (const it of idx) {
    const s = await getSurah(it.id);
    let si = -1;
    for (const sec of s.sections) {
      if (sec.type === 'segment') si++;
      const segIdx = sec.type === 'segment' ? si : null;
      const label = sec.type === 'segment' ? sec.title : sec.title;
      for (const b of sec.blocks) out.push({ id: s.id, name: s.name, seg: segIdx, label, text: b.x.replace(/\*+/g, '') });
      if (sec.notes) for (const n of sec.notes) out.push({ id: s.id, name: s.name, seg: segIdx, label: '⚠️ ' + label, text: n.replace(/\*+/g, '') });
    }
    if (onProgress) onProgress(++k, idx.length);
  }
  docs = out;
  return docs;
}
async function viewSearch(q) {
  setBar('Cari', true);
  view.innerHTML = `<form class="search" id="sf"><input id="sq" type="search" value="${esc(q)}" placeholder="Kata kunci, mis. iltifat, ahad, hasr…" autocomplete="off" enterkeyhint="search"></form><div id="res"></div>`;
  const input = $('#sq');
  $('#sf').addEventListener('submit', (e) => { e.preventDefault(); location.replace('#/cari/' + encodeURIComponent(input.value.trim())); });
  if (!q.trim()) { input.focus(); $('#res').innerHTML = '<div class="empty">Ketik kata kunci lalu tekan cari. Pencarian jalan tanpa internet.</div>'; return; }
  const res = $('#res');
  res.innerHTML = '<div class="empty">Menyiapkan indeks…</div>';
  const d = await buildDocs((a, b) => { res.firstChild.textContent = `Menyiapkan indeks… ${a}/${b}`; });
  const terms = q.trim().split(/\s+/);
  const res2 = terms.map((t) => new RegExp(termPattern(t), 'i'));
  const hits = [];
  for (const x of d) {
    if (res2.every((r) => r.test(x.text))) { hits.push(x); if (hits.length >= 80) break; }
  }
  if (!hits.length) { res.innerHTML = '<div class="empty">Tidak ditemukan. Coba kata yang lebih pendek atau ejaan lain (mis. "Asyur", "hasr").</div>'; return; }
  res.innerHTML = `<p class="lead">${hits.length}${hits.length >= 80 ? '+' : ''} hasil</p>` + hits.map((x) => {
    const m = res2[0].exec(x.text);
    const at = m ? m.index : 0;
    const from = Math.max(0, at - 70);
    const snip = (from ? '… ' : '') + x.text.slice(from, from + 220) + (x.text.length > from + 220 ? ' …' : '');
    const link = `#/s/${x.id}/${x.seg == null ? 0 : x.seg}/${encodeURIComponent(q.trim())}`;
    return `<a class="hit" href="${link}"><b class="t">${esc(x.name)} · ${esc(x.label.slice(0, 70))}</b><span class="sn">${esc(snip)}</span></a>`;
  }).join('');
  $$('.sn', res).forEach((el) => highlight(el, terms));
}

// ---------- tentang ----------
function viewAbout() {
  setBar('Tentang', true);
  view.innerHTML = `<h1>Tentang aplikasi</h1>
  <p>Aplikasi ini memuat bacaan dari <i>At-Tahrir wa at-Tanwir</i> karya Ibnu Asyur (Dar Tunisiyyah), bersumber dari Maktabah Syamilah (book_id 9776), disusun ke dalam bahasa Indonesia.</p>
  <h2>Status: draf</h2>
  <p>Seluruh isi masih <b>draf kerja</b> dan belum diperiksa Ustadz. Jangan dipakai sebagai dalil atau dikutip sebagai terjemahan resmi sebelum dicek ke teks Arab.</p>
  <h2>Dua jenis isi</h2>
  <p><b>Ringkasan prosa</b> (Ash-Shaff sampai An-Nas): merangkum pembahasan Ibnu Asyur. Sebagian bagian hanya diparafrasekan, dan puisi Arab tidak dikutip. Ini bukan terjemahan penuh.</p>
  <p><b>Gaya naratif</b> (Al-Fatihah): 22 segmen narasi adaptif yang dirangkai mengikuti urutan ayat. Gayanya lebih bebas, jadi bacalah sebagai penjelasan, bukan sebagai teks Ibnu Asyur kata demi kata.</p>
  <h2>Arti tanda ⚠️</h2>
  <p>Hadits dan atsar hanya <b>ditandai</b>: apakah ketemu di Syamilah atau tidak, tanpa penilaian derajat. "Tidak ditemukan" berarti pencarian tidak menemukannya, bukan berarti riwayatnya tidak ada. Pendapat sejarah, fiqih, kalam, dan qira'at adalah penuturan Ibnu Asyur sendiri. Nukilan dari kitab lain belum dicek ke kitab aslinya.</p>
  <h2>Offline</h2>
  <p>Semua teks tersimpan di perangkat setelah pembukaan pertama. Agar aman di perjalanan: pasang ke layar utama (Bagikan → Tambah ke Layar Utama di iPhone; menu ⋮ → Instal aplikasi di Android), buka sekali saat online, lalu coba dengan mode pesawat sebelum berangkat.</p>
  <h2>Pencarian</h2>
  <p>Ikon ⌕ mencari di seluruh isi, termasuk catatan ⚠️. Ejaan dengan atau tanpa tanda ' dianggap sama.</p>`;
}

// ---------- pengaturan ----------
const sheet = $('#sheet');
$('#btn-menu').addEventListener('click', () => { sheet.hidden = false; refreshOffline(); });
$('#sheet-close').addEventListener('click', () => { sheet.hidden = true; });
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.hidden = true; });
$('#lnk-about').addEventListener('click', () => { sheet.hidden = true; });
sheet.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.fs) settings.fs = Math.min(30, Math.max(14, settings.fs + 1.5 * +b.dataset.fs));
  if (b.dataset.theme) settings.theme = b.dataset.theme;
  if (b.dataset.notes != null && b.dataset.notes !== '') settings.notes = +b.dataset.notes;
  if (b.dataset.fs || b.dataset.theme || b.dataset.notes != null) applySettings();
});

// ---------- offline ----------
let manifest = null;
async function getManifest() {
  if (manifest) return manifest;
  try { manifest = await fetch('assets.json').then((r) => r.json()); } catch (e) { manifest = null; }
  return manifest;
}
async function offlineCount() {
  const m = await getManifest();
  if (!m || !('caches' in window)) return null;
  const c = await caches.open(m.cache);
  const keys = await c.keys();
  const have = new Set(keys.map((k) => new URL(k.url).pathname));
  const base = new URL('./', location.href).pathname;
  const miss = m.files.filter((f) => !have.has(new URL(f, location.href).pathname) && !have.has(base + f));
  return { total: m.files.length, miss: miss.length, files: miss, cache: m.cache };
}
async function ensureCached(force) {
  const m = await getManifest();
  if (!m || !('caches' in window)) return null;
  const c = await caches.open(m.cache);
  let st = await offlineCount();
  const todo = force ? m.files : st.files;
  for (const f of todo) {
    try { const r = await fetch(f, { cache: 'reload' }); if (r.ok) await c.put(new URL(f, location.href), r); } catch (e) { /* offline */ }
  }
  if (force) { for (const k of await caches.keys()) if (k.startsWith('tafsir-') && k !== m.cache) await caches.delete(k); }
  return offlineCount();
}
async function refreshOffline() {
  const el = $('#off-status');
  try {
    const st = await offlineCount();
    if (!st) { el.textContent = 'tidak didukung browser ini'; return; }
    el.textContent = st.miss === 0 ? `siap offline ✓ (${st.total} berkas)` : `belum lengkap (${st.total - st.miss}/${st.total})`;
  } catch (e) { el.textContent = 'tidak diketahui'; }
}
$('#btn-recache').addEventListener('click', async () => {
  if (!navigator.onLine) { toast('Tidak ada koneksi. Coba lagi saat online.'); return; }
  $('#off-status').textContent = 'mengunduh…';
  const st = await ensureCached(true);
  await refreshOffline();
  toast(st && st.miss === 0 ? 'Siap dipakai offline ✓' : 'Sebagian berkas belum terunduh. Coba lagi.');
});

async function initOffline() {
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('sw.js'); } catch (e) { /* abaikan */ }
  }
  if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (e) { /* abaikan */ } }
  if (!navigator.onLine) return;
  const before = await offlineCount().catch(() => null);
  if (before && before.miss > 0) {
    const after = await ensureCached(false);
    if (after && after.miss === 0 && !store.get('offlineOK', false)) { toast('Siap dipakai offline ✓'); store.set('offlineOK', true); }
  } else if (before && before.miss === 0 && !store.get('offlineOK', false)) {
    toast('Siap dipakai offline ✓'); store.set('offlineOK', true);
  }
}

applySettings();
route();
initOffline();
})();
