// Hiển thị thiệp cưới từ /api/content
const ICONS = window.WEDDING_ICONS;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (/^(https?:|\/|mailto:|tel:)/i.test(u || '') ? u : '#');

// ---------- đa ngôn ngữ (VI / EN) ----------
// Nội dung: bản tiếng Việt ở khoá gốc (vd. story.text), bản tiếng Anh ở khoá + "_en" (story.text_en).
// Ô nào chưa dịch thì để trống ở bản tiếng Anh (không hiện tiếng Việt) — trừ chữ dùng chung: chữ cái viết tắt, email, số điện thoại,
// và giá trị không có chữ cái (giờ "18:00", ngày "09 . 01 . 2027"…). Chọn ngôn ngữ: ?lang=en trên link > lựa chọn trước đó của khách > ngôn ngữ máy.
const LANGS = ['vi', 'en'];
let LANG = 'vi';
const SHARED = new Set(['couple.brideInitial', 'couple.groomInitial', 'event.contactEmail', 'event.contactPhone']);
const tr = (c, p) => {
  const vi = get(c, p);
  if (LANG === 'vi') return vi;
  const v = get(c, `${p}_${LANG}`);
  if (v != null && String(v).trim() !== '') return v;
  if (typeof vi !== 'string' || SHARED.has(p) || !/\p{L}/u.test(vi) || /^(https?:|\/|mailto:|tel:)/i.test(vi)) return vi;
  return '';
};
// chữ cố định của giao diện. Chữ có sẵn trong index.html (data-i18n…) lấy bản tiếng Việt từ chính trang.
const UI_VI = {
  title: 'Thiệp cưới', website: 'Xem website ↗', photo: n => `Ảnh ${n}`,
  vegAll: n => `Cả ${n} người ăn chay`, vegN: n => `${n} suất chay`,
  sending: 'Đang gửi…', thanks: 'Cảm ơn bạn!', err: 'Có lỗi, vui lòng thử lại.',
  errName: 'Tên khách mời', errClosed: 'Thiệp hiện không nhận xác nhận tham dự',
  wishLabel: 'Lời chúc', wishTitle: 'Gửi đến cô dâu & chú rể', wishEmpty: 'Hãy là người đầu tiên gửi lời chúc đến hai bạn nhé!',
  greet: 'Trân trọng kính mời', at: 'Vào lúc', month: m => `Tháng ${String(m).padStart(2, '0')}`, weekdays: ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'],
  openerEyebrow: 'Trân trọng kính mời', openerBtn: 'Mở thiệp', hintOpen: 'Chạm để mở lì xì', hintClose: 'Chạm lần nữa để đóng',
};
const UI_EN = {
  title: 'Wedding Invitation', website: 'Visit website ↗', photo: n => `Photo ${n}`,
  vegAll: n => `All ${n} vegetarian`, vegN: n => `${n} vegetarian ${n > 1 ? 'meals' : 'meal'}`,
  sending: 'Sending…', thanks: 'Thank you!', err: 'Something went wrong, please try again.',
  errName: 'Please enter your name', errClosed: 'RSVP is now closed',
  wishLabel: 'Wishes', wishTitle: 'For the bride & groom', wishEmpty: 'Be the first to send your wishes to the couple!',
  greet: 'With Pleasure, We Invite', at: 'At', month: m => ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1], weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  openerEyebrow: 'You are cordially invited', openerBtn: 'Open invitation', hintOpen: 'Tap to open', hintClose: 'Tap again to close',
  // chữ trong index.html
  qrDl: 'Download QR code',
  cdD: 'Days', cdH: 'Hours', cdM: 'Minutes', cdS: 'Seconds', map: 'View map ↗',
  fName: 'Guest name *', fPhone: 'Phone number', fAttend: 'Attendance', fYes: 'Joyfully accept', fNo: 'Regretfully decline',
  fSideAria: 'Guest of', fSide: 'Guest of…', fBride: "Bride's family", fGroom: "Groom's family",
  fGuestsAria: 'Number of guests', g1: '1 guest', g2: '2 guests', g3: '3 guests', g4: '4 guests', g5: '5+ guests',
  fDietAria: 'Menu', fMeat: 'Regular menu', fVeg: 'Vegetarian', fVegCount: 'Vegetarian meals',
  fMsg: 'Your wishes for the couple', fPub: 'Show my wish on the invitation', fSubmit: 'Send RSVP',
  wishCta: 'Send Your Wishes ↗', toTop: 'Back to top', aOpener: 'Open the wedding invitation', aMusic: 'Play / pause music',
  hMusic: 'Tap to play music', aCollage: 'Wedding photos', aLixi: 'Open the gift envelope', lbClose: 'Close', lbPrev: 'Previous', lbNext: 'Next',
};
const ui = (k, ...a) => { const v = (LANG === 'en' ? UI_EN : UI_VI)[k] ?? UI_VI[k]; return typeof v === 'function' ? v(...a) : v; };
// vài ô có chữ mặc định: khi chưa dịch mà vẫn là chữ mặc định tiếng Việt thì dùng chữ mặc định tiếng Anh
const DEFAULT_KEY = { 'wishes.label': 'wishLabel', 'wishes.title': 'wishTitle', 'opener.eyebrow': 'openerEyebrow', 'opener.button': 'openerBtn', 'rsvp.thanks': 'thanks', 'hero.greeting': 'greet' };
const txt = (c, p) => {
  const v = tr(c, p), k = DEFAULT_KEY[p];
  if (!k) return v;
  if (v == null || v === '') return p === 'opener.eyebrow' && v === '' ? '' : ui(k);
  return LANG !== 'vi' && v === UI_VI[k] ? ui(k) : v;
};
const hasTranslation = c => /_en":"(?!")/.test(JSON.stringify(c));
function pickLang(c) {
  const q = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(q)) return q;
  if (!hasTranslation(c)) return 'vi';
  try { const s = localStorage.getItem('lang'); if (LANGS.includes(s)) return s; } catch {}
  if (c.lang?.auto !== false) return /^vi\b/i.test(navigator.language || 'vi') ? 'vi' : 'en';
  return 'vi';
}

// điền toàn bộ chữ theo ngôn ngữ đang chọn — gọi lại mỗi khi khách đổi VI / EN
function renderTexts(c) {
  document.documentElement.lang = LANG;
  document.title = `${tr(c, 'couple.bride')} & ${tr(c, 'couple.groom')} — ${ui('title')}`;
  $$('[data-text]').forEach(el => { el.textContent = txt(c, el.dataset.text) ?? ''; });
  // chữ cố định trong trang: lần đầu ghi nhớ bản tiếng Việt có sẵn
  $$('[data-i18n]').forEach(el => { el.dataset.vi ??= el.textContent; el.textContent = LANG === 'vi' ? el.dataset.vi : (UI_EN[el.dataset.i18n] ?? el.dataset.vi); });
  [['ph', 'placeholder'], ['aria', 'aria-label'], ['hint', 'data-hint']].forEach(([k, attr]) => {
    $$(`[data-i18n-${k}]`).forEach(el => {
      const key = el.getAttribute(`data-i18n-${k}`), keep = `data-vi-${k}`;
      if (!el.hasAttribute(keep)) el.setAttribute(keep, el.getAttribute(attr) ?? '');
      el.setAttribute(attr, LANG === 'vi' ? el.getAttribute(keep) : (UI_EN[key] ?? el.getAttribute(keep)));
    });
  });
  // tên bố mẹ: "Ông/Bà/và" (hoặc Mr./Mrs./and) chữ nhỏ thanh, tên riêng chữ to đậm; trên điện thoại mỗi người 1 dòng
  $$('.parents p[data-text$="Parents"]').forEach(el => {
    const TITLES = /^(ông|bà|và|&|mr\.?|mrs\.?|ms\.?|and)$/i, frag = document.createDocumentFragment();
    let name = null;
    el.textContent.trim().split(/\s+/).forEach(w => {
      if (TITLES.test(w)) {
        name = null;
        if (/^(và|&|and)$/i.test(w)) frag.append(Object.assign(document.createElement('br'), { className: 'm-br' }));
        frag.append(Object.assign(document.createElement('span'), { className: 'pt', textContent: w }), ' ');
      } else {
        if (!name) { name = Object.assign(document.createElement('span'), { className: 'pn' }); frag.append(name, ' '); }
        name.textContent += (name.textContent ? ' ' : '') + w;
      }
    });
    if (el.textContent.trim()) el.replaceChildren(frag);
  });
  // tên khách mời: link /?t=MÃ (5 ký tự) → tên tra từ danh sách khách mời trong Quản trị
  const guest = GUEST;
  const hg = $('#heroGuest');
  if (hg) { const nm = $('#guestName'), lead = hg.querySelector('[data-text="hero.greeting"]'); if (nm) nm.textContent = guest; hg.classList.toggle('has-name', !!guest); hg.hidden = !guest && !lead?.textContent.trim(); }
  // bản sao trên trang mở thiệp (nằm trên nút "Mở thiệp"), ẩn/hiện giống dòng ở Hero
  const og = $('#openerGuest');
  if (og) { const nm = og.querySelector('.hg-name'), lead = og.querySelector('[data-text="hero.greeting"]'); if (nm) nm.textContent = guest; og.hidden = !guest && !lead?.textContent.trim(); }
  // thông tin lễ cưới: bảng bố mẹ hai nhà (tách "Ông … và Bà …" thành 2 dòng) + ngày giờ lấy từ event.datetime
  const split = p => String(tr(c, p) ?? '').split(/\s+(?:và|&|and)\s+/i).map(x => x.trim()).filter(Boolean);
  const bp = split('couple.brideParents'), gp = split('couple.groomParents');
  $('#ivParents')?.replaceChildren(...Array.from({ length: Math.max(bp.length, gp.length) }, (_, i) => {
    const row = document.createElement('tr');
    // tách danh xưng (Ông / Bà / Mr. / Mrs.…) khỏi tên để làm nổi tên cha mẹ
    [bp[i], gp[i]].forEach(t => {
      const td = document.createElement('td'), m = /^((?:Ông|Bà|Cụ|Mr|Mrs|Ms|Miss|Dr)\.?)\s+(.+)$/i.exec((t || '').trim());
      if (m) td.append(Object.assign(document.createElement('span'), { className: 'iv-hon', textContent: m[1] + ' ' }), Object.assign(document.createElement('span'), { className: 'iv-pn', textContent: m[2] }));
      else td.append(Object.assign(document.createElement('span'), { className: 'iv-pn', textContent: t || '' }));
      row.append(td);
    });
    return row;
  }));
  const dt = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(c.event?.datetime || '');
  const ivDate = $('#ivDate'), ivTime = $('#ivTime');
  if (ivDate) ivDate.hidden = !dt;
  if (ivTime) ivTime.textContent = dt?.[4] ? `${ui('at')} ${dt[4]}:${dt[5]}` : '';
  if (dt && ivDate) {
    const d = new Date(+dt[1], dt[2] - 1, +dt[3]);
    ivDate.querySelector('.iv-wd').textContent = ui('weekdays')[d.getDay()];
    ivDate.querySelector('.iv-day').textContent = dt[3];
    ivDate.querySelector('.iv-m').textContent = ui('month', +dt[2]);
    ivDate.querySelector('.iv-y').textContent = dt[1];
  }
  $('#openerEyebrow').textContent = txt(c, 'opener.eyebrow');
  $('#openerBtn').textContent = txt(c, 'opener.button');
  // nơi lưu trú
  $('#stays').innerHTML = (c.travel?.stays || []).map((s, i) => `
    <div><span class="heart">♥</span><b>${esc(tr(c, `travel.stays.${i}.name`))}</b><span>${esc(tr(c, `travel.stays.${i}.place`))}</span>
    ${s.url ? `<a class="link" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${ui('website')}</a>` : ''}</div>`).join('');
  // lịch trình (mục mới cần được theo dõi hiệu ứng hiện dần)
  $('#timeline').innerHTML = (c.schedule?.items || []).map((it, i) => `
    <div class="tl-item reveal"><svg viewBox="0 0 48 48">${ICONS[it.icon] || ICONS.heart}</svg>
    <b>${esc(tr(c, `schedule.items.${i}.time`))}</b><span>${esc(tr(c, `schedule.items.${i}.label`))}</span></div>`).join('');
  window.observeReveal?.($$('#timeline .reveal'));
  $$('#gallery img').forEach((im, i) => { im.alt = ui('photo', i + 1); });
}

// nút VI / EN: đổi ngay tại chỗ, không tải lại trang (nhạc và vị trí đang xem giữ nguyên)
function setupLangSwitch(c) {
  const box = $('#langSwitch');
  box.hidden = !(c.lang?.switcher !== false && hasTranslation(c));
  const sync = () => $$('button', box).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === LANG)));
  sync();
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-lang]');
    if (!b || b.dataset.lang === LANG) return;
    LANG = b.dataset.lang;
    try { localStorage.setItem('lang', LANG); } catch {}
    renderTexts(c); window.syncDiet?.(); window.renderWishes?.(); window.refitText?.(); sync();
  });
}

// ---------- phiên bản thiệp ----------
// content.variants[khoá] (vd. "v" = tiệc nhà trai, mở ở /v): event.* / notes.* / images.* ghi đè bản gốc (ô để trống = dùng bản gốc,
// "-" = bỏ trống); sections.* bật/tắt riêng từng phần (vd. không có Lịch trình); groomFirst → đảo mọi khoá couple.bride* ↔ couple.groom*
// (tên, chữ lồng, cột Nhà trai | Nhà gái, tên đầy đủ…). Giống applyVariant ở server.
const DEFAULT_VARIANTS = { v: { groomFirst: true } }; // có sẵn, chưa lưu gì trong quản trị vẫn mở được /v
const variantOf = (c, key) => (key ? c.variants?.[key] ?? DEFAULT_VARIANTS[key] ?? null : null);
const overlay = (base, over) => {
  const o = { ...base };
  for (const [k, val] of Object.entries(over || {})) if (val != null && String(val).trim() !== '') o[k] = String(val).trim() === '-' ? '' : val;
  return o;
};
function applyVariant(c, key) {
  const v = variantOf(c, key);
  if (!v) return c;
  if (v.groomFirst) c.couple = Object.fromEntries(Object.entries(c.couple || {}).map(([k, val]) => [k.replace(/^(bride|groom)/, s => (s === 'bride' ? 'groom' : 'bride')), val]));
  return Object.assign(c, { event: overlay(c.event, v.event), notes: overlay(c.notes, v.notes), images: overlay(c.images, v.images), sections: { ...c.sections, ...v.sections } });
}

let GUEST = '', VARIANT = '';
async function init() {
  const code = new URLSearchParams(location.search).get('t') || '';
  const guestP = /^[A-Za-z0-9]{5}$/.test(code)
    ? fetch('/api/guest?t=' + code, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null) : null;
  const c = await fetch('/api/content', { cache: 'no-store' }).then(r => r.json());
  const g = await guestP;
  GUEST = String(g?.name || '').trim().slice(0, 120);
  // phiên bản: theo đường dẫn (/v) trước, rồi tới phiên bản đã gán cho khách trong link /?t=MÃ
  const pathKey = /^\/([a-z0-9-]{1,20})\/?$/.exec(location.pathname)?.[1];
  VARIANT = [pathKey, g?.variant].find(k => variantOf(c, k)) || '';
  applyVariant(c, VARIANT);
  window.CONTENT = c;

  LANG = pickLang(c);
  // Bật/tắt từng phần trên thiệp (Quản trị → ô "Hiển thị trên thiệp" ở mỗi mục). Chưa đặt = hiện.
  const show = k => c.sections?.[k] !== false;
  // data-section có thể ghi nhiều khoá (cách nhau dấu cách): chỉ hiện khi tất cả đều bật — vd. nút RSVP cần cả phần RSVP lẫn công tắc riêng của nút
  $$('[data-section]').forEach(el => { el.hidden = !el.dataset.section.split(/\s+/).every(show); });
  if (show('theme')) for (const [k, v] of Object.entries(c.theme || {})) if (v) document.documentElement.style.setProperty(`--${k}`, v);

  // khối Ngày & Địa điểm: nhãn mặc định, khung chữ (ảnh "venue" hoặc khung vẽ sẵn), nền ngang (mặc định ảnh bìa)
  c.event ??= {}; c.event.dateLabel ||= 'Date'; c.event.venueLabel ||= 'Venue';
  if (c.images && !c.images.venueBg) c.images.venueBg = c.images.hero;
  renderTexts(c);
  setupLangSwitch(c);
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
    v.muted = v.defaultMuted = true; // iPhone chỉ cho tự phát khi video chắc chắn tắt tiếng
    const kick = () => { if (v.paused) v.play().catch(() => {}); };
    kick();
    // iPhone chặn tự phát (Chế độ nguồn điện thấp, mở lại từ nền…) → phát ở lần chạm đầu tiên / khi quay lại trang
    const GEST = ['pointerdown', 'touchend', 'click', 'scroll'];
    const onGesture = () => { kick(); if (!v.paused) GEST.forEach(e => removeEventListener(e, onGesture, true)); };
    GEST.forEach(e => addEventListener(e, onGesture, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
    v.addEventListener('stalled', () => setTimeout(kick, 1500));
  } else if (c.hero?.flowers !== false && window.Meadow) {
    // không có video → hoa dại đung đưa vẽ bằng canvas
    const cv = $('#heroMeadow'); cv.hidden = false; Meadow.start(cv);
  }
  $$('[data-href]').forEach(el => { el.href = safeUrl(get(c, el.dataset.href)); });
  $$('[data-href-mail]').forEach(el => { el.href = 'mailto:' + (get(c, el.dataset.hrefMail) || ''); });

  // màu trang phục
  $('#swatches').innerHTML = (c.notes?.colors || []).map(col => `<i style="background:${esc(col)}"></i>`).join('');

  // album
  const imgs = c.gallery?.images || [];
  $('#gallery').innerHTML = imgs.map((u, i) => `<img src="${esc(u)}" data-i="${i}" alt="${esc(ui('photo', i + 1))}" loading="lazy" class="reveal">`).join('');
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
      // hiệu ứng đóng chạy 1 lần rồi gỡ lớp, để lần mở/hover sau không bị giữ trạng thái cũ
      w.classList.toggle('closing', !open);
      if (!open) w.classList.remove('dl-in');
      btn.setAttribute('aria-expanded', open);
      if (useHint) hint.textContent = ui(open ? 'hintClose' : 'hintOpen');
    });
    w.addEventListener('animationend', e => { if (e.animationName === 'lxInEnv') w.classList.remove('closing'); });
    // nút tải mã QR: chỉ khi đã có ảnh QR thật (không phải ảnh mẫu)
    const dl = $('.lx-dl', w), qr = $('.lx-card img', w)?.getAttribute('src') || '';
    if (dl && qr && !/\/img\/ph-/.test(qr)) {
      const ext = (/\.(png|jpe?g|webp|gif|svg)(?:$|\?)/i.exec(qr)?.[1] || 'png').toLowerCase();
      const fname = 'QR-mung-cuoi.' + ext;
      dl.href = qr; dl.download = fname; dl.hidden = false;
      // đặt nút ngay dưới mép thiệp QR sau khi thiệp bật ra xong (và khi đổi kích thước màn hình)
      const card = $('.lx-card', w);
      const place = () => {
        if (!w.classList.contains('open')) return;
        dl.style.top = Math.round(card.getBoundingClientRect().bottom - w.getBoundingClientRect().top + 10) + 'px';
        w.classList.add('dl-in');
      };
      w.addEventListener('animationend', e => { if (e.animationName === 'lxOutEnv' || e.animationName === 'lxOut') place(); });
      addEventListener('resize', place);
      // tải dạng blob để luôn lưu thành tệp (kể cả ảnh từ KV); lỗi thì để trình duyệt mở ảnh như link thường
      dl.addEventListener('click', async e => {
        e.preventDefault();
        try {
          const blob = await fetch(qr).then(r => { if (!r.ok) throw 0; return r.blob(); });
          const u = URL.createObjectURL(blob), a = Object.assign(document.createElement('a'), { href: u, download: fname });
          document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
        } catch { window.open(qr, '_blank', 'noopener'); }
      });
    }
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
  // #heroGuest không thu nhỏ: giữ cỡ chữ cố định dù có/không có tên khách — tên dài thì xuống dòng (xem CSS)
  const els = $$('.hero-names, .hero-meta, .signature, .names, .opener-names, .parents p[data-text$="Parents"], .wishes [data-text^="wishes."], .footer-info .meta, .footer-info [data-text="footer.text"]');
  const fit = () => { els.forEach(fitOne); sameSize($$('.parents p[data-text$="Parents"]')); };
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
    vc.innerHTML = Array.from({ length: n }, (_, i) => `<option value="${i + 1}">${esc(i + 1 === n && n > 1 ? ui('vegAll', n) : ui('vegN', i + 1))}</option>`).join('');
    vc.value = keep && +keep <= n ? keep : String(n);
    vc.hidden = !(going && veg && n > 1);
  };
  f.addEventListener('change', syncDiet); f.addEventListener('reset', () => setTimeout(syncDiet)); syncDiet();
  window.syncDiet = syncDiet; // đổi ngôn ngữ → viết lại các lựa chọn số suất chay
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(f));
    data.veg = data.attending !== 'no' && data.diet === 'veg' ? (parseInt(f.guests.value, 10) > 1 ? +data.vegCount : 1) : 0;
    delete data.diet; delete data.vegCount; data.pub = f.pub.checked ? 1 : 0;
    if (data.attending === 'no') data.guests = 0;
    data.variant = VARIANT; // tiệc nào (bản gốc / nhà trai…) — để đếm khách riêng cho từng tiệc
    const btn = $('button', f); btn.disabled = true; msg.textContent = ui('sending');
    try {
      const r = await fetch('/api/rsvp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await r.json();
      if (!r.ok) throw new Error(LANG === 'vi' ? j.error : ui(r.status === 400 ? 'errName' : r.status === 403 ? 'errClosed' : 'err'));
      f.reset(); msg.textContent = txt(c, 'rsvp.thanks');
      if (data.pub && String(data.message || '').trim()) window.loadWishes?.(); // lời chúc vừa gửi hiện ngay ở cuối thiệp
    } catch (err) { msg.textContent = err.message || ui('err'); }
    btn.disabled = false;
  });
}

// lời chúc của khách: hiện tối đa vài bong bóng mỗi lượt, lần lượt đổi sang nhóm khác
function setupWishes(c) {
  const box = $('.wishes'), cloud = $('#wishCloud');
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
      : [Object.assign(bubble(ui('wishEmpty'), '', 0), { className: 'wish empty' })]));
    requestAnimationFrame(() => requestAnimationFrame(() => $$('.wish', cloud).forEach(w => w.classList.add('on'))));
    clearInterval(timer);
    if (pages > 1) timer = setInterval(() => { // 9 giây đổi sang nhóm lời chúc kế tiếp
      cloud.classList.add('fade');
      setTimeout(() => { cloud.classList.remove('fade'); page++; render(); }, 700);
    }, 9000);
  };
  window.renderWishes = render;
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
  window.observeReveal = els => els.forEach(el => io.observe(el));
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

// nền thẻ "Thông tin lễ cưới": tấm bảng vẽ bằng SVG giống khung cũ — cạnh trên/dưới vồng lên, 4 góc khoét lõm,
// 2 cạnh bên phình nhẹ, hoa văn hoa lá chìm + vân giấy. Vẽ lại theo đúng kích thước thẻ nên không bị méo.
function setupInviteBg() {
  const card = $('.invite'), svg = $('#ivBg');
  if (!card || !svg) return;
  const NS = 'http://www.w3.org/2000/svg';
  // 1 ô hoa văn: bông hoa nhiều cánh, nụ, cành lá — tô sáng hơn nền một chút như vải gấm
  const motif = `
    <g fill="#fff" fill-opacity=".07" stroke="#eef0e8" stroke-opacity=".22" stroke-width=".8">
      <g transform="translate(70 70)">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<ellipse rx="9" ry="22" cy="-20" transform="rotate(${i * 45})"/>`).join('')}<circle r="6" fill="none"/></g>
      <path d="M70 92 C78 130 110 150 150 160" fill="none" stroke-width="1.6" stroke-opacity=".2"/>
      <path d="M96 128 C112 110 138 112 150 122 C134 136 112 138 96 128Z"/>
      <path d="M118 148 C120 170 104 188 88 194 C84 176 96 156 118 148Z"/>
      <path d="M60 96 C44 118 20 122 6 116 C16 100 38 92 60 96Z"/>
      <g transform="translate(165 40) rotate(25)"><ellipse rx="7" ry="14"/><ellipse rx="7" ry="14" transform="rotate(-35)"/><ellipse rx="7" ry="14" transform="rotate(35)"/></g>
      <path d="M165 52 C168 70 160 88 150 100" fill="none" stroke-width="1.4" stroke-opacity=".18"/>
      <g transform="translate(20 175)">${[0, 1, 2, 3, 4].map(i => `<ellipse rx="5" ry="11" cy="-10" transform="rotate(${i * 72})"/>`).join('')}</g>
      <path d="M190 190 C200 172 222 168 236 176 C226 192 206 198 190 190Z"/>
    </g>`;
  svg.innerHTML = `<defs>
      <pattern id="ivDamask" width="240" height="240" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)">${motif}
        <g transform="translate(120 120) scale(.8)">${motif}</g></pattern>
      <filter id="ivPaper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/>
        <feColorMatrix values="0 0 0 0 .35  0 0 0 0 .37  0 0 0 0 .3  0 0 0 .09 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
      <radialGradient id="ivShade" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#5d6450" stop-opacity=".12"/></radialGradient>
      <clipPath id="ivClip"><path/></clipPath>
    </defs>
    <path class="iv-shape" fill="#c6cabd"/>
    <g clip-path="url(#ivClip)"><rect width="100%" height="100%" fill="url(#ivDamask)"/><rect width="100%" height="100%" fill="url(#ivShade)"/>
      <rect width="100%" height="100%" fill="#000" filter="url(#ivPaper)"/></g>
    <path class="iv-edge" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1"/>`;
  const draw = () => {
    const w = card.offsetWidth, h = card.offsetHeight;
    if (!w || !h) return;
    const m = Math.min(w, h);
    const r = Math.max(22, Math.min(m * .085, 64));   // bán kính góc khoét lõm
    const a = Math.max(14, Math.min(h * .03, 34));    // độ vồng cạnh trên/dưới
    const b = Math.max(6, Math.min(w * .022, 22));    // độ phình 2 cạnh bên
    const d = `M${b + r} ${a} Q${w / 2} ${-a} ${w - b - r} ${a} A${r} ${r} 0 0 0 ${w - b} ${a + r}
      Q${w + b} ${h / 2} ${w - b} ${h - a - r} A${r} ${r} 0 0 0 ${w - b - r} ${h - a}
      Q${w / 2} ${h + a} ${b + r} ${h - a} A${r} ${r} 0 0 0 ${b} ${h - a - r}
      Q${-b} ${h / 2} ${b} ${a + r} A${r} ${r} 0 0 0 ${b + r} ${a}Z`;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.querySelectorAll('.iv-shape, #ivClip path').forEach(p => p.setAttribute('d', d));
    // viền sáng mảnh chạy bên trong mép
    const k = 7, di = `M${b + r} ${a + k} Q${w / 2} ${-a + 2 * k} ${w - b - r} ${a + k} A${r - k} ${r - k} 0 0 0 ${w - b - k} ${a + r}
      Q${w + b - 2 * k} ${h / 2} ${w - b - k} ${h - a - r} A${r - k} ${r - k} 0 0 0 ${w - b - r} ${h - a - k}
      Q${w / 2} ${h + a - 2 * k} ${b + r} ${h - a - k} A${r - k} ${r - k} 0 0 0 ${b + k} ${h - a - r}
      Q${-b + 2 * k} ${h / 2} ${b + k} ${a + r} A${r - k} ${r - k} 0 0 0 ${b + r} ${a + k}Z`;
    svg.querySelector('.iv-edge').setAttribute('d', di);
    card.style.setProperty('--iv-a', a + 'px'); card.style.setProperty('--iv-r', r + 'px');
  };
  new ResizeObserver(draw).observe(card); draw();
}
setupInviteBg();

// khung "Xác nhận tham dự": vòm trên cong mềm (thay đỉnh nhọn), góc dưới bo tròn, vân giấy + viền mảnh bên trong
function setupRsvpBg() {
  const card = $('.rsvp-card'), svg = $('#rsBg');
  if (!card || !svg) return;
  svg.innerHTML = `<defs>
      <filter id="rsPaper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7"/>
        <feColorMatrix values="0 0 0 0 .36  0 0 0 0 .34  0 0 0 0 .26  0 0 0 .08 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
      <linearGradient id="rsShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#8a7f62" stop-opacity=".08"/></linearGradient>
      <clipPath id="rsClip"><path/></clipPath>
    </defs>
    <path class="rs-shape" fill="#ebe7dc" fill-opacity=".96"/>
    <g clip-path="url(#rsClip)"><rect width="100%" height="100%" fill="url(#rsShade)"/><rect width="100%" height="100%" fill="#000" filter="url(#rsPaper)"/></g>
    <path class="rs-edge" fill="none" stroke="#6b7a3e" stroke-opacity=".35" stroke-width="1"/>
    <path class="rs-edge2" fill="none" stroke="#6b7a3e" stroke-opacity=".18" stroke-width=".8"/>
    <g class="rs-sprig" fill="#6b7a3e" fill-opacity=".55" stroke="none">
      <path d="M0 0 C-14 -2 -30 4 -44 2 M0 0 C14 -2 30 4 44 2" fill="none" stroke="#6b7a3e" stroke-opacity=".5" stroke-width="1"/>
      <path d="M-14 -1 C-18 -9 -26 -10 -30 -8 C-26 -3 -20 -1 -14 -1Z"/><path d="M-26 2 C-30 9 -37 10 -41 8 C-38 3 -32 1 -26 2Z"/>
      <path d="M14 -1 C18 -9 26 -10 30 -8 C26 -3 20 -1 14 -1Z"/><path d="M26 2 C30 9 37 10 41 8 C38 3 32 1 26 2Z"/>
      <circle r="3.2"/><circle r="6" fill="none" stroke="#6b7a3e" stroke-opacity=".45" stroke-width=".8"/>
    </g>`;
  // dáng khung trong hộp (x, y, w, h): vòm cao t, góc dưới bo r
  const shape = (x, y, w, h, t, r) => `M${x} ${y + t} C${x} ${y + t * .3} ${x + w * .2} ${y} ${x + w / 2} ${y}
    C${x + w * .8} ${y} ${x + w} ${y + t * .3} ${x + w} ${y + t} L${x + w} ${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h}
    L${x + r} ${y + h} Q${x} ${y + h} ${x} ${y + h - r}Z`;
  const draw = () => {
    const w = card.offsetWidth, h = card.offsetHeight;
    if (!w || !h) return;
    const t = Math.max(34, Math.min(w * .14, 72)), r = Math.max(12, Math.min(w * .04, 22));
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const d = shape(0, 0, w, h, t, r);
    svg.querySelectorAll('.rs-shape, #rsClip path').forEach(p => p.setAttribute('d', d));
    const k = 9, k2 = 14;
    svg.querySelector('.rs-edge').setAttribute('d', shape(k, k, w - 2 * k, h - 2 * k, t - k * .6, Math.max(4, r - k * .6)));
    svg.querySelector('.rs-edge2').setAttribute('d', shape(k2, k2, w - 2 * k2, h - 2 * k2, t - k2 * .6, Math.max(3, r - k2 * .6)));
    svg.querySelector('.rs-sprig').setAttribute('transform', `translate(${w / 2} ${k2 + 16})`);
    card.style.setProperty('--rs-t', t + 'px');
  };
  new ResizeObserver(draw).observe(card); draw();
}
setupRsvpBg();

init().catch(err => { console.error(err); document.body.classList.add('ready'); });
