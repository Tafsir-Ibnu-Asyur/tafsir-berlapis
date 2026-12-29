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
  if (meta) meta.content = { light: '#0b2a33', sepia: '#3b2a18', dark: '#12323b' }[settings.theme];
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
  if (cleanup) { cleanup(); cleanup = null; }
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

// ---------- golongan surat ----------
const GL = { M: 'Makkiyah', D: 'Madaniyah', K: 'Diperselisihkan' };
const GB = { s: 'disepakati', j: 'menurut jumhur', '': '' };
function gchip(s, long) {
  if (!s.g) return '';
  const b = GB[s.gb || ''];
  const tip = s.g === 'K' ? 'Ibnu Asyur menyajikan perbedaan pendapat yang berimbang (lihat Pengantar surat)'
    : 'Menurut keterangan Ibnu Asyur dalam pengantar surat' + (b ? ' (' + b + ')' : '');
  return `<span class="gc g-${s.g}" title="${esc(tip)}">${GL[s.g]}${long && b ? ' · ' + b : ''}</span>`;
}
const juzTxt = (s) => 'Juz ' + (s.je && s.je !== s.j ? s.j + '–' + s.je : s.j);
const arName = (s) => s.ar.replace(/^سُورَةُ\s*|^سورة\s*/, '');
const hs = { tab: 'surat', g: '', juz: '', q: '' };

// ---------- beranda ----------
async function viewHome() {
  const idx = await getIndex();
  setBar('Tafsir Berlapis', false);
  const last = store.get('last', null);
  const surat = idx.filter((s) => s.n >= 1);
  const peng = idx.filter((s) => s.kind === 'muqaddimat');
  const totalSegs = idx.reduce((a, s) => a + s.segs, 0);
  const card = (s) => `<a class="sc" href="#/s/${s.id}"><span class="no">${s.n}</span>${gchip(s)}
    <span class="ar" lang="ar">${arName(s)}</span><span class="nm">${esc(s.name)}</span>
    <span class="mt">${juzTxt(s)} · ${s.segs} segmen${s.kind === 'adaptif' ? ' · naratif' : ''}</span></a>`;
  const row = (s) => `<a class="rc" href="#/s/${s.id}"><span class="no">م</span>
    <span class="nm">${esc(s.name)}<small>${s.segs} segmen · bahasa ringan</small></span><span class="ara" lang="ar">${s.ar}</span></a>`;
  const hrow = ([t, sub, id, i]) => `<a class="rc" href="#/s/${id}/${i}"><span class="no">→</span>
    <span class="nm">${esc(t)}<small>${esc(sub)}</small></span></a>`;
  const juzOpts = Array.from({ length: 30 }, (_, k) => `<option value="${k + 1}">Juz ${k + 1}</option>`).join('');
  view.innerHTML = `
    <div class="hero"><div class="wrap">
      <div class="ar-t" lang="ar">التحرير والتنوير</div>
      <h1>Tafsir Berlapis</h1>
      <p class="sub">Tafsir Ibnu Asyur dalam bahasa Indonesia</p>
      <div class="stats"><span>${surat.length} surat</span><span>${peng.length} pengantar kitab</span><span>${totalSegs.toLocaleString('id-ID')} segmen</span></div>
      <form class="search" id="home-search"><input id="q" type="search" placeholder="Cari surat atau nomor…" autocomplete="off" enterkeyhint="search" value="${esc(hs.q)}"></form>
      <button class="fullsearch" id="fullsearch" type="button" hidden></button>
      ${last ? `<a class="resume" href="#/s/${last.id}/${last.seg}">Lanjutkan membaca<small>${esc(last.name)}${last.title ? ' · ' + esc(last.title) : ''}</small></a>` : ''}
    </div></div>
    <div class="wrap">
      <div class="banner"><b>Draf.</b> Belum diperiksa Ustadz. Teksnya <b>ringkasan prosa</b>, bukan terjemahan penuh. Tanda ⚠️ menandai hadits, atsar, dan nukilan yang belum diverifikasi. <a href="#/tentang">Selengkapnya</a></div>
      <div class="tools"><div class="chips" id="chips">
        <button class="chip" data-tab="surat">Surat</button>
        <button class="chip" data-tab="pengantar">Pengantar kitab</button>
        <button class="chip" data-tab="haji">Ayat haji &amp; umrah</button>
        <select class="chip" id="juz" aria-label="Juz"><option value="">Semua juz</option>${juzOpts}</select>
        <button class="chip" data-g="M">Makkiyah</button>
        <button class="chip" data-g="D">Madaniyah</button>
        <button class="chip" data-g="K">Diperselisihkan</button>
      </div></div>
      <div class="count" id="count" aria-live="polite"></div>
      <div id="lists"></div>
    </div>`;
  const q = $('#q'), lists = $('#lists'), cnt = $('#count'), fs = $('#fullsearch');
  const match = (v, name, ar, n) => !v || String(n) === v || name.toLowerCase().includes(v) || ar.includes(v);
  function paint() {
    const v = hs.q.trim().toLowerCase();
    $$('[data-tab]', view).forEach((b) => b.classList.toggle('on', !v && b.dataset.tab === hs.tab));
    $$('[data-g]', view).forEach((b) => b.classList.toggle('on', b.dataset.g === hs.g));
    $('#juz').value = hs.juz; $('#juz').classList.toggle('on', !!hs.juz);
    fs.hidden = !v;
    if (v) fs.textContent = `Cari “${hs.q.trim()}” di isi tafsir  ⌕`;
    const S = surat.filter((s) => (!hs.g || s.g === hs.g) && (!hs.juz || (+hs.juz >= s.j && +hs.juz <= (s.je || s.j))) && match(v, s.name, s.ar, s.n));
    const P = peng.filter((s) => match(v, s.name, s.ar, ''));
    const H = HAJI.filter(([t, sub]) => !v || (t + ' ' + sub).toLowerCase().includes(v));
    const showS = v || hs.tab === 'surat', showP = v || hs.tab === 'pengantar', showH = v || hs.tab === 'haji';
    let html = '', n = 0;
    if (showS && S.length) { n += S.length; html += (v ? '<div class="group">Surat</div>' : '') + `<div class="sgrid">${S.map(card).join('')}</div>`; }
    if (showP && P.length) { n += P.length; html += '<div class="group">Pengantar kitab</div>' + `<div class="rlist">${P.map(row).join('')}</div>`; }
    if (showH && H.length) { n += H.length; html += '<div class="group">Pintasan ayat haji &amp; umrah</div>' + `<div class="rlist">${H.map(hrow).join('')}</div>`; }
    lists.innerHTML = html || '<div class="empty">Tidak ada yang cocok. Coba ubah penyaring atau kata pencarian.</div>';
    const filt = [hs.g && GL[hs.g], hs.juz && 'juz ' + hs.juz].filter(Boolean).join(', ');
    cnt.textContent = `${n} ${showS && !showP && !showH ? 'surat' : 'entri'}${filt ? ' · ' + filt : ''}`;
  }
  view.addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b || b.tagName === 'SELECT') return;
    if (b.dataset.tab) { hs.tab = b.dataset.tab; hs.q = ''; q.value = ''; }
    if (b.dataset.g) hs.g = hs.g === b.dataset.g ? '' : b.dataset.g;
    if (b.dataset.g && hs.tab !== 'surat' && !hs.q) hs.tab = 'surat';
    paint();
  });
  $('#juz').addEventListener('change', (e) => { hs.juz = e.target.value; if (hs.juz) hs.tab = 'surat'; paint(); });
  q.addEventListener('input', () => { hs.q = q.value; paint(); });
  const go = () => { const v = q.value.trim(); if (v) location.hash = '#/cari/' + encodeURIComponent(v); };
  $('#home-search').addEventListener('submit', (e) => { e.preventDefault(); go(); });
  fs.addEventListener('click', go);
  paint();
}

// ---------- pembaca ----------
const CH = 30; // jumlah segmen yang digambar per tahap (Al-Baqarah punya 765)
async function viewSurah(id, seg, q) {
  const [s, idx] = await Promise.all([getSurah(id), getIndex()]);
  setBar(s.name, true);
  const meta = idx.find((x) => x.id === s.id) || {};
  const adaptif = s.kind === 'adaptif';
  const segs = s.sections.filter((x) => x.type === 'segment');
  const intro = s.sections.find((x) => x.type === 'intro');
  const purpose = s.sections.find((x) => x.type === 'purpose');
  const verify = s.sections.find((x) => x.type === 'verify');
  const pos = idx.findIndex((x) => x.id === s.id);
  const prev = idx[pos - 1], next = idx[pos + 1];
  const wide = window.matchMedia('(min-width:1000px)').matches;
  const navHTML = (cls) => `<nav class="snav ${cls || ''}">` + segs.map((g, i) => `<a href="#/s/${s.id}/${i}" data-i="${i}">${esc(g.title)}</a>`).join('') + '</nav>';

  const chips = [];
  if (meta.g) chips.push(gchip(meta, true));
  if (meta.j) chips.push(`<span class="pl">${juzTxt(meta)}</span>`);
  chips.push(`<span class="pl">${segs.length} segmen</span>`);
  if (s.kind === 'muqaddimat') { chips.length = 0; chips.push('<span class="pl">Pengantar kitab</span>', `<span class="pl">${segs.length} segmen</span>`); }
  let h = `<div class="hero s"><div class="wrap">
      <div class="ar-t" lang="ar">${s.ar}</div><h1>${esc(s.name)}</h1>
      <div class="sh-chips">${chips.join('')}</div>
      <div class="src">${esc(s.source.replace(/\s*\(Shamela[^)]*\)/, ''))}</div></div></div>
    <div class="wrap layout">
    ${wide && segs.length > 1 ? `<aside class="side"><h3>Daftar segmen (${segs.length})</h3>${navHTML()}</aside>` : ''}
    <div class="col">
    <div class="banner">${s.kind === 'muqaddimat'
      ? '<b>Draf, ringkasan ringan.</b> Ini muqaddimat (pengantar) Ibnu Asyur dalam bahasa sederhana, bukan terjemahan penuh. Hadits dan atsar hanya ditandai ⚠️, tidak dinilai. Uraian akidah dan mazhab adalah penilaian Ibnu Asyur, bukan fatwa. Belum diperiksa Ustadz.'
      : s.kind === 'pilihan'
      ? '<b>Draf, ayat pilihan.</b> Hanya ayat haji dan umrah yang dipilih, bukan seluruh surat. Isinya terjemahan dekat dari Ibnu Asyur (lebih rinci daripada ringkasan), dengan kata-kata penjelas ringan dari saya. Hadits dan atsar hanya ditandai ⚠️, tidak dinilai. Belum diperiksa Ustadz.'
      : adaptif
      ? '<b>Draf, gaya naratif.</b> Ini narasi adaptif dari 22 segmen, bukan terjemahan penuh. Tiga butir masih menunggu pengecekan ke teks Arab.'
      : '<b>Draf, ringkasan prosa.</b> Isinya merangkum Ibnu Asyur dan sebagian bagian hanya diparafrasekan. Hadits dan atsar hanya ditandai ⚠️, tidak dinilai.'}</div>`;
  if (purpose) h += `<details class="fold" open><summary>Tujuan surat</summary>${purpose.blocks.map(block).join('')}</details>`;
  if (intro) h += `<details class="fold"><summary>Pengantar surat</summary>${intro.blocks.map(block).join('')}</details>`;
  h += '<div id="segs"></div><div class="more" id="more" hidden><button type="button">Muat segmen berikutnya</button></div>';
  if (verify && verify.blocks.length) {
    h += `<details class="fold note-all"><summary>⚠️ Catatan verifikasi surat (${verify.blocks.length})</summary><div class="note-body">${verify.blocks.map((b) => '<p style="font:.88rem/1.6 var(--ui)">' + inline(b.x) + '</p>').join('')}</div></details>`;
  }
  h += `<div class="pager">
    <a ${prev ? `href="#/s/${prev.id}"` : 'hidden'}>‹ ${prev ? esc(prev.name) : ''}</a>
    <a ${next ? `href="#/s/${next.id}"` : 'hidden'}>${next ? esc(next.name) : ''} ›</a></div></div></div>`;
  view.innerHTML = h;
  $$('details.note', view).forEach((d) => { d.open = !!settings.notes; });

  const segsEl = $('#segs'), moreEl = $('#more');
  const fab = $('#fab'), prog = $('#prog');
  let rendered = 0, ioPos = null, active = -1;
  const segHTML = (g, i) => {
    let t = (g.part ? `<div class="part">${esc(g.part)}</div>` : '') + `<section class="seg" id="seg-${i}" data-i="${i}"><h2 class="seg-h">${esc(g.title)}</h2><div class="seg-b">`;
    if (g.ref) t += `<div class="seg-ref">${inline(g.ref)}</div>`;
    g.ayat.forEach((a) => { t += `<div class="ayat" lang="ar" dir="rtl">${ayahHTML(a)}</div>`; });
    t += g.blocks.map(block).join('');
    if (g.notes && g.notes.length) {
      t += `<details class="note"${settings.notes ? ' open' : ''}><summary>⚠️ Catatan verifikasi (${g.notes.length})</summary>${g.notes.map((n) => '<p>' + inline(n) + '</p>').join('')}</details>`;
    }
    return t + '</div></section>';
  };
  function renderUpTo(n) {
    const end = Math.min(segs.length, Math.max(n, rendered));
    if (end === rendered) return;
    let t = '';
    for (let i = rendered; i < end; i++) t += segHTML(segs[i], i);
    const from = rendered;
    rendered = end;
    segsEl.insertAdjacentHTML('beforeend', t);
    if (ioPos) for (let i = from; i < end; i++) { const el = $('#seg-' + i, segsEl); if (el) ioPos.observe(el); }
    moreEl.hidden = rendered >= segs.length;
    if (rendered >= segs.length && ioMore) ioMore.disconnect();
  }
  const setActive = (i) => {
    if (i === active) return;
    active = i;
    $$('.snav a.on', view).forEach((a) => a.classList.remove('on'));
    const a = $(`.side .snav a[data-i="${i}"]`, view);
    if (a) { a.classList.add('on'); const sd = a.closest('.side'); if (sd) { const r = a.getBoundingClientRect(), R = sd.getBoundingClientRect(); if (r.top < R.top + 30 || r.bottom > R.bottom - 30) sd.scrollTop += r.top - R.top - R.height / 3; } }
    if (prog) { prog.hidden = false; prog.style.width = ((i + 1) / segs.length * 100) + '%'; }
    store.set('last', { id: s.id, name: s.name, seg: i, title: segs[i].title.replace(/^Segmen \d+ — /, '') });
  };
  if ('IntersectionObserver' in window) {
    ioPos = new IntersectionObserver((ents) => {
      ents.forEach((en) => { if (en.isIntersecting) setActive(+en.target.dataset.i); });
    }, { rootMargin: '-35% 0px -60% 0px' });
  }
  let ioMore = null;
  if ('IntersectionObserver' in window) {
    ioMore = new IntersectionObserver((ents) => { if (ents.some((e) => e.isIntersecting)) renderUpTo(rendered + CH); }, { rootMargin: '0px 0px 1600px 0px' });
    ioMore.observe(moreEl);
  }
  moreEl.querySelector('button').addEventListener('click', () => renderUpTo(rendered + CH));

  const target = seg != null && !Number.isNaN(seg) ? Math.min(Math.max(seg, 0), segs.length - 1) : 0;
  renderUpTo(Math.max(CH, target + 12));
  moreEl.hidden = rendered >= segs.length;

  function goSeg(i, smooth) {
    if (i >= rendered) renderUpTo(i + 12);
    const el = $('#seg-' + i, view);
    if (!el) return;
    el.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
    el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800);
  }
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  if (seg != null && !Number.isNaN(seg)) {
    const el = $('#seg-' + target, view);
    if (el && terms.length) highlight(el, terms);
    requestAnimationFrame(() => goSeg(target, false));
  }

  // daftar segmen: samping (layar lebar) atau lembar bawah (HP)
  const segsheet = $('#segsheet'), sl = $('#segsheet-list');
  const closeSheet = () => { segsheet.hidden = true; document.body.classList.remove('noscroll'); };
  const onNav = (e) => {
    const a = e.target.closest('a[data-i]'); if (!a) return;
    e.preventDefault();
    const i = +a.dataset.i;
    closeSheet();
    goSeg(i, false);
    history.replaceState(null, '', '#/s/' + s.id + '/' + i);
  };
  view.addEventListener('click', (e) => { if (e.target.closest('.side')) onNav(e); });
  sl.onclick = onNav;
  fab.hidden = wide || segs.length < 2;
  fab.onclick = () => {
    sl.innerHTML = segs.map((g, i) => `<a href="#/s/${s.id}/${i}" data-i="${i}"${i === active ? ' class="on"' : ''}>${esc(g.title)}</a>`).join('');
    $('#segsheet-title').textContent = `Daftar segmen (${segs.length})`;
    segsheet.hidden = false; document.body.classList.add('noscroll');
    const on = $('a.on', sl); if (on) on.scrollIntoView({ block: 'center' });
  };
  $('#segsheet-close').onclick = closeSheet;
  segsheet.onclick = (e) => { if (e.target === segsheet) closeSheet(); };
  cleanup = () => { fab.hidden = true; prog.hidden = true; prog.style.width = '0'; closeSheet(); if (ioPos) ioPos.disconnect(); if (ioMore) ioMore.disconnect(); };
}
let cleanup = null;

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
  view.innerHTML = `<div class="wrap page"><form class="search" id="sf"><input id="sq" type="search" value="${esc(q)}" placeholder="Kata kunci, mis. iltifat, ahad, hasr…" autocomplete="off" enterkeyhint="search"></form><div id="res"></div></div>`;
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
  view.innerHTML = `<div class="wrap page"><h1>Tentang aplikasi</h1>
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
  <p>Ikon ⌕ mencari di seluruh isi, termasuk catatan ⚠️. Ejaan dengan atau tanpa tanda ' dianggap sama.</p>
  <h2>Golongan surat (Makkiyah / Madaniyah)</h2>
  <p>Label pada kartu surat mengikuti keterangan Ibnu Asyur di pengantar tiap surat, sebagaimana diringkas di aplikasi ini; bukan daftar baku dari sumber lain. "Disepakati" dan "menurut jumhur" mengikuti kata-kata pengantar itu. Surat yang pengantarnya memaparkan perbedaan pendapat tanpa memenangkan satu sisi diberi label <b>Diperselisihkan</b>. Banyak surat punya ayat yang dikecualikan; rinciannya ada di bagian "Pengantar surat". Pengelompokan ini saya susun dengan membaca ringkasan tersebut dan belum diperiksa Ustadz.</p>
  <h2>Juz</h2>
  <p>Angka juz menunjukkan juz tempat ayat pertama sampai ayat terakhir surat berada (misalnya "Juz 1–3" untuk Al-Baqarah), menurut pembagian 30 juz pada mushaf standar (Hafs). Penyaring juz menampilkan semua surat yang menyentuh juz itu. Ini bukan dari kitab Ibnu Asyur, yang jilidnya dibagi sendiri, dan belum dicek ke mushaf cetak. Batas juz di tengah surat tidak ditampilkan.</p></div>`;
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
    // versi baru: pemakai lama masih memegang cache lama pada kunjungan pertama setelah pembaruan
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      if (/^#?\/?$/.test(location.hash)) location.reload();
      else toast('Versi baru siap. Muat ulang halaman untuk memakainya.', 6000);
    });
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
