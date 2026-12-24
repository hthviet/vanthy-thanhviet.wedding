// Máy chủ thiệp cưới — không cần cài thêm thư viện (chỉ dùng Node.js thuần)
// Chạy: node server.js   →  http://localhost:3000   |  Quản trị: http://localhost:3000/admin
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const UPLOADS = path.join(ROOT, 'uploads');
const DATA = path.join(ROOT, 'data');
const CONTENT_FILE = path.join(DATA, 'content.json');
const DEFAULT_CONTENT_FILE = path.join(DATA, 'content.default.json');
const RSVP_FILE = path.join(DATA, 'rsvp.json');
const CONFIG_FILE = path.join(DATA, 'config.json');
const GUESTS_FILE = path.join(DATA, 'guests.json'); // khách mời + mã link /?t=
const PORT = process.env.PORT || 3000;
const MAX_BODY = 110 * 1024 * 1024; // đủ cho video ~80MB (mã hoá base64)

for (const d of [UPLOADS, DATA]) fs.mkdirSync(d, { recursive: true });

// ---------- tiện ích ----------
const readJSON = (f, fallback) => {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; }
};
const writeJSON = (f, obj) => {
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, f);
};
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 64).toString('hex');

// Cấu hình mật khẩu quản trị (tạo lần đầu với mật khẩu mặc định)
let config = readJSON(CONFIG_FILE, null);
if (!config) {
  const salt = crypto.randomBytes(16).toString('hex');
  const initial = process.env.ADMIN_PASSWORD || 'admin123';
  config = { salt, hash: hashPw(initial, salt) };
  writeJSON(CONFIG_FILE, config);
  console.log(`Đã tạo mật khẩu quản trị mặc định: "${initial}" — hãy đổi trong trang quản trị.`);
}
if (!fs.existsSync(CONTENT_FILE)) fs.copyFileSync(DEFAULT_CONTENT_FILE, CONTENT_FILE);
if (!fs.existsSync(RSVP_FILE)) writeJSON(RSVP_FILE, []);

// mã khách mời: 5 ký tự ngẫu nhiên trong 62 ký tự (A-Z a-z 0-9), không trùng
const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const CODE_RE = /^[A-Za-z0-9]{5}$/;
function newCode(taken) {
  for (;;) {
    let s = '';
    while (s.length < 5) { const b = crypto.randomBytes(1)[0]; if (b < 248) s += CODE_CHARS[b % 62]; }
    if (!taken.has(s)) { taken.add(s); return s; }
  }
}
const cleanName = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
const cleanSide = v => (['bride', 'groom'].includes(v) ? v : '');
// phiên bản thiệp (content.variants[khoá], vd. "v" = tiệc nhà trai ở /v). '' = bản gốc — giống worker/index.js
const VARIANT_RE = /^[a-z0-9-]{1,20}$/;
const cleanVariant = v => (VARIANT_RE.test(String(v ?? '')) ? String(v) : '');
// phiên bản có sẵn (chưa lưu gì trong quản trị vẫn mở được): /v = tiệc nhà trai, nhà trai đứng trước
const DEFAULT_VARIANTS = { v: { groomFirst: true } };
const variantOf = (c, key) => (key ? c?.variants?.[key] ?? DEFAULT_VARIANTS[key] ?? null : null);
// ghép phiên bản: event.* / notes.* / images.* ghi đè (ô trống = bản gốc, "-" = bỏ trống); sections.* bật/tắt riêng; groomFirst đảo bride* ↔ groom*
const overlay = (base, over) => {
  const o = { ...base };
  for (const [k, val] of Object.entries(over || {})) if (val != null && String(val).trim() !== '') o[k] = String(val).trim() === '-' ? '' : val;
  return o;
};
function applyVariant(c, key) {
  const v = variantOf(c, key);
  if (!v) return c;
  let couple = c.couple || {};
  if (v.groomFirst) couple = Object.fromEntries(Object.entries(couple).map(([k, val]) => [k.replace(/^(bride|groom)/, s => (s === 'bride' ? 'groom' : 'bride')), val]));
  return { ...c, couple, event: overlay(c.event, v.event), notes: overlay(c.notes, v.notes), images: overlay(c.images, v.images), sections: { ...c.sections, ...v.sections } };
}

const sessions = new Map(); // token -> hạn dùng
const SESSION_MS = 7 * 24 * 3600 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.woff2': 'font/woff2',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
};
const UPLOAD_TYPES = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
  'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/ogg': '.ogg',
  'video/mp4': '.mp4', 'video/webm': '.webm',
};

// thẻ xem trước khi gửi link qua Zalo/Messenger/Facebook (Open Graph) — chèn vào giữa <!--og--> … <!--/og--> của index.html
// ảnh xem trước theo phiên bản (ngày, địa điểm in sẵn trong ảnh) — trừ khi đã chọn ảnh riêng (images.og) trong quản trị
const OG_IMG = { '': '/img/og.jpg?v=1', v: '/img/og-v.jpg?v=1' };
function ogBlock(c, guest, origin, search, defImg = OG_IMG['']) {
  const e = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const cp = c.couple || {}, ev = c.event || {};
  const names = [cp.bride, cp.groom].filter(Boolean).join(' & ');
  const title = names ? names + ' · Thiệp cưới' : 'Thiệp cưới';
  // địa điểm: "Tên địa điểm ngắn"; trống (vd. bản nhà trai ghi "-") → tên nhà hàng + địa chỉ. Chữ VIẾT HOA cả cụm → Viết Hoa Đầu Chữ
  const soft = s => { s = String(s || '').trim(); return s && s === s.toLocaleUpperCase('vi') && /\p{Ll}/u.test(s.toLocaleLowerCase('vi')) ? s.toLocaleLowerCase('vi').replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('vi')) : s; };
  const place = ev.venueName || [soft(ev.venueMain), ev.venueAddress].filter(Boolean).join(', ');
  const info = [String(ev.dateText || '').replace(/\s*\.\s*/g, '.'), place].filter(Boolean).join(' · ');
  const desc = (guest ? `Trân trọng kính mời ${guest} đến dự lễ cưới của chúng mình` : 'Trân trọng kính mời bạn đến dự lễ cưới của chúng mình') + (info ? ' · ' + info : '');
  const own = c.images?.og;
  const img = /^https?:/.test(own || '') ? own : origin + (own || defImg);
  return [
    `<title>${e(title)}</title>`,
    `<meta name="description" content="${e(desc)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${e(title)}">`,
    `<meta property="og:locale" content="vi_VN">`,
    `<meta property="og:url" content="${e(origin + search)}">`,
    `<meta property="og:title" content="${e(title)}">`,
    `<meta property="og:description" content="${e(desc)}">`,
    `<meta property="og:image" content="${e(img)}">`,
    own ? '' : `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg">`,
    `<meta property="og:image:alt" content="${e(title)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].filter(Boolean).join('\n  ');
}
const injectOg = (html, block) => html.replace(/<!--og-->[\s\S]*?<!--\/og-->/, '<!--og-->\n  ' + block + '\n  <!--/og-->');

function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, { 'Content-Type': isObj ? MIME['.json'] : 'text/plain; charset=utf-8', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}

function readRaw(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Tệp quá lớn'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Tệp quá lớn'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(Object.assign(new Error('JSON không hợp lệ'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function getToken(req) {
  const m = /(?:^|;\s*)admin_token=([a-f0-9]+)/.exec(req.headers.cookie || '');
  return m && m[1];
}
function isAuthed(req) {
  const t = getToken(req);
  const exp = t && sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}

function serveStatic(res, baseDir, relPath) {
  const file = path.normalize(path.join(baseDir, relPath));
  if (!file.startsWith(baseDir + path.sep) && file !== baseDir) return send(res, 403, 'Forbidden');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Không tìm thấy');
    const ext = path.extname(file).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Cache-Control': baseDir === UPLOADS ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    // hỗ trợ Range để video/nhạc phát được trên Safari/iPhone và tua được
    const range = /^bytes=(\d*)-(\d*)$/.exec(res.req.headers.range || '');
    if (range && (range[1] || range[2])) {
      let start = range[1] ? +range[1] : st.size - +range[2];
      let end = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
      if (start < 0) start = 0;
      if (start > end || start >= st.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end();
      }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  });
}

// ---------- định tuyến ----------
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = decodeURIComponent(url.pathname);
  const m = req.method;

  // --- API công khai ---
  if (p === '/api/content' && m === 'GET') return send(res, 200, readJSON(CONTENT_FILE, {}));

  // lời chúc công khai: chỉ tên + lời chúc của khách đồng ý hiện (không lộ SĐT, số người…)
  if (p === '/api/wishes' && m === 'GET') {
    if (readJSON(CONTENT_FILE, {}).sections?.wishes === false) return send(res, 200, []);
    const list = readJSON(RSVP_FILE, []).filter(r => r.pub && r.message)
      .sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1)).slice(0, 80)
      .map(r => ({ name: r.name, message: r.message }));
    return send(res, 200, list);
  }

  if (p === '/api/rsvp' && m === 'POST') {
    if (readJSON(CONTENT_FILE, {}).sections?.rsvp === false) return send(res, 403, { error: 'Thiệp hiện không nhận xác nhận tham dự' });
    const b = await readBody(req);
    const name = String(b.name || '').trim().slice(0, 120);
    if (!name) return send(res, 400, { error: 'Vui lòng nhập họ tên' });
    const entry = {
      id: crypto.randomBytes(6).toString('hex'),
      name,
      phone: String(b.phone || '').trim().slice(0, 40),
      attending: b.attending === 'no' ? 'no' : 'yes',
      guests: Math.max(0, Math.min(20, parseInt(b.guests, 10) || 0)),
      side: ['bride', 'groom'].includes(b.side) ? b.side : '',
      veg: Math.max(0, Math.min(20, parseInt(b.veg, 10) || 0)), // số suất ăn chay
      pub: b.pub ? 1 : 0, // đồng ý hiện lời chúc ở cuối thiệp
      message: String(b.message || '').trim().slice(0, 1000),
      variant: cleanVariant(b.variant), // phiên bản thiệp khách đã xem ('' = bản gốc)
      createdAt: new Date().toISOString(),
    };
    const list = readJSON(RSVP_FILE, []);
    list.push(entry);
    writeJSON(RSVP_FILE, list);
    return send(res, 200, { ok: true });
  }

  // tên khách theo mã trong link (/?t=Ab3xZ) — chỉ trả về tên, không lộ danh sách
  if (p === '/api/guest' && m === 'GET') {
    const t = url.searchParams.get('t') || '';
    const g = CODE_RE.test(t) && readJSON(GUESTS_FILE, []).find(x => x.code === t);
    return g ? send(res, 200, { name: g.name, variant: g.variant || '' }) : send(res, 404, { error: 'Không tìm thấy' });
  }

  if (p === '/api/login' && m === 'POST') {
    const b = await readBody(req);
    const ok = crypto.timingSafeEqual(Buffer.from(hashPw(b.password || '', config.salt), 'hex'), Buffer.from(config.hash, 'hex'));
    if (!ok) return send(res, 401, { error: 'Sai mật khẩu' });
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, Date.now() + SESSION_MS);
    return send(res, 200, { ok: true }, {
      'Set-Cookie': `admin_token=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}`,
    });
  }
  if (p === '/api/logout' && m === 'POST') {
    sessions.delete(getToken(req));
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'admin_token=; Path=/; Max-Age=0' });
  }
  if (p === '/api/me' && m === 'GET') return send(res, 200, { authed: isAuthed(req) });

  // --- API quản trị ---
  if (p.startsWith('/api/admin/')) {
    if (!isAuthed(req)) return send(res, 401, { error: 'Chưa đăng nhập' });
    const sub = p.slice('/api/admin/'.length);

    if (sub === 'content' && m === 'PUT') {
      const b = await readBody(req);
      if (!b || typeof b !== 'object' || Array.isArray(b)) return send(res, 400, { error: 'Dữ liệu không hợp lệ' });
      const cur = readJSON(CONTENT_FILE, {});
      if (cur._rev && b._rev !== cur._rev) return send(res, 409, { error: 'Nội dung đã được lưu từ một tab hoặc máy khác. Hãy tải lại trang quản trị (F5) rồi sửa lại — để không ghi đè mất thay đổi mới hơn.' });
      b._rev = (cur._rev || 0) + 1;
      writeJSON(CONTENT_FILE, b);
      return send(res, 200, { ok: true, rev: b._rev });
    }
    if (sub === 'content/reset' && m === 'POST') {
      fs.copyFileSync(DEFAULT_CONTENT_FILE, CONTENT_FILE);
      return send(res, 200, { ok: true });
    }
    if (sub === 'upload' && m === 'POST') {
      const ctype = String(req.headers['content-type'] || '').split(';')[0].trim();
      if (UPLOAD_TYPES[ctype]) { // tệp nhị phân gửi thẳng (giống bản Cloudflare Workers)
        const buf = await readRaw(req);
        const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${UPLOAD_TYPES[ctype]}`;
        fs.writeFileSync(path.join(UPLOADS, name), buf);
        return send(res, 200, { url: `/uploads/${name}` });
      }
      const b = await readBody(req);
      const mm = /^data:([\w/+.-]+);base64,(.+)$/s.exec(b.data || '');
      if (!mm || !UPLOAD_TYPES[mm[1]]) return send(res, 400, { error: 'Chỉ nhận ảnh JPG/PNG/WEBP/GIF, nhạc MP3/M4A/OGG hoặc video MP4/WEBM' });
      const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${UPLOAD_TYPES[mm[1]]}`;
      fs.writeFileSync(path.join(UPLOADS, name), Buffer.from(mm[2], 'base64'));
      return send(res, 200, { url: `/uploads/${name}` });
    }
    if (sub === 'uploads' && m === 'GET') {
      const files = fs.readdirSync(UPLOADS)
        .filter(f => MIME[path.extname(f).toLowerCase()])
        .map(f => ({ url: `/uploads/${f}`, size: fs.statSync(path.join(UPLOADS, f)).size }))
        .reverse();
      return send(res, 200, files);
    }
    if (sub.startsWith('uploads/') && m === 'DELETE') {
      const f = path.basename(sub.slice('uploads/'.length));
      const full = path.join(UPLOADS, f);
      if (fs.existsSync(full)) fs.unlinkSync(full);
      return send(res, 200, { ok: true });
    }
    if (sub === 'rsvp' && m === 'GET') return send(res, 200, readJSON(RSVP_FILE, []));
    if (sub.startsWith('rsvp/') && m === 'PUT') { // ẩn / hiện lời chúc
      const id = sub.slice(5), b = await readBody(req);
      writeJSON(RSVP_FILE, readJSON(RSVP_FILE, []).map(r => (r.id === id ? { ...r, pub: b.pub ? 1 : 0 } : r)));
      return send(res, 200, { ok: true });
    }
    if (sub.startsWith('rsvp/') && m === 'DELETE') {
      const id = sub.slice(5);
      writeJSON(RSVP_FILE, readJSON(RSVP_FILE, []).filter(r => r.id !== id));
      return send(res, 200, { ok: true });
    }
    // --- khách mời ---
    if (sub === 'guests' && m === 'GET') return send(res, 200, readJSON(GUESTS_FILE, []));
    if (sub === 'guests' && m === 'POST') { // thêm nhiều khách: { names: [...], side, variant }
      const b = await readBody(req);
      const names = (Array.isArray(b.names) ? b.names : []).map(cleanName).filter(Boolean).slice(0, 2000);
      if (!names.length) return send(res, 400, { error: 'Chưa nhập tên khách nào' });
      const list = readJSON(GUESTS_FILE, []), taken = new Set(list.map(g => g.code)), now = new Date().toISOString();
      const added = names.map(name => ({ code: newCode(taken), name, side: cleanSide(b.side), variant: cleanVariant(b.variant), createdAt: now }));
      writeJSON(GUESTS_FILE, [...list, ...added]);
      return send(res, 200, { ok: true, added });
    }
    if (sub.startsWith('guests/') && m === 'PUT') {
      const code = sub.slice(7), b = await readBody(req), name = cleanName(b.name);
      if (!name) return send(res, 400, { error: 'Tên không được để trống' });
      writeJSON(GUESTS_FILE, readJSON(GUESTS_FILE, []).map(g => (g.code === code ? { ...g, name, side: cleanSide(b.side), variant: cleanVariant(b.variant) } : g)));
      return send(res, 200, { ok: true });
    }
    if (sub.startsWith('guests/') && m === 'DELETE') {
      const code = sub.slice(7);
      writeJSON(GUESTS_FILE, readJSON(GUESTS_FILE, []).filter(g => g.code !== code));
      return send(res, 200, { ok: true });
    }
    if (sub === 'password' && m === 'POST') {
      const b = await readBody(req);
      if (!b.password || String(b.password).length < 6) return send(res, 400, { error: 'Mật khẩu cần ít nhất 6 ký tự' });
      const salt = crypto.randomBytes(16).toString('hex');
      config = { salt, hash: hashPw(b.password, salt) };
      writeJSON(CONFIG_FILE, config);
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'Không tìm thấy' });
  }

  // --- tệp tĩnh ---
  if (m !== 'GET' && m !== 'HEAD') return send(res, 405, 'Method not allowed');
  if (p.startsWith('/uploads/')) return serveStatic(res, UPLOADS, p.slice('/uploads/'.length));
  // trang thiệp: / (bản gốc) hoặc /khoá phiên bản (vd. /v, chỉ khi có trong content.variants). Khách /?t=MÃ xem phiên bản đã gán.
  const vm = /^\/([a-z0-9-]{1,20})(\/?)$/.exec(p);
  const content = p === '/' || p === '/index.html' || vm ? readJSON(CONTENT_FILE, {}) : null;
  const pathKey = vm && variantOf(content, vm[1]) ? vm[1] : '';
  if (pathKey && vm[2]) { res.writeHead(301, { Location: `/${pathKey}${url.search}` }); return res.end(); }
  if (p === '/' || p === '/index.html' || pathKey) {
    const t = url.searchParams.get('t') || '';
    const g = CODE_RE.test(t) ? readJSON(GUESTS_FILE, []).find(x => x.code === t) : null;
    const origin = (req.headers['x-forwarded-proto'] || 'http') + '://' + req.headers.host;
    const search = (pathKey ? '/' + pathKey : '/') + (CODE_RE.test(t) ? '?t=' + t : '');
    const vKey = [pathKey, g?.variant].find(k => variantOf(content, k)) || '';
    const html = injectOg(fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8'), ogBlock(applyVariant(content, vKey), g ? String(g.name).trim().slice(0, 120) : '', origin, search, OG_IMG[vKey] || OG_IMG['']));
    return send(res, 200, m === 'HEAD' ? '' : html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  }
  if (p === '/admin' || p === '/admin/') return serveStatic(res, PUBLIC, 'admin.html');
  return serveStatic(res, PUBLIC, p.slice(1));
}

http.createServer((req, res) => {
  handle(req, res).catch(err => {
    console.error(err);
    if (!res.headersSent) send(res, err.status || 500, { error: err.message || 'Lỗi máy chủ' });
  });
}).listen(PORT, () => {
  console.log(`Thiệp cưới:  http://localhost:${PORT}`);
  console.log(`Quản trị:    http://localhost:${PORT}/admin`);
});
