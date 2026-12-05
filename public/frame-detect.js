// dùng chung cho trang thiệp và trang quản trị: dò "ô đặt ảnh" bên trong ảnh khung tranh.
// Khung trong suốt ở giữa → ảnh nằm dưới khung. Khung có sẵn tranh/nền giấy ở giữa → tìm vùng ít màu (không phải viền vàng) và đặt ảnh đè lên.
async function detectWindow(url) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const sc = Math.min(1, 320 / Math.max(img.naturalWidth, img.naturalHeight));
  const W = Math.round(img.naturalWidth * sc), H = Math.round(img.naturalHeight * sc);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const at = (x, y) => (y * W + x) * 4;
  const hollow = d[at(W >> 1, H >> 1) + 3] < 40;
  const ok = i => {
    if (hollow) return d[i + 3] < 40;
    if (d[i + 3] < 200) return false;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    return mx < 30 || (mx - mn) / mx < 0.3; // viền mạ vàng/gỗ có độ bão hoà màu cao
  };
  const seen = new Uint8Array(W * H), q = new Int32Array(W * H);
  let h = 0, t = 0, n = 0, x0 = W, y0 = H, x1 = 0, y1 = 0, edge = false;
  const start = (H >> 1) * W + (W >> 1); seen[start] = 1; q[t++] = start;
  while (h < t) {
    const p = q[h++], x = p % W, y = (p / W) | 0; n++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const k = ny * W + nx; if (seen[k] || !ok(k * 4)) continue; seen[k] = 1; q[t++] = k;
    }
  }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  if (edge || n < W * H * 0.04) return null; // không tìm được ô kín ở giữa
  const pad = hollow ? 2 : 0.4; // ảnh dưới khung: nới rộng để mép ảnh nằm khuất sau viền
  const r = v => +v.toFixed(1);
  return { l: r(x0 / W * 100 - pad), t: r(y0 / H * 100 - pad), w: r(bw / W * 100 + pad * 2), h: r(bh / H * 100 + pad * 2),
    round: n / (bw * bh) < 0.86, top: !hollow };
}
