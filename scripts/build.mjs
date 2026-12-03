// Đóng gói cho Cloudflare Workers:
//  - public/  -> dist/            (tệp tĩnh)
//  - uploads/ -> dist/uploads/    (tệp > 24MiB được cắt thành nhiều phần, Worker ghép lại khi phát)
//  - worker/chunks.json           (danh sách tệp đã cắt)
//  - build/seed.sql               (nội dung thiệp hiện tại để nạp vào D1)
import fs from 'node:fs';
import path from 'node:path';

import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PART = 20 * 1024 * 1024;
const LIMIT = 24 * 1024 * 1024;
const TYPES = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' };

fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), DIST, { recursive: true });

const chunks = {};
const up = path.join(ROOT, 'uploads');
const outUp = path.join(DIST, 'uploads');
fs.mkdirSync(path.join(outUp, '_parts'), { recursive: true });
for (const f of fs.existsSync(up) ? fs.readdirSync(up) : []) {
  const src = path.join(up, f); const st = fs.statSync(src);
  if (!st.isFile()) continue;
  const type = TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream';
  if (st.size <= LIMIT) { // tệp nhỏ: giữ nguyên, nhưng vẫn ghi vào danh sách để Worker tự xử lý Range
    fs.copyFileSync(src, path.join(outUp, f));
    chunks[`/uploads/${f}`] = { size: st.size, type, parts: [{ path: `/uploads/${f}`, size: st.size }] };
    continue;
  }
  const buf = fs.readFileSync(src); const parts = [];
  for (let i = 0, o = 0; o < buf.length; i++, o += PART) {
    const name = `${f}.part${i}`;
    fs.writeFileSync(path.join(outUp, '_parts', name), buf.subarray(o, o + PART));
    parts.push({ path: `/uploads/_parts/${name}`, size: Math.min(PART, buf.length - o) });
  }
  chunks[`/uploads/${f}`] = { size: st.size, type, parts };
}
fs.mkdirSync(path.join(ROOT, 'worker'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'worker', 'chunks.json'), JSON.stringify(chunks, null, 2));

// nội dung hiện tại -> SQL (chỉ nạp nếu D1 chưa có nội dung)
fs.mkdirSync(path.join(ROOT, 'build'), { recursive: true });
const contentFile = ['content.json', 'content.default.json'].map(f => path.join(ROOT, 'data', f)).find(f => fs.existsSync(f));
const content = fs.readFileSync(contentFile, 'utf8');
const sqlStr = s => "'" + s.replace(/'/g, "''") + "'";
fs.writeFileSync(path.join(ROOT, 'build', 'seed.sql'),
  `INSERT OR IGNORE INTO kv (k, v) VALUES ('content', ${sqlStr(JSON.stringify(JSON.parse(content)))});\n`);

console.log('dist/ ok — tệp được cắt:', Object.entries(chunks).filter(([, v]) => v.parts.length > 1).map(([k]) => k).join(', ') || '(không)');
