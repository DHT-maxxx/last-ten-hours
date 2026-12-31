/* =========================================================
 * 最后十小时 · 场景渲染器 v3
 * 破败度 ruin 驱动城市渐次沦为焦土；晴/雨/雷暴随机；
 * 屋外是燃烧的地狱，屋里是最后一盏暖灯
 * ========================================================= */
(function () {
  'use strict';

  const W = 900, H = 460;
  const RX = 175, RY = 155, RW = 550, RH = 275; // 小屋主体（交互坐标锚点，勿改）
  // 旧版 room-calm / room-ruin 已废弃：不再请求，避免打开时先闪旧主图再切剖面
  const calmImg = null, bgImg = null;
  let calmReady = false, bgReady = false;
  let S = null;
  let doorMax = 140, cap = 100, used = 0, ruin = 0, weather = 'clear', uiScale = 1;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const mix = (a, b, t) => `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function fillRR(ctx, x, y, w, h, r, fill) { rr(ctx, x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); }
  function strokeRR(ctx, x, y, w, h, r, stroke, lw) { rr(ctx, x, y, w, h, r); ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  function glow(ctx, x, y, r, c, a) {
    if (a <= 0.001) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(0.45, rgba(c, a * 0.42));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  function nail(ctx, x, y) {
    ctx.fillStyle = '#23201d';
    ctx.beginPath(); ctx.arc(x, y, 1.7, 0, 7); ctx.fill();
    ctx.fillStyle = '#b3a593';
    ctx.beginPath(); ctx.arc(x - 0.4, y - 0.4, 0.9, 0, 7); ctx.fill();
  }
  function rivet(ctx, x, y) {
    ctx.fillStyle = 'rgba(22,14,10,0.55)'; ctx.beginPath(); ctx.arc(x + 0.4, y + 0.6, 2.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#3a2e26'; ctx.beginPath(); ctx.arc(x, y, 2.0, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a6e54'; ctx.beginPath(); ctx.arc(x - 0.4, y - 0.5, 0.95, 0, 7); ctx.fill();
  }
  // 做旧锈铁板：暗铁灰 + 锈渍 + 金属划痕，确定性种子（不闪烁），与暖棕木框拉开材质区分
  function rustIron(ctx, x, y, w, h, seed) {
    const g = ctx.createLinearGradient(x, y, x + w * 0.65, y + h);
    g.addColorStop(0, '#454a4d'); g.addColorStop(0.42, '#34393c');
    g.addColorStop(0.75, '#272b2e'); g.addColorStop(1, '#1c1f21');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    const rustCols = [[132,62,30], [96,44,22], [156,80,38], [26,20,18]];
    for (let i = 0; i < 34; i++) {
      const rx = x + hash(seed + i * 3.1) * w;
      const ry = y + hash(seed + i * 5.7) * h;
      const rr = 4 + hash(seed + i * 7.3) * 17;
      const col = rustCols[i % rustCols.length];
      const a = 0.20 + hash(seed + i * 9) * 0.24;
      const rg = ctx.createRadialGradient(rx, ry, 0, rx, ry, rr);
      rg.addColorStop(0, rgba(col, a));
      rg.addColorStop(0.55, rgba(col, a * 0.55));
      rg.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.ellipse(rx, ry, rr, rr * (0.45 + hash(seed + i) * 0.5), hash(seed + i * 2) * 3, 0, 7);
      ctx.fill();
    }
    // 细碎锈点与蚀坑
    for (let i = 0; i < 40; i++) {
      const px = x + hash(seed + 100 + i * 2.7) * w;
      const py = y + hash(seed + 100 + i * 6.3) * h;
      ctx.fillStyle = i % 3 ? 'rgba(28,16,10,0.34)' : 'rgba(150,74,34,0.3)';
      ctx.beginPath(); ctx.arc(px, py, 0.5 + hash(seed + i * 4) * 1.2, 0, 7); ctx.fill();
    }
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 18; i++) {
      const sx = x + hash(seed + 40 + i * 2.3) * w;
      const sy = y + hash(seed + 40 + i * 4.9) * h;
      const len = 9 + hash(seed + 60 + i) * 32;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(196,208,216,0.18)' : 'rgba(12,10,8,0.32)';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + len, sy + (hash(seed + i * 11) - 0.5) * 5); ctx.stroke();
    }
  }
  // 不规则铆钉排布（位置/间距带抖动，去除机械等距感）
  function rivetLine(ctx, x0, y0, x1, y1, step, seed) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    const n = Math.max(2, Math.floor(len / step));
    for (let i = 0; i <= n; i++) {
      const t = (i + (hash(seed + i * 3) - 0.5) * 0.22) / n;
      const jx = (hash(seed + i * 7) - 0.5) * 2.4, jy = (hash(seed + i * 11) - 0.5) * 2.4;
      rivet(ctx, x0 + dx * t + jx, y0 + dy * t + jy);
    }
  }
  // 单块钉上去的锈铁板：投影到墙面 + 参差边缘 + 厚度高光/暗底边 + 端头铆钉
  // 板与板之间留缝、露出底图木框，消除「整张纸贴上去」的平面感
  function ironStrip(ctx, x, y, w, h, seed) {
    const d = (n) => (hash(seed + n * 3.7) - 0.5) * 2.6;
    const p = [
      [x + d(1), y + d(2)], [x + w + d(3), y + d(4)],
      [x + w + d(5), y + h + d(6)], [x + d(7), y + h + d(8)]
    ];
    const path = (ox, oy) => {
      ctx.beginPath(); ctx.moveTo(p[0][0] + ox, p[0][1] + oy);
      for (let i = 1; i < 4; i++) ctx.lineTo(p[i][0] + ox, p[i][1] + oy);
      ctx.closePath();
    };
    // 投影到墙面/下方
    ctx.save(); path(2.4, 3.2); ctx.fillStyle = 'rgba(6,4,3,0.52)'; ctx.fill(); ctx.restore();
    // 板体锈铁纹（clip 到参差多边形）
    ctx.save(); path(0, 0); ctx.clip();
    rustIron(ctx, x - 4, y - 4, w + 8, h + 8, seed);
    // 金属斜向反光（区分铁与木）
    ctx.strokeStyle = 'rgba(200,214,224,0.16)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(x + w * 0.18, y + h); ctx.lineTo(x + w * 0.42, y); ctx.stroke();
    // 厚度：上/左受火光暖边、下/右暗底边
    ctx.strokeStyle = 'rgba(226,152,96,0.34)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(p[3][0], p[3][1]); ctx.lineTo(p[0][0], p[0][1]); ctx.lineTo(p[1][0], p[1][1]); ctx.stroke();
    ctx.strokeStyle = 'rgba(8,5,3,0.72)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p[1][0], p[1][1]); ctx.lineTo(p[2][0], p[2][1]); ctx.lineTo(p[3][0], p[3][1]); ctx.stroke();
    ctx.restore();
    // 端头铆钉
    if (w >= h) { rivet(ctx, p[0][0] + 6, (p[0][1] + p[3][1]) / 2); rivet(ctx, p[1][0] - 6, (p[1][1] + p[2][1]) / 2); }
    else { rivet(ctx, (p[0][0] + p[1][0]) / 2, p[0][1] + 6); rivet(ctx, (p[3][0] + p[2][0]) / 2, p[2][1] - 6); }
  }
  function woodGrain(ctx, x, y, w, h, seed, alpha) {
    ctx.save();
    ctx.strokeStyle = `rgba(28,16,8,${alpha || 0.16})`; ctx.lineWidth = 0.8;
    for (let i = 0; i < 4; i++) {
      const gy = y + 3 + (h - 6) * ((i + 0.5) / 4);
      ctx.beginPath(); ctx.moveTo(x + 2, gy);
      ctx.bezierCurveTo(x + w * 0.3, gy + (hash(seed + i) - 0.5) * 3, x + w * 0.7, gy + (hash(seed + i + 9) - 0.5) * 3, x + w - 2, gy);
      ctx.stroke();
    }
    ctx.restore();
  }
  function flame(ctx, x, y, s, now, seed) {
    const f = 0.72 + 0.28 * Math.sin(now * 0.014 + seed * 3);
    glow(ctx, x, y - s * 0.4, s * 3.4, [255, 96, 36], 0.32 * f);
    glow(ctx, x, y - s * 0.3, s * 1.6, [255, 178, 66], 0.35 * f);
    for (let i = 0; i < 3; i++) {
      const ox = (i - 1) * s * 0.55;
      const h = s * (1.1 + 0.45 * Math.sin(now * 0.02 + i * 2 + seed));
      ctx.fillStyle = i === 1 ? '#ff9b3d' : '#e85a28';
      ctx.beginPath();
      ctx.moveTo(x + ox - s * 0.45, y);
      ctx.quadraticCurveTo(x + ox - s * 0.2, y - h * 0.6, x + ox + Math.sin(now * 0.01 + i) * 3, y - h);
      ctx.quadraticCurveTo(x + ox + s * 0.3, y - h * 0.55, x + ox + s * 0.45, y);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#ffd984';
    ctx.beginPath(); ctx.ellipse(x, y - s * 0.28, s * 0.35, s * 0.5, 0, 0, 7); ctx.fill();
  }
  function barbedWire(ctx, x1, y1, x2, y2) {
    ctx.strokeStyle = 'rgba(96,104,112,0.75)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    const len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.floor(len / 12);
    for (let i = 1; i < n; i++) {
      const t = i / n, px = lerp(x1, x2, t), py = lerp(y1, y2, t);
      ctx.strokeStyle = 'rgba(140,148,156,0.7)'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(px - 2.5, py - 2.5); ctx.lineTo(px + 2.5, py + 2.5);
      ctx.moveTo(px + 2.5, py - 2.5); ctx.lineTo(px - 2.5, py + 2.5); ctx.stroke();
    }
  }
  function sandbags(ctx, x, y, cols, rows, w) {
    w = w || 22;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols - r; c++) {
        const bx = x + c * (w - 3) + r * (w / 2 - 1.5);
        const by = y + r * 9;
        fillRR(ctx, bx, by, w, 10, 4, r % 2 ? '#7a6c52' : '#8b7b5e');
        ctx.strokeStyle = 'rgba(40,32,22,0.5)'; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.fillStyle = 'rgba(255,240,210,0.08)';
        ctx.fillRect(bx + 2, by + 1, w - 4, 2);
      }
    }
  }
  function blood(ctx, x, y, rx, ry, seed) {
    ctx.fillStyle = 'rgba(96,16,14,0.48)';
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0.1, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(130,22,18,0.34)';
    ctx.beginPath(); ctx.ellipse(x + rx * 0.25, y - ry * 0.2, rx * 0.45, ry * 0.55, 0, 0, 7); ctx.fill();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = 'rgba(110,18,16,0.4)';
      ctx.beginPath(); ctx.arc(x + (hash(seed + i) - 0.5) * rx * 2.4, y + (hash(seed + i + 7) - 0.5) * ry * 3, 1 + hash(seed + i * 3) * 2.5, 0, 7); ctx.fill();
    }
  }
  function corpse(ctx, x, y, seed) {
    ctx.save(); ctx.translate(x, y); ctx.rotate((hash(seed) - 0.5) * 0.5);
    blood(ctx, 4, 3, 18, 5, seed);
    ctx.fillStyle = '#2b2b2e';
    rr(ctx, -14, -4, 24, 7, 3); ctx.fill();
    ctx.fillStyle = '#3a3a3c';
    ctx.beginPath(); ctx.arc(-17, -2, 4.5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#262629'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(8, -1); ctx.lineTo(19, -4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(-3, -10); ctx.stroke();
    ctx.restore();
  }
  // 瓦砾碎石堆（参考图地面特征）
  function rubble(ctx, x, y, w, h, seed, warm) {
    for (let i = 0; i < 9; i++) {
      const px = x + hash(seed + i * 3.1) * w;
      const py = y + hash(seed + i * 7.3) * h;
      const sz = 3 + hash(seed + i * 2.7) * 8;
      const v = Math.round(lerp(34, 92, hash(seed + i * 5.1)));
      ctx.fillStyle = warm ? `rgb(${v + 18},${v - 4},${v - 12})` : `rgb(${v},${v + 2},${v + 6})`;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + sz, py - sz * (0.2 + hash(seed + i) * 0.5));
      ctx.lineTo(px + sz * 0.9, py + sz * 0.5);
      ctx.lineTo(px - sz * 0.2, py + sz * 0.4);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.6; ctx.stroke();
    }
  }
  // 积水坑 + 火光倒影（参考图核心）
  function puddle(ctx, x, y, rx, ry, now, seed, warm) {
    const g = ctx.createLinearGradient(x, y - ry, x, y + ry);
    if (warm) {
      g.addColorStop(0, 'rgba(120,42,24,0.42)');
      g.addColorStop(0.5, 'rgba(225,96,38,0.34)');
      g.addColorStop(1, 'rgba(48,22,20,0.5)');
    } else {
      g.addColorStop(0, 'rgba(52,68,84,0.34)');
      g.addColorStop(1, 'rgba(24,30,38,0.42)');
    }
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill();
    // 火光倒影条纹
    if (warm) {
      for (let i = 0; i < 5; i++) {
        const sx = x + (hash(seed + i) - 0.5) * rx * 1.4;
        const w = 1 + hash(seed + i * 3) * 3;
        const flick = 0.3 + 0.35 * Math.sin(now * 0.008 + i + seed);
        ctx.fillStyle = `rgba(255,140,60,${flick})`;
        ctx.fillRect(sx, y - ry * 0.55 + hash(seed + i * 5) * ry, w, ry * (0.6 + hash(seed + i * 2) * 0.5));
      }
    }
    // 雨滴涟漪
    if (weather === 'rain' || weather === 'storm') {
      const phase = ((now * 0.002 + hash(seed) * 10) % 1);
      ctx.strokeStyle = 'rgba(200,220,240,0.28)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse(x + (hash(seed + 9) - 0.5) * rx, y, 3 + phase * rx * 0.35, 1 + phase * ry * 0.35, 0, 0, 7); ctx.stroke();
    }
  }

  /* ---------------- 天空 ---------------- */
  function drawSky(ctx, daylight, hour, now, disaster, ruinV, weatherV) {
    const wet = weatherV === 'rain' || weatherV === 'storm';
    const storm = weatherV === 'storm';
    // 随破败度上升，天空越发被烟尘与火光染红压暗
    const r = smooth(clamp(ruinV, 0, 1));
    const d = clamp(daylight * (1 - r * 0.55) * (wet ? 0.55 : 1), 0, 1);
    let top, mid, bot;
    if (disaster || r > 0.45) {
      const fire = clamp((r - 0.3) / 0.7, 0, 1);
      top = mix([10, 12, 20], [28, 22, 28], fire * 0.6);
      mid = mix([24, 24, 34], [78, 36, 30], fire * 0.78);
      bot = mix([48, 34, 36], [168, 66, 30], fire * 0.92);
      if (wet) {
        top = mix([10, 12, 20], [18, 22, 30], 0.5);
        mid = mix([30, 26, 30], [46, 36, 36], fire * 0.6);
        bot = mix([48, 34, 36], [140, 58, 30], fire * 0.75);
      }
      if (storm) {
        top = 'rgb(14,18,26)';
        mid = 'rgb(34,32,38)';
        bot = mix([52, 38, 36], [130, 52, 28], fire * 0.7);
      }
    } else {
      top = mix([8, 12, 22], [46, 56, 76], d);
      mid = mix([20, 24, 38], [88, 92, 102], d);
      bot = mix([40, 36, 48], [148, 128, 114], d);
      if (wet) {
        top = mix([10, 14, 24], [36, 44, 58], d);
        mid = mix([22, 28, 40], [66, 74, 84], d);
        bot = mix([36, 40, 48], [104, 104, 102], d);
      }
    }
    const g = ctx.createLinearGradient(0, 0, 0, 330);
    g.addColorStop(0, top); g.addColorStop(0.55, mid); g.addColorStop(1, bot);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 330);

    // 黄昏暖带
    if (!disaster && r < 0.45) {
      const dusk = clamp(1 - Math.abs(daylight - 0.2) * 3.0, 0, 1);
      if (dusk > 0.02) {
        const dg = ctx.createLinearGradient(0, 175, 0, 330);
        dg.addColorStop(0, 'rgba(224,120,64,0)');
        dg.addColorStop(1, `rgba(224,120,64,${0.34 * dusk})`);
        ctx.fillStyle = dg; ctx.fillRect(0, 175, W, 155);
      }
    }
    // 灾变后冲天火光把低云染红
    if (disaster || r > 0.4) {
      const fire = clamp((r - 0.3) / 0.7, 0, 1);
      const fg = ctx.createLinearGradient(0, 160, 0, 330);
      fg.addColorStop(0, 'rgba(220,66,30,0)');
      fg.addColorStop(1, `rgba(232,86,34,${(0.18 + fire * 0.26) * (wet ? 0.7 : 1)})`);
      ctx.fillStyle = fg; ctx.fillRect(0, 160, W, 170);
    }

    // 星空（晴夜、破败度低时）
    if (daylight < 0.45 && !disaster && r < 0.3 && !wet) {
      const sa = (0.45 - daylight) / 0.45 * (1 - r / 0.3);
      for (let i = 0; i < 60; i++) {
        const sx = hash(i * 3.1) * W, sy = hash(i * 7.7) * 200;
        const tw = 0.5 + 0.5 * Math.sin(now * 0.002 + i * 2.3);
        ctx.fillStyle = `rgba(220,230,245,${sa * (0.25 + tw * 0.5)})`;
        ctx.fillRect(sx, sy, 1, 1);
      }
    }
    // 血月 / 残阳
    const cx = disaster ? 742 : 90 + (hour / 24) * 720;
    const cy = disaster ? 92 : 96 - Math.sin((hour - 6) / 12 * Math.PI) * 46;
    if (disaster || r > 0.55) {
      const ma = clamp((r - 0.45) / 0.35, 0, 1);
      glow(ctx, cx, cy, 130 * ma, [220, 48, 36], 0.34 * ma);
      glow(ctx, cx, cy, 62 * ma, [255, 96, 56], 0.32 * ma);
      ctx.fillStyle = `rgba(200,65,50,${ma})`;
      ctx.beginPath(); ctx.arc(cx, cy, 30, 0, 7); ctx.fill();
      ctx.fillStyle = `rgba(70,16,14,${0.42 * ma})`;
      ctx.beginPath(); ctx.arc(cx - 8, cy - 6, 7, 0, 7); ctx.arc(cx + 9, cy + 5, 5, 0, 7); ctx.arc(cx + 3, cy - 12, 3.5, 0, 7); ctx.fill();
      ctx.strokeStyle = `rgba(255,140,96,${0.35 * ma})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, 30, 0, 7); ctx.stroke();
    } else if (daylight < 0.35 && !wet) {
      glow(ctx, cx, cy, 70, [200, 215, 240], (0.35 - daylight) * 0.5);
      ctx.fillStyle = `rgba(226,232,242,${clamp((0.4 - daylight) * 3, 0, 1)})`;
      ctx.beginPath(); ctx.arc(cx, cy, 15, 0, 7); ctx.fill();
      ctx.fillStyle = mix([20, 26, 40], [92, 106, 118], daylight);
      ctx.beginPath(); ctx.arc(cx + 6, cy - 4, 13, 0, 7); ctx.fill();
    } else if (!wet) {
      glow(ctx, cx, cy, 90, [255, 200, 130], 0.28 * daylight);
      ctx.fillStyle = 'rgba(255,224,170,0.85)';
      ctx.beginPath(); ctx.arc(cx, cy, 17, 0, 7); ctx.fill();
    }

    // 浓烟云层（随 ruin 变多变厚）
    const cloudN = Math.round(5 + r * 6);
    for (let i = 0; i < cloudN; i++) {
      const cx2 = ((now * 0.003 + i * 160) % (W + 280)) - 140;
      const cy2 = 32 + hash(i * 5.3) * 150;
      const cw = 100 + hash(i * 9.1) * 120;
      const cr = disaster ? 30 + daylight * 26 : 30 + daylight * 60 - r * 18;
      const cg = disaster ? 16 + daylight * 20 : 34 + daylight * 60 - r * 22;
      const cb = disaster ? 18 + daylight * 20 : 46 + daylight * 55 - r * 26;
      const alpha = (wet ? 0.52 : 0.26 + r * 0.22 + daylight * 0.1);
      ctx.fillStyle = `rgba(${Math.round(clamp(cr,10,255))},${Math.round(clamp(cg,8,255))},${Math.round(clamp(cb,10,255))},${alpha})`;
      ctx.beginPath();
      ctx.ellipse(cx2, cy2, cw, 16 + r * 7, 0, 0, 7);
      ctx.ellipse(cx2 + cw * 0.35, cy2 - 7, cw * 0.6, 13 + r * 5, 0, 0, 7);
      ctx.fill();
      if ((disaster || r > 0.4) && cy2 > 115) {
        ctx.fillStyle = `rgba(240,96,44,${(0.06 + r * 0.06) * (0.7 + 0.3 * Math.sin(now * 0.003 + i))})`;
        ctx.beginPath(); ctx.ellipse(cx2, cy2 + 10, cw * 0.8, 6, 0, 0, 7); ctx.fill();
      }
    }
  }

  /* ---------------- 冲天火柱与浓烟（参考图核心，位于小屋两侧可见区） ---------------- */
  function drawInferno(ctx, now, disaster, ruinV) {
    const power = disaster ? clamp(0.45 + ruinV * 0.55, 0, 1) : clamp((ruinV - 0.22) / 0.3, 0, 1) * 0.55;
    if (power <= 0.02) return;
    // 两侧可见的冲天火柱（中央被小屋遮挡，故放在小屋左右空隙）
    const columns = [[112, 316, 1.0], [788, 316, 1.1], [452, 316, 0.7]];
    for (let c = 0; c < columns.length; c++) {
      const [fx, base, sc] = columns[c];
      const p = power * sc;
      glow(ctx, fx, base - 90 * sc, 150 * p, [255, 96, 36], 0.4 * p);
      glow(ctx, fx, base - 24 * sc, 90 * p, [255, 178, 66], 0.48 * p);
      const tongues = Math.round(5 + p * 6);
      for (let i = 0; i < tongues; i++) {
        const ox = (i - tongues / 2) * (7 + hash(i * 3 + c) * 5);
        const h = (110 + hash(i * 7 + c) * 150) * p * (0.85 + 0.15 * Math.sin(now * 0.006 + i * 2 + c));
        const sway = Math.sin(now * 0.003 + i * 1.7 + c) * 11;
        const g = ctx.createLinearGradient(fx + ox, base, fx + ox + sway, base - h);
        g.addColorStop(0, `rgba(255,220,130,${0.9 * p})`);
        g.addColorStop(0.35, `rgba(255,120,42,${0.78 * p})`);
        g.addColorStop(1, 'rgba(210,50,24,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(fx + ox - 11, base);
        ctx.quadraticCurveTo(fx + ox - 7 + sway * 0.5, base - h * 0.55, fx + ox + sway, base - h);
        ctx.quadraticCurveTo(fx + ox + 9 + sway * 0.5, base - h * 0.5, fx + ox + 11, base);
        ctx.closePath(); ctx.fill();
      }
      // 螺旋上升的浓烟柱
      for (let i = 0; i < 20; i++) {
        const py = base - 45 - i * 14;
        const px = fx + Math.sin(now * 0.0005 + i * 0.45 + c) * (8 + i * 2.4) + i * 1.8;
        const a = (0.24 + power * 0.22) * (1 - i / 22);
        ctx.fillStyle = `rgba(${Math.round(34 + i)},${Math.round(26 + i * 0.6)},${Math.round(28 + i * 0.5)},${a})`;
        ctx.beginPath(); ctx.arc(px, py, (10 + i * 3.2) * (0.6 + power * 0.4), 0, 7); ctx.fill();
        if (i < 10) {
          ctx.fillStyle = `rgba(235,96,40,${0.14 * p * (1 - i / 11)})`;
          ctx.beginPath(); ctx.arc(px, py + 4, (7 + i * 2) * p, 0, 7); ctx.fill();
        }
      }
    }
  }

  /* ---------------- 城市天际线（随 ruin 破损加重） ---------------- */
  function drawSkyline(ctx, daylight, now, disaster, ruinV) {
    const r = smooth(ruinV);
    const far = [[0, 186, 58], [56, 146, 48], [100, 202, 62], [158, 168, 52],
      [206, 194, 46], [648, 178, 52], [696, 140, 56], [748, 190, 46], [790, 156, 58], [846, 182, 54]];
    for (let i = 0; i < far.length; i++) {
      const [x, top, w] = far[i];
      ctx.fillStyle = disaster ? mix([28, 18, 20], [64, 44, 42], daylight * 0.7) : mix([24, 30, 44], [88, 96, 106], daylight * (1 - r * 0.6));
      const collapse = r * hash(i * 11.3) * 26;
      ctx.fillRect(x, top + collapse, w, 315 - top - collapse);
      // 破损楼顶
      ctx.beginPath(); ctx.moveTo(x, top + collapse);
      for (let k = 0; k <= 4; k++) ctx.lineTo(x + k * w / 4, top - hash(i * 9 + k) * (4 + r * 18));
      ctx.lineTo(x + w, top + collapse + 4); ctx.closePath(); ctx.fill();
      if (hash(i * 4.7) > 0.5 && r < 0.85) ctx.fillRect(x + w * 0.3, top - 10, w * 0.3, 10);
      // 破损缺口
      if (r > 0.5 && hash(i * 6.7) > 0.45) {
        ctx.fillStyle = '#120e10';
        ctx.beginPath(); ctx.moveTo(x + w * 0.2, top + collapse);
        ctx.lineTo(x + w * 0.35, top + collapse + 18 * r);
        ctx.lineTo(x + w * 0.5, top + collapse); ctx.closePath(); ctx.fill();
      }
    }
    const near = [[0, 160, 72], [66, 112, 60], [122, 186, 48], [166, 136, 44],
      [700, 146, 50], [744, 104, 62], [800, 172, 55], [850, 126, 50]];
    for (let i = 0; i < near.length; i++) {
      const [x, top, w] = near[i];
      const dark = disaster ? mix([20, 14, 16], [50, 38, 36], daylight) : mix([16, 20, 30], [64, 68, 74], daylight * (1 - r * 0.6));
      const side = disaster ? mix([12, 9, 10], [38, 28, 26], daylight) : mix([12, 15, 23], [50, 54, 60], daylight);
      ctx.fillStyle = dark; ctx.fillRect(x, top, w, 315 - top);
      ctx.fillStyle = side; ctx.fillRect(x + w - 8, top, 8, 315 - top);
      ctx.fillStyle = dark;
      for (let k = 0; k < 3; k++) {
        if (hash(i * 13 + k) > 0.4) ctx.fillRect(x + 6 + k * (w / 3), top - 6 - hash(i + k) * (6 + r * 14), w / 4, 12);
      }
      // 天线 / 航空障碍红灯
      if (hash(i * 3.3) > 0.45 && r < 0.9) {
        ctx.strokeStyle = dark; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x + w * 0.6, top); ctx.lineTo(x + w * 0.6, top - 30); ctx.stroke();
        if (now % 1800 < 900) {
          glow(ctx, x + w * 0.6, top - 30, 10, [235, 60, 44], 0.55);
          ctx.fillStyle = '#ff5a44';
          ctx.beginPath(); ctx.arc(x + w * 0.6, top - 30, 2, 0, 7); ctx.fill();
        }
      }
      // 窗户：随 ruin 从温暖灯火 → 熄灭 → 燃烧火窗
      const litRatio = disaster ? 0.04 + r * 0.06 : 0.26 * (1 - r * 0.7);
      const burnRatio = disaster ? 0.02 + r * 0.1 : r * 0.06;
      for (let wy = top + 14; wy < 305; wy += 20) {
        for (let wx = x + 8; wx < x + w - 12; wx += 16) {
          const h = hash(wx * 3 + wy * 7 + i * 31);
          if (h < burnRatio) {
            const flick = 0.7 + 0.3 * Math.sin(now * 0.006 + h * 40);
            ctx.fillStyle = `rgba(255,110,40,${0.75 * flick})`;
            ctx.fillRect(wx, wy, 6, 9);
            glow(ctx, wx + 3, wy + 4, 13, [255, 100, 36], 0.24 * flick);
          } else if (h < litRatio + burnRatio && !disaster) {
            ctx.fillStyle = 'rgba(242,178,92,0.34)'; ctx.fillRect(wx, wy, 6, 9);
          } else {
            ctx.fillStyle = 'rgba(12,14,20,0.5)'; ctx.fillRect(wx, wy, 6, 9);
          }
        }
      }
    }
    // 断裂电缆
    ctx.strokeStyle = 'rgba(30,24,24,0.9)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, 236); ctx.quadraticCurveTo(70, 258, 140, 246); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(760, 240); ctx.quadraticCurveTo(830, 268, 900, 244); ctx.stroke();

    // 浓烟柱（随 ruin 逐个点燃）
    const stacks = [[92, 182, 1.3], [786, 170, 1.5], [722, 152, 1.0], [48, 200, 0.9], [610, 188, 0.8]];
    for (let s = 0; s < stacks.length; s++) {
      const [sx, base, sc] = stacks[s];
      const on = disaster || r > 0.35 + s * 0.1;
      if (!on) continue;
      const st = disaster ? 1 : clamp((r - 0.3 - s * 0.1) / 0.25, 0, 1);
      glow(ctx, sx, base, 44 * sc * st, [235, 92, 38], 0.3 * st);
      flame(ctx, sx, base + 4, 9 * sc * st, now, s);
      for (let i = 0; i < 11; i++) {
        const py = base - i * 15;
        const px = sx + Math.sin(now * 0.0004 + i * 0.6 + s) * (5 + i * 3) + i * 3.5;
        const a = (0.32 * st) * (1 - i / 12);
        ctx.fillStyle = `rgba(42,30,32,${a})`;
        ctx.beginPath(); ctx.arc(px, py, (7 + i * 2.8) * sc, 0, 7); ctx.fill();
      }
    }
  }

  /* ---------------- 街道 / 瓦砾 / 积水 / 火堆 ---------------- */
  function drawStreet(ctx, daylight, now, disaster, ruinV) {
    const r = smooth(ruinV);
    const wet = weather === 'rain' || weather === 'storm';
    ctx.fillStyle = mix([28, 28, 32], [82, 82, 82], daylight * (1 - r * 0.6));
    ctx.fillRect(0, 312, W, 10);
    const road = ctx.createLinearGradient(0, 322, 0, H);
    road.addColorStop(0, disaster ? mix([26, 22, 22], [58, 50, 48], daylight) : mix([20, 23, 30], [62, 64, 66], daylight * (1 - r * 0.6)));
    road.addColorStop(1, disaster ? mix([14, 10, 10], [36, 30, 28], daylight) : mix([12, 14, 20], [42, 44, 48], daylight));
    ctx.fillStyle = road; ctx.fillRect(0, 322, W, H - 322);
    // 路中线（破损）
    ctx.strokeStyle = `rgba(210,190,140,${0.1 + daylight * 0.08})`;
    ctx.lineWidth = 2; ctx.setLineDash([22, 20]);
    ctx.beginPath(); ctx.moveTo(0, 392); ctx.lineTo(W, 392); ctx.stroke();
    ctx.setLineDash([]);
    // 裂纹（随 ruin 增多）
    ctx.strokeStyle = 'rgba(0,0,0,0.34)'; ctx.lineWidth = 1;
    for (let i = 0; i < Math.round(6 + r * 14); i++) {
      const cx = hash(i * 6.7) * W, cy = 326 + hash(i * 2.3) * 120;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 12 + r * 14, cy + 4); ctx.lineTo(cx + 5, cy + 13 + r * 8); ctx.stroke();
    }
    // 瓦砾堆（随 ruin 叠加，参考图地面）
    if (r > 0.12) {
      const piles = [[20, 410, 120, 34, 1], [760, 400, 130, 40, 5], [70, 358, 90, 22, 11], [810, 366, 85, 24, 17], [150, 430, 90, 26, 23]];
      for (let i = 0; i < piles.length; i++) {
        const [px, py, pw, ph, sd] = piles[i];
        if (r > i * 0.16 + 0.06) rubble(ctx, px, py, pw, ph * clamp(r, 0, 1), sd, disaster);
      }
    }
    // 积水 + 火光倒影（雨天或破败后）
    if (wet || r > 0.25) {
      const warm = disaster || r > 0.5;
      puddle(ctx, 110, 434, 62, 11, now, 3, warm);
      puddle(ctx, 780, 428, 58, 10, now, 9, warm);
      puddle(ctx, 450, 448, 74, 9, now, 15, warm);
      if (r > 0.55) puddle(ctx, 240, 420, 40, 7, now, 21, warm);
    }
    // 血泊与尸体（随 ruin 出现）
    if (disaster || r > 0.65) {
      blood(ctx, 64, 424, 30, 8, 3);
      blood(ctx, 150, 388, 18, 5, 9);
      blood(ctx, 762, 412, 26, 7, 17);
      blood(ctx, 848, 376, 20, 6, 23);
      corpse(ctx, 74, 438, 4);
      corpse(ctx, 830, 428, 8);
      if (r > 0.75) corpse(ctx, 128, 404, 15);
    }
    // 路灯（随 ruin 歪斜、电弧）
    for (const lx of [95, 810]) {
      const tilt = r > 0.35 ? (lx < 400 ? -10 * r : 10 * r) : 0;
      ctx.strokeStyle = mix([40, 44, 52], [92, 96, 100], daylight * (1 - r * 0.5));
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(lx, 316); ctx.lineTo(lx + tilt, 236);
      ctx.lineTo(lx + tilt + (lx < 400 ? 18 : -18), 230); ctx.stroke();
      const flick = disaster ? (Math.sin(now * 0.03 + lx) > 0.4 ? 1 : 0) : (now % 3400 > 200 ? 1 : 0.2);
      if (flick && daylight < 0.6) {
        const hx = lx + tilt + (lx < 400 ? 18 : -18);
        glow(ctx, hx, 232, 46, disaster ? [255, 140, 70] : [242, 184, 96], 0.3 * flick);
        ctx.fillStyle = `rgba(255,220,150,${0.8 * flick})`;
        ctx.beginPath(); ctx.arc(hx, 232, 3, 0, 7); ctx.fill();
        if (disaster && Math.sin(now * 0.04 + lx) > 0.85) {
          ctx.strokeStyle = 'rgba(180,220,255,0.75)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(hx, 232); ctx.lineTo(hx - 8, 248); ctx.lineTo(hx + 4, 258); ctx.stroke();
        }
      }
    }
    drawCar(ctx, 42, 342, 1, daylight, disaster, 0, r);
    drawCar(ctx, 806, 346, -1, daylight, disaster, 1, r);
    // 燃烧路障（随 ruin 增多）
    const fires = disaster ? [[128, 404, 10], [778, 400, 9], [40, 386, 7]] : r > 0.55 ? [[128, 404, 7], [778, 400, 6]] : [];
    for (const [fx, fy, fs] of fires) {
      ctx.strokeStyle = '#3a2a1e'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(fx - 16, fy + 4); ctx.lineTo(fx + 16, fy - 2);
      ctx.moveTo(fx - 12, fy - 2); ctx.lineTo(fx + 14, fy + 4); ctx.stroke();
      flame(ctx, fx, fy, fs, now, fx);
    }
    // 铁丝网障碍
    for (const side of [0, 1]) {
      const bx = side ? 756 : 118;
      ctx.strokeStyle = '#4a4f54'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(bx, 375); ctx.lineTo(bx, 410); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bx + 46, 375); ctx.lineTo(bx + 46, 410); ctx.stroke();
      for (let r2 = 0; r2 < 3; r2++) barbedWire(ctx, bx, 380 + r2 * 10, bx + 46, 380 + r2 * 10);
    }
    for (const [bx, by] of [[162, 366], [742, 368]]) {
      ctx.fillStyle = mix([62, 62, 60], [116, 112, 104], daylight);
      ctx.fillRect(bx, by, 22, 12);
      ctx.fillStyle = '#c96a3a'; ctx.fillRect(bx + 6, by - 8, 8, 8);
      ctx.fillStyle = '#e8e2d4'; ctx.fillRect(bx + 7, by - 5, 6, 2);
    }
  }

  function drawCar(ctx, x, y, dir, daylight, disaster, seed, r) {
    ctx.save(); ctx.translate(x, y);
    if (dir < 0) ctx.scale(-1, 1);
    const burnt = disaster || r > 0.6;
    const body = burnt ? mix([24, 22, 22], [46, 40, 38], daylight) : mix([34, 38, 48], [86, 92, 98], daylight);
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath(); ctx.ellipse(30, 24, 36, 5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = body;
    rr(ctx, 0, 8, 62, 16, 4); ctx.fill();
    ctx.beginPath(); ctx.moveTo(12, 8); ctx.lineTo(20, -4); ctx.lineTo(44, -4); ctx.lineTo(52, 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = burnt ? '#151212' : mix([16, 22, 32], [52, 64, 74], daylight);
    ctx.beginPath(); ctx.moveTo(16, 7); ctx.lineTo(22, -1); ctx.lineTo(30, -1); ctx.lineTo(30, 7); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(33, 7); ctx.lineTo(33, -1); ctx.lineTo(42, -1); ctx.lineTo(48, 7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#121316';
    ctx.beginPath(); ctx.arc(15, 23, 6, 0, 7); ctx.arc(48, 23, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#5a6068';
    ctx.beginPath(); ctx.arc(15, 23, 2.4, 0, 7); ctx.arc(48, 23, 2.4, 0, 7); ctx.fill();
    if (burnt && seed === 0) flame(ctx, 32, 2, 6, __perf, 6);
    ctx.fillStyle = '#b84436'; ctx.fillRect(1, 12, 3, 5);
    ctx.restore();
  }
  let __perf = 0;

  /* ---------------- 灰烬 / 火星 / 血雾 ---------------- */
  function drawAsh(ctx, now, daylight, disaster, ruinV) {
    const n = Math.round(24 + ruinV * 26);
    for (let i = 0; i < n; i++) {
      const speed = 0.012 + hash(i * 2.1) * 0.026;
      const py = ((now * speed + hash(i * 5.9) * H) % (H + 20)) - 10;
      const px = ((hash(i * 9.4) * W + now * 0.006 + Math.sin(now * 0.001 + i) * 12) % W + W) % W;
      if ((disaster || ruinV > 0.5) && i % 3 === 0) {
        const ry = H - ((now * (0.03 + hash(i) * 0.03) + hash(i * 4) * H) % (H + 20));
        const rx = (hash(i * 8.7) * W + Math.sin(now * 0.002 + i) * 16 + W) % W;
        glow(ctx, rx, ry, 3.5, [255, 140, 56], 0.5);
        ctx.fillStyle = `rgba(255,190,100,${0.65 + 0.3 * Math.sin(now * 0.02 + i)})`;
        ctx.fillRect(rx, ry, 1.5, 1.5);
      } else {
        ctx.fillStyle = `rgba(${disaster ? 220 : 210},${disaster ? 180 : 206},${disaster ? 165 : 196},${0.12 + (1 - daylight) * 0.16})`;
        ctx.fillRect(px, py, 1.5, 1.5);
      }
    }
    const fog = ctx.createLinearGradient(0, 275, 0, 340);
    fog.addColorStop(0, disaster ? 'rgba(160,80,70,0)' : 'rgba(170,180,196,0)');
    fog.addColorStop(0.6, disaster ? `rgba(150,68,58,${0.08 + (1 - daylight) * 0.06})` : `rgba(170,180,196,${0.05 + (1 - daylight) * 0.05})`);
    fog.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fog; ctx.fillRect(0, 275, W, 65);
  }

  /* ---------------- 雨 / 雷暴 / 闪电（严格只发生在窗外） ---------------- */
  // 每一级封堵都保留大面积透明玻璃区 [x,y,w,h]，兑现「外面始终留在画里」：
  // 敞开整窗→半封上下钉板留中间大视野→全封加铁栅玻璃仍通透→加固钢板包边+防弹玻璃大观察窗
  function windowGlass(lv, wx, wy, ww, wh) {
    const gx = wx + 4, gy = wy + 4, gw = ww - 8, gh = wh - 8;
    if (lv === 0) return [gx, gy, gw, gh];
    if (lv === 1) return [gx + gw * 0.06, gy + gh * 0.20, gw * 0.88, gh * 0.60];
    if (lv === 2) return [gx + 5, gy + 5, gw - 10, gh - 10];
    return [gx + gw * 0.12, gy + gh * 0.14, gw * 0.76, gh * 0.72]; // lv>=3：中央防弹玻璃观察窗
  }
  // 当前封堵等级下「窗外可见」的矩形区域；雨、闪电、冷色压暗仅裁剪在此，屋内绝不落雨
  function windowOpenRects(lv) {
    const out = [];
    for (const [wx, wy, ww, wh] of [WIN_L, WIN_R]) out.push(windowGlass(lv, wx, wy, ww, wh));
    return out;
  }
  function clipRects(ctx, rects) {
    ctx.beginPath();
    for (const [x, y, w, h] of rects) ctx.rect(x, y, w, h);
    ctx.clip();
  }
  function drawRain(ctx, now, weatherV, daylight, lv, clipOverride) {
    if (weatherV !== 'rain' && weatherV !== 'storm') return;
    const storm = weatherV === 'storm';
    const rects = clipOverride || windowOpenRects(lv || 0);
    if (!rects.length) return;
    const n = storm ? 170 : 105;
    const slant = storm ? -5 : -3;
    ctx.save();
    clipRects(ctx, rects);
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const spd = (storm ? 0.95 : 0.72) + hash(i * 4.3) * 0.5;
      const len = (storm ? 18 : 12) + hash(i * 2.9) * 10;
      const y = ((now * spd + hash(i * 5.1) * (H + 60)) % (H + 60)) - 30;
      const x = ((hash(i * 9.7) * (W + 80) + now * (storm ? 0.24 : 0.14)) % (W + 80)) - 40;
      const a = (storm ? 0.42 : 0.30) * (0.6 + hash(i * 3.1) * 0.6);
      ctx.strokeStyle = `rgba(190,214,240,${a})`;
      ctx.lineWidth = storm ? 1.15 : 0.9;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + slant, y + len); ctx.stroke();
      // 窗外落地水花
      if (y > 230 && y < 290 && i % 9 === 0) {
        ctx.strokeStyle = `rgba(205,225,245,${a * 0.8})`; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(x + slant - 3, y + len); ctx.lineTo(x + slant + 3, y + len); ctx.stroke();
      }
    }
    // 阴雨冷色压暗：只压窗外，不糊屋里
    ctx.fillStyle = `rgba(24,36,52,${storm ? 0.14 : 0.08})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  function lightningAlpha(now, weatherV) {
    if (weatherV !== 'storm') return 0;
    const slot = Math.floor(now / 1700);
    const h = hash(slot * 13.7);
    if (h < 0.52) return 0;
    const p = (now % 1700) / 1700;
    if (p < 0.035) return 0.95;
    if (p > 0.055 && p < 0.08) return 0.7;
    if (p > 0.095 && p < 0.18) return 0.35 * (1 - (p - 0.095) / 0.085);
    return 0;
  }
  function drawLightning(ctx, now, weatherV, lv, clipOverride) {
    const a = lightningAlpha(now, weatherV);
    if (a <= 0.01) return;
    const slot = Math.floor(now / 1700);
    const x0 = 120 + hash(slot * 7.3) * 660;
    const rects = clipOverride || windowOpenRects(lv || 0);
    ctx.save();
    clipRects(ctx, rects);
    ctx.strokeStyle = `rgba(220,235,255,${0.85 * a})`;
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(180,210,255,0.9)'; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.moveTo(x0, 0);
    let px = x0, py = 0;
    for (let i = 1; i <= 7; i++) {
      px += (hash(slot * 19 + i * 3) - 0.5) * 42;
      py = i * 36;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
    // 分叉
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(px - 10, 180); ctx.lineTo(px - 32, 232); ctx.lineTo(px - 26, 268); ctx.stroke();
    // 闪电瞬间照亮窗外（室内仅受很淡的反射，不出现闪电穿过天花板）
    ctx.fillStyle = `rgba(190,215,250,${0.26 * a})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    ctx.fillStyle = `rgba(190,215,250,${0.04 * a})`;
    ctx.fillRect(0, 0, W, H);
  }

  /* ---------------- 丧尸群（四层景深，随时间由远及近越聚越多） ---------------- */
  function drawZombies(ctx, zeds, zedCount, daylight, now, phase, boards, ruinV, pressure) {
    const disaster = phase === 'disaster' || phase === 'victory';
    // 火海强度，与底图交叉淡入保持同步，用于给剪影打橙红逆光轮廓
    const fire = disaster ? 0.45 + 0.55 * smooth(clamp((ruinV - 0.40) / 0.32, 0, 1)) : 0;
    const press = clamp((pressure || 0) / 100, 0, 1);
    const dsBase = [0.58, 0.72, 0.88, 1.12];   // 四层景深缩放：越远越小
    const alphaBase = [0.62, 0.76, 0.88, 1];   // 四层景深雾化：越远越淡，但保留可辨识度
    const body = mix([22, 22, 26], [34, 32, 34], daylight);
    const cloth = mix([34, 30, 32], [48, 42, 42], daylight);
    const head = mix([46, 48, 46], [62, 60, 58], daylight);

    for (let i = 0; i < zedCount; i++) {
      const z = zeds[i];
      if (!z) continue;
      const depth = z.depth || 1;
      const ds = dsBase[depth] * (z.size || 1) * (disaster ? 1.06 : 1);
      const alpha = alphaBase[depth];
      const driftAmp = depth === 3 ? 10 : depth === 2 ? 14 : depth === 1 ? 20 : 26;
      const drift = Math.sin(now * 0.0005 * z.speed + z.phase) * driftAmp;
      // 近景随尸压往小屋墙边挤，越压越贴
      const pressPush = depth === 3 ? press * 14 * -z.side : 0;
      const zx = z.side < 0
        ? clamp(z.x + drift + pressPush, 6, 170)
        : clamp(z.x + drift + pressPush, 750, 896);
      const zy = z.y;
      const sway = Math.sin(now * 0.003 * z.speed + z.phase) * 3.5;
      const step = Math.sin(now * 0.004 * z.speed + z.phase) * 3.5;
      const pose = z.pose || 0;
      const dir = z.side < 0 ? 1 : -1;   // 朝向小屋
      const rim = fire * (depth === 0 ? 0.35 : depth === 1 ? 0.55 : depth === 2 ? 0.78 : 1);
      const rimCol = `rgba(255,132,66,${(0.12 + 0.28 * fire) * (depth === 0 ? 0.55 : 1)})`;

      ctx.save();
      ctx.globalAlpha = alpha;

      // 地面阴影
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath(); ctx.ellipse(zx, zy + 27 * ds, 12 * ds, 3.2, 0, 0, 7); ctx.fill();
      // 蹒跚双腿
      ctx.strokeStyle = body; ctx.lineWidth = 3.8 * ds; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(zx - 2, zy + 12 * ds); ctx.lineTo(zx - 4 + step, zy + 27 * ds); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(zx + 2, zy + 12 * ds); ctx.lineTo(zx + 4 - step, zy + 27 * ds); ctx.stroke();

      // 躯干：姿态决定前倾程度，火海方向打逆光轮廓
      ctx.save();
      ctx.translate(zx + sway * 0.3, zy + 2 * ds);
      ctx.rotate(dir * (pose === 2 ? 0.27 : 0.14) + sway * 0.012);
      ctx.fillStyle = cloth;
      rr(ctx, -6 * ds, -14 * ds, 12 * ds, 26 * ds, 3); ctx.fill();
      if (disaster) {
        ctx.fillStyle = 'rgba(122,24,18,0.55)';
        ctx.beginPath(); ctx.ellipse(2 * ds, 2 * ds, 3.5 * ds, 5 * ds, 0.3, 0, 7); ctx.fill();
      }
      // 破烂衣摆
      ctx.beginPath(); ctx.moveTo(-6 * ds, 10 * ds); ctx.lineTo(-4 * ds, 16 * ds);
      ctx.lineTo(-1 * ds, 11 * ds); ctx.lineTo(2 * ds, 16 * ds); ctx.lineTo(6 * ds, 10 * ds); ctx.fill();
      if (rim > 0.05) {
        ctx.strokeStyle = rimCol; ctx.lineWidth = 1.0 * ds;
        ctx.beginPath();
        ctx.moveTo(-dir * 6 * ds, -13 * ds);
        ctx.lineTo(-dir * 6 * ds, -2 * ds);
        ctx.stroke();
      }
      ctx.restore();

      // 头 + 逆光弧
      const hx = zx + sway * 0.5 + dir * 2 * ds;
      const hy = zy - 16 * ds;
      ctx.fillStyle = head;
      ctx.beginPath(); ctx.arc(hx, hy, 5.8 * ds, 0, 7); ctx.fill();
      if (disaster) {
        ctx.fillStyle = '#3a0f0e';
        ctx.beginPath(); ctx.ellipse(hx + dir * 2.5 * ds, hy + 2.5 * ds, 2 * ds, 1.5 * ds, 0, 0, 7); ctx.fill();
      }
      if (rim > 0.05) {
        ctx.strokeStyle = rimCol; ctx.lineWidth = 1.2 * ds;
        ctx.beginPath();
        if (z.side < 0) ctx.arc(hx, hy, 5.8 * ds, Math.PI * 0.5, Math.PI * 1.5);
        else ctx.arc(hx, hy, 5.8 * ds, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.stroke();
      }
      // 暗处 / 灾变后亮起的红眼（尺寸设下限，远景也一眼可辨，数量递进更直观）
      if (daylight < 0.55 || disaster) {
        const ea = clamp((0.6 - daylight) * 1.8, 0.3, 1) * (depth === 0 ? 0.7 : depth === 1 ? 0.85 : 1);
        const er = Math.max(1.15, 1.4 * ds);
        glow(ctx, hx + dir * 2 * ds, hy, Math.max(5, 7 * ds), [235, 60, 48], 0.5 * ea);
        ctx.fillStyle = `rgba(255,70,56,${ea})`;
        ctx.beginPath(); ctx.arc(hx + dir * 2 * ds, hy, er, 0, 7); ctx.fill();
      }

      // 手臂：抓挠 / 前伸 / 拍打随机姿态
      let armLift = 0;
      if (pose === 1) armLift = -9 * ds + Math.sin(now * 0.006 + z.phase) * 4 * ds;
      else if (pose === 3) armLift = -16 * ds + Math.abs(Math.sin(now * 0.009 + z.phase)) * 10 * ds;
      ctx.strokeStyle = body; ctx.lineWidth = 3.2 * ds;
      ctx.beginPath();
      ctx.moveTo(zx + dir * 5 * ds, zy - 4 * ds);
      ctx.lineTo(zx + dir * 16 * ds, zy - 6 * ds + sway + armLift * 0.6);
      ctx.lineTo(zx + dir * 22 * ds, zy - 3 * ds + sway * 1.2 + armLift);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(zx - dir * 3 * ds, zy - 4 * ds);
      ctx.lineTo(zx + dir * 6 * ds, zy - 2 * ds + sway * 0.8 + armLift * 0.4);
      ctx.stroke();

      // 近景贴墙者拍打、抓挠出血
      if (depth === 3 && disaster) {
        const near = (z.side < 0 && zx > 134) || (z.side > 0 && zx < 786);
        if (near && Math.sin(now * 0.008 + z.phase) > 0.7) {
          const ax = zx + dir * 22 * ds, ay = zy - 3 * ds + sway * 1.2 + armLift;
          glow(ctx, ax, ay, 6, [220, 60, 48], 0.4);
          ctx.fillStyle = 'rgba(230,70,56,0.75)';
          ctx.beginPath(); ctx.arc(ax, ay, 2.4, 0, 7); ctx.fill();
        }
      }
      ctx.restore();

      // 窗上血手印（未钉木板时更明显，不受远景雾化影响）
      if (depth === 3 && disaster && boards === 0 && i % 3 === 0) {
        const wx = z.side < 0 ? 204 + (i % 3) * 28 : 640 + (i % 3) * 26;
        ctx.fillStyle = 'rgba(150,32,28,0.5)';
        ctx.beginPath(); ctx.ellipse(wx, 262 + (i % 2) * 16, 4, 5.5, 0.2, 0, 7); ctx.fill();
        for (let f = -1; f <= 1; f++) ctx.fillRect(wx + f * 2.5 - 0.6, 254 + (i % 2) * 16, 1.2, 4);
      }
    }
  }

  /* ---------------- 小屋外壳（精细堡垒） ---------------- */
  function drawHouseShell(ctx, daylight, now, ruinV) {
    const disaster = S.phase === 'disaster' || S.phase === 'victory';
    // 落地阴影
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(RX - 12, RY + 8, RW + 24, RH + 6);

    // 屋顶桁架与檐口（先画椽子）
    ctx.fillStyle = '#2c231d';
    ctx.fillRect(RX - 24, RY, RW + 48, 6);
    ctx.strokeStyle = '#1a1410'; ctx.lineWidth = 1;
    for (let x = RX - 16; x < RX + RW + 20; x += 18) {
      ctx.beginPath(); ctx.moveTo(x, RY); ctx.lineTo(x, RY + 6); ctx.stroke();
    }
    // 屋顶（波纹铁皮 + 补丁 + 破损）
    const roofG = ctx.createLinearGradient(0, RY - 42, 0, RY + 4);
    roofG.addColorStop(0, disaster ? '#4a3836' : '#4a3d38');
    roofG.addColorStop(1, '#261f1e');
    ctx.fillStyle = roofG;
    ctx.beginPath();
    ctx.moveTo(RX - 22, RY + 4); ctx.lineTo(RX + RW / 2, RY - 42); ctx.lineTo(RX + RW + 22, RY + 4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6b584d'; ctx.lineWidth = 2.5; ctx.stroke();
    // 铁皮瓦楞线
    ctx.strokeStyle = 'rgba(0,0,0,0.26)'; ctx.lineWidth = 1;
    for (let i = 1; i < 16; i++) {
      const t = i / 16;
      ctx.beginPath(); ctx.moveTo(RX + RW / 2, RY - 42 + t * 4); ctx.lineTo(RX - 22 + t * (RW / 2 + 22), RY + 4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(RX + RW / 2, RY - 42 + t * 4); ctx.lineTo(RX + RW + 22 - t * (RW / 2 + 22), RY + 4); ctx.stroke();
    }
    // 屋顶补丁铁皮（手工加固的痕迹）
    ctx.fillStyle = '#5c6468';
    ctx.beginPath(); ctx.moveTo(RX + 95, RY - 25); ctx.lineTo(RX + 145, RY - 14); ctx.lineTo(RX + 145, RY - 2); ctx.lineTo(RX + 95, RY - 10); ctx.closePath(); ctx.fill();
    for (let k = 0; k < 3; k++) rivet(ctx, RX + 102 + k * 16, RY - 18 + k * 3);
    ctx.fillStyle = '#6a5a4a';
    ctx.beginPath(); ctx.moveTo(RX + 360, RY - 24); ctx.lineTo(RX + 408, RY - 12); ctx.lineTo(RX + 408, RY - 2); ctx.lineTo(RX + 360, RY - 12); ctx.closePath(); ctx.fill();
    for (let k = 0; k < 3; k++) nail(ctx, RX + 366 + k * 16, RY - 18 + k * 3);
    // 屋檐铁丝网
    barbedWire(ctx, RX - 20, RY + 2, RX + RW + 20, RY + 2);
    // 屋檐排水槽
    ctx.fillStyle = '#3a4146'; ctx.fillRect(RX - 22, RY + 2, RW + 44, 3);
    // 烟囱（砖砌纹理）
    ctx.fillStyle = '#3e3430'; ctx.fillRect(RX + 70, RY - 50, 20, 32);
    ctx.fillStyle = '#6b584d'; ctx.fillRect(RX + 67, RY - 53, 26, 5);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.8;
    for (let by = RY - 46; by < RY - 20; by += 6) {
      ctx.beginPath(); ctx.moveTo(RX + 70, by); ctx.lineTo(RX + 90, by); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(RX + 80, by); ctx.lineTo(RX + 80, by + 6); ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const py = RY - 56 - i * 13 - ((now * 0.01) % 13);
      const px = RX + 80 + Math.sin(now * 0.001 + i) * (3 + i * 2);
      ctx.fillStyle = `rgba(180,175,170,${0.16 * (1 - i / 6)})`;
      ctx.beginPath(); ctx.arc(px, py, 4 + i * 2.5, 0, 7); ctx.fill();
    }
    // 屋顶水箱 / 天线（末世改造感）
    ctx.fillStyle = '#4a5256'; ctx.fillRect(RX + 430, RY - 44, 26, 22);
    ctx.fillStyle = '#6a7478'; ctx.fillRect(RX + 428, RY - 46, 30, 4);
    ctx.strokeStyle = '#3c4448'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(RX + 443, RY - 46); ctx.lineTo(RX + 443, RY - 62); ctx.stroke();
    // 屋顶晾晒的布条
    ctx.strokeStyle = '#5a5248'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(RX + 220, RY - 26); ctx.lineTo(RX + 320, RY - 12); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = ['#6d5a4c', '#4a5c68', '#7a6b58'][i];
      const bx = RX + 238 + i * 28, by = RY - 23 + i * 3;
      ctx.fillRect(bx, by, 14, 12 + Math.sin(now * 0.002 + i) * 1.5);
    }

    // 屋内后墙（暖色 + 墙裙 + 砖纹）
    const wall = ctx.createLinearGradient(0, RY, 0, RY + RH);
    wall.addColorStop(0, '#2e2722'); wall.addColorStop(1, '#3b2e25');
    ctx.fillStyle = wall; ctx.fillRect(RX, RY, RW, RH);
    ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 1;
    for (let x = RX + 18; x < RX + RW; x += 26) {
      ctx.beginPath(); ctx.moveTo(x, RY); ctx.lineTo(x, 410); ctx.stroke();
    }
    // 木墙裙（下半部更深）
    ctx.fillStyle = 'rgba(40,28,20,0.45)'; ctx.fillRect(RX, 330, RW, 80);
    ctx.fillStyle = '#5a4230'; ctx.fillRect(RX, 328, RW, 3);
    // 横梁 + 斜撑
    ctx.fillStyle = '#4a382c'; ctx.fillRect(RX, RY + 48, RW, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(RX, RY + 56, RW, 3);
    for (const sx of [RX + 40, RX + RW - 40]) {
      ctx.strokeStyle = '#4a382c'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(sx, RY + 56); ctx.lineTo(sx + (sx < RX + RW / 2 ? 26 : -26), RY + 96); ctx.stroke();
    }
    // 木地板
    const floor = ctx.createLinearGradient(0, 410, 0, 430);
    floor.addColorStop(0, '#4a3626'); floor.addColorStop(1, '#2d2017');
    ctx.fillStyle = floor; ctx.fillRect(RX, 410, RW, 20);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
    for (let x = RX; x < RX + RW; x += 26) { ctx.beginPath(); ctx.moveTo(x, 410); ctx.lineTo(x - 6, 430); ctx.stroke(); }
    ctx.fillStyle = '#5c4532'; ctx.fillRect(RX, 406, RW, 4);
    // 地毯（家的温度）
    ctx.fillStyle = 'rgba(120,66,48,0.45)';
    ctx.beginPath(); ctx.moveTo(410, 412); ctx.lineTo(520, 412); ctx.lineTo(534, 428); ctx.lineTo(396, 428); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(200,150,100,0.25)'; ctx.lineWidth = 1; ctx.stroke();

    drawWallDecor(ctx, now);
  }

  function drawWallDecor(ctx, now) {
    // 挂历（红圈标着十小时）
    ctx.fillStyle = '#d8d0be'; ctx.fillRect(352, 174, 26, 32);
    ctx.fillStyle = '#8c3b32'; ctx.fillRect(352, 174, 26, 8);
    ctx.fillStyle = '#3a3430'; ctx.font = '7px monospace'; ctx.textAlign = 'center';
    ctx.fillText('10', 365, 196);
    ctx.strokeStyle = '#c8453a'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(365, 194, 7, 0, 7); ctx.stroke();
    // 钉在墙上的前世笔记
    ctx.save(); ctx.translate(392, 180); ctx.rotate(-0.06);
    ctx.fillStyle = '#e2d8bf'; ctx.fillRect(0, 0, 24, 28);
    ctx.fillStyle = '#9a8f78';
    for (let i = 0; i < 4; i++) ctx.fillRect(3, 6 + i * 5, 18 - (i % 2) * 5, 1);
    nail(ctx, 12, 3);
    ctx.restore();
    // 挂在墙上的武器 / 撬棍 / 猎枪
    ctx.strokeStyle = '#7a8288'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(548, 178); ctx.lineTo(548, 208); ctx.stroke();
    ctx.fillStyle = '#6b4a32'; ctx.fillRect(544, 176, 8, 3);
    ctx.strokeStyle = '#9aa4ad'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(566, 178); ctx.lineTo(566, 202); ctx.stroke();
    ctx.beginPath(); ctx.arc(566, 175, 4, 0, 7); ctx.stroke();
    // 墙角水桶
    ctx.fillStyle = '#5a6670'; ctx.fillRect(308, 392, 14, 18);
    ctx.fillStyle = '#6ea8d8'; ctx.fillRect(310, 394, 10, 3);
    ctx.strokeStyle = '#8a96a2'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(315, 392, 7, Math.PI, 0); ctx.stroke();
    // 墙上相框（一家人，回不去的从前）
    ctx.fillStyle = '#7a5b3c'; ctx.fillRect(598, 172, 30, 24);
    ctx.fillStyle = '#2c3a44'; ctx.fillRect(601, 175, 24, 18);
    ctx.fillStyle = '#c9b596';
    ctx.beginPath(); ctx.arc(610, 183, 2.4, 0, 7); ctx.arc(618, 183, 2.2, 0, 7); ctx.fill();
    ctx.fillRect(607, 186, 6, 6); ctx.fillRect(615, 186, 5, 6);
    // 挂锁与钥匙
    ctx.strokeStyle = '#9aa4ad'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(640, 184, 3, 0, 7); ctx.stroke();
    // 屋内应急物资箱（角落堆叠）
    ctx.fillStyle = '#6a5a42'; ctx.fillRect(186, 392, 26, 18);
    ctx.strokeStyle = '#4a3c2a'; ctx.lineWidth = 1; ctx.strokeRect(186, 392, 26, 18);
    ctx.fillStyle = '#8a7858'; ctx.fillRect(190, 386, 18, 6);
    ctx.fillStyle = '#c9a24b'; ctx.fillRect(196, 398, 6, 3);
    // 餐桌与椅子（生活感）
    ctx.fillStyle = '#6b4d34'; ctx.fillRect(432, 396, 46, 5);
    ctx.fillStyle = '#4e3826'; ctx.fillRect(437, 401, 4, 16); ctx.fillRect(469, 401, 4, 16);
    ctx.fillStyle = '#8a6b4a'; ctx.fillRect(424, 404, 10, 3); ctx.fillRect(476, 404, 10, 3);
    // 桌上搪瓷杯
    ctx.fillStyle = '#c8c4b8'; ctx.fillRect(448, 391, 6, 5);
    ctx.fillStyle = '#3a6a8a'; ctx.fillRect(448, 391, 6, 1.4);
  }

  /* ---------------- 灯光与氛围 ---------------- */
  function drawLighting(ctx, lit, lampLv, now, daylight, weatherV) {
    if (lit) {
      const lx = 465, ly = 222;
      const strength = lampLv >= 2 ? 0.55 : 0.45;
      const cone = ctx.createLinearGradient(lx, ly, lx, 415);
      cone.addColorStop(0, `rgba(255,205,120,${strength * 0.6})`);
      cone.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = cone;
      ctx.beginPath(); ctx.moveTo(lx - 8, ly); ctx.lineTo(lx + 8, ly);
      ctx.lineTo(lx + 175, 415); ctx.lineTo(lx - 175, 415); ctx.closePath(); ctx.fill();
      glow(ctx, lx, 285, 310, [255, 186, 96], strength * 0.68);
      glow(ctx, 190, 275, 125, [242, 169, 75], 0.24);
      glow(ctx, 700, 275, 125, [242, 169, 75], 0.24);
      for (let i = 0; i < 20; i++) {
        const px = lx + (hash(i * 4.3) - 0.5) * 220;
        const py = ly + ((now * 0.008 + hash(i * 7.1) * 190) % 190);
        ctx.fillStyle = `rgba(255,224,160,${0.12 + hash(i) * 0.2})`;
        ctx.beginPath(); ctx.arc(px, py, 0.8 + hash(i * 2) * 0.9, 0, 7); ctx.fill();
      }
    } else {
      const cold = ctx.createRadialGradient(250, 265, 10, 250, 265, 160);
      cold.addColorStop(0, `rgba(120,150,190,${0.1 + (1 - daylight) * 0.08})`);
      cold.addColorStop(1, 'rgba(120,150,190,0)');
      ctx.fillStyle = cold; ctx.fillRect(RX, RY, RW, RH);
      ctx.fillStyle = 'rgba(6,10,18,0.44)'; ctx.fillRect(RX, RY, RW, RH);
    }
  }

  /* ---------------- 墙体（挖门窗 + 精细砖石与管线） ---------------- */
  function drawWalls(ctx, ruinV) {
    const disaster = S.phase === 'disaster' || S.phase === 'victory';
    const wallG = ctx.createLinearGradient(0, RY, 0, 430);
    wallG.addColorStop(0, '#4a4039'); wallG.addColorStop(1, '#302822');
    ctx.fillStyle = wallG;
    ctx.fillRect(RX, RY, RW, 60);
    ctx.fillRect(RX, 215, 22, 195);
    ctx.fillRect(310, 215, 115, 195);
    ctx.fillRect(490, 215, 150, 195);
    ctx.fillRect(745, 215, 22, 195);
    ctx.fillRect(197, 200, 113, 20);
    ctx.fillRect(197, 310, 113, 100);
    ctx.fillRect(635, 200, 110, 20);
    ctx.fillRect(635, 310, 110, 100);
    // 石砌基座
    const baseG = ctx.createLinearGradient(0, 370, 0, 410);
    baseG.addColorStop(0, '#4a4642'); baseG.addColorStop(1, '#34302c');
    ctx.fillStyle = baseG;
    ctx.fillRect(RX, 370, 22, 40);
    ctx.fillRect(310, 370, 115, 40);
    ctx.fillRect(490, 370, 150, 40);
    ctx.fillRect(745, 370, 22, 40);
    ctx.fillRect(197, 370, 113, 40);
    ctx.fillRect(635, 370, 110, 40);
    // 石块错缝
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 1;
    for (let bx = RX; bx < RX + RW; bx += 24) {
      ctx.beginPath(); ctx.moveTo(bx, 370); ctx.lineTo(bx, 410); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(RX, 390); ctx.lineTo(RX + RW, 390); ctx.stroke();
    for (let bx = RX + 12; bx < RX + RW; bx += 24) {
      ctx.beginPath(); ctx.moveTo(bx, 370); ctx.lineTo(bx, 390); ctx.stroke();
    }
    // 角落加固角铁
    ctx.fillStyle = '#565e64';
    for (const cx of [RX, RX + RW - 8]) {
      ctx.fillRect(cx, RY, 8, 50);
      ctx.fillRect(cx, 360, 8, 50);
      for (let k = 0; k < 3; k++) rivet(ctx, cx + 4, RY + 10 + k * 14), rivet(ctx, cx + 4, 368 + k * 14);
    }
    // 外墙砖缝（细砖纹 + 斑驳）
    ctx.strokeStyle = 'rgba(0,0,0,0.14)'; ctx.lineWidth = 1;
    for (let y = RY + 12; y < 370; y += 14) {
      ctx.beginPath(); ctx.moveTo(RX, y); ctx.lineTo(RX + RW, y); ctx.stroke();
      const off = (Math.floor(y / 14) % 2) * 14;
      for (let x = RX + off; x < RX + RW; x += 28) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 14); ctx.stroke();
      }
    }
    // 外露管线（沿墙的落水管与电线管）
    ctx.strokeStyle = '#3a4146'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(RX + 22, RY + 4); ctx.lineTo(RX + 22, 410); ctx.stroke();
    ctx.strokeStyle = '#6b737a'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(RX + 21, RY + 4); ctx.lineTo(RX + 21, 410); ctx.stroke();
    for (let y = RY + 20; y < 400; y += 32) {
      ctx.strokeStyle = '#2e3438'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(RX + 18, y); ctx.lineTo(RX + 26, y); ctx.stroke();
    }
    // 电表箱
    ctx.fillStyle = '#4d565c'; ctx.fillRect(524, 244, 18, 24);
    ctx.strokeStyle = '#2c3236'; ctx.lineWidth = 1; ctx.strokeRect(524, 244, 18, 24);
    ctx.fillStyle = '#8a949c'; ctx.fillRect(528, 248, 10, 6);
    // 斑驳污渍（随 ruin 加重）
    if (ruinV > 0.25) {
      for (let i = 0; i < 12; i++) {
        const sx = RX + hash(i * 4.3) * RW, sy = RY + hash(i * 8.1) * 240;
        ctx.fillStyle = `rgba(20,14,12,${0.06 + ruinV * 0.08})`;
        ctx.beginPath(); ctx.ellipse(sx, sy, 8 + hash(i) * 20, 4 + hash(i * 3) * 10, 0, 0, 7); ctx.fill();
      }
    }
    // 弹孔与血迹（灾变后 / 高破败度）
    if (disaster || ruinV > 0.6) {
      for (const [hx, hy] of [[332, 262], [520, 240], [705, 342], [206, 350]]) {
        ctx.fillStyle = 'rgba(14,12,12,0.8)';
        ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(120,30,24,0.4)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(hx, hy, 4.5, 0, 7); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(120,22,18,0.32)';
      ctx.beginPath(); ctx.ellipse(498, 392, 7, 14, 0.1, 0, 7); ctx.fill();
    }
    // 靠墙的木梯与木板（改造痕迹）
    ctx.strokeStyle = '#6b5138'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(320, 410); ctx.lineTo(336, 348); ctx.moveTo(334, 410); ctx.lineTo(350, 348); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const t = i / 4, y = 400 - t * 48;
      ctx.beginPath(); ctx.moveTo(322 + t * 14, y); ctx.lineTo(336 + t * 14, y); ctx.stroke();
    }
  }

  /* ---------------- 窗户 ---------------- */
  function drawWindow(ctx, x, y, w, h, side, lit, daylight, now) {
    const lv = S.build.boards;
    const disaster = S.phase === 'disaster' || S.phase === 'victory';
    // 窗洞阴影与石窗楣
    ctx.fillStyle = '#241d18'; ctx.fillRect(x - 5, y - 5, w + 10, h + 10);
    ctx.fillStyle = '#5c534a'; ctx.fillRect(x - 7, y - 9, w + 14, 6);
    ctx.strokeStyle = '#7a6e60'; ctx.lineWidth = 1; ctx.strokeRect(x - 7, y - 9, w + 14, 6);

    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const outside = ctx.createLinearGradient(0, y, 0, y + h);
    if (disaster || ruin > 0.45) {
      outside.addColorStop(0, mix([46, 18, 20], [86, 48, 42], daylight));
      outside.addColorStop(0.65, mix([64, 26, 22], [96, 54, 44], daylight));
      outside.addColorStop(1, mix([30, 16, 16], [52, 34, 30], daylight));
    } else {
      outside.addColorStop(0, mix([16, 22, 36], [96, 108, 120], daylight));
      outside.addColorStop(0.65, mix([24, 28, 40], [110, 112, 110], daylight));
      outside.addColorStop(1, mix([16, 19, 26], [58, 60, 62], daylight));
    }
    ctx.fillStyle = outside; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = (disaster || ruin > 0.45) ? mix([22, 14, 16], [52, 34, 32], daylight) : mix([14, 18, 28], [70, 76, 84], daylight);
    ctx.fillRect(x + 4, y + 30, 26, h - 30);
    ctx.fillRect(x + w - 32, y + 18, 28, h - 18);
    const showOut = disaster || S.time > 540;
    if (showOut) {
      const zc = clamp(Math.round(1 + S.pressure / 18), 1, 3);
      for (let i = 0; i < zc; i++) {
        const zx = x + 18 + i * 34 + Math.sin(now * 0.0008 + i * 2 + side.length) * 8;
        const zy = y + 56 + (i % 2) * 10;
        const sway = Math.sin(now * 0.003 + i) * 2;
        ctx.fillStyle = 'rgba(16,14,16,0.92)';
        ctx.beginPath(); ctx.arc(zx + sway, zy - 12, 5.5, 0, 7); ctx.fill();
        rr(ctx, zx - 5 + sway * 0.4, zy - 6, 10, 22, 2); ctx.fill();
        ctx.strokeStyle = 'rgba(16,14,16,0.92)'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(zx + 4, zy - 2); ctx.lineTo(zx + 12, zy - 8 + sway); ctx.stroke();
        if (daylight < 0.55 || disaster) {
          glow(ctx, zx + sway + 2, zy - 12, 5, [235, 60, 48], 0.5);
          ctx.fillStyle = 'rgba(255,70,56,0.9)';
          ctx.beginPath(); ctx.arc(zx + sway + 2, zy - 12, 1.1, 0, 7); ctx.fill();
        }
        if (Math.sin(now * 0.007 + i * 3) > 0.55) {
          ctx.fillStyle = 'rgba(150,32,28,0.55)';
          ctx.beginPath(); ctx.ellipse(zx + 10, zy - 8, 4, 5, 0.2, 0, 7); ctx.fill();
        }
      }
    }
    ctx.fillStyle = 'rgba(220,235,250,0.07)';
    ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.lineTo(x + 32, y);
    ctx.lineTo(x + 12, y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.fill();
    if (lit) { ctx.fillStyle = 'rgba(242,169,75,0.12)'; ctx.fillRect(x, y, w, h); }
    if (lv >= 2) { ctx.fillStyle = 'rgba(10,14,20,0.55)'; ctx.fillRect(x, y, w, h); }
    ctx.restore();

    if (lv === 0) {
      // 铁栅 + 木窗棂
      ctx.strokeStyle = '#2a2c30'; ctx.lineWidth = 1.6;
      for (let gx = x + 16; gx < x + w; gx += 22) { ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); ctx.stroke(); }
      ctx.strokeStyle = '#6b5d50'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
      if (disaster) {
        ctx.strokeStyle = 'rgba(230,235,240,0.48)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x + 20, y + 10); ctx.lineTo(x + 46, y + 40);
        ctx.lineTo(x + 30, y + 75); ctx.lineTo(x + 52, y + 86); ctx.stroke();
      }
    } else if (lv === 1) {
      for (let i = 0; i < 4; i++) {
        ctx.save(); ctx.translate(x + 16 + i * 26, y + h / 2);
        ctx.rotate(i % 2 ? 0.22 : -0.18);
        const bg = ctx.createLinearGradient(-5, 0, 5, 0);
        bg.addColorStop(0, '#6e4f30'); bg.addColorStop(0.5, '#9a7448'); bg.addColorStop(1, '#6e4f30');
        ctx.fillStyle = bg; ctx.fillRect(-5, -h / 2 - 8, 10, h + 16);
        woodGrain(ctx, -5, -h / 2 - 8, 10, h + 16, i * 7, 0.25);
        nail(ctx, 0, -h / 2 + 2); nail(ctx, 0, h / 2 - 2);
        ctx.restore();
      }
      ctx.strokeStyle = '#6b5d50'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
    } else if (lv === 2) {
      const mg = ctx.createLinearGradient(x, y, x + w, y + h);
      mg.addColorStop(0, '#6b7680'); mg.addColorStop(0.5, '#87939e'); mg.addColorStop(1, '#5c6670');
      ctx.fillStyle = mg; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(30,38,46,0.4)'; ctx.lineWidth = 1;
      for (let yy = y + 12; yy < y + h; yy += 16) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
      for (let xx = x + 10; xx < x + w; xx += 24) { rivet(ctx, xx, y + 9); rivet(ctx, xx, y + h - 9); }
      ctx.strokeStyle = '#3b444d'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
    } else {
      ctx.fillStyle = '#726f6a'; ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
      ctx.fillStyle = '#57544f'; ctx.fillRect(x + 12, y + 16, w - 24, h - 32);
      ctx.strokeStyle = 'rgba(30,28,26,0.5)'; ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        const cx = x + 16 + hash(i * 8 + side.length) * (w - 32);
        const cy = y + 20 + hash(i * 5) * (h - 40);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 8, cy + 5); ctx.lineTo(cx + 4, cy + 12); ctx.stroke();
      }
      ctx.strokeStyle = '#98958e'; ctx.lineWidth = 2; ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
    }
    // 石窗台
    ctx.fillStyle = '#6b5849'; ctx.fillRect(x - 6, y + h, w + 12, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(x - 6, y + h + 5, w + 12, 2);
    if ((S.phase === 'disaster' || S.phase === 'victory') && S.build.boards >= 1) {
      sandbags(ctx, x - 2, y + h + 7, 5, 2, 24);
    }
  }

  /* ---------------- 门 ---------------- */
  function drawDoor(ctx, x, y, w, h) {
    const lv = S.build.boards;
    // 门框 + 门楣
    ctx.fillStyle = '#2a211a'; ctx.fillRect(x - 7, y - 7, w + 14, h + 7);
    ctx.fillStyle = '#5c4a3c'; ctx.fillRect(x - 10, y - 12, w + 20, 7);
    ctx.fillStyle = '#4a3b30'; ctx.fillRect(x - 5, y - 5, w + 10, h + 5);
    // 门槛台阶
    ctx.fillStyle = '#5a524a'; ctx.fillRect(x - 9, y + h, w + 18, 6);
    ctx.fillStyle = '#3e3832'; ctx.fillRect(x - 13, y + h + 6, w + 26, 5);
    const dg = ctx.createLinearGradient(x, y, x + w, y);
    dg.addColorStop(0, lv >= 3 ? '#6c6964' : '#5a402c');
    dg.addColorStop(0.5, lv >= 3 ? '#827e78' : '#75533a');
    dg.addColorStop(1, lv >= 3 ? '#6c6964' : '#4e3624');
    ctx.fillStyle = dg; ctx.fillRect(x, y, w, h);
    if (lv === 0) {
      woodGrain(ctx, x, y, w, h, 3, 0.22);
      ctx.strokeStyle = '#7a5a40'; ctx.lineWidth = 2; ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
      ctx.fillStyle = '#c9a24b'; ctx.beginPath(); ctx.arc(x + w - 12, y + h / 2, 3, 0, 7); ctx.fill();
      // 猫眼观察口
      ctx.fillStyle = '#222830'; ctx.beginPath(); ctx.arc(x + w / 2, y + 22, 3, 0, 7); ctx.fill();
      ctx.strokeStyle = '#b3a593'; ctx.lineWidth = 1; ctx.stroke();
    } else if (lv === 1) {
      for (let i = 0; i < 3; i++) {
        ctx.save(); ctx.translate(x + w / 2, y + 24 + i * 30); ctx.rotate(i % 2 ? 0.04 : -0.04);
        ctx.fillStyle = '#9a7448'; ctx.fillRect(-w / 2 + 3, -5, w - 6, 10);
        woodGrain(ctx, -w / 2 + 3, -5, w - 6, 10, i * 5, 0.25);
        nail(ctx, -w / 2 + 9, 0); nail(ctx, w / 2 - 9, 0);
        ctx.restore();
      }
      ctx.strokeStyle = '#9aa2a8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + w - 14, y + h / 2 - 8); ctx.lineTo(x + w - 14, y + h / 2 + 8); ctx.stroke();
    } else if (lv === 2) {
      ctx.fillStyle = '#5c6670'; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      ctx.strokeStyle = 'rgba(180,195,208,0.5)'; ctx.lineWidth = 1;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x + 2, y + 14 + i * 20); ctx.lineTo(x + w - 2, y + 14 + i * 20); ctx.stroke(); }
      for (let i = 0; i < 4; i++) rivet(ctx, x + 8, y + 14 + i * 22), rivet(ctx, x + w - 8, y + 14 + i * 22);
      // 横向加强槽钢
      ctx.fillStyle = '#424a52'; ctx.fillRect(x - 3, y + 34, w + 6, 7); ctx.fillRect(x - 3, y + 78, w + 6, 7);
    } else {
      ctx.fillStyle = '#77746f'; ctx.fillRect(x - 3, y - 3, w + 6, h + 3);
      ctx.strokeStyle = '#a3a09a'; ctx.lineWidth = 2; ctx.strokeRect(x - 3, y - 3, w + 6, h + 3);
      ctx.strokeStyle = 'rgba(40,38,36,0.5)'; ctx.lineWidth = 1;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x, y + 18 + i * 20); ctx.lineTo(x + w, y + 18 + i * 20); ctx.stroke(); }
    }
    // 门顶耐久条
    const hp = clamp(S.doorHP / doorMax, 0, 1);
    fillRR(ctx, x - 7, y - 18, w + 14, 6, 3, '#15181d');
    fillRR(ctx, x - 7, y - 18, (w + 14) * hp, 6, 3, hp < 0.4 ? '#e05a52' : '#74c17a');
    // 门侧沙袋
    if ((S.phase === 'disaster' || S.phase === 'victory') && lv >= 1) {
      sandbags(ctx, x - 26, 398, 2, 2, 22);
      sandbags(ctx, x + w + 4, 398, 2, 2, 22);
    }
  }

  /* ---------------- 设施 ---------------- */
  function ghost(ctx, x, y, w, h) {
    ctx.save(); ctx.setLineDash([4, 4]);
    strokeRR(ctx, x, y, w, h, 3, 'rgba(242,169,75,0.2)', 1);
    ctx.setLineDash([]); ctx.restore();
  }
  function drawShelves(ctx) {
    const lv = S.build.shelves, x = 197, y = 350;
    if (!lv) { ghost(ctx, x + 8, y, 100, 60); return; }
    ctx.fillStyle = '#3d2c1e'; ctx.fillRect(x + 8, y, 100, 62);
    ctx.fillStyle = '#7a5a3c';
    for (let r = 0; r < 3; r++) ctx.fillRect(x + 7, y + r * 28, 102, 4);
    ctx.fillStyle = '#5e432c'; ctx.fillRect(x + 8, y, 5, 62); ctx.fillRect(x + 103, y, 5, 62);
    const goods = clamp(used / Math.max(1, cap), 0, 1);
    const count = Math.round(goods * (lv * 5 + 3));
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / 5), col = i % 5;
      const gx = x + 15 + col * 18, gy = y - 11 + row * 28, t = i % 3;
      if (t === 0) {
        ctx.fillStyle = '#b9c0c6'; rr(ctx, gx, gy, 12, 11, 1.5); ctx.fill();
        ctx.fillStyle = '#c47a44'; ctx.fillRect(gx + 1, gy + 3, 10, 5);
        ctx.fillStyle = '#8a929a'; ctx.fillRect(gx, gy, 12, 1.5);
      } else if (t === 1) {
        ctx.fillStyle = '#b08a5a'; ctx.fillRect(gx, gy, 13, 11);
        ctx.strokeStyle = '#7d5f3c'; ctx.lineWidth = 0.8; ctx.strokeRect(gx, gy, 13, 11);
        ctx.fillStyle = '#e0d4bc'; ctx.fillRect(gx + 4, gy + 3, 5, 3);
      } else {
        ctx.fillStyle = '#6ea8d8'; rr(ctx, gx + 2, gy + 2, 8, 9, 2); ctx.fill();
        ctx.fillStyle = '#a8d4f0'; ctx.fillRect(gx + 4, gy, 4, 3);
      }
    }
  }
  function drawGarden(ctx, lit, now) {
    const lv = S.build.garden, x = 320, y = 362;
    if (!lv) { ghost(ctx, x, y, 100, 42); return; }
    ctx.fillStyle = '#6b4b32'; ctx.fillRect(x, y, 100, 42);
    ctx.fillStyle = '#8b6645'; ctx.fillRect(x, y, 100, 4);
    woodGrain(ctx, x, y + 4, 100, 38, 12, 0.2);
    ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, 100, 42);
    ctx.fillStyle = '#3b2b1e'; ctx.fillRect(x + 5, y + 5, 90, 9);
    const plants = [0, 3, 4, 5][lv];
    const prog = clamp(S.produce.garden / ([0, 180, 150, 120][lv]), 0, 1);
    for (let i = 0; i < plants; i++) {
      const px = x + 14 + i * (72 / Math.max(1, plants - 1));
      const h = 6 + prog * (16 + hash(i * 3) * 6);
      const sway = Math.sin(now * 0.0015 + i) * 1.2;
      ctx.strokeStyle = '#5a984f'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px, y + 6); ctx.quadraticCurveTo(px + sway, y + 6 - h / 2, px + sway, y + 6 - h); ctx.stroke();
      ctx.fillStyle = prog > 0.6 ? '#74c17a' : '#8ac070';
      ctx.beginPath(); ctx.ellipse(px - 4 + sway, y + 5 - h, 5, 2.8, -0.4, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(px + 4 + sway, y + 3 - h, 5, 2.8, 0.4, 0, 7); ctx.fill();
      if (prog > 0.8 && i % 2 === 0) {
        ctx.fillStyle = '#d95842'; ctx.beginPath(); ctx.arc(px + sway, y + 6 - h * 0.6, 2.3, 0, 7); ctx.fill();
      }
    }
    if (lv >= 3 && lit) {
      ctx.fillStyle = '#c9a0e0'; ctx.fillRect(x + 8, y - 10, 84, 3);
      glow(ctx, x + 50, y - 6, 55, [190, 140, 230], 0.18);
    }
  }
  function drawStove(ctx, lit, now) {
    const on = S.build.stove > 0, x = 500, y = 364;
    if (!on) { ghost(ctx, x, y, 70, 40); return; }
    ctx.fillStyle = '#3a3e42'; rr(ctx, x, y, 70, 40, 3); ctx.fill();
    ctx.strokeStyle = '#6b7278'; ctx.lineWidth = 1.5; ctx.stroke();
    const fl = 0.7 + 0.3 * Math.sin(now * 0.015);
    glow(ctx, x + 35, y + 30, 24, [240, 120, 50], 0.35 * fl);
    ctx.fillStyle = '#e8844a';
    ctx.beginPath(); ctx.moveTo(x + 26, y + 34); ctx.quadraticCurveTo(x + 30, y + 22, x + 35, y + 26);
    ctx.quadraticCurveTo(x + 40, y + 20, x + 44, y + 34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath(); ctx.moveTo(x + 31, y + 34); ctx.quadraticCurveTo(x + 35, y + 26, x + 39, y + 34); ctx.fill();
    ctx.fillStyle = '#24282c'; rr(ctx, x + 16, y - 7, 38, 12, 2); ctx.fill();
    ctx.fillStyle = lit ? '#e8a860' : '#8a6a52'; ctx.fillRect(x + 18, y - 7, 34, 3);
    ctx.strokeStyle = '#8a9298'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 18, y - 8); ctx.lineTo(x + 54, y - 13); ctx.stroke();
    ctx.strokeStyle = `rgba(235,228,212,${lit ? 0.5 : 0.22})`; ctx.lineWidth = 1.6;
    const t = now * 0.002;
    for (let i = 0; i < 3; i++) {
      const sx = x + 26 + i * 9;
      ctx.beginPath(); ctx.moveTo(sx, y - 14);
      ctx.quadraticCurveTo(sx + Math.sin(t + i) * 5, y - 28, sx + Math.cos(t + i) * 4, y - 40); ctx.stroke();
    }
    ctx.fillStyle = '#8b6645';
    ctx.save(); ctx.translate(x + 8, y + 38); ctx.rotate(-0.15); ctx.fillRect(-4, -2, 12, 3); ctx.restore();
  }
  function drawWorkbench(ctx) {
    const on = S.build.workbench > 0, x = 582, y = 368;
    if (!on) { ghost(ctx, x, y, 62, 36); return; }
    ctx.fillStyle = '#8b6645'; ctx.fillRect(x, y, 62, 6);
    woodGrain(ctx, x, y, 62, 6, 21, 0.25);
    ctx.fillStyle = '#5e432c'; ctx.fillRect(x + 5, y + 6, 6, 30); ctx.fillRect(x + 51, y + 6, 6, 30);
    ctx.fillStyle = '#4a3422'; ctx.fillRect(x + 11, y + 24, 40, 3);
    ctx.fillStyle = '#7a848c'; ctx.fillRect(x + 8, y - 8, 12, 8); ctx.fillRect(x + 6, y - 10, 4, 10);
    ctx.fillStyle = '#d9d46a'; ctx.fillRect(x + 30, y - 4, 8, 4);
    ctx.fillStyle = '#9aa8b8'; ctx.fillRect(x + 42, y - 5, 12, 5);
    ctx.strokeStyle = '#c2ccd4'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x + 50, y - 5); ctx.lineTo(x + 56, y - 10); ctx.stroke();
  }
  function drawPurifier(ctx, now) {
    const on = S.build.purifier > 0, x = 348, y = 288;
    if (!on) { ghost(ctx, x, y, 56, 46); return; }
    ctx.fillStyle = '#3d484f'; rr(ctx, x, y, 56, 46, 3); ctx.fill();
    ctx.strokeStyle = '#768690'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#6ea8d8'; rr(ctx, x + 7, y + 6, 18, 30, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(x + 9, y + 8, 3, 26);
    ctx.fillStyle = '#223a4a'; ctx.fillRect(x + 33, y + 8, 7, 26);
    ctx.fillStyle = '#6ea8d8'; ctx.fillRect(x + 33, y + 16, 7, 18);
    const drop = (now * 0.03) % 10;
    ctx.fillStyle = '#9ad2f0'; ctx.beginPath(); ctx.arc(x + 46, y + 28 + drop, 1.7, 0, 7); ctx.fill();
    ctx.strokeStyle = '#9aa8b8'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 43, y + 24); ctx.lineTo(x + 50, y + 24); ctx.stroke();
    ctx.strokeStyle = '#5a6a72'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 28, y + 46); ctx.lineTo(x + 28, y + 56); ctx.stroke();
  }
  function drawGenerator(ctx, now, lit) {
    const on = S.build.generator > 0, x = 652, y = 362;
    if (!on) { ghost(ctx, x, y, 72, 42); return; }
    ctx.fillStyle = '#3e4542'; rr(ctx, x, y, 72, 42, 3); ctx.fill();
    ctx.strokeStyle = '#6e7570'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = '#242a28'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x + 8, y + 10 + i * 7); ctx.lineTo(x + 36, y + 10 + i * 7); ctx.stroke(); }
    ctx.fillStyle = '#59615c'; ctx.fillRect(x + 42, y + 6, 22, 12);
    ctx.fillStyle = '#e07a52'; ctx.beginPath(); ctx.arc(x + 53, y + 12, 3, 0, 7); ctx.fill();
    ctx.fillStyle = '#6e7570'; ctx.fillRect(x + 62, y - 12, 5, 18);
    if (S.genOn) {
      const shake = Math.sin(now * 0.04) * 1.2;
      ctx.strokeStyle = 'rgba(190,200,190,0.28)'; ctx.lineWidth = 1;
      for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.arc(x + 20 + shake, y + 26, 8 + i * 6, 0, 7); ctx.stroke(); }
      for (let i = 0; i < 4; i++) {
        const py = y - 16 - i * 9 - ((now * 0.015) % 9);
        const px = x + 65 + Math.sin(now * 0.002 + i) * (2 + i * 2);
        ctx.fillStyle = `rgba(200,200,195,${0.22 * (1 - i / 5)})`;
        ctx.beginPath(); ctx.arc(px, py, 2.5 + i * 1.4, 0, 7); ctx.fill();
      }
      glow(ctx, x + 53, y + 12, 8, [224, 122, 82], 0.4);
    }
  }
  function drawLamp(ctx, lit, now) {
    const x = 465, y = 212;
    ctx.strokeStyle = '#6b625a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, RY + 4); ctx.lineTo(x, y); ctx.stroke();
    const shade = ctx.createLinearGradient(x - 15, y, x + 15, y);
    shade.addColorStop(0, '#4a3c30'); shade.addColorStop(0.5, '#6b5542'); shade.addColorStop(1, '#4a3c30');
    ctx.fillStyle = shade;
    ctx.beginPath(); ctx.moveTo(x - 15, y); ctx.lineTo(x + 15, y); ctx.lineTo(x + 9, y + 11); ctx.lineTo(x - 9, y + 11); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a7058'; ctx.lineWidth = 1; ctx.stroke();
    if (lit && S.build.lamp) {
      const flicker = 1 + Math.sin(now * 0.006) * 0.03;
      ctx.fillStyle = '#ffe6ad';
      ctx.beginPath(); ctx.ellipse(x, y + 12, 7 * flicker, 3, 0, 0, 7); ctx.fill();
      glow(ctx, x, y + 14, 56, [255, 214, 140], 0.6);
    } else {
      ctx.fillStyle = '#3a3836';
      ctx.beginPath(); ctx.ellipse(x, y + 12, 6, 2.5, 0, 0, 7); ctx.fill();
    }
  }
  function drawTraps(ctx, now) {
    if (!S.build.traps) return;
    for (const tx of [140, 780]) {
      ctx.strokeStyle = 'rgba(232,138,82,0.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(tx, 388); ctx.lineTo(tx + (tx < 400 ? 34 : -34), 405); ctx.stroke();
      ctx.fillStyle = '#9a5a3a'; rr(ctx, tx - 4, 378, 8, 12, 1.5); ctx.fill();
      ctx.fillStyle = '#e07a52'; ctx.beginPath(); ctx.arc(tx, 378, 2.4, 0, 7); ctx.fill();
      if (Math.sin(now * 0.005) > 0) glow(ctx, tx, 378, 12, [224, 90, 82], 0.35);
    }
  }
  // 屋檐滴水（雨天）
  function drawEavesRain(ctx, now, weatherV) {
    if (weatherV !== 'rain' && weatherV !== 'storm') return;
    const xs = [RX + 22, RX + 130, RX + 280, RX + 420, RX + RW - 22];
    for (let i = 0; i < xs.length; i++) {
      const phase = ((now * 0.03 + hash(i * 7) * 40) % 40);
      const y = RY + 8 + phase * 2.5;
      ctx.strokeStyle = `rgba(190,215,240,${0.32 * (1 - phase / 40)})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(xs[i], y); ctx.lineTo(xs[i], y + 5 + phase * 0.15); ctx.stroke();
    }
  }

  /* ---------------- 标签（随 uiScale 自适应） ---------------- */
  function drawTags(ctx, lit) {
    const sc = uiScale;
    ctx.font = `bold ${Math.round(10 * sc)}px sans-serif`;
    ctx.textAlign = 'center';
    const tags = [
      [250, 340, S.build.shelves ? `货架 Lv.${S.build.shelves}` : '货架'],
      [376, 280, '净水器'],
      [370, 340, S.build.garden ? `菜圃 Lv.${S.build.garden}` : '种植箱'],
      [536, 340, S.build.stove ? '炉灶·热汤' : '炉灶'],
      [612, 340, '工作台'],
      [688, 340, S.build.generator ? (S.genOn ? '发电机·运转' : '发电机·停机') : '发电机']
    ];
    for (const [x, y, t] of tags) {
      const w = ctx.measureText(t).width + 14 * sc;
      const h = 16 * sc;
      fillRR(ctx, x - w / 2, y - 11 * sc, w, h, 8 * sc, 'rgba(12,14,18,0.82)');
      strokeRR(ctx, x - w / 2, y - 11 * sc, w, h, 8 * sc, 'rgba(242,169,75,0.42)', 1);
      ctx.fillStyle = '#f2e8d4'; ctx.fillText(t, x, y + 1 * sc);
    }
  }
  function drawVignette(ctx, lit, disaster, ruinV, weatherV, indoor) {
    ctx.save();
    if (indoor) clipInterior(ctx); // 室内视角：暗角绕开两扇窗，窗外保持通透
    const v = ctx.createRadialGradient(W / 2, H / 2, 170, W / 2, H / 2, 560);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(0,0,0,${lit ? 0.55 : 0.72})`);
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    if (disaster || ruinV > 0.5) {
      ctx.fillStyle = `rgba(120,20,16,${0.04 + ruinV * 0.06})`; ctx.fillRect(0, 0, W, H);
      const o = ctx.createLinearGradient(0, 0, W, 0);
      o.addColorStop(0, 'rgba(40,6,6,0.3)');
      o.addColorStop(0.2, 'rgba(0,0,0,0)');
      o.addColorStop(0.8, 'rgba(0,0,0,0)');
      o.addColorStop(1, 'rgba(40,6,6,0.3)');
      ctx.fillStyle = o; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  /* ---------------- AI 底图 + 动态叠加层 ---------------- */
  /* ---------------- 室内视角：锚点坐标 ---------------- */
  // 底图是「站在屋里向外看」的室内视角：两扇窗在墙上，中间是木门，前景是木地板。
  // 玩家建成的设施直接摆在屋内地板/墙根，随等级实体变化，不再挤在窗外当剪影。
  const WIN_L = [96, 54, 236, 224], WIN_R = [526, 108, 244, 172];
  const DOOR = [370, 130, 86, 210];

  // 屋内设施实体（写实光影 + 随等级分级），坐标与 backdropHotspots 严格对齐
  function drawRoomFacilities(ctx, now, lit) {
    const b = S.build;
    const warm = lit ? 1 : 0.55;

    // 吊灯：天花板中央，Lv1 一盏、Lv2 双灯（更亮）
    if (b.lamp > 0) {
      const lxs = b.lamp >= 2 ? [390, 510] : [450];
      for (const lx of lxs) {
        const ly = 44;
        ctx.strokeStyle = '#2b2018'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, ly); ctx.stroke();
        ctx.fillStyle = '#33251a';
        ctx.beginPath(); ctx.moveTo(lx - 13, ly); ctx.lineTo(lx + 13, ly);
        ctx.lineTo(lx + 8, ly + 9); ctx.lineTo(lx - 8, ly + 9); ctx.closePath(); ctx.fill();
        ctx.fillStyle = `rgba(255,220,150,${0.55 + 0.35 * warm})`;
        ctx.beginPath(); ctx.ellipse(lx, ly + 9, 6, 2.5, 0, 0, 7); ctx.fill();
        if (lit) glow(ctx, lx, ly + 14, b.lamp >= 2 ? 190 : 150, [255, 200, 118], b.lamp >= 2 ? 0.26 : 0.20);
      }
    }

    // 储物货架：左墙根、左窗下方，Lv1→3 加高、罐头越码越满
    if (b.shelves > 0) {
      const sx = 96, sw = 118, rows = b.shelves + 1;
      const sh = 22 + rows * 22, sy = 342 - sh;
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath(); ctx.ellipse(sx + sw / 2, 344, sw * 0.56, 7, 0, 0, 7); ctx.fill();
      const g = ctx.createLinearGradient(sx, sy, sx + sw, sy);
      g.addColorStop(0, '#3b2b1d'); g.addColorStop(0.5, '#59432d'); g.addColorStop(1, '#2f2217');
      ctx.fillStyle = g; ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeStyle = '#1d140d'; ctx.lineWidth = 1.5; ctx.strokeRect(sx, sy, sw, sh);
      ctx.fillStyle = '#241910';
      ctx.fillRect(sx + 3, sy + 3, 5, sh - 6); ctx.fillRect(sx + sw - 8, sy + 3, 5, sh - 6);
      for (let r = 0; r < rows; r++) {
        const py = sy + 6 + r * 22;
        ctx.fillStyle = '#6d5237'; ctx.fillRect(sx + 5, py + 18, sw - 10, 3);
        for (let c = 0; c < 6; c++) {
          const cx = sx + 10 + c * 17;
          ctx.fillStyle = c % 3 === 0 ? '#8a5b32' : c % 3 === 1 ? '#5b6b4a' : '#7a4a30';
          rr(ctx, cx, py + 8, 11, 10, 1.5); ctx.fill();
          ctx.fillStyle = 'rgba(255,224,170,0.35)'; ctx.fillRect(cx + 1, py + 9, 9, 2);
        }
      }
      if (lit) glow(ctx, sx + sw / 2, sy + sh / 2, 70, [255, 194, 112], 0.09);
    }

    // 净水器：左窗下墙根，立式滤水桶，微微泛蓝
    if (b.purifier > 0) {
      const px = 274, py = 286, pw = 34, ph = 58;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(px + pw / 2, py + ph + 2, pw * 0.6, 5, 0, 0, 7); ctx.fill();
      const g = ctx.createLinearGradient(px, py, px + pw, py);
      g.addColorStop(0, '#2c3a40'); g.addColorStop(0.5, '#48636c'); g.addColorStop(1, '#253136');
      ctx.fillStyle = g; rr(ctx, px, py, pw, ph, 3); ctx.fill();
      ctx.strokeStyle = '#1a2428'; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.fillStyle = lit ? 'rgba(126,196,226,0.42)' : 'rgba(90,140,170,0.22)';
      rr(ctx, px + 6, py + 12, pw - 12, 32, 2); ctx.fill();
      ctx.fillStyle = '#6b7c82'; ctx.fillRect(px + 9, py - 5, 16, 5);
      ctx.fillStyle = '#c5ced0'; ctx.fillRect(px + 15, py + ph - 8, 4, 8);
    }

    // 种植箱：前景地板左侧，Lv1 平铺 → Lv2 高架 → Lv3 温室补光灯架
    if (b.garden > 0) {
      const gx = 128, gw = 162, baseY = 414;
      const n = [0, 3, 4, 5][b.garden] || 3;
      const prog = clamp(S.produce.garden / ([0, 180, 150, 120][b.garden] || 180), 0, 1);
      const ly = baseY - (b.garden >= 2 ? 26 : 0);
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath(); ctx.ellipse(gx + gw / 2, baseY + 8, gw * 0.54, 9, 0, 0, 7); ctx.fill();
      if (b.garden >= 2) {
        // 高架支架
        ctx.fillStyle = '#33261a';
        ctx.fillRect(gx + 8, ly, 6, baseY - ly + 6);
        ctx.fillRect(gx + gw - 14, ly, 6, baseY - ly + 6);
      }
      // 木箱
      const g = ctx.createLinearGradient(0, ly, 0, ly + 20);
      g.addColorStop(0, '#6a4b2f'); g.addColorStop(1, '#3d2b1a');
      ctx.fillStyle = g; rr(ctx, gx, ly, gw, 20, 2); ctx.fill();
      ctx.strokeStyle = '#23170d'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#2a1e13'; ctx.fillRect(gx + 4, ly + 3, gw - 8, 4);
      if (b.garden >= 3) {
        // 温室补光灯架
        const top = ly - 34;
        ctx.strokeStyle = '#5c6a62'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(gx + 8, ly); ctx.lineTo(gx + 8, top);
        ctx.moveTo(gx + gw - 8, ly); ctx.lineTo(gx + gw - 8, top); ctx.stroke();
        ctx.fillStyle = '#7b877f'; ctx.fillRect(gx + 4, top, gw - 8, 3);
        ctx.fillStyle = `rgba(255,226,160,${0.5 + 0.3 * warm})`; ctx.fillRect(gx + 12, top + 3, gw - 24, 3);
        if (lit) glow(ctx, gx + gw / 2, top + 6, 95, [255, 214, 140], 0.22);
      }
      for (let i = 0; i < n; i++) {
        const px = gx + 16 + i * ((gw - 32) / Math.max(1, n - 1));
        const ph = 6 + prog * 18;
        ctx.strokeStyle = 'rgba(92,162,78,0.9)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px, ly + 4);
        ctx.quadraticCurveTo(px + Math.sin(now * 0.0015 + i) * 3, ly + 4 - ph / 2, px, ly + 4 - ph);
        ctx.stroke();
        ctx.fillStyle = 'rgba(132,204,116,0.88)';
        ctx.beginPath(); ctx.ellipse(px - 4, ly + 4 - ph, 4.5, 2.4, -0.4, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(px + 4, ly + 2 - ph, 4.5, 2.4, 0.4, 0, 7); ctx.fill();
      }
    }

    // 工作台：右窗下墙根，木台 + 台钳 + 墙上工具挂架
    if (b.workbench > 0) {
      const bx = 548, by = 320, bw = 122;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.ellipse(bx + bw / 2, by + 52, bw * 0.55, 7, 0, 0, 7); ctx.fill();
      // 工具挂架
      ctx.strokeStyle = 'rgba(210,180,140,0.35)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(bx + 6, by - 30); ctx.lineTo(bx + bw - 6, by - 30); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const tx = bx + 18 + i * 26;
        ctx.strokeStyle = '#8e8476'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(tx, by - 30); ctx.lineTo(tx, by - 14); ctx.stroke();
        ctx.strokeStyle = '#b8ac96'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(tx - 4, by - 14); ctx.lineTo(tx + 4, by - 14); ctx.stroke();
      }
      // 台面与桌腿
      const g = ctx.createLinearGradient(0, by, 0, by + 9);
      g.addColorStop(0, '#7a5838'); g.addColorStop(1, '#4c3521');
      ctx.fillStyle = g; rr(ctx, bx, by, bw, 9, 1.5); ctx.fill();
      ctx.fillStyle = '#3c2a1a';
      ctx.fillRect(bx + 8, by + 9, 8, 42); ctx.fillRect(bx + bw - 16, by + 9, 8, 42);
      ctx.fillRect(bx + 8, by + 34, bw - 16, 4);
      // 台钳
      ctx.fillStyle = '#4c5458'; rr(ctx, bx + bw - 30, by - 11, 20, 11, 1.5); ctx.fill();
      ctx.strokeStyle = '#8b959a'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#6e767a'; ctx.fillRect(bx + bw - 14, by - 8, 12, 3);
      // 台面杂物
      ctx.fillStyle = '#9c7d4e'; ctx.fillRect(bx + 18, by - 6, 22, 6);
      ctx.fillStyle = '#c8b898'; ctx.fillRect(bx + 46, by - 4, 14, 4);
      if (lit) glow(ctx, bx + bw / 2, by - 8, 80, [255, 198, 116], 0.12);
    }

    // 炉灶：右窗下偏右，炉体 + 火光 + 汤锅 + 蒸汽
    if (b.stove > 0) {
      const ex = 682, ey = 326, ew = 74, eh = 48;
      const fl = 0.7 + 0.3 * Math.sin(now * 0.015);
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath(); ctx.ellipse(ex + ew / 2, ey + eh + 4, ew * 0.56, 7, 0, 0, 7); ctx.fill();
      const g = ctx.createLinearGradient(ex, ey, ex, ey + eh);
      g.addColorStop(0, '#4d4640'); g.addColorStop(1, '#2b2622');
      ctx.fillStyle = g; rr(ctx, ex, ey, ew, eh, 2); ctx.fill();
      ctx.strokeStyle = '#191613'; ctx.lineWidth = 1.3; ctx.stroke();
      // 炉膛火光
      ctx.fillStyle = `rgba(255,140,60,${0.55 + 0.25 * fl})`;
      rr(ctx, ex + 12, ey + 26, ew - 24, 14, 2); ctx.fill();
      glow(ctx, ex + ew / 2, ey + 30, 46, [255, 130, 52], 0.42 * fl);
      // 汤锅
      ctx.fillStyle = '#2a2c2e'; rr(ctx, ex + 14, ey - 6, ew - 28, 16, 2); ctx.fill();
      ctx.fillStyle = '#52565a'; ctx.fillRect(ex + 12, ey - 8, ew - 24, 3);
      ctx.fillStyle = '#b7b0a2'; ctx.fillRect(ex + ew / 2 - 2, ey - 12, 4, 4);
      // 蒸汽
      ctx.strokeStyle = `rgba(240,228,208,${0.24 + 0.12 * fl})`; ctx.lineWidth = 1.6;
      const t = now * 0.002;
      for (let i = 0; i < 3; i++) {
        const sx = ex + 22 + i * 15;
        ctx.beginPath(); ctx.moveTo(sx, ey - 12);
        ctx.quadraticCurveTo(sx + Math.sin(t + i) * 5, ey - 26, sx + Math.cos(t + i) * 4, ey - 40);
        ctx.stroke();
      }
    }

    // 发电机：右下角地板，机身 + 散热栅 + 排气管 + 运转抖动/排烟/指示灯
    if (b.generator > 0) {
      const gx = 780, gy = 372, gw = 86, gh = 48, on = S.genOn;
      const shake = on ? Math.sin(now * 0.04) * 0.8 : 0;
      ctx.save(); ctx.translate(shake, 0);
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath(); ctx.ellipse(gx + gw / 2, gy + gh + 4, gw * 0.58, 7, 0, 0, 7); ctx.fill();
      const g = ctx.createLinearGradient(gx, gy, gx, gy + gh);
      g.addColorStop(0, '#5a635e'); g.addColorStop(0.45, '#3f4743'); g.addColorStop(1, '#2a302d');
      ctx.fillStyle = g; rr(ctx, gx, gy, gw, gh, 3); ctx.fill();
      ctx.strokeStyle = '#78817b'; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.strokeStyle = '#232a27'; ctx.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath(); ctx.moveTo(gx + 8, gy + 10 + i * 7); ctx.lineTo(gx + 44, gy + 10 + i * 7); ctx.stroke();
      }
      ctx.fillStyle = '#4e5752'; ctx.fillRect(gx + 50, gy + 6, 26, 13);
      if (on) {
        glow(ctx, gx + 63, gy + 12, 9, [236, 118, 74], 0.6);
        ctx.fillStyle = '#ff8a5c'; ctx.beginPath(); ctx.arc(gx + 63, gy + 12, 2.8, 0, 7); ctx.fill();
      } else {
        ctx.fillStyle = '#6e4840'; ctx.beginPath(); ctx.arc(gx + 63, gy + 12, 2.5, 0, 7); ctx.fill();
      }
      const silenced = b.generator >= 2;
      ctx.fillStyle = '#6b736e'; ctx.fillRect(gx + 70, gy - 20, 5, 22);
      if (silenced) {
        ctx.fillStyle = '#454d49'; rr(ctx, gx + 65, gy - 28, 15, 12, 2); ctx.fill();
        ctx.strokeStyle = '#6b746e'; ctx.lineWidth = 1; ctx.stroke();
        ctx.strokeStyle = 'rgba(120,132,124,0.55)'; ctx.lineWidth = 1.4;
        ctx.strokeRect(gx - 3, gy - 3, gw + 6, gh + 6);
        ctx.fillStyle = '#252b28';
        ctx.fillRect(gx + 4, gy + gh, 12, 4); ctx.fillRect(gx + gw - 16, gy + gh, 12, 4);
      }
      const smokeN = silenced ? 2 : 4, smokeMul = silenced ? 0.55 : 1;
      for (let i = 0; i < smokeN; i++) {
        const py = gy - 22 - i * 10 - ((now * 0.013) % 10);
        const px = gx + 72 + Math.sin(now * 0.002 + i) * (2 + i * 2);
        ctx.fillStyle = `rgba(196,196,190,${(on ? 0.26 : 0.08) * smokeMul * (1 - i / 5)})`;
        ctx.beginPath(); ctx.arc(px, py, 2.5 + i * 1.4, 0, 7); ctx.fill();
      }
      ctx.restore();
    }

    // 警戒陷阱：门两侧地板，Lv1 各一油罐、Lv2 双层
    if (b.traps > 0) {
      const spots = b.traps >= 2
        ? [[344, 408], [320, 422], [482, 408], [506, 422]]
        : [[344, 408], [482, 408]];
      for (const [tx, ty] of spots) {
        ctx.strokeStyle = 'rgba(214,128,76,0.55)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(tx, ty + 10); ctx.lineTo(tx + (tx < 450 ? 26 : -26), ty + 20); ctx.stroke();
        ctx.fillStyle = '#3a322c'; rr(ctx, tx - 5, ty, 10, 13, 1.5); ctx.fill();
        ctx.fillStyle = '#c86a42';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(tx - 4 + i * 3, ty); ctx.lineTo(tx - 2.5 + i * 3, ty - 5); ctx.lineTo(tx - 1 + i * 3, ty);
          ctx.fill();
        }
        if (Math.sin(now * 0.005 + tx * 0.01) > 0) glow(ctx, tx, ty - 2, 12, [224, 90, 82], 0.35);
      }
    }
  }

  /* ---------------- 底图模式：设施可点击热区（与透窗剪影/屋外设施坐标对齐） ---------------- */
  const BOARD_STAGES = ['敞开', '半封', '全封', '加固'];
  function backdropHotspots(state) {
    const b = state.build;
    const spots = [
      { id: 'workbench', name: '工作台', rect: [544, 286, 130, 82], built: b.workbench > 0, kind: 'craft', tag: true },
      { id: 'stove',     name: '炉灶',   rect: [678, 284, 82, 96], built: b.stove > 0, kind: 'craft', tag: true },
      { id: 'shelves',   name: '储物货架', rect: [92, 256, 126, 92], built: b.shelves > 0, kind: 'build', tag: true },
      { id: 'purifier',  name: '净水器', rect: [270, 282, 42, 66], built: b.purifier > 0, kind: 'build', tag: true },
      { id: 'garden',    name: '种植箱', rect: [124, 368, 170, 66], built: b.garden > 0, kind: 'build', tag: true },
      { id: 'generator', name: '发电机', rect: [776, 344, 96, 82], built: b.generator > 0, kind: 'gen', tag: true },
      { id: 'boards',    name: '门窗加固', rect: [368, 128, 90, 214], built: b.boards > 0, kind: 'build', tag: false, stage: BOARD_STAGES[b.boards] || '敞开' },
      { id: 'traps',     name: '警戒陷阱', rect: [312, 396, 210, 34], built: b.traps > 0, kind: 'build', tag: false }
    ];
    // 加固级：门上猫眼单独设为最高优先级热区，按住/点击窥视外面
    if (b.boards >= 3) {
      spots.unshift({ id: 'peephole', name: '窥孔', rect: [PEEK_CENTER[0] - 14, PEEK_CENTER[1] - 14, 28, 28], built: true, kind: 'peek', tag: false });
    }
    return spots;
  }

  // 悬停时给设施图描一圈呼吸虚线框；frameOnly 时气泡文字交给 DOM 层（放大不模糊）
  function drawHoverHint(ctx, env, frameOnly) {
    const h = env.hover;
    if (!h) return;
    const [x, y, w, ht] = h.rect;
    const pulse = 0.55 + 0.45 * Math.sin(env.now * 0.006);
    const sc = uiScale || 1;
    ctx.save();
    ctx.strokeStyle = `rgba(245,178,88,${0.45 + 0.4 * pulse})`;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(x, y, w, ht);
    ctx.setLineDash([]);
    if (frameOnly) { ctx.restore(); return; }
    let label;
    if (h.kind === 'craft') label = h.built ? `${h.name} · 点击打开合成` : `${h.name}（未建）`;
    else if (h.kind === 'gen') label = h.built ? `${h.name} · 点击${S.genOn ? '停机' : '开机'}` : `${h.name}（未建）`;
    else label = h.built ? `${h.name} Lv.${S.build[h.id]} · 点击查看` : `${h.name} · 点击查看`;
    ctx.font = `bold ${Math.round(11 * sc)}px sans-serif`;
    ctx.textAlign = 'center';
    const tw = ctx.measureText(label).width + 16 * sc;
    const th = 20 * sc;
    let bx = x + w / 2 - tw / 2;
    let by = y - th - 5;
    if (by < 6) by = y + ht + 5;
    bx = clamp(bx, 6, W - tw - 6);
    fillRR(ctx, bx, by, tw, th, 6 * sc, 'rgba(14,16,20,0.88)');
    strokeRR(ctx, bx, by, tw, th, 6 * sc, 'rgba(245,178,88,0.6)', 1);
    ctx.fillStyle = '#f7e6c8';
    ctx.fillText(label, bx + tw / 2, by + th * 0.7);
    ctx.restore();
  }

  /* ---------------- 门窗封堵四阶段：敞开 / 半封 / 全封 / 加固 ----------------
   * 核心理念：「封住洞口，外面始终留在画里」——封堵越严，透进来的光越碎，
   * 视野越窄而安全感越强；加固级留一枚可点击的窥孔（猫眼）窥视外面。
   * lv = S.build.boards (0=敞开, 1=半封, 2=全封, 3=加固)
   */
  const PEEK_CENTER = [413, 226]; // 门上猫眼中心（加固级可点击窥视）

  // 每扇窗的纵向透光区间（供光柱共用）；每一级都保留大块透明视野，外面始终可见
  function plankLayout(lv, wy, wh) {
    const gy = wy + 4, gh = wh - 8;
    if (lv === 0) return { planks: [], slits: [[gy, gh]] };
    if (lv === 1) return { planks: [[gy, gh * 0.20], [gy + gh * 0.80, gh * 0.20]], slits: [[gy + gh * 0.20, gh * 0.60]] };
    if (lv === 2) return { planks: [], slits: [[gy + 5, gh - 10]] };
    return { planks: [[gy, gh * 0.14], [gy + gh * 0.86, gh * 0.14]], slits: [[gy + gh * 0.14, gh * 0.72]] };
  }

  // 光柱 + 沙尘直灌 + 地板条纹光影：随封堵等级收窄，但始终透出外面火光
  function drawWindowLight(ctx, now, disaster, ruinV, lv, lit) {
    const fireC = disaster ? [255, 138, 66] : [255, 208, 140];
    const dustC = disaster ? [220, 190, 170] : [255, 226, 178];
    const strength = [1, 0.84, 0.68, 0.52][lv] || 1;
    for (const [wx, wy, ww, wh] of [WIN_L, WIN_R]) {
      const { slits } = plankLayout(lv, wy, wh);
      const [gx, gy, gw, gh] = windowGlass(lv, wx, wy, ww, wh);
      const floorY = H - 6;
      const drift = 22;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const [sy, sh] of slits) {
        // 从透明区斜射到地板的柔和梯形光带
        const spread = 10 + Math.min(sh, 44) * 0.45;
        const grad = ctx.createLinearGradient(wx, sy, wx + drift, floorY);
        const a = (0.055 + 0.055 * (lit ? 1 : 0.3)) * strength * clamp(sh / (wh * 0.16), 0.35, 1.0);
        grad.addColorStop(0, rgba(fireC, a));
        grad.addColorStop(0.55, rgba(fireC, a * 0.45));
        grad.addColorStop(1, rgba(fireC, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(gx, sy);
        ctx.lineTo(gx + gw, sy);
        ctx.lineTo(gx + gw + drift + spread, floorY);
        ctx.lineTo(gx + drift - spread, floorY);
        ctx.closePath(); ctx.fill();
      }
      // 全封 / 加固：地板上铁栅与框边投下的明暗条纹光影
      if (lv === 2 || lv === 3) {
        const fy = clamp(wy + wh + 16, wy + wh + 6, H - 14);
        const bars = lv === 2 ? 6 : 4;
        for (let i = 1; i < bars; i++) {
          const bx = gx + (gw / bars) * i;
          ctx.strokeStyle = rgba(fireC, 0.13 * strength);
          ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(bx, fy); ctx.lineTo(bx + drift, H - 8); ctx.stroke();
        }
      }
      ctx.restore();

      // 沙尘 / 灰烬直灌：敞开最多、加固最少
      const dustN = [22, 15, 9, 5][lv] || 0;
      if (dustN) {
        ctx.save();
        for (let i = 0; i < dustN; i++) {
          const seed = i * 7.3 + wx * 0.1;
          const t = ((now * (0.00018 + hash(seed) * 0.00016) + hash(seed * 2)) % 1);
          const sy0 = gy + hash(seed * 3) * gh;
          const px = gx + hash(seed * 5) * gw + drift * t + Math.sin(now * 0.002 + i) * 4;
          const py = sy0 + (floorY - sy0) * t;
          const a = (0.16 + hash(seed * 7) * 0.24) * strength * (1 - t * 0.45);
          ctx.fillStyle = rgba(dustC, a);
          ctx.beginPath(); ctx.arc(px, py, 0.7 + hash(seed * 11) * 1.3, 0, 7); ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  // 防弹加固玻璃：本身有厚度、夹胶加固筋与弹痕蛛网裂纹，透过它外面依旧清晰可见
  // 只画在玻璃区内，不挡视野；灾变后多了弹痕，直观体现「玻璃挨过打但没碎」
  function drawReinforcedGlass(ctx, gx, gy, gw, gh, seed, hard) {
    ctx.save();
    ctx.beginPath(); ctx.rect(gx, gy, gw, gh); ctx.clip();
    // 厚玻璃冷青灰玻璃感（很淡，screen 不糊窗外）
    ctx.globalCompositeOperation = 'screen';
    const tg = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
    tg.addColorStop(0, 'rgba(150,190,210,0.09)');
    tg.addColorStop(0.5, 'rgba(120,150,175,0.03)');
    tg.addColorStop(1, 'rgba(170,205,225,0.08)');
    ctx.fillStyle = tg; ctx.fillRect(gx, gy, gw, gh);
    // 宽斜向反光带 + 细亮反光
    ctx.fillStyle = 'rgba(220,235,245,0.065)';
    ctx.beginPath();
    ctx.moveTo(gx + gw * 0.10, gy); ctx.lineTo(gx + gw * 0.36, gy);
    ctx.lineTo(gx + gw * 0.16, gy + gh); ctx.lineTo(gx - gw * 0.06, gy + gh);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(235,245,255,0.16)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(gx + gw * 0.68, gy); ctx.lineTo(gx + gw * 0.42, gy + gh); ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
    // 厚玻璃折射双线（内侧一圈，体现厚度）
    ctx.strokeStyle = 'rgba(205,228,240,0.16)'; ctx.lineWidth = 1; ctx.strokeRect(gx + 3, gy + 3, gw - 6, gh - 6);
    ctx.strokeStyle = 'rgba(10,12,14,0.4)'; ctx.lineWidth = 1.4; ctx.strokeRect(gx + 1, gy + 1, gw - 2, gh - 2);
    // 夹胶加固筋（细十字钢条压在玻璃上，透过格子仍看得清外面）
    const vx = gx + gw * 0.5, hy = gy + gh * 0.52;
    const bar = (bx, by, bw, bh) => {
      ctx.fillStyle = 'rgba(6,4,3,0.45)'; ctx.fillRect(bx + 1.2, by + 1.6, bw, bh);
      const g = ctx.createLinearGradient(bx, by, bx + (bw > bh ? 0 : bw), by + (bh > bw ? 0 : bh));
      g.addColorStop(0, '#4c423e'); g.addColorStop(0.5, '#2b2523'); g.addColorStop(1, '#191513');
      ctx.fillStyle = g; ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(214,154,100,0.30)'; ctx.lineWidth = 0.8;
      ctx.beginPath();
      if (bw > bh) { ctx.moveTo(bx, by + 0.5); ctx.lineTo(bx + bw, by + 0.5); }
      else { ctx.moveTo(bx + 0.5, by); ctx.lineTo(bx + 0.5, by + bh); }
      ctx.stroke();
    };
    bar(vx - 1.5, gy, 3, gh);
    bar(gx, hy - 1.4, gw, 2.8);
    rivet(ctx, vx, hy);
    // 弹痕蛛网裂纹（局部、不贯穿；灾变后 2 处，准备期 1 处轻微磕碰）
    const hits = hard ? 2 : 1;
    for (let h = 0; h < hits; h++) {
      const cx = gx + gw * (h === 0 ? 0.24 : 0.76) + (hash(seed + h * 5) - 0.5) * gw * 0.06;
      const cy = gy + gh * (h === 0 ? 0.30 : 0.68) + (hash(seed + h * 7) - 0.5) * gh * 0.06;
      const R = (hard ? 18 : 10) + hash(seed + h * 11) * 10;
      ctx.strokeStyle = hard ? 'rgba(232,242,250,0.30)' : 'rgba(215,228,238,0.14)';
      ctx.lineWidth = 0.65;
      // 不规则放射裂纹（长度/角度不等，带折线，避免同心圆靶心感）
      const spokes = hard ? 7 : 5;
      for (let k = 0; k < spokes; k++) {
        const ang = (k / spokes) * Math.PI * 2 + hash(seed + h * 13 + k) * 0.7;
        const len = R * (0.35 + hash(seed + k * 3 + h) * 0.9);
        const mx = cx + Math.cos(ang) * len * 0.55 + (hash(seed + k * 9) - 0.5) * 3;
        const my = cy + Math.sin(ang) * len * 0.55 + (hash(seed + k * 5) - 0.5) * 3;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(mx, my);
        ctx.lineTo(cx + Math.cos(ang + (hash(seed + k) - 0.5) * 0.3) * len, cy + Math.sin(ang + (hash(seed + k) - 0.5) * 0.3) * len);
        ctx.stroke();
      }
      // 断续的碎裂弧（不画整圈）
      for (let a = 0; a < 3; a++) {
        const r = R * (0.3 + hash(seed + h * 17 + a) * 0.55);
        const a0 = hash(seed + h * 19 + a) * Math.PI * 2;
        ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + 0.5 + hash(seed + a * 7) * 0.7); ctx.stroke();
      }
      if (hard) {
        ctx.fillStyle = 'rgba(245,250,255,0.5)';
        ctx.beginPath(); ctx.arc(cx, cy, 1.5, 0, 7); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawBackdropFacilities(ctx, now, lit) {
    const b = S.build;
    const lv = b.boards;
    if (lv >= 1) {
      for (const [wx, wy, ww, wh] of [WIN_L, WIN_R]) {
        ctx.save();
        ctx.beginPath(); ctx.rect(wx, wy, ww, wh); ctx.clip();
        const [gx, gy, gw, gh] = windowGlass(lv, wx, wy, ww, wh);
        if (lv === 1) {
          // 半封：上下各钉一块横木板，中央 60% 保留透明大视野（外面清晰可见）
          for (const [py, ph] of [[wy, gy + gh * 0.20 - wy], [gy + gh * 0.80, wy + wh - (gy + gh * 0.80)]]) {
            const g = ctx.createLinearGradient(0, py, 0, py + ph);
            g.addColorStop(0, '#6b4c30'); g.addColorStop(0.5, '#926c46'); g.addColorStop(1, '#5a3e26');
            ctx.fillStyle = g; ctx.fillRect(wx - 3, py, ww + 6, ph);
            woodGrain(ctx, wx, py, ww, ph, py * 0.3, 0.22);
            for (let x = wx + 14; x < wx + ww; x += 30) nail(ctx, x, py + ph / 2);
            ctx.fillStyle = 'rgba(30,20,12,0.4)'; ctx.fillRect(wx - 3, py + ph - 3, ww + 6, 3);
          }
        } else if (lv === 2) {
          // 全封：做旧锈铁皮压条 + 稀疏铁栅护窗，玻璃依旧通透，火海尸群一览无余
          const bar = 10;
          rustIron(ctx, wx - 3, wy, ww + 6, bar, wx * 0.3 + 11);
          rustIron(ctx, wx - 3, wy + wh - bar, ww + 6, bar, wx * 0.3 + 29);
          rustIron(ctx, wx - 3, wy, bar, wh, wx * 0.3 + 47);
          rustIron(ctx, wx + ww - bar + 3, wy, bar, wh, wx * 0.3 + 61);
          // 稀疏铁栅（暗锈铁，带一点火光暖边，不挡视线）
          for (let i = 1; i <= 4; i++) {
            const xx = gx + (gw / 5) * i;
            ctx.strokeStyle = '#1c1613'; ctx.lineWidth = 3.2;
            ctx.beginPath(); ctx.moveTo(xx, wy + bar); ctx.lineTo(xx, wy + wh - bar); ctx.stroke();
            ctx.strokeStyle = 'rgba(190,116,64,0.18)'; ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(xx - 1, wy + bar); ctx.lineTo(xx - 1, wy + wh - bar); ctx.stroke();
          }
          for (let i = 1; i <= 2; i++) {
            const yy = gy + (gh / 3) * i;
            ctx.strokeStyle = '#1c1613'; ctx.lineWidth = 2.6;
            ctx.beginPath(); ctx.moveTo(wx + bar, yy); ctx.lineTo(wx + ww - bar, yy); ctx.stroke();
          }
          rivetLine(ctx, wx + 12, wy + bar / 2, wx + ww - 12, wy + bar / 2, 34, wx + 3);
          rivetLine(ctx, wx + 12, wy + wh - bar / 2, wx + ww - 12, wy + wh - bar / 2, 34, wx + 9);
          rivetLine(ctx, wx + bar / 2, wy + 20, wx + bar / 2, wy + wh - 20, 36, wx + 17);
          rivetLine(ctx, wx + ww - bar / 2, wy + 20, wx + ww - bar / 2, wy + wh - 20, 36, wx + 25);
          // 玻璃斜向暖光反光（很淡，不遮窗外）
          ctx.fillStyle = 'rgba(255,186,120,0.05)';
          ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + gw * 0.4, gy); ctx.lineTo(gx, gy + gh * 0.65); ctx.closePath(); ctx.fill();
        } else {
          // 加固：露出底图原木窗框，玻璃本身做防弹加固（夹胶筋+弹痕），四周钉错落铁板
          drawReinforcedGlass(ctx, gx, gy, gw, gh, wx * 0.5 + 7, S.phase === 'disaster' || S.phase === 'victory');
          // 玻璃边缘一圈深色密封胶条（不做亮金属框）
          ctx.strokeStyle = 'rgba(18,12,9,0.72)'; ctx.lineWidth = 2.2; ctx.strokeRect(gx, gy, gw, gh);
          // 上/下沿：各钉 2 块错落横板，板间留缝，露出木框
          const topY = wy + (gy - wy) * 0.24, botY = gy + gh + (wy + wh - gy - gh) * 0.28;
          const bandH = Math.max(8, (gy - wy) * 0.42);
          ironStrip(ctx, wx + 3, topY + (hash(wx) - 0.5) * 2, ww * 0.46, bandH, wx * 0.5 + 3);
          ironStrip(ctx, wx + ww * 0.52, topY + (hash(wx + 1) - 0.5) * 2, ww * 0.45, bandH, wx * 0.5 + 17);
          ironStrip(ctx, wx + 5, botY + (hash(wx + 2) - 0.5) * 2, ww * 0.43, bandH, wx * 0.5 + 31);
          ironStrip(ctx, wx + ww * 0.50, botY + (hash(wx + 3) - 0.5) * 2, ww * 0.47, bandH, wx * 0.5 + 43);
          // 左/右沿：各钉 2 块错落竖板
          const leftX = wx + (gx - wx) * 0.2, rightX = gx + gw + (wx + ww - gx - gw) * 0.25;
          const bandW = Math.max(7, (gx - wx) * 0.55);
          ironStrip(ctx, leftX, wy + 6, bandW, wh * 0.44, wx * 0.5 + 57);
          ironStrip(ctx, leftX + (hash(wx + 4) - 0.5) * 2, wy + wh * 0.52, bandW, wh * 0.42, wx * 0.5 + 71);
          ironStrip(ctx, rightX, wy + 8, bandW, wh * 0.46, wx * 0.5 + 83);
          ironStrip(ctx, rightX + (hash(wx + 5) - 0.5) * 2, wy + wh * 0.54, bandW, wh * 0.40, wx * 0.5 + 97);
        }
        ctx.restore();
      }
      // 门加固（室内视角中央木门 DOOR）
      const [dx, dy, dw, dh] = DOOR;
      if (lv === 1) {
        ctx.save();
        ctx.beginPath(); ctx.rect(dx, dy, dw, dh); ctx.clip();
        ctx.translate(dx + dw / 2, dy + dh / 2); ctx.rotate(-0.22);
        const g = ctx.createLinearGradient(-5, 0, 5, 0);
        g.addColorStop(0, '#5a3e26'); g.addColorStop(0.5, '#8a6440'); g.addColorStop(1, '#5a3e26');
        ctx.fillStyle = g; ctx.fillRect(-4.5, -dh / 2 - 6, 9, dh + 12);
        nail(ctx, 0, -dh / 2 + 6); nail(ctx, 0, dh / 2 - 6); ctx.restore();
      } else if (lv === 2) {
        ctx.fillStyle = 'rgba(78,57,36,0.82)'; ctx.fillRect(dx, dy, dw, dh);
        ctx.strokeStyle = 'rgba(28,24,20,0.55)'; ctx.lineWidth = 1.2;
        for (let yy = dy + 18; yy < dy + dh - 10; yy += 22) {
          ctx.beginPath(); ctx.moveTo(dx, yy); ctx.lineTo(dx + dw, yy); ctx.stroke();
        }
        ctx.fillStyle = '#463a30';
        for (let yy = dy + 24; yy < dy + dh - 12; yy += 44) ctx.fillRect(dx, yy, dw, 3);
        for (const xx of [dx + 9, dx + dw / 2, dx + dw - 9]) for (const yy of [dy + 12, dy + dh - 12]) rivet(ctx, xx, yy);
      } else if (lv >= 3) {
        // 加固门：错落钉上的锈铁板（露出原木门板），横竖交错 + 一枚黄铜窥孔（猫眼）
        // 保留底图木门质感，只钉 4 块交错的铁板
        ironStrip(ctx, dx + 2, dy + 6, dw - 4, dh * 0.24, 913);
        ironStrip(ctx, dx + 4, dy + dh * 0.30, dw - 8, dh * 0.20, 927);
        ironStrip(ctx, dx + 2, dy + dh * 0.56, dw - 4, dh * 0.20, 941);
        ironStrip(ctx, dx + 4, dy + dh * 0.78, dw - 8, dh * 0.19, 955);
        // 猫眼：黄铜外圈 + 深色镜片 + 微弱反光，呼吸提示可点
        const [px, py] = PEEK_CENTER;
        const pulse = 0.55 + 0.45 * Math.sin(now * 0.004);
        glow(ctx, px, py, 15, [245, 178, 88], 0.12 * pulse);
        ctx.fillStyle = '#8a6a3c'; ctx.beginPath(); ctx.arc(px, py, 7.5, 0, 7); ctx.fill();
        ctx.fillStyle = '#c9a86a'; ctx.beginPath(); ctx.arc(px, py, 6.2, 0, 7); ctx.fill();
        ctx.fillStyle = '#0d1116'; ctx.beginPath(); ctx.arc(px, py, 4.4, 0, 7); ctx.fill();
        ctx.fillStyle = `rgba(255,150,80,${0.35 + 0.3 * pulse})`;
        ctx.beginPath(); ctx.arc(px - 1.3, py - 1.3, 1.5, 0, 7); ctx.fill();
        ctx.strokeStyle = '#3a2e1c'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(px, py, 7.5, 0, 7); ctx.stroke();
      }
    }
  }

  // 室内裁剪：排除两扇窗的透明玻璃区，保证压暗/暗角只作用于屋内，不糊窗外
  function clipInterior(ctx, lv) {
    const l = lv == null ? (S ? S.build.boards : 0) : lv;
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    for (const [wx, wy, ww, wh] of [WIN_L, WIN_R]) {
      const [gx, gy, gw, gh] = windowGlass(l, wx, wy, ww, wh);
      ctx.rect(gx, gy, gw, gh);
    }
    ctx.clip('evenodd');
  }

  // 窗外动态世界：天光、楼群灯火、血月/火海余烬，让「外面」真正活起来、始终清晰可见
  function drawWindowWorld(ctx, now, disaster, ruinV) {
    const fire = disaster ? 0.5 + 0.5 * smooth(clamp((ruinV - 0.40) / 0.32, 0, 1)) : 0;
    const flick = 0.65 + 0.35 * Math.sin(now * 0.004) * Math.sin(now * 0.009 + 1.2);
    [WIN_L, WIN_R].forEach(([wx, wy, ww, wh], wi) => {
      ctx.save();
      ctx.beginPath(); ctx.rect(wx + 4, wy + 4, ww - 8, wh - 8); ctx.clip();
      ctx.globalCompositeOperation = 'screen';
      const sky = ctx.createLinearGradient(0, wy, 0, wy + wh);
      if (disaster) {
        // 灾变：整片天空被火海烧红，越靠近地平线越亮
        sky.addColorStop(0, `rgba(178,44,32,${0.20 + 0.14 * fire})`);
        sky.addColorStop(0.45, `rgba(242,104,42,${0.18 + 0.22 * fire * flick})`);
        sky.addColorStop(1, `rgba(255,150,58,${0.16 + 0.24 * fire * flick})`);
      } else {
        sky.addColorStop(0, 'rgba(255,190,120,0.13)');
        sky.addColorStop(0.6, 'rgba(255,150,86,0.08)');
        sky.addColorStop(1, 'rgba(120,90,80,0.02)');
      }
      ctx.fillStyle = sky; ctx.fillRect(wx, wy, ww, wh);
      // 楼群零星灯火 / 远处火点闪烁
      for (let i = 0; i < 18; i++) {
        const lx = wx + 8 + hash(i * 3.1 + wx) * (ww - 16);
        const ly = wy + wh * (0.42 + hash(i * 7.7 + wx) * 0.48);
        const pulse = 0.55 + 0.45 * Math.sin(now * 0.002 + i * 2.1);
        const col = disaster ? [255, 146, 62] : [255, 198, 120];
        ctx.fillStyle = rgba(col, (0.28 + 0.42 * pulse) * (disaster ? 1 : 0.65));
        ctx.fillRect(lx, ly, disaster ? 2.6 : 1.6, disaster ? 3 : 1.6);
      }
      // 灾变：舔舐上升的火舌与跳动火柱（沿窗下缘烧起，让火海真正动起来）
      if (disaster && fire > 0.05) {
        for (let i = 0; i < 10; i++) {
          const fx = wx + 10 + hash(i * 4.1 + wi * 7) * (ww - 20);
          const fh = (20 + hash(i * 8.3 + wi) * 38) * (0.7 + 0.55 * flick) * fire;
          const fy = wy + wh - 4;
          const fg = ctx.createLinearGradient(fx, fy, fx, fy - fh);
          fg.addColorStop(0, `rgba(255,210,110,${0.62 * fire})`);
          fg.addColorStop(0.45, `rgba(255,116,42,${0.46 * fire})`);
          fg.addColorStop(1, 'rgba(180,40,20,0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.moveTo(fx - 6, fy);
          ctx.quadraticCurveTo(fx - 3 + Math.sin(now * 0.006 + i) * 3, fy - fh * 0.55, fx + Math.sin(now * 0.008 + i) * 4, fy - fh);
          ctx.quadraticCurveTo(fx + 3 + Math.sin(now * 0.006 + i) * 3, fy - fh * 0.55, fx + 6, fy);
          ctx.closePath(); ctx.fill();
        }
        // 上升的火星余烬
        for (let i = 0; i < 24; i++) {
          const t = ((now * (0.00012 + hash(i * 2.7) * 0.00016) + hash(i * 6.1)) % 1);
          const ex = wx + 8 + hash(i * 3.9 + wi) * (ww - 16) + Math.sin(now * 0.002 + i) * 5;
          const ey = wy + wh - t * wh * 0.92;
          ctx.fillStyle = `rgba(255,${170 + Math.floor(hash(i) * 60)},80,${(1 - t) * 0.75 * fire})`;
          ctx.beginPath(); ctx.arc(ex, ey, 0.6 + hash(i * 5) * 1.2, 0, 7); ctx.fill();
        }
      }
      // 血月红晕（灾变期更大更红更亮，随火光呼吸）
      const mx = wx + ww * (wi === 0 ? 0.24 : 0.42);
      const my = wy + wh * 0.24;
      glow(ctx, mx, my, disaster ? 96 : 64, disaster ? [238, 56, 40] : [255, 186, 114], disaster ? 0.24 * flick : 0.06);
      ctx.restore();
    });
  }

  function drawBackdrop(ctx, lit, now, disaster, ruinV, zeds, zedCount, pressure) {
    // 背景随进程演进：准备期是完好城市，末段开始渗火，灾变后彻底烧成火海焦土
    // ruin: 准备期 0.06→0.40，灾变后 0.40→1.00
    const blend = disaster
      ? 0.45 + 0.55 * smooth(clamp((ruinV - 0.40) / 0.32, 0, 1))
      : smooth(clamp((ruinV - 0.26) / 0.14, 0, 1)) * 0.18;

    if (calmReady) ctx.drawImage(calmImg, 0, 0, W, H);
    else if (bgReady) ctx.drawImage(bgImg, 0, 0, W, H);
    if (blend > 0.005 && bgReady) {
      ctx.save();
      ctx.globalAlpha = blend;
      ctx.drawImage(bgImg, 0, 0, W, H);
      ctx.restore();
    }

    // 准备期随时间推进微微转冷压暗（仅屋内），酝酿山雨欲来；灾变后淡出
    const tension = clamp((ruinV - 0.06) / 0.34, 0, 1);
    const calmTint = (1 - blend) * (0.04 + 0.12 * tension);
    if (calmTint > 0.005) {
      ctx.save(); clipInterior(ctx);
      ctx.fillStyle = `rgba(10,16,30,${calmTint})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 灯亮时屋内暖光笼罩 + 浮尘；灯灭时只压暗屋内，窗外余烬仍在
    if (lit) {
      const fl = 0.95 + Math.sin(now * 0.004) * 0.05;
      ctx.save();
      clipInterior(ctx);
      ctx.globalCompositeOperation = 'screen';
      glow(ctx, 450, 150, 340, [255, 178, 90], 0.16 * fl);
      glow(ctx, 214, 210, 130, [242, 169, 75], 0.08);
      glow(ctx, 648, 220, 130, [242, 169, 75], 0.08);
      ctx.restore();
      for (let i = 0; i < 18; i++) {
        const px = 450 + (hash(i * 4.3) - 0.5) * 460;
        const py = ((now * 0.008 + hash(i * 7.1) * 380) % 380);
        ctx.fillStyle = `rgba(255,224,160,${0.08 + hash(i) * 0.14})`;
        ctx.beginPath(); ctx.arc(px, py, 0.8 + hash(i * 2) * 0.9, 0, 7); ctx.fill();
      }
    } else {
      ctx.save(); clipInterior(ctx);
      ctx.fillStyle = 'rgba(8,10,16,0.34)';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 窗外动态世界（天光/灯火/血月），随后叠动态尸群，均在加固层之前、透过板缝可见
    drawWindowWorld(ctx, now, disaster, ruinV);
    drawWindowZombies(ctx, zeds, zedCount, now, disaster, ruinV, pressure);
    // 光柱 / 沙尘直灌 / 地板条纹光影（在板条之前，光从缝隙透出）
    drawWindowLight(ctx, now, disaster, ruinV, S.build.boards, lit);
    // 屋内设施（随建造等级实体变化）+ 门窗封堵
    drawRoomFacilities(ctx, now, lit);
    drawBackdropFacilities(ctx, now, lit);
    // 设施柔光反馈（与写实底图融合）
    if (S.build.stove > 0) {
      const f = 0.7 + 0.3 * Math.sin(now * 0.015);
      glow(ctx, 718, 356, 28, [240, 120, 50], 0.26 * f);
    }
    if (S.build.garden > 0 && lit) glow(ctx, 209, 396, 46, [120, 190, 110], 0.09);
    // 窗外火海呼吸闪烁（透过两扇窗，随底图淡入才出现；火光映到窗框上）
    if (blend > 0.15) {
      const f = 0.5 + 0.5 * Math.sin(now * 0.003) * Math.sin(now * 0.007 + 1);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const [wx, wy, ww, wh] of [WIN_L, WIN_R]) {
        ctx.save(); ctx.beginPath(); ctx.rect(wx, wy, ww, wh); ctx.clip();
        glow(ctx, wx + ww / 2, wy + wh * 0.7, 130, [235, 96, 42], (0.12 + 0.15 * f) * blend);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  /* ---------------- 室内视角：透过两扇窗看到的动态尸群 ---------------- */
  // 底图灾变期已自带窗外尸群剪影；这里再叠随天数/尸压增多的动态游荡者，
  // 严格裁剪在两扇窗玻璃内，随 zedCount 从远到近铺开，绝不画到屋内墙上。
  function drawWindowZombies(ctx, zeds, zedCount, now, disaster, ruinV, pressure) {
    if (!zeds || zedCount <= 0 || ruinV < 0.30) return;
    const fire = disaster ? 0.5 + 0.5 * smooth(clamp((ruinV - 0.40) / 0.32, 0, 1)) : 0;
    const press = clamp((pressure || 0) / 100, 0, 1);
    const wins = [
      { win: WIN_L, ground: WIN_L[1] + WIN_L[3] - 16, span: WIN_L[2] },
      { win: WIN_R, ground: WIN_R[1] + WIN_R[3] - 14, span: WIN_R[2] }
    ];
    for (let i = 0; i < zedCount; i++) {
      const z = zeds[i];
      if (!z) continue;
      const w = wins[i % 2];
      const [wx, wy, ww, wh] = w.win;
      const depth = z.depth || 1;
      const ds = (0.72 + depth * 0.22) * (z.size || 1);
      const drift = Math.sin(now * 0.0006 * z.speed + z.phase) * (8 + depth * 3);
      // 沿窗宽分布，随尸压逐渐向窗中央/近处挤
      const frac = hash(i * 1.7 + 0.3);
      const baseX = wx + 12 + frac * (ww - 24) + drift;
      const zx = clamp(baseX, wx + 8, wx + ww - 8);
      const zy = w.ground - (3 - depth) * 5 + press * 5;
      const sway = Math.sin(now * 0.003 * z.speed + z.phase) * 2.6;
      const alpha = (disaster ? 0.88 : 0.30) * (0.65 + depth * 0.1);
      const body = mix([20, 16, 18], [34, 26, 26], 0.35);

      ctx.save();
      ctx.beginPath(); ctx.rect(wx + 2, wy + 2, ww - 4, wh - 4); ctx.clip();
      ctx.globalAlpha = clamp(alpha * (disaster ? 1 : 0.5), 0, 0.95);
      ctx.fillStyle = body;
      // 躯干（略前倾，朝窗）与头
      ctx.beginPath(); ctx.ellipse(zx + sway * 0.3, zy - 10 * ds, 5 * ds, 12 * ds, 0.14, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(zx + sway * 0.5, zy - 23 * ds, 4.6 * ds, 0, 7); ctx.fill();
      // 前伸的双臂（丧尸典型姿态，随步态晃动）
      ctx.strokeStyle = body; ctx.lineWidth = 2.2 * ds; ctx.lineCap = 'round';
      const reach = Math.sin(now * 0.003 * z.speed + z.phase) * 1.5 * ds;
      ctx.beginPath(); ctx.moveTo(zx - 3 * ds, zy - 16 * ds); ctx.lineTo(zx - 7 * ds, zy - 11 * ds - reach); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(zx + 3 * ds, zy - 16 * ds); ctx.lineTo(zx + 7 * ds, zy - 11 * ds + reach); ctx.stroke();
      // 双腿
      const step = Math.sin(now * 0.004 * z.speed + z.phase) * 2.6 * ds;
      ctx.lineWidth = 2.6 * ds;
      ctx.beginPath(); ctx.moveTo(zx - 1, zy); ctx.lineTo(zx - 2 + step, zy + 9 * ds); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(zx + 1, zy); ctx.lineTo(zx + 2 - step, zy + 9 * ds); ctx.stroke();
      // 火光逆光勾边（让尸群在火海前轮廓分明）
      if (fire > 0.1) {
        ctx.strokeStyle = `rgba(255,142,68,${0.35 + 0.35 * fire})`; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.arc(zx + sway * 0.5, zy - 23 * ds, 4.6 * ds, Math.PI * 0.75, Math.PI * 1.95); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(zx + sway * 0.3, zy - 10 * ds, 5 * ds, 12 * ds, 0.14, Math.PI * 0.9, Math.PI * 1.6); ctx.stroke();
      }
      ctx.restore();
    }

    // 贴窗近景尸：尸压升高时，个别丧尸贴近玻璃，脸与拍窗手掌压在窗上，压迫感直扑眼前
    if (disaster && fire > 0.2 && press > 0.12) {
      const nearN = Math.min(3, 1 + Math.floor(press * 2.6));
      for (let k = 0; k < nearN; k++) {
        const [wx, wy, ww, wh] = [WIN_L, WIN_R][k % 2];
        const cx = wx + ww * (0.24 + hash(k * 4.7 + 1) * 0.52);
        const cy = wy + wh * (0.50 + hash(k * 3.1 + 2) * 0.16);
        const pulse = 0.94 + 0.06 * Math.sin(now * 0.002 + k);
        ctx.save();
        ctx.beginPath(); ctx.rect(wx + 2, wy + 2, ww - 4, wh - 4); ctx.clip();
        ctx.globalAlpha = clamp((0.26 + 0.42 * press) * fire, 0, 0.76);
        // 贴窗的肩背（宽扁压在玻璃下缘）+ 脖颈 + 压平的脸
        ctx.fillStyle = '#140f12';
        ctx.beginPath(); ctx.ellipse(cx, cy + 30, 30 * pulse, 17 * pulse, 0, 0, 7); ctx.fill();
        ctx.fillRect(cx - 4, cy + 7, 8, 10);
        ctx.beginPath(); ctx.ellipse(cx, cy - 3, 10.5 * pulse, 13 * pulse, 0.06, 0, 7); ctx.fill();
        // 凹陷眼窝与暗红反光 + 张开的嘴（火光映出的丧尸脸）
        ctx.fillStyle = 'rgba(8,5,6,0.85)';
        ctx.beginPath(); ctx.ellipse(cx - 4, cy - 5, 2.6, 3.2, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(cx + 4, cy - 5, 2.6, 3.2, 0, 0, 7); ctx.fill();
        ctx.fillStyle = `rgba(255,86,62,${0.5 + 0.3 * fire})`;
        ctx.beginPath(); ctx.arc(cx - 4, cy - 5, 0.9, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + 4, cy - 5, 0.9, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(6,3,4,0.9)';
        ctx.beginPath(); ctx.ellipse(cx, cy + 5, 3.2, 4.4, 0, 0, 7); ctx.fill();
        // 拍窗手掌与张开五指（火光描边，缓慢拍打玻璃）
        const hx = cx + (k % 2 ? -24 : 24), hy = cy + 10;
        const smack = Math.sin(now * 0.004 + k) * 1.5;
        ctx.strokeStyle = `rgba(255,132,68,${0.40 + 0.30 * fire})`;
        ctx.lineWidth = 1.5;
        ctx.fillStyle = 'rgba(24,16,18,0.92)';
        ctx.beginPath(); ctx.ellipse(hx, hy + smack, 5.5, 7, 0, 0, 7); ctx.fill(); ctx.stroke();
        for (let f = -2; f <= 2; f++) {
          ctx.beginPath(); ctx.moveTo(hx + f * 2.2, hy - 4 + smack);
          ctx.lineTo(hx + f * 3.4, hy - 14 - Math.abs(f) * 0.5 + smack);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  /* ---------------- 加固级：猫眼窥视外面（按住窥孔时） ---------------- */
  // 画面压暗，中央一枚圆形猫眼镜片，放大显示窗外火海/城市与游荡尸群
  function drawPeepholeView(ctx, now, disaster, ruinV, zeds, zedCount, pressure, cxArg, weatherV) {
    const cx = cxArg || W / 2, cy = H / 2, R = 168;
    ctx.save();
    ctx.fillStyle = 'rgba(4,5,8,0.86)';
    ctx.fillRect(0, 0, W, H);

    // 镜片内：裁切圆形，放大窗外景象
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R - 6, 0, 7); ctx.clip();
    const src = bgReady && (disaster || ruinV > 0.5) ? bgImg : (calmReady ? calmImg : bgImg);
    if (src && src.complete && src.naturalWidth) {
      // 取右窗窗外区域放大铺满镜片
      const [wx, wy, ww, wh] = WIN_R;
      const sx = wx, sy = wy, sw = ww, sh = wh;
      // 保持比例放大到覆盖直径
      const scale = Math.max((R * 2) / sw, (R * 2) / sh) * 1.15;
      const dw = sw * scale, dh = sh * scale;
      const drift = Math.sin(now * 0.0012) * 4; // 手持轻微晃动
      ctx.drawImage(src, sx, sy, sw, sh, cx - dw / 2 + drift, cy - dh / 2, dw, dh);
    } else {
      ctx.fillStyle = disaster ? '#2a100c' : '#2a241c';
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    }
    // 镜片内叠放大的动态尸群剪影（沿街道游荡）
    const press = clamp((pressure || 0) / 100, 0, 1);
    const count = Math.min(zedCount || 0, 18);
    for (let i = 0; i < count; i++) {
      const z = zeds && zeds[i]; if (!z) continue;
      const depth = z.depth || 1;
      const ds = (0.9 + depth * 0.35) * (z.size || 1);
      const frac = hash(i * 2.3 + 0.7);
      const zx = cx - R + 26 + frac * (R * 2 - 52) + Math.sin(now * 0.0008 * z.speed + z.phase) * 10;
      const zy = cy + R * 0.58 - (3 - depth) * 10 + press * 8;
      const sway = Math.sin(now * 0.003 * z.speed + z.phase) * 4 * ds;
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = '#120e10';
      ctx.beginPath(); ctx.ellipse(zx + sway * 0.3, zy - 12 * ds, 7 * ds, 17 * ds, 0.1, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(zx + sway * 0.5, zy - 32 * ds, 6 * ds, 0, 7); ctx.fill();
      const step = Math.sin(now * 0.004 * z.speed + z.phase) * 4 * ds;
      ctx.strokeStyle = '#120e10'; ctx.lineWidth = 4 * ds; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(zx - 2, zy); ctx.lineTo(zx - 4 + step, zy + 14 * ds); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(zx + 2, zy); ctx.lineTo(zx + 4 - step, zy + 14 * ds); ctx.stroke();
      if (disaster) {
        ctx.strokeStyle = 'rgba(255,132,64,0.45)'; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.arc(zx + sway * 0.5, zy - 32 * ds, 6 * ds, Math.PI * 0.75, Math.PI * 1.95); ctx.stroke();
      }
      ctx.restore();
    }
    // 镜片内雨丝：外面正下着暴雨（屋内依旧干爽）
    if (weatherV === 'rain' || weatherV === 'storm') {
      const st = weatherV === 'storm';
      ctx.strokeStyle = `rgba(196,220,244,${st ? 0.34 : 0.22})`;
      ctx.lineWidth = st ? 1.3 : 1;
      for (let i = 0; i < (st ? 34 : 20); i++) {
        const rx = cx - R + hash(i * 4.7) * (R * 2);
        const ry = cy - R + ((now * (st ? 0.5 : 0.35) + hash(i * 8.3) * (R * 2)) % (R * 2));
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 16); ctx.stroke();
      }
    }
    // 镜片暗角 + 火光呼吸
    const f = 0.6 + 0.4 * Math.sin(now * 0.006);
    if (disaster) {
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      glow(ctx, cx, cy - 40, R, [236, 96, 44], 0.14 * f);
      ctx.restore();
    }
    const vig = ctx.createRadialGradient(cx, cy, R * 0.45, cx, cy, R - 4);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.75, 'rgba(6,4,4,0.28)');
    vig.addColorStop(1, 'rgba(3,2,2,0.92)');
    ctx.fillStyle = vig; ctx.beginPath(); ctx.arc(cx, cy, R - 4, 0, 7); ctx.fill();
    ctx.restore();

    // 黄铜镜圈
    ctx.strokeStyle = '#b18c4e'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, cy, R - 3, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#3a2b16'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R + 1, 0, 7); ctx.stroke();
    ctx.restore();
  }

  /* =========================================================
   * 剖面避难所模式（正式版）
   * 左：室内暖光堡垒  |  中：剖面门四档封堵  |  右：常驻室外废墟带
   * 封堵只作用在中门，右侧室外带永远可见，承载随时间递增的末世景象与尸群；
   * 雨 / 闪电 / 冷色压暗严格裁剪在右侧室外带，屋内绝不下雨。
   * ========================================================= */
  // 四档写实门底图：敞开(0) / 半封(1) / 全封(2) / 加固(3)，同构图同光影，
  // 只把门扇区域换掉，室内家具与右侧室外带 100% 复用原底图，交叉淡入零漂移
  const CROSS_SRCS = [
    'assets/cross-base.jpg?v=20261230h', 'assets/cross-door-1.jpg?v=20261230h',
    'assets/cross-door-2.jpg?v=20261230h', 'assets/cross-door-3.jpg?v=20261230h'
  ];
  const crossImgs = CROSS_SRCS.map(() => new Image());
  let crossReady = false, crossLoaded = 0;
  function crossOneDone() { if (++crossLoaded >= CROSS_SRCS.length) crossReady = true; }
  crossImgs.forEach((img, i) => {
    img.onload = crossOneDone;
    img.onerror = crossOneDone; // 单张失败也放行，避免永远卡在占位
    img.src = CROSS_SRCS[i];
  });
  const crossImg = crossImgs[0]; // 室外带/猫眼镜片始终取原底图（右侧室外四档一致）
  let doorFadeLv = 0, doorFadeFrom = 0, doorFadeStart = -1e9, crossFirstFrame = true;

  // 右侧室外带（断墙外侧）多边形，雨/火/尸/闪电严格裁在此，屋内绝不下雨
  const CROSS_OUT = [[622, 0], [900, 0], [900, 460], [648, 460], [640, 402], [630, 336], [624, 268], [622, 188], [622, 96]];
  // 中间剖面门（门洞 + 向外敞开的木门板 + 断墙门框），封堵四档只作用在这里
  const CROSS_DOOR = [456, 28, 168, 428];
  const CROSS_PEEK = [516, 218]; // 加固级门上黄铜猫眼中心（对齐写实底图，可点击窥视）

  function crossOutdoorPath(c) {
    c.beginPath(); c.moveTo(CROSS_OUT[0][0], CROSS_OUT[0][1]);
    for (let i = 1; i < CROSS_OUT.length; i++) c.lineTo(CROSS_OUT[i][0], CROSS_OUT[i][1]);
    c.closePath();
  }
  function clipCrossOutdoor(c) { crossOutdoorPath(c); c.clip(); }
  function clipCrossInterior(c) {
    // 室内 = 整幅减去右侧室外带
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(CROSS_OUT[0][0], CROSS_OUT[0][1]);
    for (let i = CROSS_OUT.length - 1; i >= 0; i--) c.lineTo(CROSS_OUT[i][0], CROSS_OUT[i][1]);
    c.lineTo(0, 460); c.closePath(); c.clip();
  }

  // 末世浓度 0..1：准备期缓慢升高（0.06→0.40），灾变后随天数爬满（0.40→1.00）
  function crossIntensity(ruinV, disaster) {
    return disaster ? clamp(0.30 + 0.70 * (ruinV - 0.40) / 0.60, 0, 1)
                    : clamp((ruinV - 0.06) / 0.34, 0, 1) * 0.22;
  }

  // 右侧室外带：随时间越来越浓的血月、火海、火舌、火星、浓烟（严格裁在室外）
  function drawCrossOutdoorWorld(c, now, disaster, ruinV, weatherV) {
    const k = crossIntensity(ruinV, disaster); // 0..1 单调递增
    const fire = disaster ? clamp(0.35 + 0.65 * (ruinV - 0.40) / 0.60, 0, 1) : k * 0.4;
    const flick = 0.62 + 0.38 * Math.sin(now * 0.0037) * Math.sin(now * 0.0083 + 1.1);
    c.save(); clipCrossOutdoor(c);

    // 天空：准备期阴冷灰蓝随进程压暗；灾变转血橙→深红，浓度随 k 上升
    const sky = c.createLinearGradient(0, 0, 0, 340);
    if (disaster) {
      sky.addColorStop(0, `rgba(${Math.round(46 + 58 * k)},${Math.round(16 + 12 * k)},${Math.round(20 + 6 * k)},${0.34 + 0.34 * k})`);
      sky.addColorStop(0.6, `rgba(${Math.round(120 + 70 * k)},${Math.round(38 + 34 * k)},${Math.round(24 + 10 * k)},${0.22 + 0.30 * k})`);
      sky.addColorStop(1, `rgba(28,12,10,${0.22 + 0.22 * k})`);
    } else {
      sky.addColorStop(0, `rgba(18,26,38,${0.14 + 0.24 * k})`);
      sky.addColorStop(1, `rgba(24,28,34,${0.10 + 0.16 * k})`);
    }
    c.fillStyle = sky; c.fillRect(620, 0, 280, 340);

    // 血月 / 阴月：随时间变大变亮
    const mx = 818, my = 74 + (1 - k) * 14, mr = 20 + 16 * k;
    const mCol = disaster ? [232, 78, 54] : [196, 204, 214];
    glow(c, mx, my, mr * (disaster ? 3.6 : 1.8), mCol, disaster ? 0.18 + 0.30 * k : 0.06 + 0.05 * k);
    c.fillStyle = disaster ? `rgba(${Math.round(188 + 46 * k)},${Math.round(64 + 22 * k)},52,${0.55 + 0.35 * k})`
                           : `rgba(198,206,216,${0.22 + 0.12 * k})`;
    c.beginPath(); c.arc(mx, my, mr * 0.52, 0, 7); c.fill();

    // 地平线火海 + 楼群底部燃烧（浓度随 k）
    if (fire > 0.06) {
      c.save(); c.globalCompositeOperation = 'screen';
      const hg = c.createLinearGradient(0, 180, 0, 360);
      hg.addColorStop(0, `rgba(220,72,34,${0.06 * fire})`);
      hg.addColorStop(0.7, `rgba(240,104,42,${(0.18 + 0.22 * k) * fire * flick})`);
      hg.addColorStop(1, `rgba(180,52,26,${0.10 * fire})`);
      c.fillStyle = hg; c.fillRect(620, 180, 280, 200);
      // 火光：柔和的椭圆晕染火团与上升火柱，无硬边三角，随 k 增多变亮
      const tongues = Math.round(4 + 12 * k);
      for (let i = 0; i < tongues; i++) {
        const fx = 632 + hash(i * 3.7 + 2) * 258;
        const fy = 258 + hash(i * 5.1) * 70;
        const fh = (20 + hash(i * 7.3) * 34) * (0.55 + 0.65 * k) * (0.82 + 0.18 * Math.sin(now * 0.006 + i));
        const fw = (9 + hash(i * 2.9) * 10) * (0.7 + 0.5 * k);
        const sway = Math.sin(now * 0.005 + i) * 3;
        c.save();
        c.translate(fx + sway, fy - fh * 0.32);
        c.scale(1, fh / (fw * 1.5)); // 竖向拉长的柔和火团
        const fg = c.createRadialGradient(0, 0, 0, 0, 0, fw * 1.5);
        fg.addColorStop(0, `rgba(255,186,88,${0.40 * fire})`);
        fg.addColorStop(0.45, `rgba(242,104,42,${0.20 * fire})`);
        fg.addColorStop(1, 'rgba(180,40,20,0)');
        c.fillStyle = fg;
        c.beginPath(); c.arc(0, 0, fw * 1.5, 0, 7); c.fill();
        c.restore();
      }
      // 上升火星余烬
      const embers = Math.round(8 + 30 * k);
      for (let i = 0; i < embers; i++) {
        const ex = 628 + hash(i * 4.3) * 262;
        const ey = ((now * (0.022 + hash(i) * 0.03) + hash(i * 7.1) * 420) % 420);
        const a = (1 - ey / 420) * (0.35 + 0.4 * flick);
        c.fillStyle = `rgba(255,${145 + Math.round(hash(i * 3) * 65)},72,${a})`;
        c.beginPath(); c.arc(ex + Math.sin(now * 0.002 + i) * 6, 420 - ey, 0.7 + hash(i * 5) * 1.4, 0, 7); c.fill();
      }
      c.restore();
    }

    // 浓烟：随 k 加厚，压在天空上
    if (k > 0.15) {
      for (let i = 0; i < 5; i++) {
        const sx = 652 + hash(i * 9.1) * 230 + Math.sin(now * 0.0004 + i) * 12;
        const sy = 150 + hash(i * 6.3) * 90 - ((now * 0.006 + hash(i * 4) * 200) % 180);
        glow(c, sx, sy, 55 + 45 * k, [36, 26, 24], 0.10 + 0.14 * k);
      }
    }
    c.restore();
  }

  // 右侧室外带：动态游荡尸群（数量直接由 zedCount 驱动，随时间/天数不断增多）
  function drawCrossOutdoorZombies(c, zeds, zedCount, now, disaster, ruinV, pressure) {
    const n = Math.min(zedCount || 0, zeds ? zeds.length : 0);
    if (n <= 0) return;
    const k = crossIntensity(ruinV, disaster);
    const press = clamp((pressure || 0) / 100, 0, 1);
    c.save(); clipCrossOutdoor(c);
    for (let i = 0; i < n; i++) {
      const z = zeds[i]; if (!z) continue;
      const depth = z.depth || 0;                // 0 远 .. 3 近
      const frac = hash(i * 2.3 + 0.7);
      const bx = 636 + frac * 252;
      // 真·持续游荡：三角波匀速来回走，到端点转身，每只领地/周期/起步相位都错开
      const travel = 18 + depth * 8 + hash(i * 3.7) * 14;
      const period = 5600 / (z.speed || 0.7);   // ms 走完半程，肉眼可见的步速
      const cyc = ((now + z.phase * 1300) % period) / period * 2; // 0..2
      const tri = cyc < 1 ? cyc : 2 - cyc;       // 0→1→0
      const dir = cyc < 1 ? 1 : -1;              // 行进朝向
      const x = clamp(bx - travel + tri * travel * 2, 628, 894);
      const y = 300 + depth * 34 + hash(i * 4.1) * 20 + press * 8;
      const s = (0.55 + depth * 0.22) * (z.size || 1);
      const gait = now * 0.0065 * (z.speed || 0.7) + z.phase * 3; // 步频与位移同步
      const bob = Math.abs(Math.sin(gait)) * 1.8 * s;             // 走路上下起伏
      const sway = Math.sin(gait) * 2.8 * s;                      // 身体左右摇晃
      const alpha = (disaster ? 0.62 + 0.26 * k : 0.26 + 0.16 * k) * (0.6 + depth * 0.12);
      const col = disaster ? [22, 14, 15] : [34, 34, 38];
      c.globalAlpha = clamp(alpha, 0, 0.94);
      c.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      c.strokeStyle = c.fillStyle; c.lineCap = 'round';
      // 躯干 + 头 + 朝行进方向前伸的双臂 + 交替迈步的双腿
      c.beginPath(); c.ellipse(x + sway * 0.3, y - 11 * s - bob, 4.6 * s, 11 * s, 0.12 * dir, 0, 7); c.fill();
      c.beginPath(); c.arc(x + sway * 0.5 + dir * 0.8 * s, y - 24 * s - bob, 4.3 * s, 0, 7); c.fill();
      c.lineWidth = 2.1 * s;
      const reach = Math.sin(gait + 0.9) * 2.4 * s;
      c.beginPath(); c.moveTo(x - 2 * s, y - 16 * s - bob); c.lineTo(x - 5 * s + dir * 4 * s, y - 11 * s - bob - reach); c.stroke();
      c.beginPath(); c.moveTo(x + 3 * s, y - 16 * s - bob); c.lineTo(x + dir * 9 * s, y - 12 * s - bob + reach); c.stroke();
      const step = Math.sin(gait) * 4.4 * s;
      c.lineWidth = 2.5 * s;
      c.beginPath(); c.moveTo(x - 1, y - bob); c.lineTo(x - 2 + step, y + 9 * s); c.stroke();
      c.beginPath(); c.moveTo(x + 1, y - bob); c.lineTo(x + 2 - step, y + 9 * s); c.stroke();
      // 火光微弱侧逆光（只在朝火一侧勾一缕暖边，避免头顶出现一圈"光环"）
      if (disaster && k > 0.25) {
        c.strokeStyle = `rgba(255,140,68,${0.12 + 0.18 * k})`; c.lineWidth = 0.8;
        c.beginPath(); c.arc(x + sway * 0.5, y - 24 * s - bob, 4.3 * s, Math.PI * 1.15, Math.PI * 1.75); c.stroke();
      }
    }
    // 高压尸群：贴着断墙外侧拍打的近景尸脸与手掌（落在室外带内，不压门框）
    if (disaster && press > 0.14) {
      const nearN = Math.min(3, 1 + Math.floor(press * 2.6));
      for (let j = 0; j < nearN; j++) {
        const cx = 656 + hash(j * 4.7 + 1) * 46;
        const cy = 190 + hash(j * 3.1 + 2) * 130;
        const pulse = 0.94 + 0.06 * Math.sin(now * 0.003 + j);
        c.globalAlpha = clamp((0.26 + 0.42 * press) * (0.5 + 0.5 * k), 0, 0.78);
        c.fillStyle = '#140f12';
        c.beginPath(); c.ellipse(cx, cy + 22, 22 * pulse, 13 * pulse, 0, 0, 7); c.fill();
        c.beginPath(); c.ellipse(cx, cy - 2, 9 * pulse, 11 * pulse, 0.06, 0, 7); c.fill();
        c.fillStyle = 'rgba(8,5,6,0.85)';
        c.beginPath(); c.ellipse(cx - 3.5, cy - 4, 2.3, 2.9, 0, 0, 7); c.fill();
        c.beginPath(); c.ellipse(cx + 3.5, cy - 4, 2.3, 2.9, 0, 0, 7); c.fill();
        c.fillStyle = `rgba(255,84,60,${0.5 + 0.3 * k})`;
        c.beginPath(); c.arc(cx - 3.5, cy - 4, 0.85, 0, 7); c.fill();
        c.beginPath(); c.arc(cx + 3.5, cy - 4, 0.85, 0, 7); c.fill();
        c.fillStyle = 'rgba(6,3,4,0.9)';
        c.beginPath(); c.ellipse(cx, cy + 4, 2.8, 3.8, 0, 0, 7); c.fill();
        // 拍门手掌：抬手→猛拍的周期动作
        const slap = Math.pow(Math.max(0, Math.sin(now * 0.0065 + j * 2.1)), 3);
        const hx = cx - 18, hy = cy + 12 - slap * 7;
        c.strokeStyle = `rgba(255,128,64,${0.35 + 0.35 * slap})`; c.lineWidth = 1.3;
        c.fillStyle = 'rgba(24,16,18,0.92)';
        c.beginPath(); c.ellipse(hx, hy, 4.5, 6, 0, 0, 7); c.fill(); c.stroke();
      }
    }
    c.restore();
  }

  // 室内暖光、光柱、浮尘、灯火（严格裁在室内，不糊右侧室外带）
  function drawCrossInteriorLight(c, now, lit, disaster, ruinV, lv) {
    const k = crossIntensity(ruinV, disaster);
    c.save(); clipCrossInterior(c);
    // 准备期随进程微微转冷压暗，酝酿山雨欲来
    if (!disaster && k > 0.02) {
      c.fillStyle = `rgba(10,16,30,${0.04 + 0.10 * k})`;
      c.fillRect(0, 0, 622, 460);
    }
    if (lit) {
      const fl = 0.94 + 0.06 * Math.sin(now * 0.004);
      c.save(); c.globalCompositeOperation = 'screen';
      glow(c, 140, 158, 230, [255, 178, 88], 0.20 * fl);   // 吊灯暖光
      glow(c, 375, 285, 120, [244, 162, 74], 0.10 * fl);   // 台灯暖光
      c.restore();
      for (let i = 0; i < 20; i++) {
        const px = 120 + hash(i * 4.3) * 440;
        const py = (now * 0.007 + hash(i * 7.1) * 400) % 400;
        c.fillStyle = `rgba(255,224,160,${0.07 + hash(i) * 0.13})`;
        c.beginPath(); c.arc(px, py, 0.7 + hash(i * 2) * 0.9, 0, 7); c.fill();
      }
    } else {
      c.fillStyle = 'rgba(8,10,16,0.32)';
      c.fillRect(0, 0, 622, 460);
    }
    // 剖面门缝斜射光柱（随封堵等级收窄，灾变转火橙），从门洞斜落到室内地板
    const beamCol = disaster ? [255, 138, 70] : [214, 226, 238];
    const beamA = (disaster ? 0.075 : 0.055) * (1 - lv * 0.16);
    if (beamA > 0.005) {
      c.save(); c.globalCompositeOperation = 'screen';
      const slits = [[0.18, 0.022], [0.27, 0.024], [0.37, 0.026], [0.48, 0.026], [0.59, 0.024], [0.70, 0.022]];
      for (const [fy, fh] of slits) {
        const sy = fy * 460, sh = fh * 460;
        const x0 = 474;
        const a = beamA * (0.85 + 0.15 * Math.sin(now * 0.002 + fy * 8));
        const gr = c.createLinearGradient(x0, sy, x0 - 150, 430);
        gr.addColorStop(0, `rgba(${beamCol[0]},${beamCol[1]},${beamCol[2]},${a})`);
        gr.addColorStop(1, `rgba(${beamCol[0]},${beamCol[1]},${beamCol[2]},0)`);
        c.fillStyle = gr;
        c.beginPath();
        c.moveTo(x0 - 14, sy); c.lineTo(x0 + 20, sy + sh * 0.6);
        c.lineTo(x0 - 108, 430); c.lineTo(x0 - 186, 430);
        c.closePath(); c.fill();
      }
      c.restore();
    }
    c.restore();
  }

  // 关上的整扇旧木门（敞开档不画，露出底图向外敞开的木门；其余档先把门拉回关上再逐级加固）
  function drawClosedDoorBase(c, dx, dy, dw, dh) {
    // 门扇底色：竖向拼板 + 木纹 + 边缘阴影，压暗吃进屋内暖光，贴近底图旧木门
    const g = c.createLinearGradient(dx, dy, dx + dw, dy);
    g.addColorStop(0, '#2b1e14'); g.addColorStop(0.35, '#44301f');
    g.addColorStop(0.7, '#392719'); g.addColorStop(1, '#22170f');
    c.fillStyle = g; c.fillRect(dx, dy, dw, dh);
    woodGrain(c, dx, dy, dw, dh, 37, 0.22);
    // 竖向拼板缝
    c.strokeStyle = 'rgba(18,11,7,0.55)'; c.lineWidth = 1.2;
    for (let i = 1; i < 4; i++) {
      const sx = dx + (dw * i) / 4;
      c.beginPath(); c.moveTo(sx, dy); c.lineTo(sx, dy + dh); c.stroke();
    }
    // 上下横撑木框
    for (const [py, ph] of [[dy + 26, 22], [dy + dh - 54, 22]]) {
      const hg = c.createLinearGradient(0, py, 0, py + ph);
      hg.addColorStop(0, '#4d3723'); hg.addColorStop(0.5, '#3a291a'); hg.addColorStop(1, '#25190f');
      c.fillStyle = hg; c.fillRect(dx, py, dw, ph);
      c.fillStyle = 'rgba(20,12,8,0.45)'; c.fillRect(dx, py + ph - 2, dw, 2);
    }
    // 左侧旧铁铰链（贴近门框一侧）
    for (const hy of [dy + 70, dy + dh - 100]) {
      c.fillStyle = '#2b2a28'; c.fillRect(dx + 2, hy, 22, 9);
      c.fillStyle = 'rgba(190,175,150,0.18)'; c.fillRect(dx + 2, hy, 22, 2);
      nail(c, dx + 9, hy + 4.5); nail(c, dx + 18, hy + 4.5);
    }
    // 门扇四周压暗，融进门框与断墙
    const edge = c.createLinearGradient(dx, 0, dx + 22, 0);
    edge.addColorStop(0, 'rgba(10,6,4,0.55)'); edge.addColorStop(1, 'rgba(10,6,4,0)');
    c.fillStyle = edge; c.fillRect(dx, dy, 22, dh);
    c.fillStyle = 'rgba(10,6,4,0.45)'; c.fillRect(dx + dw - 12, dy, 12, dh);
  }

  // 剖面门四档封堵（敞开→半封→全封→加固铁门窥孔），只作用在中间门扇，
  // 右侧室外带永远可见；加固级门上留一枚猫眼可点击窥视。
  function drawCrossDoor(c, now, lv, disaster, ruinV) {
    if (lv <= 0) return;
    const [dx, dy, dw, dh] = CROSS_DOOR;
    const k = crossIntensity(ruinV, disaster);
    c.save();
    c.beginPath(); c.rect(dx, dy, dw, dh); c.clip();
    drawClosedDoorBase(c, dx, dy, dw, dh);

    if (lv === 1) {
      // 半封：中央留一道真实透光观察缝，透出室外随时间变化的天光/火光与远处尸影
      const sy0 = dy + 158, sy1 = dy + dh - 158;
      const slitG = c.createLinearGradient(0, sy0, 0, sy1);
      if (disaster) {
        slitG.addColorStop(0, `rgba(${Math.round(150 + 60 * k)},${Math.round(62 + 30 * k)},42,${0.42 + 0.28 * k})`);
        slitG.addColorStop(0.55, `rgba(${Math.round(110 + 50 * k)},${Math.round(48 + 18 * k)},36,${0.5 + 0.25 * k})`);
        slitG.addColorStop(1, 'rgba(46,24,20,0.62)');
      } else {
        slitG.addColorStop(0, 'rgba(150,166,180,0.42)');
        slitG.addColorStop(0.55, 'rgba(120,136,150,0.36)');
        slitG.addColorStop(1, 'rgba(48,54,62,0.5)');
      }
      c.fillStyle = slitG; c.fillRect(dx + 14, sy0, dw - 28, sy1 - sy0);
      // 缝内模糊的远处尸影与火光，随 zedCount 增多
      if (disaster) {
        const sh = Math.round(2 + 6 * k);
        for (let i = 0; i < sh; i++) {
          const sx = dx + 24 + hash(i * 3.3) * (dw - 48);
          const sbase = sy1 - 4 - hash(i * 5.1) * 20;
          c.fillStyle = 'rgba(18,12,12,0.55)';
          c.beginPath(); c.ellipse(sx, sbase - 12, 3.2, 9, 0, 0, 7); c.fill();
          c.beginPath(); c.arc(sx, sbase - 23, 3, 0, 7); c.fill();
        }
      }
      // 缝两侧门框压暗，凸显透光
      c.fillStyle = 'rgba(12,8,6,0.6)'; c.fillRect(dx + 10, sy0, 5, sy1 - sy0); c.fillRect(dx + dw - 15, sy0, 5, sy1 - sy0);
      // 上下各钉做旧横木板，压暗融进底图
      for (const [py, ph] of [[dy + 40, 62], [dy + 108, 48], [dy + dh - 158, 48], [dy + dh - 104, 60]]) {
        const g = c.createLinearGradient(0, py, 0, py + ph);
        g.addColorStop(0, '#4a3522'); g.addColorStop(0.5, '#65482e'); g.addColorStop(1, '#382718');
        c.fillStyle = g; c.fillRect(dx - 4, py, dw + 8, ph);
        woodGrain(c, dx, py, dw, ph, py * 0.3, 0.24);
        for (let x = dx + 16; x < dx + dw; x += 34) nail(c, x, py + ph / 2);
        c.fillStyle = 'rgba(16,10,6,0.5)'; c.fillRect(dx - 4, py + ph - 3, dw + 8, 4);
      }
      // 一道做旧斜撑
      c.save(); c.translate(dx + dw / 2, dy + dh / 2); c.rotate(-0.16);
      const g = c.createLinearGradient(-5, 0, 5, 0);
      g.addColorStop(0, '#3d2a1a'); g.addColorStop(0.5, '#5c422a'); g.addColorStop(1, '#3d2a1a');
      c.fillStyle = g; c.fillRect(-5, -dh / 2 - 20, 10, dh + 40);
      nail(c, 0, -dh / 2 + 12); nail(c, 0, dh / 2 - 12); c.restore();
    } else if (lv === 2) {
      // 全封：经典「钉死门」——不铺横板，露出实心木门的竖拼板/横撑/铰链，
      // 外面钉 X 形交叉粗木撑 + 一道锈铁门闩，一眼可读是封死的门，并向加固档锈铁过渡
      const drawBrace = (ang, seed) => {
        c.save(); c.translate(dx + dw / 2, dy + dh / 2); c.rotate(ang);
        const bg = c.createLinearGradient(-11, 0, 11, 0);
        bg.addColorStop(0, '#2e2014'); bg.addColorStop(0.45, '#4e3823'); bg.addColorStop(1, '#2b1d12');
        c.fillStyle = bg; c.fillRect(-11, -dh / 2 - 24, 22, dh + 48);
        c.fillStyle = 'rgba(12,7,4,0.55)'; c.fillRect(9, -dh / 2 - 24, 2, dh + 48);
        c.strokeStyle = 'rgba(24,14,8,0.4)'; c.lineWidth = 0.8;
        for (let k = -2; k <= 2; k++) {
          c.beginPath(); c.moveTo(k * 3, -dh / 2 - 24); c.lineTo(k * 3, dh / 2 + 24); c.stroke();
        }
        nail(c, 0, -dh / 2 + 14); nail(c, 0, dh / 2 - 14); c.restore();
      };
      drawBrace(-0.24, 701);
      drawBrace(0.24, 733);
      // 中部一道锈铁门闩横压两条斜撑，带铆钉
      ironStrip(c, dx - 4, dy + dh * 0.48, dw + 8, 16, 757);
      rivetLine(c, dx + 8, dy + dh * 0.48 + 8, dx + dw - 8, dy + dh * 0.48 + 8, 30, 761);
    } else {
      // 加固：错落锈铁板钉满整扇门（长短交错、非整齐方格），横向加厚门闩，门上留一枚黄铜猫眼
      const plates = [
        [2, 10, dw * 0.62, 76], [dw * 0.66, 6, dw * 0.33, 96],
        [4, 94, dw * 0.36, 92], [dw * 0.40, 96, dw * 0.58, 78],
        [2, 190, dw * 0.54, 84], [dw * 0.58, 182, dw * 0.41, 98],
        [4, 282, dw * 0.43, 138], [dw * 0.47, 286, dw * 0.52, 134]
      ];
      plates.forEach((p, i) => ironStrip(c, dx + p[0], dy + p[1], p[2], p[3], 811 + i * 17));
      ironStrip(c, dx - 2, dy + 178, dw + 4, 15, 933);
      rivetLine(c, dx + 10, dy + 185, dx + dw - 10, dy + 185, 34, 941);
      // 猫眼：黄铜外圈 + 深色镜片 + 呼吸反光，提示可点
      const [px, py] = CROSS_PEEK;
      const pulse = 0.55 + 0.45 * Math.sin(now * 0.004);
      glow(c, px, py, 16, [245, 178, 88], 0.14 * pulse);
      c.fillStyle = '#8a6a3c'; c.beginPath(); c.arc(px, py, 8.2, 0, 7); c.fill();
      c.fillStyle = '#c9a86a'; c.beginPath(); c.arc(px, py, 6.8, 0, 7); c.fill();
      c.fillStyle = '#0d1116'; c.beginPath(); c.arc(px, py, 4.8, 0, 7); c.fill();
      c.fillStyle = `rgba(255,150,80,${0.35 + 0.3 * pulse * (0.4 + 0.6 * k)})`;
      c.beginPath(); c.arc(px - 1.4, py - 1.4, 1.6, 0, 7); c.fill();
      c.strokeStyle = '#3a2e1c'; c.lineWidth = 1.2; c.beginPath(); c.arc(px, py, 8.2, 0, 7); c.stroke();
    }
    c.restore();
  }

  // 室内设施升级的写实叠加（贴合底图暗调家具与投影，低饱和、带木纹与暖光反射，不像贴纸）
  function drawCrossFacilities(c, now, lit) {
    const b = S.build;
    c.save();
    // 室内暖光环境色（让叠加物件吃进屋里的暖光，而非孤立亮块）
    const ambient = lit ? 'rgba(255,188,110,0.10)' : 'rgba(18,20,28,0.28)';
    // 储物货架：底图已有罐头架，升级时在旁添做旧木箱（带木纹、投影、暖光边）
    if (b.shelves > 0) {
      const bx = 224, by = 304;
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.beginPath(); c.ellipse(bx + 26, by + 32, 30, 5, 0, 0, 7); c.fill();
      const stack = [[bx, by, 52, 30], [bx + 6, by - 26, 40, 26], [bx + 12, by - 48, 28, 22]];
      const cnt = Math.min(b.shelves, 3);
      for (let s = 0; s < cnt; s++) {
        const [x, y, w, h] = stack[s];
        const g = c.createLinearGradient(x, y, x + w * 0.8, y + h);
        g.addColorStop(0, '#5a4028'); g.addColorStop(0.45, '#463120'); g.addColorStop(1, '#2a1c12');
        c.fillStyle = g; c.fillRect(x, y, w, h);
        woodGrain(c, x, y, w, h, x * 0.4 + s, 0.14);
        c.strokeStyle = 'rgba(18,12,8,0.7)'; c.lineWidth = 1; c.strokeRect(x, y, w, h);
        c.fillStyle = 'rgba(255,196,120,0.09)'; c.fillRect(x, y, w, 2); // 顶沿暖光
        c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(x, y + h - 3, w, 3);
      }
      if (lit) glow(c, bx + 26, by - 10, 40, [255, 190, 112], 0.06);
    }
    // 净水器：桌边旧金属滤水桶，玻璃水位带微弱冷反光（不涂纯色亮块）
    if (b.purifier > 0) {
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.beginPath(); c.ellipse(318, 354, 14, 4, 0, 0, 7); c.fill();
      const g = c.createLinearGradient(306, 302, 330, 302);
      g.addColorStop(0, '#222c30'); g.addColorStop(0.45, '#39474c'); g.addColorStop(1, '#1a2226');
      c.fillStyle = g; rr(c, 306, 302, 24, 50, 3); c.fill();
      c.strokeStyle = 'rgba(10,14,16,0.8)'; c.lineWidth = 1; rr(c, 306, 302, 24, 50, 3); c.stroke();
      const wg = c.createLinearGradient(310, 312, 326, 340);
      wg.addColorStop(0, lit ? 'rgba(118,168,186,0.30)' : 'rgba(84,120,138,0.16)');
      wg.addColorStop(1, 'rgba(40,64,74,0.10)');
      c.fillStyle = wg; rr(c, 310, 312, 16, 28, 2); c.fill();
      c.fillStyle = 'rgba(220,236,240,0.14)'; c.fillRect(312, 314, 2, 24); // 玻璃竖向反光
    }
    // 种植箱：做旧木箱 + 暗绿菜苗（低饱和、错落叶片），Lv2 加细金属灯架
    if (b.garden > 0) {
      const gx = 108, gy = 390, gw = 136;
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.beginPath(); c.ellipse(gx + gw / 2, gy + 34, gw * 0.54, 8, 0, 0, 7); c.fill();
      const g = c.createLinearGradient(gx, gy, gx, gy + 30);
      g.addColorStop(0, '#523920'); g.addColorStop(0.5, '#3d2a18'); g.addColorStop(1, '#24170d');
      c.fillStyle = g; c.fillRect(gx, gy, gw, 30);
      woodGrain(c, gx, gy, gw, 30, gx * 0.2, 0.13);
      c.strokeStyle = 'rgba(18,12,8,0.8)'; c.lineWidth = 1.2; c.strokeRect(gx, gy, gw, 30);
      c.fillStyle = '#21160d'; c.fillRect(gx + 4, gy + 3, gw - 8, 6);
      c.fillStyle = 'rgba(255,190,116,0.08)'; c.fillRect(gx, gy, gw, 2);
      const n = [0, 5, 7, 9][b.garden] || 5;
      for (let i = 0; i < n; i++) {
        const sx = gx + 12 + i * ((gw - 24) / Math.max(1, n - 1)) + (hash(i * 2.7) - 0.5) * 5;
        const h = 8 + hash(i * 3.1) * 7;
        c.strokeStyle = '#3f5c32'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(sx, gy + 3); c.quadraticCurveTo(sx - 2, gy - h * 0.5, sx + (hash(i) - 0.5) * 4, gy - h); c.stroke();
        c.fillStyle = i % 2 ? '#4c6b3a' : '#587a44';
        c.beginPath(); c.ellipse(sx - 2.5, gy - h * 0.42, 3.2, 1.7, -0.45, 0, 7); c.fill();
        c.beginPath(); c.ellipse(sx + 2.5, gy - h * 0.58, 3.2, 1.7, 0.45, 0, 7); c.fill();
      }
      if (b.garden >= 2) {
        c.strokeStyle = '#2e241a'; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(gx + 4, gy); c.lineTo(gx + 4, gy - 32); c.lineTo(gx + gw - 4, gy - 32); c.lineTo(gx + gw - 4, gy); c.stroke();
        if (lit) glow(c, gx + gw / 2, gy - 30, 56, [160, 205, 122], 0.08);
      }
    }
    // 炉灶：红毯右侧地板靠前的铸铁柴火炉 + 汤锅 + 火光 + 蒸汽（与发电机拉开）
    if (b.stove > 0) {
      const sx = 322, sy = 386, sw = 44, sh = 42;
      const f = 0.72 + 0.28 * Math.sin(now * 0.014) + 0.08 * Math.sin(now * 0.037);
      // 地面投影 + 火光映地
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.beginPath(); c.ellipse(sx + sw / 2, sy + sh + 3, 27, 6, 0, 0, 7); c.fill();
      glow(c, sx + sw / 2, sy + sh + 1, 34, [232, 112, 46], 0.10 * f);
      // 烟囱（炉体右后侧向上）
      c.fillStyle = '#1b1714'; c.fillRect(sx + sw - 9, sy - 31, 7, 34);
      c.fillStyle = 'rgba(255,180,110,0.08)'; c.fillRect(sx + sw - 9, sy - 31, 1.5, 34);
      c.fillStyle = '#2a231d'; c.fillRect(sx + sw - 11, sy - 32, 11, 3);
      // 炉体（铸铁箱体，侧面受光）
      const bg = c.createLinearGradient(sx, sy, sx + sw, sy + sh);
      bg.addColorStop(0, '#3a312a'); bg.addColorStop(0.5, '#28221d'); bg.addColorStop(1, '#161310');
      c.fillStyle = bg; rr(c, sx, sy, sw, sh, 3); c.fill();
      strokeRR(c, sx, sy, sw, sh, 3, 'rgba(10,8,7,0.9)', 1);
      c.strokeStyle = 'rgba(12,10,8,0.7)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(sx + 3, sy + 5); c.lineTo(sx + sw - 3, sy + 5); c.stroke();
      nail(c, sx + 4, sy + 7); nail(c, sx + sw - 4, sy + 7);
      nail(c, sx + 4, sy + sh - 4); nail(c, sx + sw - 4, sy + sh - 4);
      // 炉膛门（内透暖红火光 + 铁栅 + 把手）
      const fx = sx + 9, fy = sy + 13, fw = 26, fh = 20;
      c.fillStyle = '#120e0b'; rr(c, fx, fy, fw, fh, 2); c.fill();
      const fg = c.createRadialGradient(fx + fw / 2, fy + fh * 0.75, 1, fx + fw / 2, fy + fh * 0.6, fw * 0.8);
      fg.addColorStop(0, `rgba(255,170,70,${0.9 * f})`);
      fg.addColorStop(0.55, `rgba(220,86,34,${0.75 * f})`);
      fg.addColorStop(1, 'rgba(70,22,10,0.3)');
      c.fillStyle = fg; rr(c, fx + 2, fy + 2, fw - 4, fh - 4, 1.5); c.fill();
      c.strokeStyle = 'rgba(20,15,12,0.9)'; c.lineWidth = 1.6;
      for (let i = 1; i <= 3; i++) { const gx = fx + (fw / 4) * i; c.beginPath(); c.moveTo(gx, fy + 2); c.lineTo(gx, fy + fh - 2); c.stroke(); }
      strokeRR(c, fx, fy, fw, fh, 2, 'rgba(95,78,62,0.7)', 1);
      c.fillStyle = '#7a6650'; c.fillRect(fx + fw - 3, fy + fh / 2 - 4, 2, 8);
      glow(c, sx + sw / 2, sy + 24, 30, [232, 116, 48], 0.18 * f);
      // 炉顶铁板 + 做旧铸铁汤锅
      c.fillStyle = '#4a4038'; c.fillRect(sx - 2, sy - 3, sw + 4, 4);
      c.fillStyle = 'rgba(255,190,120,0.10)'; c.fillRect(sx - 2, sy - 3, sw + 4, 1);
      const px = sx + 6, py = sy - 16, pw = 28, ph = 14;
      const pg = c.createLinearGradient(px, py, px + pw, py);
      pg.addColorStop(0, '#2e3336'); pg.addColorStop(0.45, '#4b5357'); pg.addColorStop(1, '#1c2022');
      c.fillStyle = pg; rr(c, px, py, pw, ph, 2); c.fill();
      strokeRR(c, px, py, pw, ph, 2, 'rgba(12,14,16,0.85)', 1);
      c.fillStyle = '#5c6569'; c.fillRect(px - 2, py - 2, pw + 4, 3);
      c.fillStyle = '#3a4144'; c.beginPath(); c.ellipse(px + pw / 2, py - 3, 7, 2.5, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,205,140,0.14)'; c.fillRect(px + 3, py + 1, 2, ph - 3);
      // 蒸汽
      for (let i = 0; i < 3; i++) {
        const t = (now * 0.0006 + i * 0.33) % 1;
        const wx = px + pw / 2 + Math.sin(t * 6 + i) * 4 + (i - 1) * 5;
        const wy = py - 6 - t * 26;
        c.fillStyle = `rgba(220,214,200,${0.12 * (1 - t)})`;
        c.beginPath(); c.ellipse(wx, wy, 3 + t * 3, 2 + t * 2, 0, 0, 7); c.fill();
      }
      // 铸铁支脚
      c.fillStyle = '#14110e'; c.fillRect(sx + 3, sy + sh, 4, 4); c.fillRect(sx + sw - 7, sy + sh, 4, 4);
    }
    // 发电机：门框左墙根的老式汽油机组（散热栅/排气管/油箱/启动盘/仪表，Lv2 消音器，开机抖动冒烟）
    if (b.generator > 0) {
      const on = S.genOn && S.inv.fuel > 0;
      const shake = on ? Math.sin(now * 0.09) * 0.45 : 0;
      const gx = 408 + shake, gy = 356, gw = 42, gh = 36;
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.beginPath(); c.ellipse(gx + gw / 2, gy + gh + 4, 26, 6, 0, 0, 7); c.fill();
      // 底座滑橇
      c.fillStyle = '#1b2225'; c.fillRect(gx - 2, gy + gh, gw + 4, 4);
      c.fillStyle = '#364247'; c.fillRect(gx, gy + gh - 2, 8, 6); c.fillRect(gx + gw - 8, gy + gh - 2, 8, 6);
      // 排气管（右上竖直）
      c.strokeStyle = '#2a3235'; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(gx + gw - 10, gy + 8); c.lineTo(gx + gw - 10, gy - 15); c.stroke();
      c.strokeStyle = 'rgba(255,190,120,0.10)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(gx + gw - 11.5, gy + 6); c.lineTo(gx + gw - 11.5, gy - 14); c.stroke();
      if (b.generator >= 2) {
        c.fillStyle = '#242e31'; rr(c, gx + gw - 15, gy - 19, 11, 7, 2); c.fill();
        strokeRR(c, gx + gw - 15, gy - 19, 11, 7, 2, 'rgba(10,14,16,0.9)', 1);
      }
      // 开机排烟
      if (on) {
        for (let i = 0; i < 3; i++) {
          const t = (now * 0.0008 + i * 0.34) % 1;
          const wx = gx + gw - 10 - t * 10 + Math.sin(t * 5 + i) * 2;
          const wy = gy - (b.generator >= 2 ? 20 : 16) - t * 22;
          c.fillStyle = `rgba(150,158,162,${0.13 * (1 - t)})`;
          c.beginPath(); c.ellipse(wx, wy, 2.5 + t * 3, 2 + t * 2, 0, 0, 7); c.fill();
        }
      }
      // 机身（做旧军绿/青灰金属箱体）
      const gg = c.createLinearGradient(gx, gy, gx + gw, gy + gh);
      gg.addColorStop(0, '#3b4649'); gg.addColorStop(0.45, '#2a3437'); gg.addColorStop(1, '#161d1f');
      c.fillStyle = gg; rr(c, gx, gy, gw, gh, 3); c.fill();
      strokeRR(c, gx, gy, gw, gh, 3, 'rgba(10,14,16,0.9)', 1);
      c.fillStyle = 'rgba(255,196,130,0.09)'; c.fillRect(gx, gy, gw, 1.5);
      // 散热格栅
      for (let i = 0; i < 5; i++) {
        c.fillStyle = 'rgba(10,14,16,0.75)'; c.fillRect(gx + 4 + i * 3.5, gy + 7, 2, gh - 14);
        c.fillStyle = 'rgba(150,168,172,0.10)'; c.fillRect(gx + 4 + i * 3.5, gy + 7, 0.8, gh - 14);
      }
      // 圆形拉绳启动盘（开机时缓慢转动）
      const cx = gx + 28, cy = gy + 20, cr = 8;
      c.fillStyle = '#1c2427'; c.beginPath(); c.arc(cx, cy, cr, 0, 7); c.fill();
      c.strokeStyle = 'rgba(120,136,140,0.45)'; c.lineWidth = 1; c.beginPath(); c.arc(cx, cy, cr, 0, 7); c.stroke();
      c.strokeStyle = 'rgba(90,104,108,0.5)'; c.lineWidth = 0.8;
      for (let a = 0; a < 6; a++) {
        const an = a * Math.PI / 3 + (on ? now * 0.004 : 0);
        c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(an) * (cr - 1), cy + Math.sin(an) * (cr - 1)); c.stroke();
      }
      c.fillStyle = '#556266'; c.beginPath(); c.arc(cx, cy, 2, 0, 7); c.fill();
      // 顶部小油箱 + 加油盖
      c.fillStyle = '#334044'; rr(c, gx + 4, gy - 6, 18, 7, 2); c.fill();
      c.fillStyle = '#5a686c'; c.fillRect(gx + 18, gy - 8, 4, 3);
      // 控制面板：仪表 + 指示灯
      c.fillStyle = '#1a2225'; rr(c, gx + gw - 13, gy + 4, 10, 10, 1.5); c.fill();
      c.fillStyle = 'rgba(190,205,208,0.30)'; c.beginPath(); c.arc(gx + gw - 8, gy + 8, 2.5, 0, 7); c.fill();
      c.fillStyle = on ? `rgba(120,215,132,${0.55 + 0.35 * Math.sin(now * 0.01)})` : 'rgba(150,60,55,0.5)';
      c.beginPath(); c.arc(gx + gw - 8, gy + 12, 1.5, 0, 7); c.fill();
      nail(c, gx + 2, gy + 2); nail(c, gx + gw - 2, gy + 2);
    }
    // 警戒陷阱：门前地板细铁丝与铁蒺藜
    if (b.traps > 0) {
      c.strokeStyle = 'rgba(140,132,122,0.45)'; c.lineWidth = 0.8;
      for (let i = 0; i < 6 + b.traps * 3; i++) {
        const tx = 400 + hash(i * 3.7) * 140, ty = 408 + hash(i * 5.1) * 34;
        c.beginPath(); c.moveTo(tx - 5, ty - 2); c.lineTo(tx + 5, ty + 2);
        c.moveTo(tx - 3, ty + 3); c.lineTo(tx + 3, ty - 3); c.stroke();
      }
    }
    // 随身口袋：挂在门左侧墙钉上的挎包，随等级变大、加金属扣与外袋/背架
    if (b.pack > 0) {
      const px = 400, py = 258, pw = 34 + b.pack * 3, ph = 30 + b.pack * 5;
      // 墙钉与挂带
      nail(c, px + pw / 2, py - 8);
      c.strokeStyle = '#3a2a1c'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(px + pw / 2, py - 7);
      c.quadraticCurveTo(px - 4, py + 2, px + 4, py + 6);
      c.moveTo(px + pw / 2, py - 7);
      c.quadraticCurveTo(px + pw + 4, py + 2, px + pw - 4, py + 6); c.stroke();
      // 投影
      c.fillStyle = 'rgba(0,0,0,0.45)';
      c.beginPath(); c.ellipse(px + pw / 2 + 2, py + ph + 2, pw * 0.55, 4, 0, 0, 7); c.fill();
      // 包身（做旧帆布 / Lv3 军绿战术布）
      const pg = c.createLinearGradient(px, py, px + pw, py + ph);
      if (b.pack >= 3) { pg.addColorStop(0, '#4a4d3a'); pg.addColorStop(0.5, '#353828'); pg.addColorStop(1, '#202217'); }
      else { pg.addColorStop(0, '#6b4f33'); pg.addColorStop(0.5, '#523b26'); pg.addColorStop(1, '#342416'); }
      c.fillStyle = pg; rr(c, px, py, pw, ph, 3); c.fill();
      strokeRR(c, px, py, pw, ph, 3, 'rgba(16,11,7,0.85)', 1);
      // 翻盖
      c.fillStyle = b.pack >= 3 ? '#3e4130' : '#5a412a';
      rr(c, px - 1, py, pw + 2, ph * 0.36, 2); c.fill();
      strokeRR(c, px - 1, py, pw + 2, ph * 0.36, 2, 'rgba(16,11,7,0.8)', 0.8);
      c.fillStyle = 'rgba(255,196,130,0.10)'; c.fillRect(px, py, pw, 2);
      // 搭扣（Lv2 起金属扣）
      const bx = px + pw / 2 - 2, by = py + ph * 0.32;
      c.fillStyle = b.pack >= 2 ? '#8d989e' : '#8a6f4c'; c.fillRect(bx, by, 4, 6);
      // 侧袋（Lv2 起）
      if (b.pack >= 2) {
        c.fillStyle = b.pack >= 3 ? '#3a3d2d' : '#4b3623';
        rr(c, px + pw - 6, py + ph * 0.5, 8, ph * 0.36, 1.5); c.fill();
        strokeRR(c, px + pw - 6, py + ph * 0.5, 8, ph * 0.36, 1.5, 'rgba(16,11,7,0.8)', 0.7);
        c.fillStyle = 'rgba(180,190,196,0.35)'; c.fillRect(px + pw - 3, py + ph * 0.52, 2, 2);
      }
      // 背架/捆带（Lv3）
      if (b.pack >= 3) {
        c.strokeStyle = 'rgba(150,160,140,0.42)'; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(px + 5, py + ph * 0.42); c.lineTo(px + 5, py + ph - 2);
        c.moveTo(px + pw - 9, py + ph * 0.42); c.lineTo(px + pw - 9, py + ph - 2); c.stroke();
      }
      if (lit) glow(c, px + pw / 2, py + ph / 2, 26, [255, 190, 112], 0.05);
    }
    c.restore();
  }

  // 剖面模式：右侧室外带雨/闪电（只下室外，绝不进屋）
  function drawCrossWeather(c, now, weatherV) {
    const storm = weatherV === 'storm';
    if (weatherV === 'rain' || storm) {
      c.save(); clipCrossOutdoor(c);
      const n = storm ? 150 : 95;
      for (let i = 0; i < n; i++) {
        const spd = (storm ? 0.95 : 0.72) + hash(i * 4.3) * 0.5;
        const len = (storm ? 18 : 12) + hash(i * 2.9) * 10;
        const y = ((now * spd + hash(i * 5.1) * 520) % 520) - 30;
        const x = 620 + ((hash(i * 9.7) * 280 + now * (storm ? 0.22 : 0.13)) % 280);
        const a = (storm ? 0.40 : 0.28) * (0.6 + hash(i * 3.1) * 0.6);
        c.strokeStyle = `rgba(190,214,240,${a})`;
        c.lineWidth = storm ? 1.1 : 0.85;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x - (storm ? 5 : 3), y + len); c.stroke();
      }
      c.fillStyle = `rgba(20,32,48,${storm ? 0.14 : 0.08})`;
      c.fillRect(620, 0, 280, 460);
      c.restore();
    }
    const la = lightningAlpha(now, weatherV);
    if (la > 0.01) {
      const slot = Math.floor(now / 1700);
      const x0 = 648 + hash(slot * 7.3) * 230;
      c.save(); clipCrossOutdoor(c);
      c.strokeStyle = `rgba(220,235,255,${0.85 * la})`; c.lineWidth = 2;
      c.shadowColor = 'rgba(180,210,255,0.9)'; c.shadowBlur = 12;
      c.beginPath(); c.moveTo(x0, 0);
      let px = x0;
      for (let i = 1; i <= 7; i++) { px += (hash(slot * 19 + i * 3) - 0.5) * 38; c.lineTo(px, i * 36); }
      c.stroke();
      c.fillStyle = `rgba(190,215,250,${0.25 * la})`;
      c.fillRect(620, 0, 280, 460);
      c.restore();
      // 室内只受极淡反射
      c.save(); clipCrossInterior(c);
      c.fillStyle = `rgba(190,215,250,${0.035 * la})`;
      c.fillRect(0, 0, 622, 460);
      c.restore();
    }
  }

  // 剖面模式：加固级猫眼窥视（镜片里放大右侧室外带 + 随天数增多的尸群 + 雨）
  function drawCrossPeephole(c, now, disaster, ruinV, zeds, zedCount, pressure, cxArg, weatherV) {
    const cx = cxArg || W / 2, cy = H / 2, R = 168;
    const k = crossIntensity(ruinV, disaster);
    c.save();
    c.fillStyle = 'rgba(4,5,8,0.88)';
    c.fillRect(0, 0, W, H);
    c.save(); c.beginPath(); c.arc(cx, cy, R - 6, 0, 7); c.clip();
    // 镜片底：取右侧室外带放大铺满
    if (crossReady) {
      const sx = 622, sy = 20, sw = 278, sh = 420;
      const scale = Math.max((R * 2) / sw, (R * 2) / sh) * 1.05;
      const dw = sw * scale, dh = sh * scale;
      c.drawImage(crossImg, (sx / W) * crossImg.width, (sy / H) * crossImg.height,
                  (sw / W) * crossImg.width, (sh / H) * crossImg.height,
                  cx - dw / 2 + Math.sin(now * 0.0012) * 4, cy - dh / 2, dw, dh);
    }
    // 镜片内血月与火海呼吸
    if (disaster) {
      c.save(); c.globalCompositeOperation = 'screen';
      glow(c, cx + 40, cy - 70, R * 0.7, [236, 96, 44], (0.16 + 0.18 * k) * (0.7 + 0.3 * Math.sin(now * 0.005)));
      c.restore();
    }
    // 镜片内动态尸群（数量随 zedCount 增多）
    const press = clamp((pressure || 0) / 100, 0, 1);
    const count = Math.min(zedCount || 0, 24);
    for (let i = 0; i < count; i++) {
      const z = zeds && zeds[i]; if (!z) continue;
      const depth = z.depth || 0;
      const ds = (0.8 + depth * 0.3) * (z.size || 1);
      const zBase = cx - R + 26 + hash(i * 2.3 + 0.7) * (R * 2 - 52);
      const travel = 10 + depth * 4;
      const period = 5600 / (z.speed || 0.7);
      const cyc = ((now + z.phase * 1300) % period) / period * 2;
      const tri = cyc < 1 ? cyc : 2 - cyc;
      const zdir = cyc < 1 ? 1 : -1;
      const zx = clamp(zBase - travel + tri * travel * 2, cx - R + 20, cx + R - 20);
      const zy = cy + R * 0.58 - (3 - depth) * 9 + press * 6;
      const gait = now * 0.0065 * (z.speed || 0.7) + z.phase * 3;
      const bob = Math.abs(Math.sin(gait)) * 1.6 * ds;
      const sway = Math.sin(gait) * 3 * ds;
      c.globalAlpha = 0.74;
      c.fillStyle = '#120e10';
      c.beginPath(); c.ellipse(zx + sway * 0.3, zy - 11 * ds - bob, 6 * ds, 15 * ds, 0.1 * zdir, 0, 7); c.fill();
      c.beginPath(); c.arc(zx + sway * 0.5 + zdir * ds, zy - 28 * ds - bob, 5.2 * ds, 0, 7); c.fill();
      c.strokeStyle = '#120e10'; c.lineWidth = 1.6 * ds; c.lineCap = 'round';
      const zStep = Math.sin(gait) * 4 * ds;
      c.beginPath(); c.moveTo(zx - 1, zy - bob); c.lineTo(zx - 2 + zStep, zy + 8 * ds); c.stroke();
      c.beginPath(); c.moveTo(zx + 1, zy - bob); c.lineTo(zx + 2 - zStep, zy + 8 * ds); c.stroke();
      c.beginPath(); c.moveTo(zx + 3 * ds, zy - 18 * ds - bob); c.lineTo(zx + zdir * 11 * ds, zy - 15 * ds - bob + Math.sin(gait) * 2 * ds); c.stroke();
      if (disaster) {
        c.strokeStyle = 'rgba(255,132,64,0.24)'; c.lineWidth = 0.9;
        c.beginPath(); c.arc(zx + sway * 0.5, zy - 28 * ds - bob, 5.2 * ds, Math.PI * 1.15, Math.PI * 1.75); c.stroke();
      }
    }
    // 镜片内雨丝（外面暴雨，屋里干爽）
    if (weatherV === 'rain' || weatherV === 'storm') {
      const st = weatherV === 'storm';
      c.strokeStyle = `rgba(196,220,244,${st ? 0.34 : 0.22})`;
      c.lineWidth = st ? 1.2 : 0.95;
      for (let i = 0; i < (st ? 32 : 18); i++) {
        const rx = cx - R + hash(i * 4.7) * (R * 2);
        const ry = cy - R + ((now * (st ? 0.5 : 0.35) + hash(i * 8.3) * (R * 2)) % (R * 2));
        c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 4, ry + 15); c.stroke();
      }
    }
    const vig = c.createRadialGradient(cx, cy, R * 0.45, cx, cy, R - 4);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.75, 'rgba(6,4,4,0.28)');
    vig.addColorStop(1, 'rgba(3,2,2,0.92)');
    c.fillStyle = vig; c.beginPath(); c.arc(cx, cy, R - 4, 0, 7); c.fill();
    c.restore();
    c.strokeStyle = '#b18c4e'; c.lineWidth = 5;
    c.beginPath(); c.arc(cx, cy, R - 3, 0, 7); c.stroke();
    c.strokeStyle = '#3a2b16'; c.lineWidth = 2;
    c.beginPath(); c.arc(cx, cy, R + 1, 0, 7); c.stroke();
    c.restore();
  }

  // 剖面模式热点（与底图家具严格对齐）
  const CROSS_STAGES = ['敞开', '半封', '全封', '加固'];
  function crossHotspots(state) {
    const b = state.build;
    const spots = [
      { id: 'workbench', name: '工作台', rect: [108, 300, 130, 122], built: b.workbench > 0, kind: 'craft', tag: true },
      { id: 'stove',     name: '炉灶',   rect: [312, 356, 64, 76],   built: b.stove > 0, kind: 'craft', tag: true },
      { id: 'shelves',   name: '储物货架', rect: [178, 180, 92, 158], built: b.shelves > 0, kind: 'build', tag: true },
      { id: 'purifier',  name: '净水器', rect: [300, 296, 36, 58],   built: b.purifier > 0, kind: 'build', tag: true },
      { id: 'garden',    name: '种植箱', rect: [104, 384, 144, 62],  built: b.garden > 0, kind: 'build', tag: true },
      { id: 'generator', name: '发电机', rect: [402, 336, 52, 62],   built: b.generator > 0, kind: 'gen', tag: true },
      { id: 'pack',      name: '随身口袋', rect: [396, 246, 48, 58],  built: b.pack > 0, kind: 'build', tag: true },
      { id: 'boards',    name: '门窗加固', rect: [456, 90, 168, 250], built: b.boards > 0, kind: 'build', tag: false, stage: CROSS_STAGES[b.boards] || '敞开' },
      { id: 'traps',     name: '警戒陷阱', rect: [398, 404, 146, 40], built: b.traps > 0, kind: 'build', tag: false }
    ];
    if (b.boards >= 3) {
      spots.unshift({ id: 'peephole', name: '窥孔', rect: [CROSS_PEEK[0] - 15, CROSS_PEEK[1] - 15, 30, 30], built: true, kind: 'peek', tag: false });
    }
    return spots;
  }

  function renderCross(ctx, state, env) {
    S = state;
    const now = env.now;
    const disaster = S.phase === 'disaster' || S.phase === 'victory';
    const weatherV = env.weather || 'clear';
    const lv = S.build.boards;
    // 1) 剖面底图：按封堵等级交叉淡入对应写实门底图（其余区域四档完全一致）
    // 首帧直接锁到存档等级，避免打开时从敞开(0级)淡入的闪动
    if (crossFirstFrame) {
      doorFadeLv = lv; doorFadeFrom = lv; doorFadeStart = -1e9;
      crossFirstFrame = false;
    } else if (lv !== doorFadeLv) {
      doorFadeFrom = doorFadeLv;
      doorFadeLv = lv;
      doorFadeStart = now;
    }
    const doorFade = clamp((now - doorFadeStart) / 420, 0, 1);
    const curImg = crossImgs[lv] && crossImgs[lv].complete ? crossImgs[lv] : crossImg;
    const oldImg = crossImgs[doorFadeFrom] && crossImgs[doorFadeFrom].complete ? crossImgs[doorFadeFrom] : crossImg;
    if (doorFade < 1 && oldImg !== curImg) {
      ctx.drawImage(oldImg, 0, 0, W, H);
      ctx.save(); ctx.globalAlpha = doorFade; ctx.drawImage(curImg, 0, 0, W, H); ctx.restore();
    } else {
      ctx.drawImage(curImg, 0, 0, W, H);
    }
    // 2) 右侧室外带：随时间递增的火海/血月/浓烟
    drawCrossOutdoorWorld(ctx, now, disaster, env.ruin || 0, weatherV);
    // 3) 右侧室外带：随时间/天数递增的尸群
    drawCrossOutdoorZombies(ctx, env.zeds, env.zedCount, now, disaster, env.ruin || 0, env.pressure);
    // 4) 室内暖光/光柱/浮尘（裁在室内）
    drawCrossInteriorLight(ctx, now, env.lampOn, disaster, env.ruin || 0, lv);
    // 5) 室内设施升级叠加
    drawCrossFacilities(ctx, now, env.lampOn);
    // 6) 门四档已由写实底图交叉淡入呈现，不再叠加手绘门
    // 7) 右侧室外带雨/闪电（屋内绝不下雨）
    drawCrossWeather(ctx, now, weatherV);
    // 8) 暗角：只压室内四周与画面外框，右侧室外带保持明亮清晰
    const vig = ctx.createRadialGradient(300, 220, 160, 380, 230, 620);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.7, 'rgba(0,0,0,0.18)');
    vig.addColorStop(1, 'rgba(0,0,0,0.52)');
    ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
    if (env.flash > 0.02) {
      ctx.save(); clipCrossInterior(ctx);
      ctx.fillStyle = `rgba(224,90,82,${env.flash * 0.18})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    // 9) 加固级猫眼窥视
    if (env.peeking && lv >= 3) {
      drawCrossPeephole(ctx, now, disaster, env.ruin || 0, env.zeds, env.zedCount, env.pressure, env.peekCenterX, weatherV);
    }
    drawHoverHint(ctx, env, true);
  }

  /* ---------------- 主入口 ---------------- */
  function render(ctx, state, env) {
    S = state;
    S = state;
    __perf = env.now;
    doorMax = env.doorMaxHP; cap = env.capacity; used = env.usedCap;
    ruin = clamp(env.ruin || 0, 0, 1);
    weather = env.weather || 'clear';
    uiScale = env.uiScale || 1;
    const now = env.now, daylight = env.daylight, lit = env.lampOn;
    const disaster = S.phase === 'disaster' || S.phase === 'victory';
    const wet = weather === 'rain' || weather === 'storm';

    if (crossReady) {
      renderCross(ctx, state, env);
      return;
    }
    // 剖面图全部加载完成前只画深色占位，绝不闪旧主图
    const pg = ctx.createLinearGradient(0, 0, 0, H);
    pg.addColorStop(0, '#1a1716');
    pg.addColorStop(1, '#0e0d0d');
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(220,196,168,0.35)';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('避难所场景加载中…', W / 2, H / 2);
  }

  // 供 DOM 标签层使用：返回已建成设施的文字标签（百分比坐标，放大不模糊）
  function backdropLabels(state) {
    return crossHotspots(state).filter(h => h.tag && h.built).map(h => ({
      id: h.id, name: h.name, kind: h.kind,
      lv: state.build[h.id],
      x: (h.rect[0] + h.rect[2] / 2) / W * 100,
      y: h.rect[1] / H * 100
    }));
  }

  // 对外暴露的点击热区：剖面模式
  function sceneHotspots(state) {
    return crossHotspots(state);
  }

  window.Scene = { render, W, H, backdropHotspots: sceneHotspots, backdropLabels, backdropReady: () => crossReady };
})();
