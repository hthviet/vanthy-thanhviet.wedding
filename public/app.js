// Hiển thị thiệp cưới từ /api/content
const ICONS = window.WEDDING_ICONS;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (/^(https?:|\/|mailto:|tel:)/i.test(u || '') ? u : '#');

async function init() {
  const c = await fetch('/api/content', { cache: 'no-store' }).then(r => r.json());
  window.CONTENT = c;

  document.title = `${c.couple.bride} & ${c.couple.groom} — Thiệp cưới`;
  for (const [k, v] of Object.entries(c.theme || {})) if (v) document.documentElement.style.setProperty(`--${k}`, v);

  $$('[data-text]').forEach(el => { el.textContent = get(c, el.dataset.text) ?? ''; });
  $$('[data-img]').forEach(el => { const u = c.images?.[el.dataset.img]; if (u) el.style.backgroundImage = `url("${encodeURI(u)}")`; });
  $$('[data-src]').forEach(el => { el.src = c.images?.[el.dataset.src] || ''; });
  // header: huy hiệu + video nền (nếu có)
  $('#heroBadge').src = c.images?.heroBadge || '/img/badge.svg';
  $('.hero').classList.toggle('vintage', !!c.hero?.vintage);
  if (c.hero?.video) {
    const v = $('#heroVideo');
    v.src = c.hero.video; v.hidden = false;
    if (c.hero.videoPos) v.style.objectPosition = c.hero.videoPos;
    v.play().catch(() => {});
  } else if (c.hero?.flowers !== false && window.Meadow) {
    // không có video → hoa dại đung đưa vẽ bằng canvas
    const cv = $('#heroMeadow'); cv.hidden = false; Meadow.start(cv);
  }
  $$('[data-href]').forEach(el => { el.href = safeUrl(get(c, el.dataset.href)); });
  $$('[data-href-mail]').forEach(el => { el.href = 'mailto:' + (get(c, el.dataset.hrefMail) || ''); });

  // nơi lưu trú
  $('#stays').innerHTML = (c.travel?.stays || []).map(s => `
    <div><span class="heart">♥</span><b>${esc(s.name)}</b><span>${esc(s.place)}</span>
    ${s.url ? `<a class="link" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">Xem website ↗</a>` : ''}</div>`).join('');

  // lịch trình
  $('#timeline').innerHTML = (c.schedule?.items || []).map(it => `
    <div class="tl-item reveal"><svg viewBox="0 0 48 48">${ICONS[it.icon] || ICONS.heart}</svg>
    <b>${esc(it.time)}</b><span>${esc(it.label)}</span></div>`).join('');

  // màu trang phục
  $('#swatches').innerHTML = (c.notes?.colors || []).map(col => `<i style="background:${esc(col)}"></i>`).join('');

  // album
  const imgs = c.gallery?.images || [];
  $('#gallery').innerHTML = imgs.map((u, i) => `<img src="${esc(u)}" data-i="${i}" alt="Ảnh ${i + 1}" loading="lazy" class="reveal">`).join('');
  setupLightbox(imgs);

  setupCountdown(c.event?.datetime);
  setupMusic(c.music);
  setupFitNames();
  setupRsvp(c);
  setupReveal();
  setupParallax();

  requestAnimationFrame(() => document.body.classList.add('ready'));
}

function setupCountdown(dt) {
  const target = new Date(dt).getTime();
  if (isNaN(target)) return;
  const tick = () => {
    let s = Math.max(0, Math.floor((target - Date.now()) / 1000));
    const v = { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
    for (const k in v) $(`[data-cd="${k}"]`).textContent = String(v[k]).padStart(2, '0');
  };
  tick(); setInterval(tick, 1000);
}

function setupLightbox(imgs) {
  const lb = $('#lightbox'), im = $('img', lb); let idx = 0;
  const show = i => { idx = (i + imgs.length) % imgs.length; im.src = imgs[idx]; lb.hidden = false; };
  $('#gallery').addEventListener('click', e => { if (e.target.dataset.i) show(+e.target.dataset.i); });
  $('.lb-close', lb).onclick = () => (lb.hidden = true);
  $('.lb-prev', lb).onclick = () => show(idx - 1);
  $('.lb-next', lb).onclick = () => show(idx + 1);
  lb.addEventListener('click', e => { if (e.target === lb) lb.hidden = true; });
  document.addEventListener('keydown', e => {
    if (lb.hidden) return;
    if (e.key === 'Escape') lb.hidden = true;
    if (e.key === 'ArrowLeft') show(idx - 1);
    if (e.key === 'ArrowRight') show(idx + 1);
  });
}

// tên cô dâu & chú rể luôn nằm trên 1 dòng: thu nhỏ chữ khi màn hình hẹp (không phóng to quá cỡ gốc trong CSS)
function setupFitNames() {
  const els = $$('.hero-names, .signature, .names');
  const fit = () => els.forEach(el => {
    el.style.fontSize = '';
    const cs = getComputedStyle(el), base = parseFloat(cs.fontSize);
    const p = el.parentElement, ps = getComputedStyle(p);
    const room = Math.min(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      p.clientWidth - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight),
      document.documentElement.clientWidth - 40); // lưới/flex có thể nở theo chữ — giới hạn thêm theo bề ngang màn hình
    const r = document.createRange(); r.selectNodeContents(el);
    const need = r.getBoundingClientRect().width;
    if (room > 0 && need > room) el.style.fontSize = Math.floor(base * room / need * 0.97) + 'px';
  });
  fit();
  document.fonts?.ready.then(fit);
  let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(fit, 100); });
}

function setupMusic(m) {
  if (!m?.url) return;
  const a = $('#bgm'), b = $('#musicBtn');
  a.src = m.url; a.preload = m.autoplay ? 'auto' : 'none'; b.hidden = false;
  let userPaused = false, wasPlaying = false;
  const sync = () => b.classList.toggle('playing', !a.paused);
  a.onplay = a.onpause = sync;
  b.onclick = e => {
    e.stopPropagation();
    if (a.paused) { userPaused = false; a.play().catch(() => {}); } else { userPaused = true; a.pause(); }
    stopWaiting();
  };
  // trình duyệt chỉ cho phát tiếng sau một cử chỉ thật (chạm, bấm, phím) — cuộn không tính
  const GESTURES = ['pointerdown', 'touchend', 'click', 'keydown'];
  const tryPlay = () => { if (!userPaused && a.paused) a.play().then(stopWaiting, () => {}); };
  function stopWaiting() { b.classList.remove('hint'); GESTURES.forEach(ev => removeEventListener(ev, tryPlay, true)); }
  if (m.autoplay) {
    a.volume = 0.6;
    a.play().then(stopWaiting, () => { // bị chặn: chờ lần chạm đầu tiên bất kỳ đâu trên trang
      b.classList.add('hint');
      GESTURES.forEach(ev => addEventListener(ev, tryPlay, { capture: true, passive: true }));
    });
  }
  // tạm dừng khi khách chuyển tab / khoá máy, phát lại khi quay về
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { wasPlaying = !a.paused; a.pause(); }
    else if (wasPlaying && !userPaused) a.play().catch(() => {});
  });
}

function setupRsvp(c) {
  const f = $('#rsvpForm'), msg = $('#rsvpMsg');
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(f));
    if (data.attending === 'no') data.guests = 0;
    const btn = $('button', f); btn.disabled = true; msg.textContent = 'Đang gửi…';
    try {
      const r = await fetch('/api/rsvp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      f.reset(); msg.textContent = c.rsvp?.thanks || 'Cảm ơn bạn!';
    } catch (err) { msg.textContent = err.message || 'Có lỗi, vui lòng thử lại.'; }
    btn.disabled = false;
  });
}

function setupReveal() {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
  $$('.reveal, .collage').forEach(el => io.observe(el));
}

function setupParallax() {
  const els = $$('.parallax');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const run = () => {
    const vh = innerHeight;
    els.forEach(el => {
      const r = el.parentElement.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      const p = (r.top + r.height / 2 - vh / 2) / vh;
      el.style.transform = `translateY(${(p * -12).toFixed(2)}%)`;
    });
  };
  addEventListener('scroll', () => requestAnimationFrame(run), { passive: true }); run();
}

init().catch(err => { console.error(err); document.body.classList.add('ready'); });
