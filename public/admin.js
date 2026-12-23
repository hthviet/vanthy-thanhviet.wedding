// Trang quản trị thiệp cưới
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const set = (o, p, v) => { const ks = p.split('.'); let t = o; ks.slice(0, -1).forEach(k => { if (t[k] == null) t[k] = /^\d+$/.test(k) ? [] : {}; t = t[k]; }); t[ks.at(-1)] = v; };
const ICONS = window.WEDDING_ICONS || {};
const ICON_NAMES = { church: 'Nhà thờ / Lễ', rings: 'Nhẫn cưới', glass: 'Ly rượu', camera: 'Máy ảnh', cake: 'Bánh cưới', dinner: 'Tiệc / Ăn tối', music: 'Âm nhạc', car: 'Xe / Đón khách', heart: 'Trái tim', flower: 'Hoa' };

// phiên bản thiệp: '' = bản gốc (/), 'v' = tiệc nhà trai (/v). Khách mời được gán 1 phiên bản; phản hồi RSVP ghi lại phiên bản khách đã xem.
const VARIANT_NAME = { '': 'Bản gốc', v: 'Nhà trai (/v)' };
const variantName = k => VARIANT_NAME[k || ''] ?? k;
const variantOptions = (sel = '') => Object.entries(VARIANT_NAME).map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
const vp = p => `variants.v.${p}`;

let state = null;
let dirty = false;
let current = 'images';

// ---------- đa ngôn ngữ ----------
// Bản tiếng Việt lưu ở khoá gốc (vd. story.text), bản tiếng Anh ở khoá + "_en" (story.text_en).
// Ô nào để trống bản tiếng Anh thì bản tiếng Anh của thiệp để trống ô đó (không hiện tiếng Việt).
let editLang = (() => { try { return localStorage.getItem('adminLang') === 'en' ? 'en' : 'vi'; } catch { return 'vi'; } })();
const NO_TRANSLATE = new Set(['couple.brideInitial', 'couple.groomInitial', 'event.contactEmail', 'event.contactPhone']);
const canTranslate = (path, type = 'text') => ['text', 'textarea', 'textarea-sm'].includes(type) && !NO_TRANSLATE.has(path);

// ---------- API ----------
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { showLogin(); throw new Error('Phiên đăng nhập đã hết hạn'); }
  if (!r.ok) throw new Error(j.error || 'Lỗi ' + r.status);
  return j;
}
function toast(msg, err) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(t._h); t._h = setTimeout(() => (t.className = 'toast'), 2600);
}
function markDirty(v = true) {
  dirty = v;
  const s = $('#status'); s.textContent = v ? '● Có thay đổi chưa lưu' : '✓ Đã lưu'; s.classList.toggle('dirty', v);
}
addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

// ---------- ảnh: nén trước khi tải lên ----------
function fileToDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
async function compressImage(file, max = 2400, quality = 0.86) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return fileToDataURL(file);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const keepPng = file.type === 'image/png' && file.size < 1.5e6; // giữ PNG nhỏ (VD: mã QR)
    if (keepPng) return c.toDataURL('image/png');
    // PNG/WebP lớn có thể có nền trong suốt (VD: khung tranh) → WebP để giữ trong suốt
    if (file.type === 'image/png' || file.type === 'image/webp') {
      const w = c.toDataURL('image/webp', quality);
      if (w.startsWith('data:image/webp')) return w;
    }
    return c.toDataURL('image/jpeg', quality);
  } finally { URL.revokeObjectURL(url); }
}
// gửi tệp dạng nhị phân (Content-Type = loại tệp) — nhẹ hơn base64, chạy được cả trên Cloudflare Workers
const UPLOAD_MAX = 24 * 1024 * 1024;
async function uploadFile(file) {
  let blob = file;
  if (file.type.startsWith('image/') && file.type !== 'image/gif') blob = await (await fetch(await compressImage(file))).blob();
  if (blob.size > UPLOAD_MAX) throw new Error('Tệp quá lớn (tối đa 24MB) — hãy nén hoặc cắt ngắn lại');
  const { url } = await api('/api/admin/upload', { method: 'POST', body: blob, headers: { 'Content-Type': blob.type || file.type } });
  return url;
}
function pickFiles({ accept = 'image/*', multiple = false } = {}) {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple;
    i.onchange = () => res([...i.files]); i.click();
  });
}

// ---------- các trang ----------
const IMAGE_SLOTS = [
  ['hero', 'Ảnh bìa (đầu trang)', 'Ảnh ngang, nên ≥ 1920px. Dùng khi không có video nền.'],
  ['heroBadge', 'Huy hiệu trên đỉnh header', 'Ảnh PNG nền trong suốt, tỉ lệ ~3:4. Chữ cái đầu tên được đặt chồng lên.', true],
  ['interlude1', 'Ảnh chuyển cảnh 1', 'Sau phần lời chào — hiệu ứng parallax.'],
  ['story', 'Nền "Chuyện tình yêu"', 'Ảnh tối màu sẽ giúp chữ dễ đọc hơn.'],
  ['binder', 'Ảnh cuốn sổ "Chuyện tình yêu"', 'PNG sổ còng mở đôi (~1600×930). Chỉ hiện trang bên phải có vòng còng. Để trống thì dùng cuốn sổ vẽ sẵn.', true],
  ['storyPhoto', 'Ảnh trong cuốn sổ "Chuyện tình yêu"', 'Ảnh dọc, tỉ lệ ~9:16. Chưa chọn thì dùng ảnh dọc của phần ghép ảnh.'],
  ['interlude2', 'Nền phần ghép ảnh khung tranh', 'Sau phần hai gia đình. Ảnh tối màu (tường treo tranh, nền gỗ…) giúp khung vàng nổi bật.'],
  ['collageMain', 'Ghép ảnh — khung giữa (ngang)', 'Ảnh ngang tỉ lệ ~3:2. Dòng chữ viết tay nằm đè lên ảnh này.'],
  ['collageOval', 'Ghép ảnh — khung oval (trên)', 'Ảnh gần vuông, chủ thể ở giữa.'],
  ['collagePortrait', 'Ghép ảnh — khung dọc (dưới)', 'Ảnh dọc tỉ lệ ~2:3.'],
  ['frameMain', 'Khung tranh giữa', 'PNG/WebP nền trong suốt, ô giữa trong suốt. Khung mặc định: khung mạ vàng, phạm vi công cộng (Wikimedia Commons).', true],
  ['frameOval', 'Khung tranh oval', 'PNG/WebP nền trong suốt. Mặc định: khung oval The Met (CC0).', true],
  ['framePortrait', 'Khung tranh dọc', 'PNG/WebP nền trong suốt. Mặc định: khung Louis XV Regency, The Met (CC0).', true],
  ['venueBg', 'Nền phần "Ngày & Địa điểm"', 'Ảnh ngang rộng (dải ảnh ~3.7:1), phần giữa ảnh nằm sau khung chữ. Để trống thì dùng ảnh bìa.'],
  ['venue', 'Khung chữ "Ngày & Địa điểm"', 'PNG nền trong suốt, tỉ lệ ~3:4 (VD: tấm bảng viền lượn). Để trống thì dùng khung vẽ sẵn.', true],
  ['giftBg', 'Nền phần mừng cưới', 'Phía sau phong bì mừng cưới. Để trống thì dùng nền kem mặc định.'],
  ['footer', 'Nền chân trang', 'Phần cuối thiệp.'],
  ['qrBride', 'Mã QR mừng cưới — Nhà gái', 'Ảnh vuông.', true],
  ['qrGroom', 'Mã QR mừng cưới — Nhà trai', 'Ảnh vuông.', true],
  ['envBack', 'Phong bì mừng cưới — thân sau (nắp mở)', 'PNG nền trong suốt: phong bì mở nắp, nhìn thấy lòng trong. Cần cả 2 ảnh phong bì; thiếu thì dùng bao lì xì đỏ.', true],
  ['envFront', 'Phong bì mừng cưới — túi trước', 'PNG nền trong suốt: mặt túi phía trước (khoét chữ V phía trên). Cùng bề ngang với thân phong bì.', true],
];

const PAGES = [
  { id: 'images', title: 'Hình ảnh', render: renderImages },
  { id: 'gallery', title: 'Album ảnh', render: renderGallery },
  { id: 'couple', title: 'Cô dâu & Chú rể', groups: [
    { title: 'Tên', fields: [['couple.bride', 'Tên cô dâu'], ['couple.groom', 'Tên chú rể'], ['couple.brideInitial', 'Chữ cái đầu cô dâu'], ['couple.groomInitial', 'Chữ cái đầu chú rể']] },
    { title: 'Tên đầy đủ (phần Thông tin lễ cưới)', fields: [['couple.brideFull', 'Họ tên đầy đủ cô dâu'], ['couple.brideRole', 'Thứ bậc cô dâu (vd. Út nữ, Trưởng nữ)'], ['couple.groomFull', 'Họ tên đầy đủ chú rể'], ['couple.groomRole', 'Thứ bậc chú rể (vd. Trưởng nam)']] },
    { title: 'Gia đình', hint: 'Ghi “Ông … và Bà …” — trên thiệp tự tách thành 2 dòng trong bảng.', fields: [['couple.brideParentsLabel', 'Tiêu đề cột bên cô dâu (vd. Nhà gái)'], ['couple.brideParents', 'Bố mẹ cô dâu'], ['couple.groomParentsLabel', 'Tiêu đề cột bên chú rể (vd. Nhà trai)'], ['couple.groomParents', 'Bố mẹ chú rể']] },
  ] },
  { id: 'event', title: 'Ngày & Địa điểm', groups: [
    { title: 'Thông tin lễ cưới', hint: 'Xuống dòng trong ô = xuống dòng trên thiệp. Thứ, ngày, tháng, năm và giờ tự lấy từ “Ngày giờ” bên dưới.', fields: [['invite.title', 'Tiêu đề (vd. Thông tin lễ cưới)'], ['invite.announce', 'Lời báo tin (trên tên cô dâu chú rể)', 'textarea-sm'], ['invite.invite', 'Lời mời (trên tên nhà hàng)', 'textarea-sm'], ['invite.closing', 'Lời kết', 'textarea-sm'], ['invite.sign', 'Dòng cuối (vd. Kính mời!)']] },
    { title: 'Thời gian', fields: [['event.datetime', 'Ngày giờ (đồng hồ đếm ngược + thứ/ngày/tháng/giờ trên thiệp)', 'datetime'], ['event.dateText', 'Ngày hiển thị (đầu trang, chân trang)'], ['event.lunarText', 'Ngày âm lịch']] },
    { title: 'Địa điểm', fields: [['event.venueMain', 'Tên nhà hàng (chữ lớn, vd. White Palace)'], ['event.venueHall', 'Sảnh (vd. Sảnh Nora 2)'], ['event.venueAddress', 'Địa chỉ'], ['event.mapUrl', 'Link Google Maps', 'url'], ['event.venueName', 'Tên địa điểm ngắn (đầu trang, chân trang)']] },
    { title: 'Liên hệ', fields: [['event.contactEmail', 'Email'], ['event.contactPhone', 'Số điện thoại']] },
  ] },
  { id: 'variant', title: 'Bản nhà trai (/v)', after: decorateVariant, groups: [
    { title: 'Bản nhà trai — mở ở đường dẫn /v', hint: 'Dùng chung toàn bộ nội dung với bản gốc (ảnh, lời chào, album, nhạc…), chỉ khác các ô ở trang này. Ô để trống = dùng giá trị của bản gốc (hiện mờ trong ô). Muốn bỏ hẳn một dòng ở bản nhà trai (vd. không có Sảnh vì tổ chức tại tư gia) thì gõ dấu - vào ô đó. Khách được gán phiên bản “Nhà trai” ở trang Link khách mời sẽ tự mở bản này qua link riêng /?t=MÃ.',
      fields: [[vp('groomFirst'), 'Nhà trai đứng trước: tên chú rể trước, cột Nhà trai bên trái, chữ lồng đảo lại', 'checkbox']] },
    { title: 'Thời gian', fields: [[vp('event.datetime'), 'Ngày giờ (đồng hồ đếm ngược + thứ/ngày/tháng/giờ trên thiệp)', 'datetime'], [vp('event.dateText'), 'Ngày hiển thị (đầu trang, chân trang)'], [vp('event.lunarText'), 'Ngày âm lịch']] },
    { title: 'Địa điểm', fields: [[vp('event.venueMain'), 'Tên nhà hàng (chữ lớn)'], [vp('event.venueHall'), 'Sảnh'], [vp('event.venueAddress'), 'Địa chỉ'], [vp('event.mapUrl'), 'Link Google Maps', 'url'], [vp('event.venueName'), 'Tên địa điểm ngắn (đầu trang, chân trang)']] },
    { title: 'Hiển thị trên bản nhà trai', hint: 'Bật/tắt riêng cho bản nhà trai — bản gốc không bị ảnh hưởng.', fields: [[vp('sections.schedule'), 'Lịch trình trong ngày', 'checkbox'], [vp('sections.gift'), 'Mừng cưới (mã QR)', 'checkbox']] },
    { title: 'Mừng cưới — mã QR riêng', hint: 'Để trống = dùng mã QR và dòng tài khoản của bản gốc (đang hiện mờ).', fields: [[vp('notes.groomBank'), 'Dòng chữ dưới mã QR (tên ngân hàng, số tài khoản…)']] },
  ] },
  { id: 'texts', title: 'Lời chào & Chuyện tình', groups: [
    { title: 'Màn hình mở thiệp', hint: 'Khách bấm nút để mở thiệp — đây cũng là lúc nhạc nền bắt đầu phát (trình duyệt chỉ cho phát nhạc sau một cú chạm).',
      fields: [['opener.enabled', 'Hiện màn hình mở thiệp', 'checkbox'], ['opener.eyebrow', 'Dòng chữ nhỏ trên tên'], ['opener.button', 'Chữ trên nút']] },
    { title: 'Đầu trang', fields: [['hero.tagline', 'Dòng chữ nhỏ trên tên'], ['hero.greeting', 'Lời mời ở cuối ảnh bìa, trước tên khách (mặc định: Trân trọng kính mời)']],
      hint: 'Tạo link riêng cho từng khách ở trang “Link khách mời” (dạng …/?t=Ab3xZ) — thiệp sẽ hiện câu này + tên khách. Thêm &lang=en vào cuối link để mở bản tiếng Anh.' },
    { title: 'Lời chào', fields: [['welcome.title', 'Tiêu đề', 'textarea-sm'], ['welcome.text', 'Nội dung', 'textarea'], ['welcome.signoff', 'Dòng ký tên']] },
    { title: 'Chuyện tình yêu', fields: [['story.label', 'Nhãn nhỏ'], ['story.title', 'Tiêu đề', 'textarea-sm'], ['story.text', 'Nội dung', 'textarea'], ['story.collageText', 'Chữ viết tay trên ảnh khung tranh']] },
    { title: 'Chân trang', fields: [['footer.text', 'Lời cảm ơn', 'textarea']] },
  ] },
  { id: 'details', title: 'Lễ, Tiệc & Đường đi', groups: [
    { title: 'Lễ & Tiệc', fields: [['details.title', 'Tiêu đề khối ngày/địa điểm'], ['details.ceremonyTitle', 'Tên phần lễ'], ['details.ceremonyTime', 'Giờ lễ'], ['details.ceremonyNote', 'Ghi chú lễ', 'textarea'], ['details.receptionTitle', 'Tên phần tiệc'], ['details.receptionTime', 'Giờ tiệc'], ['details.receptionNote', 'Ghi chú tiệc', 'textarea']] },
    { title: 'Đường đi', fields: [['travel.title', 'Tiêu đề'], ['travel.parkingTitle', 'Tiêu đề gửi xe'], ['travel.parking', 'Gửi xe', 'textarea'], ['travel.transportTitle', 'Tiêu đề di chuyển'], ['travel.transport', 'Di chuyển', 'textarea']] },
    { title: 'Nơi lưu trú', fields: [['travel.stayTitle', 'Tiêu đề'], ['travel.stayText', 'Mô tả', 'textarea']],
      list: { path: 'travel.stays', label: 'khách sạn', blank: { name: '', place: '', url: '' }, cols: '1fr 1fr 1fr auto',
        item: [['name', 'Tên'], ['place', 'Khu vực'], ['url', 'Website', 'url']] } },
  ] },
  { id: 'schedule', title: 'Lịch trình', groups: [
    { title: 'Lịch trình trong ngày', fields: [['schedule.title', 'Tiêu đề']],
      list: { path: 'schedule.items', label: 'mục', blank: { time: '', label: '', icon: 'heart' }, cols: '44px 120px 1fr 200px auto',
        item: [['_icon'], ['time', 'Giờ'], ['label', 'Hoạt động'], ['icon', 'Biểu tượng', 'icon']] } },
  ] },
  { id: 'rsvpcfg', title: 'Xác nhận & Ghi chú', groups: [
    { title: 'Lời chúc ở cuối thiệp', fields: [['wishes.label', 'Nhãn nhỏ'], ['wishes.title', 'Tiêu đề']] },
    { title: 'Phần xác nhận tham dự', fields: [['rsvp.label', 'Nhãn nhỏ'], ['rsvp.title', 'Tiêu đề'], ['rsvp.text', 'Mô tả', 'textarea'], ['rsvp.thanks', 'Lời cảm ơn sau khi gửi']] },
    { title: 'Ghi chú', fields: [['notes.childrenTitle', 'Tiêu đề trẻ em'], ['notes.children', 'Trẻ em', 'textarea'], ['notes.attireTitle', 'Tiêu đề trang phục'], ['notes.attire', 'Trang phục', 'textarea']],
      list: { path: 'notes.colors', label: 'màu', scalar: true, blank: '#888888', cols: '1fr auto', item: [['', 'Màu gợi ý', 'color']] } },
    { title: 'Mừng cưới', fields: [['notes.giftTitle', 'Tiêu đề'], ['notes.gift', 'Nội dung', 'textarea'], ['notes.brideBank', 'Tài khoản nhà gái'], ['notes.groomBank', 'Tài khoản nhà trai']] },
  ] },
  { id: 'lang', title: 'Ngôn ngữ', groups: [
    { title: 'Thiệp song ngữ: Tiếng Việt / English',
      hint: 'Bấm "English" ở thanh trên cùng để nhập bản tiếng Anh cho từng ô chữ (mỗi ô có kèm bản tiếng Việt để đối chiếu). Ô nào để trống bản tiếng Anh thì ở bản tiếng Anh của thiệp ô đó cũng để trống (không hiện tiếng Việt). Nút VI / EN chỉ hiện trên thiệp khi đã có ít nhất một bản dịch. Muốn khách nước ngoài mở thẳng bản tiếng Anh: gửi link có thêm ?lang=en ở cuối.',
      fields: [['lang.switcher', 'Hiện nút chuyển ngôn ngữ VI / EN ở góc trên thiệp', 'checkbox'], ['lang.auto', 'Khách dùng điện thoại/máy tính cài ngôn ngữ khác tiếng Việt → tự mở bản tiếng Anh', 'checkbox']] },
  ] },
  { id: 'music', title: 'Nhạc nền', render: renderMusic },
  { id: 'theme', title: 'Màu chủ đạo', groups: [
    { title: 'Bảng màu thiệp', hint: 'Đổi màu để phù hợp với chủ đề đám cưới.', fields: [['theme.cream', 'Nền kem', 'color'], ['theme.sage', 'Xanh rêu (chữ chính)', 'color'], ['theme.olive', 'Ô-liu đậm', 'color'], ['theme.brown', 'Nâu đậm', 'color']] },
  ] },
  { id: 'invites', title: 'Link khách mời', render: renderInvites, noSave: true },
  { id: 'guests', title: 'Khách xác nhận', render: renderGuests, noSave: true },
  { id: 'account', title: 'Tài khoản', render: renderAccount, noSave: true },
];

// ---------- trang Bản nhà trai: ô trống hiện mờ giá trị bản gốc + nút xem thử ----------
function decorateVariant() {
  $$('#page [data-path^="variants.v.event."], #page [data-path^="variants.v.notes."]').forEach(el => {
    const base = String(get(state, el.dataset.path.slice('variants.v.'.length)) ?? '').replace(/\s+/g, ' ').trim();
    if (el.type === 'datetime-local') el.insertAdjacentHTML('afterend', `<small class="muted">Bản gốc: ${esc(base.replace('T', ' ') || '—')} — xoá trắng ô để dùng lại ngày giờ bản gốc</small>`);
    else el.placeholder = base ? `Bản gốc: ${base}  (gõ - để bỏ trống)` : '';
  });
  $('#page').insertAdjacentHTML('afterbegin', `<p class="row" style="margin-bottom:14px"><a class="btn" href="/v" target="_blank" rel="noopener">Xem bản nhà trai ↗</a> <button class="btn" id="cpV">⧉ Sao chép link ${esc(location.origin)}/v</button> <span class="muted">Nhớ bấm <b>Lưu thay đổi</b> trước khi xem thử.</span></p>`);
  $('#cpV').onclick = async () => { await copyText(location.origin + '/v'); toast('Đã sao chép link bản nhà trai'); };
  // ô mã QR riêng (đặt trong thẻ "Mừng cưới — mã QR riêng"): trống = hiện mờ mã QR bản gốc
  const card = $('#page [data-path^="variants.v.notes.groomBank"]')?.closest('.card'); if (!card) return;
  const qrPath = vp('images.qrGroom'), base = state.images?.qrGroom || '';
  card.insertAdjacentHTML('beforeend', `<div class="img-slot" style="max-width:360px;margin-top:14px"><div class="preview contain" id="vQrPrev"></div>
    <div class="body"><b>Mã QR bản nhà trai</b><small>Ảnh vuông. Để trống = dùng mã QR của bản gốc (đang hiện mờ).</small>
      <input class="inp" type="text" data-path="${qrPath}" value="${esc(get(state, qrPath) || '')}" placeholder="${esc(base ? 'Bản gốc: ' + base : 'Chưa có mã QR')}">
      <div class="row"><button class="btn sm primary" data-vqr="up">⤒ Tải ảnh QR</button><button class="btn sm danger" data-vqr="rm">Dùng QR bản gốc</button></div></div></div>`);
  const slot = card.querySelector('.img-slot'), inp = slot.querySelector('input');
  const prev = () => { const u = inp.value.trim(); Object.assign($('#vQrPrev').style, { backgroundImage: `url('${u || base}')`, opacity: u ? 1 : 0.35 }); };
  prev(); inp.addEventListener('input', prev);
  slot.onclick = async e => {
    const b = e.target.closest('[data-vqr]'); if (!b) return;
    e.stopPropagation();
    if (b.dataset.vqr === 'rm') { set(state, qrPath, ''); inp.value = ''; markDirty(); return prev(); }
    const [f] = await pickFiles(); if (!f) return;
    b.disabled = true; b.textContent = 'Đang tải…';
    try { const url = await uploadFile(f); set(state, qrPath, url); inp.value = url; markDirty(); toast('Đã tải mã QR — bấm Lưu để áp dụng'); } catch (err) { toast(err.message, true); }
    b.disabled = false; b.textContent = '⤒ Tải ảnh QR'; prev();
  };
}

// ---------- render chung ----------
function fieldHTML(path, label, type = 'text') {
  const tr = editLang !== 'vi' && canTranslate(path, type);
  const shared = editLang !== 'vi' && !tr;
  const src = tr ? String(get(state, path) ?? '') : '';
  if (tr) path = `${path}_${editLang}`;
  const v = get(state, path) ?? '';
  const a = `data-path="${esc(path)}"${tr ? ` placeholder="${esc(src.replace(/\s+/g, ' ').slice(0, 120))}"` : ''}`;
  let input;
  if (type === 'textarea') input = `<textarea ${a}>${esc(v)}</textarea>`;
  else if (type === 'textarea-sm') input = `<textarea ${a} style="min-height:64px">${esc(v)}</textarea>`;
  else if (type === 'datetime') input = `<input type="datetime-local" ${a} value="${esc(v)}">`;
  else if (type === 'color') input = `<div class="check"><input type="color" ${a} value="${esc(v)}"><input type="text" class="inp" data-mirror="${esc(path)}" value="${esc(v)}" style="width:110px"></div>`;
  else if (type === 'checkbox') input = `<label class="check"><input type="checkbox" ${a} ${v ? 'checked' : ''}> Bật</label>`;
  else input = `<input type="${type === 'url' ? 'url' : 'text'}" ${a} value="${esc(v)}">`;
  const tag = tr ? ' <span class="lang-tag">EN</span>' : shared ? ' <span class="lang-tag muted">dùng chung</span>' : '';
  const ref = tr ? `<div class="src-text"><b>VI</b>${src.trim() ? esc(src) : '<i>(chưa có bản tiếng Việt)</i>'}</div>` : '';
  return `<div class="field${tr ? ' tr' : ''}${shared ? ' shared' : ''}"><label>${esc(label)}${tag}</label>${input}${ref}</div>`;
}

// đếm số ô đã dịch (trên các trang có ô chữ)
function translationCount() {
  let total = 0, done = 0;
  const one = (p, type) => { if (!canTranslate(p, type) || !String(get(state, p) ?? '').trim()) return; total++; if (String(get(state, `${p}_en`) ?? '').trim()) done++; };
  PAGES.forEach(pg => (pg.groups || []).forEach(g => {
    g.fields.forEach(([p, , type]) => one(p, type));
    if (g.list && !g.list.scalar) (get(state, g.list.path) || []).forEach((_, i) => g.list.item.forEach(([k, , type]) => { if (k && k !== '_icon' && type !== 'icon') one(`${g.list.path}.${i}.${k}`, type); }));
  }));
  return [done, total];
}
function syncLangEdit() {
  $$('#langEdit button').forEach(b => b.classList.toggle('on', b.dataset.lang === editLang));
  const [d, t] = translationCount(); $('#trCount').textContent = t ? `${d}/${t}` : '';
}

function listHTML(L) {
  const arr = get(state, L.path) || [];
  const rows = arr.map((row, i) => {
    const cells = L.item.map(([k, label, type]) => {
      if (k === '_icon') return `<svg class="icon-prev" viewBox="0 0 48 48">${ICONS[row.icon] || ''}</svg>`;
      const p = L.scalar ? `${L.path}.${i}` : `${L.path}.${i}.${k}`;
      if (type === 'icon') {
        return `<div class="field"><label>${label}</label><select data-path="${p}">${Object.entries(ICON_NAMES).map(([n, t]) => `<option value="${n}" ${row.icon === n ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`;
      }
      return fieldHTML(p, label, type);
    }).join('');
    return `<div class="list-row" style="grid-template-columns:${L.cols}">${cells}
      <div class="ctl"><button class="btn sm" data-move="${L.path}|${i}|-1" title="Lên">↑</button><button class="btn sm" data-move="${L.path}|${i}|1" title="Xuống">↓</button><button class="btn sm danger" data-del="${L.path}|${i}" title="Xoá">✕</button></div></div>`;
  }).join('');
  return `<div class="list" data-list="${L.path}">${rows}</div><button class="btn sm" data-add="${L.path}">+ Thêm ${L.label}</button>`;
}

function renderGroups(page) {
  const lists = {};
  const html = page.groups.map(g => {
    if (g.list) lists[g.list.path] = g.list;
    return `<div class="card"><h3>${esc(g.title)}</h3>${g.hint ? `<p class="hint">${esc(g.hint)}</p>` : '<div style="height:12px"></div>'}
      <div class="grid">${g.fields.map(f => fieldHTML(...f)).join('')}</div>${g.list ? listHTML(g.list) : ''}</div>`;
  }).join('');
  $('#page').innerHTML = html;
  $('#page').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.add) { const L = lists[b.dataset.add]; (get(state, L.path) || set(state, L.path, []) || get(state, L.path)).push(structuredClone(L.blank)); }
    else if (b.dataset.del) { const [p, i] = b.dataset.del.split('|'); get(state, p).splice(+i, 1); }
    else if (b.dataset.move) { const [p, i, d] = b.dataset.move.split('|'); const a = get(state, p), j = +i + +d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; }
    else return;
    markDirty(); renderGroups(page);
  };
}

// lắng nghe mọi ô nhập
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.mirror) { set(state, el.dataset.mirror, el.value); const c = $(`[data-path="${CSS.escape(el.dataset.mirror)}"]`); if (c && /^#[0-9a-f]{6}$/i.test(el.value)) c.value = el.value; markDirty(); return; }
  if (!el.dataset.path) return;
  set(state, el.dataset.path, el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value);
  const m = $(`[data-mirror="${CSS.escape(el.dataset.path)}"]`); if (m) m.value = el.value;
  if (el.tagName === 'SELECT' && el.dataset.path.endsWith('.icon')) { const svg = el.closest('.list-row')?.querySelector('.icon-prev'); if (svg) svg.innerHTML = ICONS[el.value] || ''; }
  if (el.closest('.field.tr') || editLang === 'vi') syncLangEdit();
  markDirty();
});
document.addEventListener('change', e => { if (e.target.type === 'checkbox' && e.target.dataset.path) { set(state, e.target.dataset.path, e.target.checked); markDirty(); } });

// ---------- trang Hình ảnh ----------
// Cảnh dựng sẵn cho header (video Pexels, giấy phép dùng miễn phí). pos = khung hình (object-position)
const HERO_SCENES = [
  { id: 'A', name: 'Hoàng hôn đồng hoa', desc: 'Cánh đồng hoa, hàng cây, trời chiều', video: '/uploads/hero-meadow-8739426.mp4', pos: 'center 22%' },
  { id: 'B', name: 'Đồng hoa vàng', desc: 'Hoa vàng xen hoa xanh, trời xanh', video: '/uploads/hero-scene-b-8817179.mp4', pos: 'center 12%' },
  { id: 'C', name: 'Đồng cỏ núi tuyết', desc: 'Đồng hoa, núi tuyết và hồ phía sau', video: '/uploads/hero-scene-c-16739526.mp4', pos: 'center 40%' },
  { id: 'D', name: 'Hoa hồng đung đưa', desc: 'Hoa cánh bướm sát ống kính, núi xa', video: '/uploads/hero-scene-d-14215801.mp4', pos: 'center 50%' },
];
// ---------- khung tranh: dò "ô đặt ảnh" bên trong ảnh khung ----------
// Khung trong suốt ở giữa → ảnh nằm dưới khung. Khung có sẵn tranh/nền giấy ở giữa → tìm vùng ít màu (không phải viền vàng) và đặt ảnh đè lên.
const FRAME_PHOTO = { frameMain: 'collageMain', frameOval: 'collageOval', framePortrait: 'collagePortrait' };
const winStyle = b => `left:${b.l}%;top:${b.t}%;width:${b.w}%;height:${b.h}%;border-radius:${b.round ? '50%' : '2px'};z-index:${b.top ? 2 : 0}`;
function frameBoxHTML(k) {
  const b = state.frames?.[k];
  const sl = (f, label) => `<label class="fb-row"><span>${label}</span><input type="range" min="${f === 'w' || f === 'h' ? 5 : -10}" max="${f === 'w' || f === 'h' ? 110 : 90}" step="0.1" data-path="frames.${k}.${f}" value="${b[f]}"><output>${b[f]}%</output></label>`;
  return `<div class="frame-box">
    ${b ? `<div class="fr-prev"><img src="${esc(state.images[k] || '')}" alt=""><div class="fr-win" style="${winStyle(b)};background-image:url('${esc(state.images[FRAME_PHOTO[k]] || '')}')"></div></div>
      ${sl('l', 'Trái')}${sl('t', 'Trên')}${sl('w', 'Rộng')}${sl('h', 'Cao')}
      <label class="check"><input type="checkbox" data-path="frames.${k}.round" ${b.round ? 'checked' : ''}> Ô ảnh hình tròn / oval</label>
      <label class="check"><input type="checkbox" data-path="frames.${k}.top" ${b.top ? 'checked' : ''}> Ảnh nằm đè lên khung (khung có nền ở giữa)</label>` : ''}
    <div class="row"><button class="btn sm" data-detect="${k}">${b ? 'Dò lại ô đặt ảnh' : 'Dò ô đặt ảnh trong khung'}</button>${b ? `<button class="btn sm" data-undetect="${k}">Dùng vị trí mặc định</button>` : ''}</div>
  </div>`;
}
async function autoFrame(k) {
  const b = await detectWindow(state.images[k]).catch(() => null);
  state.frames ??= {};
  if (b) state.frames[k] = b; else delete state.frames[k];
  markDirty(); return b;
}

function renderImages() {
  state.hero ??= {};
  const vid = state.hero.video || '';
  const cur = HERO_SCENES.find(s => s.video === vid);
  $('#page').innerHTML = `<div class="card"><h3>Cảnh nền đầu trang</h3>
    <p class="hint">Chọn một cảnh cho header rồi bấm <b>Lưu thay đổi</b>. Rê chuột lên ô để xem chuyển động.</p>
    <div class="scenes">
      ${HERO_SCENES.map(s => `<button type="button" class="scene ${s.video === vid ? 'on' : ''}" data-scene="${s.id}">
        <video src="${esc(s.video)}#t=1" muted loop playsinline preload="metadata"></video>
        <span class="scene-tag">${s.id}</span>
        <span class="scene-txt"><b>${esc(s.name)}</b><small>${esc(s.desc)}</small></span></button>`).join('')}
      <button type="button" class="scene ${!vid ? 'on' : ''}" data-scene="none">
        <span class="scene-img" style="background-image:url('${esc(state.images.hero || '')}')"></span>
        <span class="scene-tag">✿</span>
        <span class="scene-txt"><b>Ảnh bìa + hoa vẽ</b><small>Không dùng video</small></span></button>
    </div></div>
    <div class="card"><h3>Video riêng ${vid && !cur ? '<span class="pill">đang dùng</span>' : ''}</h3>
    <p class="hint">Video MP4 ngắn (5–20 giây, tối đa 24MB) chạy lặp, không tiếng, phía sau tên cô dâu chú rể. Để trống thì header dùng ảnh bìa.</p>
    <div class="img-slot" style="max-width:520px"><div class="preview" style="background-image:url('${esc(state.images.hero || '')}')">
      ${vid ? `<video src="${esc(vid)}" muted loop autoplay playsinline style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video>` : ''}</div>
      <div class="body"><input class="inp" type="text" data-path="hero.video" value="${esc(vid)}" placeholder="Chưa có video — đang dùng ảnh bìa">
      <div class="row"><button class="btn sm primary" data-vid="up">⤒ Tải video</button>${vid ? '<button class="btn sm danger" data-vid="rm">Gỡ video</button>' : ''}</div></div></div>
    <div style="margin-top:16px">
      <label class="check"><input type="checkbox" data-path="hero.vintage" ${state.hero.vintage ? 'checked' : ''}> <b>Bộ lọc tranh cổ điển</b></label>
      <p class="hint" style="margin:4px 0 0 24px">Làm video/ảnh bìa ngả màu ấm, dịu như tranh sơn dầu.</p>
    </div>
    <div style="margin-top:12px">
      <label class="check"><input type="checkbox" data-path="hero.pageBg" ${state.hero.pageBg ? 'checked' : ''}> <b>Dùng ảnh bìa làm nền cho toàn bộ trang</b></label>
      <p class="hint" style="margin:4px 0 0 24px">Ảnh bìa (ô "Ảnh bìa (đầu trang)") đứng yên phía sau khi cuộn; các khối màu trơn hơi trong suốt để thấy ảnh. Khối có ảnh nền riêng vẫn giữ ảnh của nó.</p>
    </div>
    <div style="margin-top:12px">
      <label class="check"><input type="checkbox" data-path="hero.flowers" ${state.hero.flowers !== false ? 'checked' : ''}> <b>Hoa dại đung đưa trên ảnh bìa</b></label>
      <p class="hint" style="margin:4px 0 0 24px">Hiệu ứng cánh đồng hoa chuyển động (chỉ hiện khi không có video). Tắt đi nếu ảnh bìa là ảnh cưới của bạn.</p>
    </div></div>
    <div class="card"><h3>Hình ảnh trên thiệp</h3><p class="hint">Bấm "Tải ảnh" để thay. Ảnh lớn sẽ được tự động nén còn tối đa 2400px. Nhớ bấm <b>Lưu thay đổi</b> sau khi thay ảnh.</p>
    <div class="grid">${IMAGE_SLOTS.map(([k, t, h, contain]) => `
      <div class="img-slot" data-slot="${k}">
        <div class="preview ${contain ? 'contain' : ''}" style="background-image:url('${esc(state.images[k] || '')}')"></div>
        <div class="body"><b>${t}</b><small>${h}</small>
          <input class="inp" type="text" data-path="images.${k}" value="${esc(state.images[k] || '')}" placeholder="Đường dẫn ảnh">
          <div class="row"><button class="btn sm primary" data-up="${k}">⤒ Tải ảnh</button><button class="btn sm" data-view="${k}">Xem</button></div>
          ${k in FRAME_PHOTO ? frameBoxHTML(k) : ''}
        </div>
      </div>`).join('')}</div></div>`;
  $('#page').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.view) return open(state.images[b.dataset.view], '_blank');
    if (b.dataset.scene) {
      const s = HERO_SCENES.find(x => x.id === b.dataset.scene);
      state.hero.video = s ? s.video : ''; state.hero.videoPos = s ? s.pos : '';
      markDirty(); toast(s ? `Đã chọn cảnh ${s.id} — bấm Lưu để áp dụng` : 'Đã chọn ảnh bìa — bấm Lưu để áp dụng');
      return renderImages();
    }
    if (b.dataset.vid === 'rm') { state.hero.video = ''; markDirty(); return renderImages(); }
    if (b.dataset.vid === 'up') {
      const [f] = await pickFiles({ accept: 'video/mp4,video/webm' }); if (!f) return;
      if (f.size > UPLOAD_MAX) return toast('Video quá lớn (tối đa 24MB) — hãy nén hoặc cắt ngắn lại', true);
      b.disabled = true; b.textContent = 'Đang tải video…';
      try { state.hero.video = await uploadFile(f); state.hero.videoPos = ''; markDirty(); toast('Đã tải video — bấm Lưu để áp dụng'); } catch (err) { toast(err.message, true); }
      return renderImages();
    }
    if (b.dataset.detect) {
      const r = await autoFrame(b.dataset.detect);
      toast(r ? 'Đã dò ô đặt ảnh — chỉnh thêm nếu cần, rồi bấm Lưu' : 'Không tìm thấy ô ở giữa khung — đang dùng vị trí mặc định', !r);
      return renderImages();
    }
    if (b.dataset.undetect) { delete state.frames[b.dataset.undetect]; markDirty(); return renderImages(); }
    if (!b.dataset.up) return;
    const k = b.dataset.up; const [file] = await pickFiles(); if (!file) return;
    const slot = $(`[data-slot="${k}"] .preview`); slot.insertAdjacentHTML('beforeend', '<div class="busy">Đang tải…</div>');
    try {
      const url = await uploadFile(file);
      state.images[k] = url; markDirty();
      slot.style.backgroundImage = `url('${url}')`; $(`[data-path="images.${k}"]`).value = url;
      toast('Đã tải ảnh lên — bấm Lưu để áp dụng');
      if (k in FRAME_PHOTO) { const r = await autoFrame(k); if (!r) toast('Đã tải khung, nhưng không dò được ô đặt ảnh — dùng vị trí mặc định', true); return renderImages(); }
    } catch (err) { toast(err.message, true); }
    slot.querySelector('.busy')?.remove();
  };
  // rê chuột → phát thử cảnh
  $$('.scene video').forEach(v => {
    const p = v.closest('.scene');
    p.onmouseenter = () => v.play().catch(() => {});
    p.onmouseleave = () => v.pause();
  });
  const syncFrame = e => {
    const [g, k] = (e.target.dataset.path || '').split('.'); if (g !== 'frames') return;
    const box = e.target.closest('.frame-box'), b = state.frames[k];
    box.querySelector('.fr-win').style.cssText += ';' + winStyle(b);
    if (e.target.type === 'range') e.target.nextElementSibling.textContent = b[e.target.dataset.path.split('.')[2]] + '%';
  };
  $('#page').onchange = syncFrame;
  $('#page').oninput = e => { syncFrame(e); const [g, k] = (e.target.dataset.path || '').split('.'); if (g === 'images' && k) $(`[data-slot="${k}"] .preview`).style.backgroundImage = `url('${e.target.value}')`; };
}

// ---------- trang Album ----------
function renderGallery() {
  state.gallery ??= { title: 'Album ảnh', images: [] };
  const imgs = state.gallery.images;
  $('#page').innerHTML = `<div class="card"><h3>Album ảnh</h3><p class="hint">Chọn nhiều ảnh cùng lúc hoặc kéo thả vào ô. Dùng ← → để sắp xếp.</p>
    ${fieldHTML('gallery.title', 'Tiêu đề album')}
    <div class="gal">${imgs.map((u, i) => `<div class="it" style="background-image:url('${esc(u)}')"><span class="num">${i + 1}</span>
      <div class="tools"><span><button data-mv="${i}|-1" title="Trước">←</button> <button data-mv="${i}|1" title="Sau">→</button></span><button data-rm="${i}" title="Xoá">✕</button></div></div>`).join('')}
      <div class="drop" id="drop">＋<br>Thêm ảnh<br><small>(bấm hoặc kéo thả)</small></div></div></div>`;
  const addFiles = async files => {
    files = files.filter(f => f.type.startsWith('image/')); if (!files.length) return;
    const d = $('#drop');
    for (let n = 0; n < files.length; n++) {
      d.innerHTML = `Đang tải ${n + 1}/${files.length}…`;
      try { imgs.push(await uploadFile(files[n])); markDirty(); } catch (err) { toast(err.message, true); }
    }
    toast(`Đã thêm ${files.length} ảnh — bấm Lưu để áp dụng`); renderGallery();
  };
  const d = $('#drop');
  d.onclick = async () => addFiles(await pickFiles({ multiple: true }));
  d.ondragover = e => { e.preventDefault(); d.classList.add('over'); };
  d.ondragleave = () => d.classList.remove('over');
  d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); addFiles([...e.dataTransfer.files]); };
  $('.gal').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.rm) imgs.splice(+b.dataset.rm, 1);
    if (b.dataset.mv) { const [i, dd] = b.dataset.mv.split('|').map(Number); const j = i + dd; if (j < 0 || j >= imgs.length) return; [imgs[i], imgs[j]] = [imgs[j], imgs[i]]; }
    markDirty(); renderGallery();
  };
}

// ---------- trang Nhạc ----------
function renderMusic() {
  state.music ??= { url: '', autoplay: true };
  $('#page').innerHTML = `<div class="card"><h3>Nhạc nền</h3><p class="hint">Tải lên tệp MP3 (nên dưới 8MB). Trình duyệt sẽ phát nhạc sau khi khách chạm/cuộn trang lần đầu.</p>
    ${fieldHTML('music.url', 'Đường dẫn nhạc')}
    ${fieldHTML('music.autoplay', 'Tự phát nhạc khi vào trang', 'checkbox')}
    <audio controls src="${esc(state.music.url)}" style="width:100%;margin:6px 0 14px" ${state.music.url ? '' : 'hidden'}></audio>
    <div class="check"><button class="btn primary" id="upMusic">⤒ Tải nhạc lên</button><button class="btn danger" id="rmMusic">Gỡ nhạc</button></div></div>`;
  $('#upMusic').onclick = async () => {
    const [f] = await pickFiles({ accept: 'audio/mpeg,audio/mp4,audio/ogg,.mp3,.m4a,.ogg' }); if (!f) return;
    const b = $('#upMusic'); b.disabled = true; b.textContent = 'Đang tải…';
    try { state.music.url = await uploadFile(f); markDirty(); toast('Đã tải nhạc — bấm Lưu để áp dụng'); } catch (err) { toast(err.message, true); }
    renderMusic();
  };
  $('#rmMusic').onclick = () => { state.music.url = ''; markDirty(); renderMusic(); };
}

// ---------- trang Khách ----------
let rsvpVar = 'all'; // lọc phản hồi theo phiên bản (tiệc)
async function renderGuests() {
  $('#page').innerHTML = '<p>Đang tải…</p>';
  const all = await api('/api/admin/rsvp');
  const list = rsvpVar === 'all' ? all : all.filter(r => (r.variant || '') === rsvpVar);
  const yes = list.filter(r => r.attending === 'yes');
  // mỗi tiệc đặt bàn riêng → đếm khách & suất chay theo từng phiên bản
  const perVar = Object.keys(VARIANT_NAME).map(k => { const ys = all.filter(r => r.attending === 'yes' && (r.variant || '') === k); return `<div class="stat"><b>${ys.reduce((s, r) => s + (r.guests || 1), 0)}</b><span>Khách · ${esc(variantName(k))}${ys.some(r => r.veg) ? ` · ${ys.reduce((s, r) => s + (r.veg || 0), 0)} chay` : ''}</span></div>`; }).join('');
  const side = { bride: 'Nhà gái', groom: 'Nhà trai', '': '—' };
  const vegText = r => !r.veg ? '—' : r.veg >= r.guests ? (r.guests > 1 ? `Cả ${r.guests} người` : 'Có') : `${r.veg} suất`;
  $('#page').innerHTML = `
    <div class="stats">
      <div class="stat"><b>${list.length}</b><span>Phản hồi</span></div>
      <div class="stat"><b>${yes.length}</b><span>Sẽ tham dự</span></div>
      <div class="stat"><b>${yes.reduce((s, r) => s + (r.guests || 1), 0)}</b><span>Tổng số khách</span></div>
      <div class="stat"><b>${yes.reduce((s, r) => s + (r.veg || 0), 0)}</b><span>Suất ăn chay</span></div>
      <div class="stat"><b>${list.length - yes.length}</b><span>Không tham dự</span></div>
    </div>
    <div class="stats">${perVar}</div>
    <p style="margin-bottom:12px"><select id="rsvpVar" class="inp" style="width:auto"><option value="all">Mọi tiệc</option>${variantOptions('all')}</select> <button class="btn" id="csv">⤓ Xuất Excel (CSV)</button> <button class="btn" id="reload">↻ Tải lại</button></p>
    <div style="overflow:auto"><table><thead><tr><th>Thời gian</th><th>Họ tên</th><th>SĐT</th><th>Tham dự</th><th>Số người</th><th>Ăn chay</th><th>Khách của</th><th>Tiệc</th><th>Lời chúc</th><th></th></tr></thead><tbody>
    ${list.slice().reverse().map(r => `<tr><td>${new Date(r.createdAt).toLocaleString('vi-VN')}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.phone)}</td>
      <td><span class="tag ${r.attending}">${r.attending === 'yes' ? 'Có' : 'Không'}</span></td><td>${r.guests}</td><td>${vegText(r)}</td><td>${side[r.side || '']}</td><td>${esc(variantName(r.variant))}</td>
      <td style="max-width:320px;white-space:pre-line">${esc(r.message)}${r.message ? `<br><button class="btn sm wish-tg ${r.pub ? 'on' : ''}" data-pub="${r.id}" data-v="${r.pub ? 0 : 1}" title="Bấm để ${r.pub ? 'ẩn' : 'hiện'}">${r.pub ? '👁 Đang hiện trên thiệp' : '🚫 Đang ẩn'}</button>` : ''}</td><td><button class="btn sm danger" data-id="${r.id}">Xoá</button></td></tr>`).join('') || '<tr><td colspan="10" style="text-align:center;color:#999;padding:30px">Chưa có phản hồi nào</td></tr>'}
    </tbody></table></div>`;
  $('#reload').onclick = renderGuests;
  $('#rsvpVar').value = rsvpVar;
  $('#rsvpVar').onchange = e => { rsvpVar = e.target.value; renderGuests(); };
  $$('[data-pub]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { await api('/api/admin/rsvp/' + b.dataset.pub, { method: 'PUT', body: JSON.stringify({ pub: +b.dataset.v }) }); toast(+b.dataset.v ? 'Lời chúc đã hiện trên thiệp' : 'Đã ẩn lời chúc'); renderGuests(); }
    catch (err) { toast(err.message, true); b.disabled = false; }
  });
  $('#csv').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Thời gian', 'Họ tên', 'SĐT', 'Tham dự', 'Số người', 'Suất chay', 'Khách của', 'Tiệc', 'Lời chúc', 'Hiện trên thiệp'],
      ...list.map(r => [new Date(r.createdAt).toLocaleString('vi-VN'), r.name, r.phone, r.attending === 'yes' ? 'Có' : 'Không', r.guests, r.veg || 0, side[r.side || ''], variantName(r.variant), r.message, r.pub ? 'Có' : 'Không'])];
    const blob = new Blob(['﻿' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'danh-sach-khach.csv'; a.click();
  };
  $('tbody').onclick = async e => {
    const id = e.target.dataset.id; if (!id || !confirm('Xoá phản hồi này?')) return;
    await api('/api/admin/rsvp/' + id, { method: 'DELETE' }); renderGuests();
  };
  addShowBox('guests');
}

// ---------- trang Link khách mời: mỗi khách 1 mã 5 ký tự → link /?t=MÃ ----------
const inv = { list: [], q: '', side: 'all', variant: 'all', page: 1, size: 20 };
const SIDE_NAME = { bride: 'Nhà gái', groom: 'Nhà trai', '': '—' };
const inviteUrl = code => `${location.origin}/?t=${code}`;
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = Object.assign(document.createElement('textarea'), { value: t }); document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
}
async function renderInvites() {
  $('#page').innerHTML = '<p>Đang tải…</p>';
  inv.list = await api('/api/admin/guests');
  $('#page').innerHTML = `
    <section class="card">
      <h3>Thêm khách mời</h3>
      <p class="hint">Mỗi dòng 1 khách (vd. <i>Anh Nam và Chị Lan</i>). Mỗi khách được tạo 1 mã ngẫu nhiên 5 ký tự (chữ hoa, chữ thường, số) và 1 link riêng — mở link, thiệp hiện “Trân trọng kính mời” + tên khách.</p>
      <div class="field"><textarea id="ivNames" rows="4" placeholder="Anh Nguyễn Văn Nam và Gia đình&#10;Chị Trần Thị Lan&#10;…"></textarea></div>
      <div class="iv-add"><select id="ivSide"><option value="">Khách của: —</option><option value="bride">Nhà gái</option><option value="groom">Nhà trai</option></select>
        <label class="muted">Mở phiên bản <select id="ivVariant">${variantOptions()}</select></label>
        <button class="btn primary" id="ivAdd">＋ Tạo link</button></div>
    </section>
    <div class="iv-tools">
      <input type="search" id="ivQ" placeholder="Tìm theo tên hoặc mã…" value="${esc(inv.q)}">
      <select id="ivFSide"><option value="all">Tất cả</option><option value="bride">Nhà gái</option><option value="groom">Nhà trai</option><option value="">Chưa chọn</option></select>
      <select id="ivFVar"><option value="all">Mọi phiên bản</option>${variantOptions('all')}</select>
      <select id="ivSize">${[10, 20, 50, 100].map(n => `<option value="${n}" ${n === inv.size ? 'selected' : ''}>${n} / trang</option>`).join('')}</select>
      <span class="iv-count" id="ivCount"></span>
      <button class="btn" id="ivCsv">⤓ Xuất CSV</button>
    </div>
    <div style="overflow:auto"><table class="iv-table"><thead><tr><th>#</th><th>Tên khách mời</th><th>Khách của</th><th>Phiên bản</th><th>Mã</th><th>Link</th><th></th></tr></thead><tbody id="ivBody"></tbody></table></div>
    <div class="iv-pager" id="ivPager"></div>`;
  $('#ivFSide').value = inv.side;
  const filtered = () => {
    const q = inv.q.trim().toLowerCase();
    const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    const fq = fold(q);
    return inv.list.filter(g => (inv.side === 'all' || (g.side || '') === inv.side) && (inv.variant === 'all' || (g.variant || '') === inv.variant) && (!q || fold(g.name).includes(fq) || g.code.toLowerCase().includes(q)));
  };
  const draw = () => {
    const rows = filtered(), pages = Math.max(1, Math.ceil(rows.length / inv.size));
    inv.page = Math.min(Math.max(1, inv.page), pages);
    const start = (inv.page - 1) * inv.size;
    $('#ivCount').textContent = `${rows.length} / ${inv.list.length} khách`;
    $('#ivBody').innerHTML = rows.slice(start, start + inv.size).map((g, i) => `<tr data-code="${g.code}">
      <td class="muted">${start + i + 1}</td><td><b>${esc(g.name)}</b></td><td>${SIDE_NAME[g.side || '']}</td><td>${esc(variantName(g.variant))}</td>
      <td><code>${g.code}</code></td><td><a href="${esc(inviteUrl(g.code))}" target="_blank" rel="noopener" class="iv-url">${esc(inviteUrl(g.code))}</a></td>
      <td class="iv-act"><button class="btn sm" data-act="copy">⧉ Sao chép</button> <button class="btn sm" data-act="edit">Sửa</button> <button class="btn sm danger" data-act="del">Xoá</button></td></tr>`).join('')
      || `<tr><td colspan="7" style="text-align:center;color:#999;padding:30px">${inv.list.length ? 'Không có khách nào khớp bộ lọc' : 'Chưa có khách mời nào — thêm ở ô phía trên'}</td></tr>`;
    // phân trang: đầu, trước, các số quanh trang hiện tại, sau, cuối
    const nums = [...new Set([1, inv.page - 2, inv.page - 1, inv.page, inv.page + 1, inv.page + 2, pages])].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b);
    let html = `<button class="btn sm" data-pg="${inv.page - 1}" ${inv.page === 1 ? 'disabled' : ''}>‹</button>`, prev = 0;
    nums.forEach(n => { if (n - prev > 1) html += '<span class="iv-gap">…</span>'; html += `<button class="btn sm ${n === inv.page ? 'on' : ''}" data-pg="${n}">${n}</button>`; prev = n; });
    html += `<button class="btn sm" data-pg="${inv.page + 1}" ${inv.page === pages ? 'disabled' : ''}>›</button>`;
    $('#ivPager').innerHTML = pages > 1 ? html : '';
  };
  draw();
  $('#ivQ').oninput = e => { inv.q = e.target.value; inv.page = 1; draw(); };
  $('#ivFSide').onchange = e => { inv.side = e.target.value; inv.page = 1; draw(); };
  $('#ivFVar').value = inv.variant;
  $('#ivFVar').onchange = e => { inv.variant = e.target.value; inv.page = 1; draw(); };
  // gợi ý: khách nhà trai → mở bản nhà trai (vẫn đổi được trước khi bấm Tạo link)
  $('#ivSide').onchange = e => { $('#ivVariant').value = e.target.value === 'groom' ? 'v' : ''; };
  $('#ivSize').onchange = e => { inv.size = +e.target.value; inv.page = 1; draw(); };
  $('#ivPager').onclick = e => { const b = e.target.closest('[data-pg]'); if (b && !b.disabled) { inv.page = +b.dataset.pg; draw(); } };
  $('#ivAdd').onclick = async () => {
    const names = $('#ivNames').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (!names.length) return toast('Nhập ít nhất 1 tên khách', true);
    $('#ivAdd').disabled = true;
    try {
      const r = await api('/api/admin/guests', { method: 'POST', body: JSON.stringify({ names, side: $('#ivSide').value, variant: $('#ivVariant').value }) });
      inv.list.push(...r.added); $('#ivNames').value = '';
      inv.q = ''; inv.side = 'all'; inv.variant = 'all'; $('#ivQ').value = ''; $('#ivFSide').value = 'all'; $('#ivFVar').value = 'all';
      inv.page = Math.ceil(inv.list.length / inv.size); draw();
      toast(`Đã tạo ${r.added.length} link khách mời`);
    } catch (err) { toast(err.message, true); }
    $('#ivAdd').disabled = false;
  };
  $('#ivBody').onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const code = b.closest('tr').dataset.code, g = inv.list.find(x => x.code === code);
    if (b.dataset.act === 'copy') { await copyText(inviteUrl(code)); toast('Đã sao chép link của ' + g.name); return; }
    if (b.dataset.act === 'del') {
      if (!confirm(`Xoá khách “${g.name}”? Link ${inviteUrl(code)} sẽ không còn hiện tên.`)) return;
      try { await api('/api/admin/guests/' + code, { method: 'DELETE' }); inv.list = inv.list.filter(x => x.code !== code); draw(); toast('Đã xoá'); }
      catch (err) { toast(err.message, true); }
      return;
    }
    // sửa ngay trong dòng
    const tr = b.closest('tr');
    tr.children[1].innerHTML = `<input class="iv-edit" value="${esc(g.name)}">`;
    tr.children[2].innerHTML = `<select class="iv-edit-side"><option value="">—</option><option value="bride">Nhà gái</option><option value="groom">Nhà trai</option></select>`;
    tr.querySelector('.iv-edit-side').value = g.side || '';
    tr.children[3].innerHTML = `<select class="iv-edit-var">${variantOptions(g.variant || '')}</select>`;
    tr.lastElementChild.innerHTML = '<button class="btn sm primary" data-act2="save">Lưu</button> <button class="btn sm" data-act2="cancel">Huỷ</button>';
    const inp = tr.querySelector('.iv-edit'); inp.focus(); inp.select();
    const doSave = async () => {
      const name = inp.value.trim(), side = tr.querySelector('.iv-edit-side').value, variant = tr.querySelector('.iv-edit-var').value;
      if (!name) return toast('Tên không được để trống', true);
      try { await api('/api/admin/guests/' + code, { method: 'PUT', body: JSON.stringify({ name, side, variant }) }); Object.assign(g, { name, side, variant }); draw(); toast('Đã lưu'); }
      catch (err) { toast(err.message, true); }
    };
    inp.onkeydown = ev => { if (ev.key === 'Enter') doSave(); if (ev.key === 'Escape') draw(); };
    tr.lastElementChild.onclick = ev => { ev.stopPropagation(); const a = ev.target.dataset.act2; if (a === 'save') doSave(); if (a === 'cancel') draw(); };
  };
  $('#ivCsv').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Tên khách mời', 'Khách của', 'Phiên bản', 'Mã', 'Link'], ...filtered().map(g => [g.name, SIDE_NAME[g.side || ''], variantName(g.variant), g.code, inviteUrl(g.code)])];
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'link-khach-moi.csv'; a.click();
  };
}

// ---------- trang Tài khoản ----------
function renderAccount() {
  $('#page').innerHTML = `<div class="card" style="max-width:460px"><h3>Đổi mật khẩu quản trị</h3><div style="height:12px"></div>
    <div class="field"><label>Mật khẩu mới</label><input type="password" id="pw1" class="inp"></div>
    <div class="field"><label>Nhập lại</label><input type="password" id="pw2" class="inp"></div>
    <button class="btn primary" id="pwBtn">Đổi mật khẩu</button></div>
    <div class="card" style="max-width:460px"><h3>Khôi phục nội dung mẫu</h3><p class="hint">Đưa toàn bộ chữ và ảnh về mẫu ban đầu. Danh sách khách không bị ảnh hưởng.</p>
    <button class="btn danger" id="resetBtn">Khôi phục mẫu</button></div>`;
  $('#pwBtn').onclick = async () => {
    if ($('#pw1').value !== $('#pw2').value) return toast('Hai mật khẩu không khớp', true);
    try { await api('/api/admin/password', { method: 'POST', body: JSON.stringify({ password: $('#pw1').value }) }); toast('Đã đổi mật khẩu'); $('#pw1').value = $('#pw2').value = ''; }
    catch (err) { toast(err.message, true); }
  };
  $('#resetBtn').onclick = async () => {
    if (!confirm('Khôi phục toàn bộ nội dung về mẫu ban đầu?')) return;
    await api('/api/admin/content/reset', { method: 'POST' });
    state = await api('/api/content'); markDirty(false); toast('Đã khôi phục nội dung mẫu');
  };
}

// ---------- điều hướng ----------
// Bật/tắt các phần trên thiệp, theo từng mục quản trị: [khoá trong content.sections, mô tả]
const SECTIONS = {
  images: [['interlude', 'Ảnh chuyển cảnh (giữa đồng hồ đếm ngược và chuyện tình)'], ['collage', 'Ảnh ghép trong khung tranh']],
  gallery: [['gallery', 'Album ảnh']],
  couple: [['parents', 'Gia đình hai bên (Nhà gái & Nhà trai)']],
  event: [['countdown', 'Đồng hồ đếm ngược'], ['venue', 'Ngày & địa điểm (kèm bản đồ)']],
  texts: [['welcome', 'Lời chào'], ['story', 'Chuyện tình yêu'], ['footerInfo', 'Chân trang (lời cảm ơn, liên hệ, tên cô dâu chú rể)']],
  details: [['ceremony', 'Lễ & Tiệc'], ['travel', 'Đường đi & nơi lưu trú']],
  schedule: [['schedule', 'Lịch trình trong ngày']],
  rsvpcfg: [['rsvp', 'Phần xác nhận tham dự (form và mọi nút RSVP)'], ['rsvpWishBtn', 'Nút “Gửi lời chúc của bạn” ở cuối thiệp'], ['notes', 'Ghi chú (trẻ em, trang phục)'], ['gift', 'Mừng cưới (tài khoản, mã QR)']],
  music: [['music', 'Nhạc nền (nút nhạc và tự phát)']],
  theme: [['theme', 'Dùng bảng màu tuỳ chỉnh (tắt = màu mặc định của thiệp)']],
  guests: [['rsvp', 'Nhận xác nhận tham dự từ khách (tắt = ẩn form, khách không gửi được)'], ['wishes', 'Lời chúc của khách ở cuối thiệp (bong bóng thoại)']],
};
const ALL_SECTIONS = [...new Set(Object.values(SECTIONS).flat().map(([k]) => k))];

function showBoxHTML(id) {
  const items = SECTIONS[id];
  if (!items) return '';
  return `<div class="card show-box"><h3>Hiển thị trên thiệp</h3><p class="hint">Tắt để ẩn phần đó khỏi thiệp — nội dung vẫn được giữ lại, bật lại là hiện như cũ. Nhớ bấm <b>Lưu thay đổi</b>.</p>
    <div class="show-list">${items.map(([k, label]) => `<label class="switch"><input type="checkbox" data-path="sections.${k}" ${state.sections[k] !== false ? 'checked' : ''}><span class="knob"></span><span>${esc(label)}</span></label>`).join('')}</div></div>`;
}

async function go(id) {
  current = id;
  const page = PAGES.find(p => p.id === id);
  $('#pageTitle').textContent = page.title;
  $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.id === id));
  $('#saveBtn').hidden = !!page.noSave && !SECTIONS[id];
  $('#page').onclick = $('#page').oninput = null;
  location.hash = id;
  scrollTo(0, 0);
  await (page.render || renderGroups)(page);
  page.after?.();
  addShowBox(id);
  if (editLang !== 'vi' && page.groups) $('#page').insertAdjacentHTML('afterbegin', `<p class="lang-banner">Đang nhập <b>bản tiếng Anh</b>. Dưới mỗi ô là bản tiếng Việt để đối chiếu; ô để trống sẽ để trống trên bản tiếng Anh của thiệp. Ô ghi “dùng chung” (ngày giờ, màu, đường link…) giống nhau ở cả hai ngôn ngữ.</p>`);
  if (editLang !== 'vi' && !page.groups) $('#page').insertAdjacentHTML('afterbegin', `<p class="lang-banner">Trang này không có chữ cần dịch — ảnh, nhạc và danh sách khách dùng chung cho cả hai ngôn ngữ.</p>`);
}
function addShowBox(id) { if (current === id && !$('#page .show-box')) $('#page').insertAdjacentHTML('afterbegin', showBoxHTML(id)); }

async function save() {
  const b = $('#saveBtn'); b.disabled = true; b.textContent = 'Đang lưu…';
  try { const r = await api('/api/admin/content', { method: 'PUT', body: JSON.stringify(state) }); if (r.rev) state._rev = r.rev; markDirty(false); toast('Đã lưu! Thiệp đã được cập nhật.'); }
  catch (err) { toast(err.message, true); }
  b.disabled = false; b.textContent = 'Lưu thay đổi';
}

function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }

async function start() {
  $('#login').hidden = true; $('#app').hidden = false;
  state = await api('/api/content');
  state.images ??= {};
  state.opener = { enabled: true, eyebrow: 'Trân trọng kính mời', button: 'Mở thiệp', ...state.opener }; // mặc định: bật
  state.sections = { ...Object.fromEntries(ALL_SECTIONS.map(k => [k, true])), ...state.sections }; // mặc định: hiện tất cả
  { // bản nhà trai /v: mặc định nhà trai đứng trước; công tắc hiển thị chưa đặt = giống bản gốc
    const v = state.variants?.v || {};
    state.variants = { ...state.variants, v: { groomFirst: true, ...v, event: { ...v.event }, notes: { ...v.notes }, images: { ...v.images }, sections: { schedule: state.sections.schedule, gift: state.sections.gift, ...v.sections } } };
  }
  state.lang = { switcher: true, auto: true, ...state.lang }; // mặc định: hiện nút VI/EN, tự chọn theo ngôn ngữ máy
  syncLangEdit();
  $('#langEdit').onclick = async e => {
    const b = e.target.closest('button[data-lang]'); if (!b || b.dataset.lang === editLang) return;
    editLang = b.dataset.lang; try { localStorage.setItem('adminLang', editLang); } catch {}
    syncLangEdit(); const y = scrollY; await go(current); scrollTo(0, y);
  };
  $('#nav').innerHTML = PAGES.map(p => `<button data-id="${p.id}">${p.title}</button>`).join('');
  $('#nav').onclick = e => { if (e.target.dataset.id) go(e.target.dataset.id); };
  $('#saveBtn').onclick = save;
  $('#logout').onclick = async () => { if (dirty && !confirm('Có thay đổi chưa lưu. Vẫn đăng xuất?')) return; await api('/api/logout', { method: 'POST' }); dirty = false; location.reload(); };
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (!$('#saveBtn').hidden) save(); } });
  markDirty(false);
  const h = location.hash.slice(1);
  go(PAGES.some(p => p.id === h) ? h : 'images');
}

$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  try { await api('/api/login', { method: 'POST', body: JSON.stringify({ password: e.target.password.value }) }); start(); }
  catch (err) { $('#loginErr').textContent = err.message; }
};

api('/api/me').then(r => (r.authed ? start() : showLogin()));
