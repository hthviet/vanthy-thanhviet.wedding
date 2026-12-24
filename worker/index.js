// Thiệp cưới trên Cloudflare Workers
//  - Tệp tĩnh (dist/) do Workers Static Assets phục vụ; Worker chạy trước cho /api/*, /uploads/*, trang thiệp / và các phiên bản (/v) — xem run_worker_first
//  - D1 (DB): nội dung thiệp, mật khẩu, danh sách RSVP, phiên đăng nhập
//  - KV (FILES): ảnh/nhạc/video tải lên từ trang quản trị (tối đa 24MB mỗi tệp)
import DEFAULT_CONTENT from '../data/content.default.json';
import CHUNKS from './chunks.json';

const SESSION_S = 7 * 24 * 3600;
const MAX_UPLOAD = 24 * 1024 * 1024;
const PBKDF2_ITER = 30000;
const UPLOAD_TYPES = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
  'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/ogg': '.ogg',
  'video/mp4': '.mp4', 'video/webm': '.webm',
};

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const safeEq = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const CODE_RE = /^[A-Za-z0-9]{5}$/;
// mã khách mời: 5 ký tự ngẫu nhiên trong 62 ký tự, không trùng
function newCode(taken) {
  for (;;) {
    let s = '';
    while (s.length < 5) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) s += CODE_CHARS[b % 62]; }
    if (!taken.has(s)) { taken.add(s); return s; }
  }
}
const cleanName = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
const cleanSide = v => (['bride', 'groom'].includes(v) ? v : '');
// phiên bản thiệp (content.variants[khoá], vd. "v" = tiệc nhà trai ở /v). '' = bản gốc
const VARIANT_RE = /^[a-z0-9-]{1,20}$/;
const cleanVariant = v => (VARIANT_RE.test(String(v ?? '')) ? String(v) : '');
// phiên bản có sẵn (chưa lưu gì trong quản trị vẫn mở được): /v = tiệc nhà trai, nhà trai đứng trước
const DEFAULT_VARIANTS = { v: { groomFirst: true } };
const variantOf = (c, key) => (key ? c?.variants?.[key] ?? DEFAULT_VARIANTS[key] ?? null : null);
// ghép phiên bản vào nội dung: event.* / notes.* / images.* ghi đè (ô để trống = dùng bản gốc, "-" = bỏ trống);
// sections.* bật/tắt riêng từng phần; groomFirst → đảo mọi khoá couple.bride* ↔ couple.groom*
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
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function pbkdf2(pw, salt, iter = PBKDF2_ITER) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pw)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: iter }, key, 256);
  return hex(bits);
}

// ---------- D1 ----------
const kvGet = async (env, k) => { const r = await env.DB.prepare('SELECT v FROM kv WHERE k = ?').bind(k).first(); return r ? JSON.parse(r.v) : null; };
const kvSet = (env, k, v) => env.DB.prepare('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, JSON.stringify(v)).run();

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

// trang thiệp: / (bản gốc) hoặc /khoá (phiên bản, vd. /v). Khách có link /?t=MÃ thì xem phiên bản đã gán cho khách.
async function serveIndex(req, env, url, pathKey = '') {
  const res = await env.ASSETS.fetch(new Request(new URL('/', url), req));
  if (req.method !== 'GET' || !res.ok || !(res.headers.get('Content-Type') || '').includes('text/html')) return res;
  const c = (await kvGet(env, 'content').catch(() => null)) || DEFAULT_CONTENT;
  const t = url.searchParams.get('t') || '';
  const g = CODE_RE.test(t) ? await env.DB.prepare('SELECT name, variant FROM guests WHERE code = ?').bind(t).first().catch(() => null) : null;
  const search = (pathKey ? '/' + pathKey : '/') + (CODE_RE.test(t) ? '?t=' + t : '');
  const vKey = [pathKey, g?.variant].find(k => variantOf(c, k)) || '';
  const html = injectOg(await res.text(), ogBlock(applyVariant(c, vKey), g?.name ? String(g.name).trim().slice(0, 120) : '', url.origin, search, OG_IMG[vKey] || OG_IMG['']));
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
}

function getToken(req) { const m = /(?:^|;\s*)admin_token=([a-f0-9]+)/.exec(req.headers.get('Cookie') || ''); return m && m[1]; }
async function isAuthed(req, env) {
  const t = getToken(req); if (!t) return false;
  const r = await env.DB.prepare('SELECT exp FROM sessions WHERE token = ?').bind(t).first();
  return !!r && r.exp > Date.now() / 1000;
}
async function readJson(req) {
  const len = +req.headers.get('Content-Length') || 0;
  if (len > 2 * 1024 * 1024) throw new HttpError(413, 'Dữ liệu quá lớn');
  try { return await req.json(); } catch { throw new HttpError(400, 'JSON không hợp lệ'); }
}

// ---------- API ----------
async function api(req, env, url) {
  const p = url.pathname, m = req.method;

  if (p === '/api/content' && m === 'GET') return json((await kvGet(env, 'content')) || DEFAULT_CONTENT);

  // lời chúc công khai: chỉ tên + lời chúc của khách đồng ý hiện
  if (p === '/api/wishes' && m === 'GET') {
    if ((await kvGet(env, 'content'))?.sections?.wishes === false) return json([]);
    const r = await env.DB.prepare("SELECT name, message FROM rsvp WHERE pub = 1 AND message <> '' ORDER BY created_at DESC LIMIT 80").all();
    return json(r.results);
  }

  if (p === '/api/rsvp' && m === 'POST') {
    if ((await kvGet(env, 'content'))?.sections?.rsvp === false) return json({ error: 'Thiệp hiện không nhận xác nhận tham dự' }, 403);
    const b = await readJson(req);
    const name = String(b.name || '').trim().slice(0, 120);
    if (!name) return json({ error: 'Vui lòng nhập họ tên' }, 400);
    await env.DB.prepare('INSERT INTO rsvp (id, name, phone, attending, guests, side, veg, pub, message, variant, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(
      randHex(6), name, String(b.phone || '').trim().slice(0, 40), b.attending === 'no' ? 'no' : 'yes',
      Math.max(0, Math.min(20, parseInt(b.guests, 10) || 0)), ['bride', 'groom'].includes(b.side) ? b.side : '',
      Math.max(0, Math.min(20, parseInt(b.veg, 10) || 0)), b.pub ? 1 : 0, String(b.message || '').trim().slice(0, 1000), cleanVariant(b.variant), new Date().toISOString()).run();
    return json({ ok: true });
  }

  // tên khách theo mã trong link (/?t=Ab3xZ) — chỉ trả về tên, không lộ danh sách
  if (p === '/api/guest' && m === 'GET') {
    const t = url.searchParams.get('t') || '';
    const g = CODE_RE.test(t) && await env.DB.prepare('SELECT name, variant FROM guests WHERE code = ?').bind(t).first();
    return g ? json({ name: g.name, variant: g.variant || '' }) : json({ error: 'Không tìm thấy' }, 404);
  }

  if (p === '/api/login' && m === 'POST') {
    const ip = req.headers.get('CF-Connecting-IP') || 'local';
    const now = Math.floor(Date.now() / 1000);
    const fails = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_fail WHERE ip = ? AND ts > ?').bind(ip, now - 900).first();
    if (fails.n >= 10) return json({ error: 'Sai mật khẩu quá nhiều lần — thử lại sau 15 phút' }, 429);
    const b = await readJson(req);
    const pw = String(b.password || '');
    const auth = await kvGet(env, 'auth');
    let ok = false;
    if (auth) ok = safeEq(await pbkdf2(pw, auth.salt, auth.iter), auth.hash);
    else if (env.ADMIN_PASSWORD) ok = safeEq(await pbkdf2(pw, 'x'), await pbkdf2(env.ADMIN_PASSWORD, 'x'));
    else return json({ error: 'Chưa đặt mật khẩu quản trị (ADMIN_PASSWORD)' }, 500);
    if (!ok) {
      await env.DB.batch([
        env.DB.prepare('INSERT INTO login_fail (ip, ts) VALUES (?, ?)').bind(ip, now),
        env.DB.prepare('DELETE FROM login_fail WHERE ts < ?').bind(now - 86400),
      ]);
      return json({ error: 'Sai mật khẩu' }, 401);
    }
    const token = randHex(24);
    await env.DB.batch([
      env.DB.prepare('INSERT INTO sessions (token, exp) VALUES (?, ?)').bind(token, now + SESSION_S),
      env.DB.prepare('DELETE FROM sessions WHERE exp < ?').bind(now),
    ]);
    const secure = url.protocol === 'https:' ? '; Secure' : '';
    return json({ ok: true }, 200, { 'Set-Cookie': `admin_token=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_S}${secure}` });
  }
  if (p === '/api/logout' && m === 'POST') {
    const t = getToken(req); if (t) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(t).run();
    return json({ ok: true }, 200, { 'Set-Cookie': 'admin_token=; Path=/; Max-Age=0' });
  }
  if (p === '/api/me' && m === 'GET') return json({ authed: await isAuthed(req, env) });

  if (p.startsWith('/api/admin/')) {
    if (!(await isAuthed(req, env))) return json({ error: 'Chưa đăng nhập' }, 401);
    const sub = p.slice('/api/admin/'.length);

    if (sub === 'content' && m === 'PUT') {
      const b = await readJson(req);
      if (!b || typeof b !== 'object' || Array.isArray(b)) return json({ error: 'Dữ liệu không hợp lệ' }, 400);
      const cur = (await kvGet(env, 'content')) || {};
      if (cur._rev && b._rev !== cur._rev) return json({ error: 'Nội dung đã được lưu từ một tab hoặc máy khác. Hãy tải lại trang quản trị (F5) rồi sửa lại — để không ghi đè mất thay đổi mới hơn.' }, 409);
      b._rev = (cur._rev || 0) + 1;
      await kvSet(env, 'content', b);
      return json({ ok: true, rev: b._rev });
    }
    if (sub === 'content/reset' && m === 'POST') { await kvSet(env, 'content', DEFAULT_CONTENT); return json({ ok: true }); }

    if (sub === 'upload' && m === 'POST') {
      const type = (req.headers.get('Content-Type') || '').split(';')[0].trim();
      const ext = UPLOAD_TYPES[type];
      if (!ext) return json({ error: 'Chỉ nhận ảnh JPG/PNG/WEBP/GIF, nhạc MP3/M4A/OGG hoặc video MP4/WEBM' }, 400);
      const len = +req.headers.get('Content-Length') || 0;
      if (len > MAX_UPLOAD) return json({ error: 'Tệp quá lớn (tối đa 24MB khi chạy trên Cloudflare)' }, 413);
      const buf = await req.arrayBuffer();
      if (buf.byteLength > MAX_UPLOAD) return json({ error: 'Tệp quá lớn (tối đa 24MB)' }, 413);
      const name = `${Date.now()}-${randHex(4)}${ext}`;
      await env.FILES.put('up:' + name, buf, { metadata: { type, size: buf.byteLength } });
      return json({ url: `/uploads/${name}` });
    }
    if (sub === 'uploads' && m === 'GET') {
      const out = []; let cursor;
      do {
        const r = await env.FILES.list({ prefix: 'up:', cursor });
        for (const k of r.keys) out.push({ url: '/uploads/' + k.name.slice(3), size: k.metadata?.size || 0 });
        cursor = r.list_complete ? null : r.cursor;
      } while (cursor);
      return json(out.reverse());
    }
    if (sub.startsWith('uploads/') && m === 'DELETE') {
      const f = sub.slice('uploads/'.length).split('/').pop();
      await env.FILES.delete('up:' + f);
      return json({ ok: true });
    }
    if (sub === 'rsvp' && m === 'GET') {
      const r = await env.DB.prepare('SELECT id, name, phone, attending, guests, side, veg, pub, message, variant, created_at AS createdAt FROM rsvp ORDER BY created_at').all();
      return json(r.results);
    }
    if (sub.startsWith('rsvp/') && m === 'PUT') { // ẩn / hiện lời chúc
      const b = await readJson(req);
      await env.DB.prepare('UPDATE rsvp SET pub = ? WHERE id = ?').bind(b.pub ? 1 : 0, sub.slice(5)).run();
      return json({ ok: true });
    }
    if (sub.startsWith('rsvp/') && m === 'DELETE') {
      await env.DB.prepare('DELETE FROM rsvp WHERE id = ?').bind(sub.slice(5)).run();
      return json({ ok: true });
    }
    // --- khách mời ---
    if (sub === 'guests' && m === 'GET') {
      const r = await env.DB.prepare('SELECT code, name, side, variant, created_at AS createdAt FROM guests ORDER BY created_at, rowid').all();
      return json(r.results);
    }
    if (sub === 'guests' && m === 'POST') { // thêm nhiều khách: { names: [...], side, variant }
      const b = await readJson(req);
      const names = (Array.isArray(b.names) ? b.names : []).map(cleanName).filter(Boolean).slice(0, 2000);
      if (!names.length) return json({ error: 'Chưa nhập tên khách nào' }, 400);
      const taken = new Set((await env.DB.prepare('SELECT code FROM guests').all()).results.map(r => r.code));
      const now = new Date().toISOString(), side = cleanSide(b.side), variant = cleanVariant(b.variant);
      const added = names.map(name => ({ code: newCode(taken), name, side, variant, createdAt: now }));
      const st = env.DB.prepare('INSERT INTO guests (code, name, side, variant, created_at) VALUES (?, ?, ?, ?, ?)');
      for (let i = 0; i < added.length; i += 100) await env.DB.batch(added.slice(i, i + 100).map(g => st.bind(g.code, g.name, g.side, g.variant, g.createdAt)));
      return json({ ok: true, added });
    }
    if (sub.startsWith('guests/') && m === 'PUT') {
      const b = await readJson(req), name = cleanName(b.name);
      if (!name) return json({ error: 'Tên không được để trống' }, 400);
      await env.DB.prepare('UPDATE guests SET name = ?, side = ?, variant = ? WHERE code = ?').bind(name, cleanSide(b.side), cleanVariant(b.variant), sub.slice(7)).run();
      return json({ ok: true });
    }
    if (sub.startsWith('guests/') && m === 'DELETE') {
      await env.DB.prepare('DELETE FROM guests WHERE code = ?').bind(sub.slice(7)).run();
      return json({ ok: true });
    }
    if (sub === 'password' && m === 'POST') {
      const b = await readJson(req);
      if (!b.password || String(b.password).length < 6) return json({ error: 'Mật khẩu cần ít nhất 6 ký tự' }, 400);
      const salt = randHex(16);
      await kvSet(env, 'auth', { salt, iter: PBKDF2_ITER, hash: await pbkdf2(b.password, salt) });
      // đăng xuất các phiên khác
      await env.DB.prepare('DELETE FROM sessions WHERE token != ?').bind(getToken(req)).run();
      return json({ ok: true });
    }
    return json({ error: 'Không tìm thấy' }, 404);
  }
  return json({ error: 'Không tìm thấy' }, 404);
}

// ---------- phục vụ /uploads/* (hỗ trợ Range cho video trên iPhone) ----------
function parseRange(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(h || '');
  if (!m || (!m[1] && !m[2])) return null;
  let start = m[1] ? +m[1] : size - +m[2];
  let end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (start < 0) start = 0;
  if (start > end || start >= size) return { invalid: true };
  return { start, end };
}
const fileHeaders = (type, extra = {}) => ({ 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=31536000, immutable', ...extra });

// chép byte [a, b] của một phần tệp (Static Assets) sang writer mà không nạp cả tệp vào bộ nhớ.
// Luồng đọc từ Assets đôi khi kết thúc sớm (không báo lỗi) → đếm số byte đã chép, thiếu thì đọc lại từ chỗ dở.
async function pumpPart(env, url, a, b, w) {
  let got = a;
  for (let tries = 0; got <= b && tries < 6; tries++) {
    const res = await env.ASSETS.fetch(new Request(url, { headers: { Range: `bytes=${got}-${b}` } }));
    if (!res.ok || !res.body) continue;
    const cr = res.status === 206 && /bytes (\d+)-/.exec(res.headers.get('Content-Range') || '');
    let pos = cr ? +cr[1] : 0; // máy chủ bỏ qua Range → luồng bắt đầu từ byte 0, tự bỏ phần đầu
    const reader = res.body.getReader();
    try {
      while (got <= b) {
        const { done, value } = await reader.read(); if (done) break;
        const s = Math.max(got - pos, 0), e = Math.min(b - pos + 1, value.length);
        if (e > s) { await w.write(value.subarray(s, e)); got = pos + e; }
        pos += value.length;
      }
    } finally { reader.cancel().catch(() => {}); }
  }
  if (got <= b) throw new Error(`thiếu dữ liệu ${url} (${got}/${b})`);
}

// tệp lớn đã cắt thành nhiều phần trong Static Assets -> ghép lại thành một luồng (có hỗ trợ Range)
function serveChunked(req, env, info) {
  const r = parseRange(req.headers.get('Range'), info.size);
  if (r?.invalid) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${info.size}` } });
  const start = r ? r.start : 0, end = r ? r.end : info.size - 1;
  const headers = fileHeaders(info.type, { 'Content-Length': String(end - start + 1) });
  if (r) headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
  if (req.method === 'HEAD') return new Response(null, { status: r ? 206 : 200, headers });
  const { readable, writable } = new FixedLengthStream(end - start + 1);
  (async () => {
    const w = writable.getWriter();
    let off = 0;
    try {
      for (const part of info.parts) {
        const pS = off, pE = off + part.size - 1; off += part.size;
        if (pE < start || pS > end) continue;
        await pumpPart(env, new URL(part.path, req.url), Math.max(start, pS) - pS, Math.min(end, pE) - pS, w);
      }
      await w.close();
    } catch (e) { console.error('serveChunked', e?.message); await w.abort(e).catch(() => {}); }
  })();
  return new Response(readable, { status: r ? 206 : 200, headers });
}

async function serveUpload(req, env, url) {
  if (url.pathname.startsWith('/uploads/_parts/')) return env.ASSETS.fetch(req);
  const info = CHUNKS[url.pathname];
  if (info) return serveChunked(req, env, info);
  const asset = await env.ASSETS.fetch(req);
  if (asset.status !== 404) return asset;
  const name = decodeURIComponent(url.pathname.slice('/uploads/'.length));
  const { value, metadata } = await env.FILES.getWithMetadata('up:' + name, 'arrayBuffer');
  if (!value) return new Response('Không tìm thấy', { status: 404 });
  const type = metadata?.type || 'application/octet-stream', size = value.byteLength;
  const r = parseRange(req.headers.get('Range'), size);
  if (r?.invalid) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  if (r) return new Response(req.method === 'HEAD' ? null : value.slice(r.start, r.end + 1), { status: 206, headers: fileHeaders(type, { 'Content-Range': `bytes ${r.start}-${r.end}/${size}`, 'Content-Length': String(r.end - r.start + 1) }) });
  return new Response(req.method === 'HEAD' ? null : value, { headers: fileHeaders(type, { 'Content-Length': String(size) }) });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, env, url);
      if (url.pathname.startsWith('/uploads/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
        return await serveUpload(req, env, url);
      }
      if (url.pathname === '/') return await serveIndex(req, env, url);
      // /khoá phiên bản (vd. /v) — chỉ khi khoá có trong content.variants; /v/ → /v (đường dẫn tương đối của ảnh vẫn đúng)
      const vm = /^\/([a-z0-9-]{1,20})(\/?)$/.exec(url.pathname);
      if (vm && (req.method === 'GET' || req.method === 'HEAD')) {
        const c = (await kvGet(env, 'content').catch(() => null)) || DEFAULT_CONTENT;
        if (variantOf(c, vm[1])) return vm[2] ? Response.redirect(`${url.origin}/${vm[1]}${url.search}`, 301) : await serveIndex(req, env, url, vm[1]);
      }
      return env.ASSETS.fetch(req);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: 'Lỗi máy chủ' }, 500);
    }
  },
};
