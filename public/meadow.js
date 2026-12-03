// Cánh đồng hoa dại đung đưa trong gió — vẽ bằng canvas, không cần video
// Dùng: Meadow.start(canvasElement)  /  Meadow.stop()
(function () {
  const PALETTE = {
    grass: ['#4d5a29', '#5f6f34', '#6b7a3b', '#7a7f3e', '#8a8a48'],
    stem: ['#4a5a26', '#566a2c', '#3e4b20'],
  };
  // các loại hoa: [kiểu, màu chính, màu phụ, tỉ lệ xuất hiện]
  const FLOWERS = [
    ['daisy', '#f3efe2', '#e0b64a', 26],
    ['lace', '#ece4cf', '#f6f2e6', 18],
    ['poppy', '#c8573a', '#7a2a1a', 12],
    ['button', '#e0b64a', '#c99a2e', 16],
    ['pink', '#c48aa0', '#a86b84', 12],
    ['lavender', '#9584b5', '#7c6aa0', 10],
    ['orange', '#d9823e', '#b5652a', 6],
  ];
  const TOTAL_W = FLOWERS.reduce((s, f) => s + f[3], 0);

  let canvas, ctx, W = 0, H = 0, dpr = 1, plants = [], blades = [], pollen = [], raf = 0, running = false, visible = true, t0 = 0, lastDraw = 0;
  let io, ro;

  // số ngẫu nhiên có hạt giống để bố cục ổn định giữa các lần tải
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const pickFlower = () => { let r = rnd() * TOTAL_W; for (const f of FLOWERS) { if ((r -= f[3]) <= 0) return f; } return FLOWERS[0]; };

  // 4 lớp chiều sâu: xa → gần
  const LAYERS = [
    { top: 0.63, scale: 0.35, density: 0.55, haze: 0.30 },
    { top: 0.69, scale: 0.55, density: 0.45, haze: 0.18 },
    { top: 0.77, scale: 0.80, density: 0.32, haze: 0.06 },
    { top: 0.86, scale: 1.15, density: 0.16, haze: 0 },
  ];

  function build() {
    seed = 7; plants = []; blades = []; pollen = [];
    const area = Math.min(W, 1600) / 1000; // mật độ theo chiều rộng (giới hạn cho màn hình rất rộng)
    const mobile = W < 600 ? 1.5 : 1;
    // header thấp (máy tính) → cây nhỏ lại cho cân đối
    const k = Math.max(0.55, Math.min(1.2, H / 700));
    LAYERS.forEach((L, li) => {
      const sc = L.scale * k;
      const nFlowers = Math.round(520 * L.density * area * mobile);
      const nBlades = Math.round(700 * L.density * area * mobile);
      // gốc cây rải đều trên dải đất của lớp (từ đường chân trời của lớp xuống đáy)
      const baseOf = () => H * (L.top + 0.06 + rnd() * (1.02 - L.top));
      for (let i = 0; i < nBlades; i++) {
        blades.push({ li, x: rnd() * W, y: baseOf(), h: (25 + rnd() * 70) * sc, lean: (rnd() - 0.5) * 0.9,
          color: pick(PALETTE.grass), w: (1.2 + rnd() * 1.6) * sc, ph: rnd() * 6.28 });
      }
      for (let i = 0; i < nFlowers; i++) {
        const f = pickFlower();
        const baseY = baseOf() + 20 * sc;
        const stemLen = (35 + rnd() * 85) * sc;
        plants.push({
          li, x: rnd() * W, baseY, headY: baseY - stemLen, type: f[0], c1: f[1], c2: f[2],
          size: (6 + rnd() * 6) * sc * (f[0] === 'lace' ? 1.35 : 1),
          ph: rnd() * 6.28, stiff: 0.6 + rnd() * 0.8, rot: rnd() * 6.28, stem: pick(PALETTE.stem),
          lean: (rnd() - 0.5) * 24 * sc,
        });
      }
    });
    // vẽ theo thứ tự từ trên xuống để cây gần che cây xa
    blades.sort((a, b) => a.y - b.y);
    plants.sort((a, b) => a.baseY - b.baseY);
    const nPollen = Math.round(28 * area) + 10;
    for (let i = 0; i < nPollen; i++) pollen.push({ x: rnd() * W, y: H * (0.3 + rnd() * 0.7), r: 0.8 + rnd() * 1.8, vx: 6 + rnd() * 14, vy: -(2 + rnd() * 6), ph: rnd() * 6.28 });
  }

  // gió: vài sóng chồng lên nhau + cơn gió mạnh chậm
  function wind(t, x) {
    const gust = 0.55 + 0.45 * Math.sin(t * 0.21) * Math.sin(t * 0.13 + 1.3);
    return (Math.sin(t * 1.3 - x * 0.006) * 0.55 + Math.sin(t * 0.55 - x * 0.0021) * 0.45) * gust + 0.25 * gust;
  }

  function drawHead(p, x, y, sway) {
    const s = p.size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(sway * 0.02 + Math.sin(p.rot) * 0.25);
    switch (p.type) {
      case 'daisy': {
        ctx.fillStyle = p.c1;
        for (let k = 0; k < 8; k++) {
          ctx.rotate(Math.PI / 4);
          ctx.beginPath(); ctx.ellipse(s * 0.55, 0, s * 0.55, s * 0.2, 0, 0, 6.283); ctx.fill();
        }
        ctx.fillStyle = p.c2; ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, 6.283); ctx.fill();
        break;
      }
      case 'lace': {
        ctx.fillStyle = p.c1;
        ctx.globalAlpha *= 0.9;
        for (let k = 0; k < 9; k++) {
          const a = k * 0.698, r = s * (0.25 + (k % 3) * 0.22);
          ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r * 0.55, s * 0.22, 0, 6.283); ctx.fill();
        }
        break;
      }
      case 'poppy': {
        ctx.fillStyle = p.c1;
        for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(Math.cos(k * 1.57) * s * 0.35, Math.sin(k * 1.57) * s * 0.3, s * 0.55, 0, 6.283); ctx.fill(); }
        ctx.fillStyle = p.c2; ctx.beginPath(); ctx.arc(0, 0, s * 0.2, 0, 6.283); ctx.fill();
        break;
      }
      case 'lavender': {
        ctx.fillStyle = p.c1;
        for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.ellipse(0, -k * s * 0.42, s * 0.22, s * 0.3, 0, 0, 6.283); ctx.fill(); }
        break;
      }
      default: { // button, pink, orange — bông tròn nhỏ
        ctx.fillStyle = p.c2; ctx.beginPath(); ctx.arc(0, s * 0.08, s * 0.5, 0, 6.283); ctx.fill();
        ctx.fillStyle = p.c1; ctx.beginPath(); ctx.arc(-s * 0.08, -s * 0.05, s * 0.42, 0, 6.283); ctx.fill();
      }
    }
    ctx.restore();
  }

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (!visible) return;
    // điện thoại: ~30 khung/giây để mát máy, đỡ tốn pin
    if (W < 700 && now - lastDraw < 30) return;
    lastDraw = now;
    render((now - t0) / 1000);
  }

  function render(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    for (let li = 0; li < LAYERS.length; li++) {
      const L = LAYERS[li];
      // cỏ — gom thành một nét vẽ cho mỗi màu để chạy nhanh
      ctx.lineCap = 'round';
      for (const b of blades) {
        if (b.li !== li) continue;
        const sw = wind(t, b.x) * b.h * 0.3 + Math.sin(t * 2.1 + b.ph) * 1.2 * L.scale;
        const tipX = b.x + b.lean * b.h * 0.3 + sw, tipY = b.y - b.h;
        ctx.strokeStyle = b.color; ctx.lineWidth = b.w;
        ctx.beginPath(); ctx.moveTo(b.x, b.y);
        ctx.quadraticCurveTo(b.x + b.lean * b.h * 0.1, b.y - b.h * 0.55, tipX, tipY); ctx.stroke();
      }
      // thân hoa + bông
      for (const p of plants) {
        if (p.li !== li) continue;
        const h = p.baseY - p.headY;
        const sw = (wind(t, p.x) * h * 0.22 + Math.sin(t * 1.7 + p.ph) * 2.2 * L.scale) / p.stiff;
        const hx = p.x + p.lean + sw, hy = p.headY + Math.abs(sw) * 0.08;
        ctx.strokeStyle = p.stem; ctx.lineWidth = Math.max(0.6, 1.3 * L.scale);
        ctx.beginPath(); ctx.moveTo(p.x, p.baseY);
        ctx.quadraticCurveTo(p.x + p.lean * 0.3, p.baseY - h * 0.5, hx, hy); ctx.stroke();
        drawHead(p, hx, hy, sw);
      }
      // sương mờ tạo chiều sâu giữa các lớp
      const next = LAYERS[li + 1];
      if (next && next.haze !== undefined && L.haze > 0) {
        const y0 = H * L.top - 60;
        const g = ctx.createLinearGradient(0, y0, 0, H);
        g.addColorStop(0, 'rgba(150,160,120,0)');
        g.addColorStop(Math.min(0.9, 120 / (H - y0)), `rgba(150,160,120,${L.haze * 0.8})`);
        g.addColorStop(1, `rgba(90,105,55,${L.haze * 0.45})`);
        ctx.fillStyle = g; ctx.fillRect(0, y0, W, H - y0);
      }
    }

    // phấn hoa bay lấp lánh
    for (const q of pollen) {
      const x = (q.x + q.vx * t + Math.sin(t * 0.8 + q.ph) * 12) % (W + 20);
      let y = q.y + q.vy * t + Math.sin(t * 1.1 + q.ph) * 6;
      y = ((y % H) + H) % H;
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2 + q.ph);
      ctx.fillStyle = '#f6f0d8';
      ctx.beginPath(); ctx.arc(x, y, q.r, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    dpr = Math.min(window.devicePixelRatio || 1, W < 700 ? 2 : 1.5);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    build();
    if (!running) render(0);
  }

  window.Meadow = {
    start(el) {
      canvas = el; ctx = canvas.getContext('2d');
      resize();
      let tmr; ro = new ResizeObserver(() => { clearTimeout(tmr); tmr = setTimeout(resize, 150); }); ro.observe(canvas);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { render(4); return; }
      io = new IntersectionObserver(es => { visible = es[0].isIntersecting; }); io.observe(canvas);
      running = true; t0 = performance.now(); raf = requestAnimationFrame(frame);
    },
    // đo thời gian vẽ 1 khung (ms) — dùng để kiểm tra hiệu năng
    bench(n = 30) { const s = performance.now(); for (let i = 0; i < n; i++) render(i / 30); return { ms: +((performance.now() - s) / n).toFixed(2), plants: plants.length, blades: blades.length, W, H }; },
    stop() { running = false; cancelAnimationFrame(raf); io?.disconnect(); ro?.disconnect(); },
  };
})();
