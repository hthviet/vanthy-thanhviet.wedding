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
  // Bật/tắt từng phần trên thiệp (Quản trị → ô "Hiển thị trên thiệp" ở mỗi mục). Chưa đặt = hiện.
  const show = k => c.sections?.[k] !== false;
  // data-section có thể ghi nhiều khoá (cách nhau dấu cách): chỉ hiện khi tất cả đều bật — vd. nút RSVP cần cả phần RSVP lẫn công tắc riêng của nút
  $$('[data-section]').forEach(el => { el.hidden = !el.dataset.section.split(/\s+/).every(show); });
  if (show('theme')) for (const [k, v] of Object.entries(c.theme || {})) if (v) document.documentElement.style.setProperty(`--${k}`, v);

  // khối Ngày & Địa điểm: nhãn mặc định, khung chữ (ảnh "venue" hoặc khung vẽ sẵn), nền ngang (mặc định ảnh bìa)
  c.event ??= {}; c.event.dateLabel ||= 'Date'; c.event.venueLabel ||= 'Venue';
  const pq = c.images?.venue; $('#plaqueImg').src = pq && !/ph-venue\.svg$/.test(pq) ? pq : '/img/plaque.svg';
  if (c.images && !c.images.venueBg) c.images.venueBg = c.images.hero;
  $$('[data-text]').forEach(el => { el.textContent = get(c, el.dataset.text) ?? ''; });
  // tên bố mẹ: "Ông/Bà/và" chữ nhỏ thanh, tên riêng chữ to đậm; trên điện thoại mỗi người 1 dòng (xuống dòng trước "và")
  $$('.parents p[data-text]').forEach(el => {
    const TITLES = /^(ông|bà|và|&)$/i, frag = document.createDocumentFragment();
    let name = null;
    el.textContent.trim().split(/\s+/).forEach(w => {
      if (TITLES.test(w)) {
        name = null;
        if (/^(và|&)$/i.test(w)) frag.append(Object.assign(document.createElement('br'), { className: 'm-br' }));
        frag.append(Object.assign(document.createElement('span'), { className: 'pt', textContent: w }), ' ');
      } else {
        if (!name) { name = Object.assign(document.createElement('span'), { className: 'pn' }); frag.append(name, ' '); }
        name.textContent += (name.textContent ? ' ' : '') + w;
      }
    });
    if (el.textContent.trim()) el.replaceChildren(frag);
  });
  // ảnh trong sổ: chưa chọn riêng thì dùng tạm ảnh dọc của phần ghép ảnh
  // ảnh cuốn sổ (tuỳ chọn): có thì thay cho cuốn sổ vẽ bằng CSS
  if (c.images?.binder) { $('.binder-img').style.backgroundImage = `url("${encodeURI(c.images.binder)}")`; $('.binder').classList.add('has-img'); }
  if (c.images && !c.images.storyPhoto) c.images.storyPhoto = c.images.collagePortrait || c.images.hero;
  $$('[data-img]').forEach(el => { const u = c.images?.[el.dataset.img]; if (u) el.style.backgroundImage = `url("${encodeURI(u)}")`; else el.classList.add('no-img'); });
  // ảnh bìa làm nền cho toàn bộ trang
  if (c.hero?.pageBg && c.images?.hero) {
    const pb = $('#pageBg'); pb.style.backgroundImage = `url("${encodeURI(c.images.hero)}")`; pb.hidden = false;
    document.body.classList.add('has-page-bg');
  }
  $$('[data-src]').forEach(el => { el.src = c.images?.[el.dataset.src] || ''; });
  // mừng cưới: có đủ 2 ảnh phong bì (thân sau + túi trước) thì dùng thay cho bao lì xì đỏ
  if (c.images?.envBack && c.images?.envFront) $$('.lixi').forEach(w => w.classList.add('has-env'));
  setupFrames(c.frames || {});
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
  setupJustified($('#gallery'));

  setupCountdown(c.event?.datetime);
  const startMusic = show('music') ? setupMusic(c.music) : null;
  setupOpener(c.opener, startMusic);
  setupFitNames();
  setupRsvp(c);
  // bao lì xì tiền mừng: bấm để mở/đóng
  $$('.lixi').forEach(w => {
    const btn = $('.lx', w), hint = $('.lx-hint', w), useHint = !!hint.textContent.trim();
    btn.addEventListener('click', () => {
      const open = w.classList.toggle('open');
      btn.setAttribute('aria-expanded', open);
      if (useHint) hint.textContent = open ? 'Chạm lần nữa để đóng' : 'Chạm để mở lì xì';
    });
  });
  if (show('wishes')) setupWishes(c);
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

// khung tranh tải lên: khung theo đúng tỉ lệ ảnh, ảnh đặt vào "ô" đã dò trong trang quản trị
function setupFrames(frames) {
  $$('.cf-fr').forEach(fr => {
    const saved = frames[fr.dataset.src];
    const custom = fr.getAttribute('src') && !fr.getAttribute('src').startsWith('/img/frames/'); // khung mặc định đã khớp sẵn trong CSS
    if (!saved && !custom) return;
    const fig = fr.closest('.cf'), ph = fig.querySelector('.cf-ph'), tone = fig.querySelector('.cf-tone');
    const apply = b => b && [ph, tone].forEach(el => el && Object.assign(el.style, { left: b.l + '%', top: b.t + '%', width: b.w + '%', height: b.h + '%', borderRadius: b.round ? '50%' : '0', zIndex: b.top ? 1 : '' }));
    const ready = () => {
      if (fr.naturalWidth) fig.style.aspectRatio = `${fr.naturalWidth}/${fr.naturalHeight}`;
      if (!saved) detectWindow(fr.src).then(apply, () => {});
    };
    apply(saved);
    fr.complete ? ready() : fr.addEventListener('load', ready, { once: true });
  });
}

// tên cô dâu & chú rể luôn nằm trên 1 dòng: thu nhỏ chữ khi màn hình hẹp (không phóng to quá cỡ gốc trong CSS)
function setupFitNames() {
  const els = $$('.hero-names, .hero-meta, .signature, .names, .opener-names, .parents p[data-text], .wishes [data-text^="wishes."], .footer-info .meta, .footer-info [data-text="footer.text"]');
  const fit = () => { els.forEach(fitOne); sameSize($$('.parents p[data-text]')); };
  // 2 bên Nhà gái / Nhà trai dùng chung cỡ chữ (lấy cỡ nhỏ hơn) để trông cân đối
  const sameSize = group => {
    const min = Math.min(...group.map(el => parseFloat(getComputedStyle(el).fontSize)));
    group.forEach(el => { el.style.fontSize = min + 'px'; });
  };
  const textWidth = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; };
  // "&" đứng giữa nên 2 cột tên rộng bằng nhau: cần chỗ = 2 × tên dài hơn + "&"
  const splitWidth = el => {
    const [a, amp, b] = el.children, ms = getComputedStyle(amp);
    return 2 * Math.max(textWidth(a), textWidth(b)) + textWidth(amp) + parseFloat(ms.marginLeft) + parseFloat(ms.marginRight);
  };
  const fitOne = el => {
    el.style.fontSize = '';
    const cs = getComputedStyle(el), base = parseFloat(cs.fontSize);
    const p = el.parentElement, ps = getComputedStyle(p);
    const room = Math.min(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      p.clientWidth - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight),
      document.documentElement.clientWidth - 40); // lưới/flex có thể nở theo chữ — giới hạn thêm theo bề ngang màn hình
    // dạng lưới (máy tính, "&" đứng giữa) cần chỗ cho 2 cột bằng nhau; dạng canh giữa cả cụm (điện thoại) chỉ cần đúng bề rộng chữ
    const need = el.classList.contains('names-split') && cs.display === 'grid' ? splitWidth(el) : textWidth(el);
    if (room > 0 && need > room) el.style.fontSize = Math.floor(base * room / need * 0.97) + 'px';
  };
  fit();
  window.refitText = fit; // gọi lại khi chữ được điền sau (vd. lời chúc ở cuối thiệp)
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
  // thử phát khi khách cuộn / chạm / bấm / gõ phím. Trình duyệt nào cho phép phát khi cuộn thì nhạc lên ngay;
  // trình duyệt chặn (đa số điện thoại) sẽ từ chối lặng lẽ và nhạc phát ở lần chạm đầu tiên.
  const GESTURES = ['scroll', 'wheel', 'touchmove', 'pointerdown', 'touchend', 'click', 'keydown'];
  let trying = false;
  const tryPlay = () => {
    if (trying || userPaused || !a.paused) return;
    trying = true; // tránh gọi play() liên tục khi đang cuộn
    a.play().then(stopWaiting, () => {}).finally(() => setTimeout(() => { trying = false; }, 400));
  };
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
  // gọi trực tiếp trong sự kiện bấm (vd. nút "Mở thiệp") — iPhone chỉ cho phát khi play() nằm ngay trong cú chạm
  return () => { if (m.autoplay && !userPaused && a.paused) a.play().then(stopWaiting, () => {}); };
}

// màn hình mở thiệp: che trang cho tới khi khách bấm "Mở thiệp" → nhạc phát + hiệu ứng đầu trang chạy
function setupOpener(o = {}, startMusic) {
  if (o.enabled === false) return;
  const el = $('#opener'), btn = $('#openerBtn');
  $('#openerEyebrow').textContent = o.eyebrow ?? 'Trân trọng kính mời';
  btn.textContent = o.button || 'Mở thiệp';
  $('.opener-badge-img').src = $('#heroBadge').src || '/img/badge.svg';
  el.hidden = false;
  document.body.classList.add('gated');
  scrollTo(0, 0);
  btn.addEventListener('click', () => {
    startMusic?.();
    $('#heroVideo').play?.().catch(() => {});
    el.classList.add('open');
    document.body.classList.remove('gated');
    setTimeout(() => { el.hidden = true; }, 1300);
  }, { once: true });
  setTimeout(() => btn.focus({ preventScroll: true }), 50);
}

function setupRsvp(c) {
  const f = $('#rsvpForm'), msg = $('#rsvpMsg'), diet = $('#rsvpDiet'), vc = $('#rsvpVegCount');
  // ăn chay: 1 người → chỉ cần chọn "Ăn chay"; nhiều người → hỏi thêm mấy suất chay
  const syncDiet = () => {
    const going = f.attending.value !== 'no', n = parseInt(f.guests.value, 10) || 1, veg = f.diet.value === 'veg';
    diet.hidden = !going;
    const keep = vc.value;
    vc.innerHTML = Array.from({ length: n }, (_, i) => `<option value="${i + 1}">${i + 1 === n && n > 1 ? `Cả ${n} người ăn chay` : `${i + 1} suất chay`}</option>`).join('');
    vc.value = keep && +keep <= n ? keep : String(n);
    vc.hidden = !(going && veg && n > 1);
  };
  f.addEventListener('change', syncDiet); f.addEventListener('reset', () => setTimeout(syncDiet)); syncDiet();
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(f));
    data.veg = data.attending !== 'no' && data.diet === 'veg' ? (parseInt(f.guests.value, 10) > 1 ? +data.vegCount : 1) : 0;
    delete data.diet; delete data.vegCount; data.pub = f.pub.checked ? 1 : 0;
    if (data.attending === 'no') data.guests = 0;
    const btn = $('button', f); btn.disabled = true; msg.textContent = 'Đang gửi…';
    try {
      const r = await fetch('/api/rsvp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      f.reset(); msg.textContent = c.rsvp?.thanks || 'Cảm ơn bạn!';
      if (data.pub && String(data.message || '').trim()) window.loadWishes?.(); // lời chúc vừa gửi hiện ngay ở cuối thiệp
    } catch (err) { msg.textContent = err.message || 'Có lỗi, vui lòng thử lại.'; }
    btn.disabled = false;
  });
}

// lời chúc của khách: hiện tối đa vài bong bóng mỗi lượt, lần lượt đổi sang nhóm khác
function setupWishes(c) {
  const box = $('.wishes'), cloud = $('#wishCloud');
  c.wishes = { label: 'Lời chúc', title: 'Gửi đến cô dâu & chú rể', ...c.wishes };
  $$('[data-text^="wishes."]', box).forEach(el => { el.textContent = c.wishes[el.dataset.text.split('.')[1]] || ''; });
  box.hidden = false;
  window.refitText?.();
  let list = [], page = 0, timer;
  const per = () => (innerWidth < 600 ? 4 : innerWidth < 1000 ? 6 : 8);
  const bubble = (text, name, i) => {
    const el = document.createElement('div'); el.className = 'wish';
    const p = document.createElement('p'); p.textContent = text; el.append(p);
    if (name) { const b = document.createElement('b'); b.textContent = '— ' + name; el.append(b); }
    const rnd = (a, b) => (a + Math.random() * (b - a)).toFixed(2);
    el.style.cssText = `--d:${(i * 0.12).toFixed(2)}s;--t:${rnd(5, 9)}s;--x:${rnd(-8, 8)}px;--r0:${rnd(-2, 0)}deg;--r1:${rnd(0, 2)}deg`;
    return el;
  };
  const render = () => {
    const n = per(), pages = Math.max(1, Math.ceil(list.length / n));
    page %= pages;
    const items = list.slice(page * n, page * n + n);
    cloud.replaceChildren(...(items.length ? items.map((w, i) => bubble(w.message, w.name, i))
      : [Object.assign(bubble('Hãy là người đầu tiên gửi lời chúc đến hai bạn nhé!', '', 0), { className: 'wish empty' })]));
    requestAnimationFrame(() => requestAnimationFrame(() => $$('.wish', cloud).forEach(w => w.classList.add('on'))));
    clearInterval(timer);
    if (pages > 1) timer = setInterval(() => { // 9 giây đổi sang nhóm lời chúc kế tiếp
      cloud.classList.add('fade');
      setTimeout(() => { cloud.classList.remove('fade'); page++; render(); }, 700);
    }, 9000);
  };
  window.loadWishes = async () => {
    try { list = await (await fetch('/api/wishes')).json(); } catch { list = []; }
    page = 0; render();
  };
  loadWishes();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(render, 300); });
}

// album dạng hàng tràn đều: mỗi hàng cao bằng nhau và vừa khít bề ngang, ảnh giữ nguyên tỉ lệ (không cắt, không chừa trống)
function setupJustified(box) {
  const imgs = $$('img', box);
  if (!imgs.length) return;
  const ratio = im => (im.naturalWidth && im.naturalHeight ? im.naturalWidth / im.naturalHeight : 1.5); // chưa tải xong: tạm 3:2
  const small = matchMedia('(max-width:900px)'); // chỉ áp dụng cho màn hình nhỏ; màn hình lớn giữ dạng cột như cũ
  const layout = () => {
    if (!small.matches) { imgs.forEach(im => { im.style.width = im.style.height = ''; }); return; }
    const W = box.clientWidth; if (!W) return;
    const g = W < 600 ? 8 : 12, H = W < 600 ? 170 : W < 900 ? 230 : 300; // chiều cao hàng mong muốn
    box.style.setProperty('--g', g + 'px');
    // chia hàng tối ưu: thử mọi cách ngắt, chọn cách mà mọi hàng (cả hàng cuối) đều cao gần mức mong muốn nhất
    const rs = imgs.map(ratio), n = rs.length, best = [0], cut = [0];
    for (let j = 1; j <= n; j++) {
      best[j] = Infinity;
      for (let i = j - 1, sum = 0; i >= 0; i--) {
        sum += rs[i];
        const h = (W - g * (j - i - 1)) / sum, c = best[i] + Math.log(h / H) ** 2;
        if (c < best[j]) { best[j] = c; cut[j] = i; }
        if (h < H / 3) break; // hàng đã quá thấp, thêm ảnh nữa chỉ tệ hơn
      }
    }
    const rows = [];
    for (let j = n; j > 0; j = cut[j]) rows.unshift(imgs.slice(cut[j], j).map((im, k) => [im, rs[cut[j] + k]]));
    rows.forEach(row => {
      const s = row.reduce((a, [, r]) => a + r, 0), free = W - g * (row.length - 1);
      const h = Math.min(free / s, H * 2.2); // chỉ có 1–2 ảnh dọc: không cho cao quá
      let used = 0;
      row.forEach(([im, r], i) => {
        const w = i === row.length - 1 && h === free / s ? free - used : Math.floor(r * h);
        used += w; im.style.width = w + 'px'; im.style.height = Math.round(h) + 'px';
      });
    });
  };
  let raf = 0; const again = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(layout); };
  imgs.forEach(im => { if (!im.complete) im.addEventListener('load', again, { once: true }); });
  new ResizeObserver(again).observe(box);
  layout();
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
