/* =========================================================
 * 最后十小时 · 场景渲染器
 * 暖灯孤岛 vs 冰冷尸城 —— 电影感剖面场景
 * ========================================================= */
(function () {
  'use strict';

  const W = 900, H = 460;
  const RX = 175, RY = 155, RW = 550, RH = 275; // 小屋主体
  let S = null; // 当前游戏状态，由 render() 注入
  let doorMax = 140, cap = 100, used = 0; // 由 render() 注入的派生数值
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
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
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(0.5, rgba(c, a * 0.4));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  function nail(ctx, x, y) {
    ctx.fillStyle = '#23201d';
    ctx.beginPath(); ctx.arc(x, y, 1.7, 0, 7); ctx.fill();
    ctx.fillStyle = '#a89b8b';
    ctx.beginPath(); ctx.arc(x - 0.4, y - 0.4, 0.9, 0, 7); ctx.fill();
  }
  function rivet(ctx, x, y) {
    ctx.fillStyle = '#2b323a'; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#9aa7b4'; ctx.beginPath(); ctx.arc(x - 0.5, y - 0.5, 1.1, 0, 7); ctx.fill();
  }
  function woodGrain(ctx, x, y, w, h, seed, alpha) {
    ctx.save();
    ctx.strokeStyle = `rgba(30,18,10,${alpha || 0.16})`;
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 4; i++) {
      const gy = y + 3 + (h - 6) * ((i + 0.5) / 4);
      ctx.beginPath();
      ctx.moveTo(x + 2, gy);
      ctx.bezierCurveTo(x + w * 0.3, gy + (hash(seed + i) - 0.5) * 3, x + w * 0.7, gy + (hash(seed + i + 9) - 0.5) * 3, x + w - 2, gy);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------------- 天空 ---------------- */
  function drawSky(ctx, daylight, hour, now, disaster) {
    const dusk = clamp(1 - Math.abs(daylight - 0.18) * 3.2, 0, 1); // 黄昏暖色带
    const top = mix([8, 12, 22], [52, 70, 92], daylight);
    const mid = mix([20, 26, 40], [92, 106, 118], daylight);
    const bot = mix([38, 38, 52], [150, 140, 128], daylight);
    const g = ctx.createLinearGradient(0, 0, 0, 330);
    g.addColorStop(0, top); g.addColorStop(0.55, mid); g.addColorStop(1, bot);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 330);

    // 黄昏地平线暖光
    if (dusk > 0.02) {
      const dg = ctx.createLinearGradient(0, 180, 0, 330);
      dg.addColorStop(0, `rgba(224,120,64,0)`);
      dg.addColorStop(1, `rgba(224,120,64,${0.32 * dusk})`);
      ctx.fillStyle = dg; ctx.fillRect(0, 180, W, 150);
    }
    // 灾变后远处火光染红天际
    if (disaster) {
      const fg = ctx.createLinearGradient(0, 220, 0, 330);
      fg.addColorStop(0, 'rgba(180,52,34,0)');
      fg.addColorStop(1, `rgba(180,52,34,${0.12 + (1 - daylight) * 0.16})`);
      ctx.fillStyle = fg; ctx.fillRect(0, 220, W, 110);
    }

    // 星空
    if (daylight < 0.45) {
      const sa = (0.45 - daylight) / 0.45;
      for (let i = 0; i < 70; i++) {
        const sx = hash(i * 3.1) * W, sy = hash(i * 7.7) * 210;
        const tw = 0.5 + 0.5 * Math.sin(now * 0.002 + i * 2.3);
        ctx.fillStyle = `rgba(220,230,245,${sa * (0.25 + tw * 0.55)})`;
        ctx.fillRect(sx, sy, hash(i * 11) > 0.9 ? 1.8 : 1, 1);
      }
    }
    // 月亮 / 残阳
    const celestialX = 90 + (hour / 24) * 720;
    const celestialY = 96 - Math.sin((hour - 6) / 12 * Math.PI) * 46;
    if (daylight < 0.35) {
      glow(ctx, celestialX, celestialY, 70, [200, 215, 240], (0.35 - daylight) * 0.5);
      ctx.fillStyle = `rgba(226,232,242,${clamp((0.4 - daylight) * 3, 0, 1)})`;
      ctx.beginPath(); ctx.arc(celestialX, celestialY, 15, 0, 7); ctx.fill();
      ctx.fillStyle = mix([20, 26, 40], [92, 106, 118], daylight);
      ctx.beginPath(); ctx.arc(celestialX + 6, celestialY - 4, 13, 0, 7); ctx.fill();
    } else {
      glow(ctx, celestialX, celestialY, 90, [255, 200, 130], 0.28 * daylight);
      ctx.fillStyle = 'rgba(255,224,170,0.85)';
      ctx.beginPath(); ctx.arc(celestialX, celestialY, 17, 0, 7); ctx.fill();
    }

    // 云层
    for (let i = 0; i < 6; i++) {
      const cx = ((now * 0.004 + i * 190) % (W + 260)) - 130;
      const cy = 55 + hash(i * 5.3) * 130;
      const cw = 90 + hash(i * 9.1) * 90;
      ctx.fillStyle = `rgba(${Math.round(30 + daylight * 60)},${Math.round(34 + daylight * 60)},${Math.round(46 + daylight * 55)},${0.3 + daylight * 0.18})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, 14, 0, 0, 7);
      ctx.ellipse(cx + cw * 0.35, cy - 6, cw * 0.6, 12, 0, 0, 7);
      ctx.fill();
    }
  }

  /* ---------------- 远景城市 ---------------- */
  function drawSkyline(ctx, daylight, now, disaster) {
    // 远层
    const far = [[0, 190, 58], [56, 150, 48], [100, 205, 62], [158, 172, 52],
      [206, 198, 46], [648, 182, 52], [696, 145, 56], [748, 195, 46], [790, 160, 58], [846, 188, 54]];
    for (let i = 0; i < far.length; i++) {
      const [x, top, w] = far[i];
      ctx.fillStyle = mix([24, 30, 44], [88, 96, 106], daylight * 0.75);
      ctx.fillRect(x, top, w, 315 - top);
      // 楼顶小结构
      if (hash(i * 4.7) > 0.5) ctx.fillRect(x + w * 0.3, top - 10, w * 0.3, 10);
      if (hash(i * 8.3) > 0.7) {
        ctx.fillStyle = mix([24, 30, 44], [88, 96, 106], daylight * 0.75);
        ctx.fillRect(x + w / 2, top - 26, 1.5, 26);
      }
    }
    // 近层
    const near = [[0, 165, 72], [66, 120, 60], [122, 190, 48], [166, 140, 44],
      [700, 150, 50], [744, 110, 62], [800, 175, 55], [850, 130, 50]];
    for (let i = 0; i < near.length; i++) {
      const [x, top, w] = near[i];
      const dark = mix([16, 20, 30], [64, 68, 74], daylight);
      const side = mix([12, 15, 23], [50, 54, 60], daylight);
      ctx.fillStyle = dark; ctx.fillRect(x, top, w, 315 - top);
      ctx.fillStyle = side; ctx.fillRect(x + w - 8, top, 8, 315 - top);
      // 楼顶破损轮廓
      ctx.fillStyle = dark;
      for (let k = 0; k < 3; k++) {
        if (hash(i * 13 + k) > 0.45) ctx.fillRect(x + 6 + k * (w / 3), top - 6 - hash(i + k) * 8, w / 4, 10);
      }
      // 天线 / 水塔
      if (hash(i * 3.3) > 0.55) {
        ctx.strokeStyle = dark; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x + w * 0.6, top); ctx.lineTo(x + w * 0.6, top - 30); ctx.stroke();
        ctx.fillStyle = '#e05a52';
        if (now % 2200 < 1100) { ctx.beginPath(); ctx.arc(x + w * 0.6, top - 30, 2, 0, 7); ctx.fill(); }
      }
      // 窗户灯光
      const litRatio = disaster ? 0.09 : 0.26;
      for (let wy = top + 14; wy < 305; wy += 20) {
        for (let wx = x + 8; wx < x + w - 12; wx += 16) {
          const h = hash(wx * 3 + wy * 7 + i * 31);
          if (h < litRatio) {
            const flick = 0.75 + 0.25 * Math.sin(now * 0.0015 + h * 40);
            const fire = disaster && h < 0.03;
            ctx.fillStyle = fire ? `rgba(235,105,45,${0.5 * flick})` : `rgba(242,178,92,${0.34 * flick})`;
            ctx.fillRect(wx, wy, 6, 9);
          } else if (daylight > 0.4) {
            ctx.fillStyle = 'rgba(20,24,32,0.35)';
            ctx.fillRect(wx, wy, 6, 9);
          }
        }
      }
    }

    // 远处升起的浓烟柱
    for (let s = 0; s < 3; s++) {
      const sx = [95, 790, 720][s];
      const base = [185, 175, 155][s];
      for (let i = 0; i < 9; i++) {
        const py = base - i * 16;
        const px = sx + Math.sin(now * 0.0004 + i * 0.6 + s) * (4 + i * 2.5) + i * 3;
        ctx.fillStyle = `rgba(38,40,46,${0.24 * (1 - i / 10)})`;
        ctx.beginPath(); ctx.arc(px, py, 7 + i * 2.6, 0, 7); ctx.fill();
      }
      if (disaster) glow(ctx, sx, base + 4, 34, [220, 92, 40], 0.28);
    }
  }

  /* ---------------- 街道与中景 ---------------- */
  function drawStreet(ctx, daylight, now, disaster) {
    // 人行道缘石
    ctx.fillStyle = mix([30, 33, 40], [88, 90, 92], daylight);
    ctx.fillRect(0, 312, W, 10);
    // 沥青路面
    const road = ctx.createLinearGradient(0, 322, 0, H);
    road.addColorStop(0, mix([20, 23, 30], [62, 64, 66], daylight));
    road.addColorStop(1, mix([12, 14, 20], [42, 44, 48], daylight));
    ctx.fillStyle = road; ctx.fillRect(0, 322, W, H - 322);
    // 路中线（透视虚线）
    ctx.strokeStyle = `rgba(210,196,150,${0.12 + daylight * 0.1})`;
    ctx.lineWidth = 2; ctx.setLineDash([22, 20]);
    ctx.beginPath(); ctx.moveTo(0, 392); ctx.lineTo(W, 392); ctx.stroke();
    ctx.setLineDash([]);
    // 路面裂纹与血迹
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      const cx = hash(i * 6.7) * W, cy = 330 + hash(i * 2.3) * 110;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 12, cy + 4); ctx.lineTo(cx + 5, cy + 13); ctx.stroke();
    }
    if (disaster) {
      for (let i = 0; i < 4; i++) {
        const bx = [60, 140, 770, 840][i], by = [420, 372, 410, 380][i];
        ctx.fillStyle = 'rgba(92,20,18,0.32)';
        ctx.beginPath(); ctx.ellipse(bx, by, 16 + i * 3, 4, 0.2, 0, 7); ctx.fill();
      }
    }

    // 路灯
    for (const lx of [95, 810]) {
      ctx.strokeStyle = mix([40, 44, 52], [92, 96, 100], daylight);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(lx, 316); ctx.lineTo(lx, 236); ctx.lineTo(lx + (lx < 400 ? 18 : -18), 230); ctx.stroke();
      const broken = disaster && lx === 95;
      const flick = broken ? (Math.sin(now * 0.02) > 0.6 ? 1 : 0) : (now % 3400 > 200 ? 1 : 0.2);
      if (flick && daylight < 0.6) {
        glow(ctx, lx + (lx < 400 ? 18 : -18), 232, 46, [242, 184, 96], 0.32 * flick);
        ctx.fillStyle = `rgba(255,220,150,${0.8 * flick})`;
        ctx.beginPath(); ctx.arc(lx + (lx < 400 ? 18 : -18), 232, 3, 0, 7); ctx.fill();
      }
    }

    // 废弃汽车
    drawCar(ctx, 60, 340, 1, daylight, disaster, 0);
    drawCar(ctx, 800, 344, -1, daylight, disaster, 1);

    // 路障 / 锥桶
    for (const [bx, by] of [[150, 366], [762, 368]]) {
      ctx.fillStyle = mix([62, 62, 60], [116, 112, 104], daylight);
      ctx.fillRect(bx, by, 22, 12);
      ctx.fillStyle = '#c96a3a';
      ctx.fillRect(bx + 6, by - 8, 8, 8);
      ctx.fillStyle = '#e8e2d4';
      ctx.fillRect(bx + 7, by - 5, 6, 2);
    }
  }

  function drawCar(ctx, x, y, dir, daylight, disaster, seed) {
    ctx.save();
    ctx.translate(x, y);
    if (dir < 0) ctx.scale(-1, 1);
    const body = mix([34, 38, 48], [86, 92, 98], daylight);
    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(30, 24, 36, 5, 0, 0, 7); ctx.fill();
    // 车身
    ctx.fillStyle = body;
    rr(ctx, 0, 8, 62, 16, 4); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(12, 8); ctx.lineTo(20, -4); ctx.lineTo(44, -4); ctx.lineTo(52, 8); ctx.closePath(); ctx.fill();
    // 车窗
    ctx.fillStyle = mix([16, 22, 32], [52, 64, 74], daylight);
    ctx.beginPath(); ctx.moveTo(16, 7); ctx.lineTo(22, -1); ctx.lineTo(30, -1); ctx.lineTo(30, 7); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(33, 7); ctx.lineTo(33, -1); ctx.lineTo(42, -1); ctx.lineTo(48, 7); ctx.closePath(); ctx.fill();
    // 轮胎
    ctx.fillStyle = '#14161a';
    ctx.beginPath(); ctx.arc(15, 23, 6, 0, 7); ctx.arc(48, 23, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#5a6068';
    ctx.beginPath(); ctx.arc(15, 23, 2.4, 0, 7); ctx.arc(48, 23, 2.4, 0, 7); ctx.fill();
    // 尾灯残光
    if (disaster && seed === 0) glow(ctx, 3, 14, 12, [224, 70, 52], 0.4);
    ctx.fillStyle = '#b84436'; ctx.fillRect(1, 12, 3, 5);
    ctx.restore();
  }

  /* ---------------- 天气 / 灰烬 ---------------- */
  function drawAsh(ctx, now, daylight) {
    for (let i = 0; i < 34; i++) {
      const speed = 0.012 + hash(i * 2.1) * 0.025;
      const py = ((now * speed + hash(i * 5.9) * H) % (H + 20)) - 10;
      const px = ((hash(i * 9.4) * W + now * 0.006 + Math.sin(now * 0.001 + i) * 12) % W + W) % W;
      ctx.fillStyle = `rgba(210,206,196,${0.14 + (1 - daylight) * 0.16})`;
      ctx.fillRect(px, py, 1.5, 1.5);
    }
    // 低空薄雾
    const fog = ctx.createLinearGradient(0, 275, 0, 340);
    fog.addColorStop(0, 'rgba(170,180,196,0)');
    fog.addColorStop(0.6, `rgba(170,180,196,${0.05 + (1 - daylight) * 0.05})`);
    fog.addColorStop(1, 'rgba(170,180,196,0)');
    ctx.fillStyle = fog; ctx.fillRect(0, 275, W, 65);
  }

  /* ---------------- 丧尸 ---------------- */
  function drawZombies(ctx, zeds, zedCount, daylight, now, phase, boards) {
    for (let i = 0; i < zedCount; i++) {
      const z = zeds[i];
      const drift = Math.sin(now * 0.0005 * z.speed + z.phase) * 20;
      const zx = z.side < 0 ? clamp(z.x + drift, 18, 166) : clamp(z.x + drift, 750, 882);
      const zy = z.y;
      const sway = Math.sin(now * 0.003 * z.speed + z.phase) * 3;
      const step = Math.sin(now * 0.004 * z.speed + z.phase) * 3;
      const s = z.size || 1;
      const body = mix([26, 30, 34], [46, 48, 46], daylight);
      const cloth = mix([38, 34, 36], [62, 56, 54], daylight);

      // 影子
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath(); ctx.ellipse(zx, zy + 27, 11 * s, 3, 0, 0, 7); ctx.fill();
      // 双腿
      ctx.strokeStyle = body; ctx.lineWidth = 3.5 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(zx - 2, zy + 12); ctx.lineTo(zx - 4 + step, zy + 26); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(zx + 2, zy + 12); ctx.lineTo(zx + 4 - step, zy + 26); ctx.stroke();
      // 佝偻躯干
      ctx.save();
      ctx.translate(zx + sway * 0.3, zy + 2);
      ctx.rotate((z.side < 0 ? 1 : -1) * 0.12 + sway * 0.01);
      ctx.fillStyle = cloth;
      rr(ctx, -6 * s, -14 * s, 12 * s, 26 * s, 3); ctx.fill();
      // 破损衣摆
      ctx.beginPath(); ctx.moveTo(-6 * s, 10 * s); ctx.lineTo(-4 * s, 15 * s);
      ctx.lineTo(-1 * s, 11 * s); ctx.lineTo(2 * s, 15 * s); ctx.lineTo(6 * s, 10 * s); ctx.fill();
      ctx.restore();
      // 歪头
      const hx = zx + sway * 0.5 + (z.side < 0 ? 1 : -1) * 2;
      ctx.fillStyle = mix([54, 58, 56], [78, 78, 72], daylight);
      ctx.beginPath(); ctx.arc(hx, zy - 16 * s, 5.6 * s, 0, 7); ctx.fill();
      // 眼睛微光（夜里）
      if (daylight < 0.45) {
        ctx.fillStyle = `rgba(224,90,82,${(0.45 - daylight) * 1.4})`;
        ctx.beginPath(); ctx.arc(hx + (z.side < 0 ? 2 : -2), zy - 16 * s, 1.1, 0, 7); ctx.fill();
      }
      // 伸出的双臂
      const dir = z.side < 0 ? 1 : -1;
      ctx.strokeStyle = body; ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(zx + dir * 5 * s, zy - 4 * s);
      ctx.lineTo(zx + dir * 15 * s, zy - 6 * s + sway);
      ctx.lineTo(zx + dir * 20 * s, zy - 4 * s + sway * 1.2);
      ctx.stroke();
      // 靠近窗户拍打
      const nearWindow = (z.side < 0 && zx > 140) || (z.side > 0 && zx < 785);
      if (nearWindow && phase === 'disaster') {
        if (Math.sin(now * 0.008 + z.phase) > 0.75) {
          ctx.fillStyle = 'rgba(224,90,82,0.6)';
          ctx.beginPath(); ctx.arc(zx + dir * 21 * s, zy - 4 * s + sway, 2.4, 0, 7); ctx.fill();
        }
        // 窗上血手印
        if (boards === 0 && i % 2 === 0) {
          const wx = z.side < 0 ? 204 + (i % 3) * 28 : 640 + (i % 3) * 26;
          ctx.fillStyle = 'rgba(150,32,28,0.42)';
          ctx.beginPath(); ctx.ellipse(wx, 262 + (i % 2) * 16, 4, 5.5, 0.2, 0, 7); ctx.fill();
          for (let f = -1; f <= 1; f++) ctx.fillRect(wx + f * 2.5 - 0.6, 254 + (i % 2) * 16, 1.2, 4);
        }
      }
    }
  }

  /* ---------------- 小屋外壳 ---------------- */
  function drawHouseShell(ctx, daylight, now) {
    // 落地阴影
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(RX - 8, RY + 8, RW + 16, RH + 4);
    // 屋顶（斜坡 + 瓦楞）
    const roofG = ctx.createLinearGradient(0, RY - 38, 0, RY + 4);
    roofG.addColorStop(0, '#4a3d38'); roofG.addColorStop(1, '#2b2422');
    ctx.fillStyle = roofG;
    ctx.beginPath();
    ctx.moveTo(RX - 20, RY + 4); ctx.lineTo(RX + RW / 2, RY - 38); ctx.lineTo(RX + RW + 20, RY + 4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6b584d'; ctx.lineWidth = 2.5; ctx.stroke();
    // 屋顶瓦楞线
    ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 1;
    for (let i = 1; i < 14; i++) {
      const t = i / 14;
      ctx.beginPath();
      ctx.moveTo(RX + RW / 2, RY - 38 + t * 4);
      ctx.lineTo(RX - 20 + t * (RW / 2 + 20), RY + 4 - t * 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(RX + RW / 2, RY - 38 + t * 4);
      ctx.lineTo(RX + RW + 20 - t * (RW / 2 + 20), RY + 4);
      ctx.stroke();
    }
    // 烟囱
    ctx.fillStyle = '#4a3d38'; ctx.fillRect(RX + 70, RY - 46, 20, 28);
    ctx.fillStyle = '#6b584d'; ctx.fillRect(RX + 67, RY - 49, 26, 5);
    // 烟囱余烟
    for (let i = 0; i < 5; i++) {
      const py = RY - 52 - i * 13 - ((now * 0.01) % 13);
      const px = RX + 80 + Math.sin(now * 0.001 + i) * (3 + i * 2);
      ctx.fillStyle = `rgba(190,190,190,${0.16 * (1 - i / 6)})`;
      ctx.beginPath(); ctx.arc(px, py, 4 + i * 2.5, 0, 7); ctx.fill();
    }

    // 屋内后墙（暖色）
    const wall = ctx.createLinearGradient(0, RY, 0, RY + RH);
    wall.addColorStop(0, '#2c2622'); wall.addColorStop(1, '#3a2e26');
    ctx.fillStyle = wall; ctx.fillRect(RX, RY, RW, RH);
    // 墙板竖纹
    ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 1;
    for (let x = RX + 18; x < RX + RW; x += 26) {
      ctx.beginPath(); ctx.moveTo(x, RY); ctx.lineTo(x, 410); ctx.stroke();
    }
    // 横梁
    ctx.fillStyle = '#4a382c'; ctx.fillRect(RX, RY + 48, RW, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(RX, RY + 56, RW, 3);
    // 木地板
    const floor = ctx.createLinearGradient(0, 410, 0, 430);
    floor.addColorStop(0, '#4a3626'); floor.addColorStop(1, '#2d2017');
    ctx.fillStyle = floor; ctx.fillRect(RX, 410, RW, 20);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
    for (let x = RX; x < RX + RW; x += 26) { ctx.beginPath(); ctx.moveTo(x, 410); ctx.lineTo(x - 6, 430); ctx.stroke(); }
    // 踢脚线
    ctx.fillStyle = '#5c4532'; ctx.fillRect(RX, 406, RW, 4);

    // 墙上生活细节
    drawWallDecor(ctx, now);
  }

  function drawWallDecor(ctx, now) {
    // 挂历（红圈标着十小时）
    ctx.fillStyle = '#d8d0be'; ctx.fillRect(352, 174, 26, 32);
    ctx.fillStyle = '#8c3b32'; ctx.fillRect(352, 174, 26, 8);
    ctx.fillStyle = '#3a3430'; ctx.font = '7px monospace'; ctx.textAlign = 'center';
    ctx.fillText('10', 365, 196);
    ctx.strokeStyle = '#c8453a'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(365, 194, 7, 0, 7); ctx.stroke();
    // 钉在墙上的前世笔记
    ctx.save(); ctx.translate(392, 180); ctx.rotate(-0.06);
    ctx.fillStyle = '#e2d8bf'; ctx.fillRect(0, 0, 24, 28);
    ctx.fillStyle = '#9a8f78';
    for (let i = 0; i < 4; i++) ctx.fillRect(3, 6 + i * 5, 18 - (i % 2) * 5, 1);
    nail(ctx, 12, 3);
    ctx.restore();
    // 挂着的工具 / 撬棍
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
    // 钉在墙上的备用钥匙/挂锁
    ctx.strokeStyle = '#9aa4ad'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(640, 184, 3, 0, 7); ctx.stroke();
  }

  /* ---------------- 灯光与氛围 ---------------- */
  function drawLighting(ctx, lit, lampLv, now, daylight) {
    if (lit) {
      const lx = 465, ly = 222;
      const strength = lampLv >= 2 ? 0.5 : 0.4;
      // 光锥
      const cone = ctx.createLinearGradient(lx, ly, lx, 415);
      cone.addColorStop(0, `rgba(255,205,120,${strength * 0.55})`);
      cone.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(lx - 8, ly); ctx.lineTo(lx + 8, ly);
      ctx.lineTo(lx + 175, 415); ctx.lineTo(lx - 175, 415);
      ctx.closePath(); ctx.fill();
      // 全屋暖光晕
      glow(ctx, lx, 285, 300, [255, 186, 96], strength * 0.62);
      // 透窗暖光洒向窗外
      glow(ctx, 190, 275, 120, [242, 169, 75], 0.22);
      glow(ctx, 700, 275, 120, [242, 169, 75], 0.22);
      // 光柱里的浮尘
      for (let i = 0; i < 18; i++) {
        const px = lx + (hash(i * 4.3) - 0.5) * 220;
        const py = ly + ((now * 0.008 + hash(i * 7.1) * 190) % 190);
        ctx.fillStyle = `rgba(255,224,160,${0.12 + hash(i) * 0.2})`;
        ctx.beginPath(); ctx.arc(px, py, 0.8 + hash(i * 2) * 0.9, 0, 7); ctx.fill();
      }
    } else {
      // 断电：窗外冷月光透进，屋里昏暗
      const cold = ctx.createRadialGradient(250, 265, 10, 250, 265, 160);
      cold.addColorStop(0, `rgba(120,150,190,${0.1 + (1 - daylight) * 0.08})`);
      cold.addColorStop(1, 'rgba(120,150,190,0)');
      ctx.fillStyle = cold; ctx.fillRect(RX, RY, RW, RH);
      ctx.fillStyle = 'rgba(6,10,18,0.42)'; ctx.fillRect(RX, RY, RW, RH);
    }
  }

  /* ---------------- 墙体（挖门窗） ---------------- */
  function drawWalls(ctx) {
    const wallG = ctx.createLinearGradient(0, RY, 0, 430);
    wallG.addColorStop(0, '#4a4039'); wallG.addColorStop(1, '#342c27');
    ctx.fillStyle = wallG;
    // 上墙
    ctx.fillRect(RX, RY, RW, 60);
    // 下墙（门两侧）
    ctx.fillRect(RX, 215, 22, 195);
    ctx.fillRect(310, 215, 115, 195);
    ctx.fillRect(490, 215, 150, 195);
    ctx.fillRect(745, 215, 22, 195);
    // 窗上/窗下墙
    ctx.fillRect(197, 200, 113, 20);
    ctx.fillRect(197, 310, 113, 100);
    ctx.fillRect(635, 200, 110, 20);
    ctx.fillRect(635, 310, 110, 100);
    // 墙厚高光与阴影
    ctx.fillStyle = 'rgba(255,230,200,0.06)';
    ctx.fillRect(RX, RY, RW, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(RX, 272, RW, 2);
    // 外墙砖缝
    ctx.strokeStyle = 'rgba(0,0,0,0.14)'; ctx.lineWidth = 1;
    for (let y = RY + 12; y < 410; y += 14) {
      ctx.beginPath(); ctx.moveTo(RX, y); ctx.lineTo(RX + RW, y); ctx.stroke();
    }
  }

  /* ---------------- 窗户 ---------------- */
  function drawWindow(ctx, x, y, w, h, side, lit, daylight, now) {
    const lv = S.build.boards;
    // 窗洞内：透出窗外的世界（天空 + 街道 + 逼近的丧尸剪影）
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const outside = ctx.createLinearGradient(0, y, 0, y + h);
    outside.addColorStop(0, mix([16, 22, 36], [96, 108, 120], daylight));
    outside.addColorStop(0.65, mix([24, 28, 40], [110, 112, 110], daylight));
    outside.addColorStop(1, mix([16, 19, 26], [58, 60, 62], daylight));
    ctx.fillStyle = outside; ctx.fillRect(x, y, w, h);
    // 窗外远处楼影
    ctx.fillStyle = mix([14, 18, 28], [70, 76, 84], daylight);
    ctx.fillRect(x + 4, y + 30, 26, h - 30);
    ctx.fillRect(x + w - 32, y + 18, 28, h - 18);
    // 窗外游荡/拍窗的丧尸剪影
    const showOut = S.phase === 'disaster' || S.phase === 'victory' || S.time > 540;
    if (showOut) {
      const zc = clamp(Math.round(1 + S.pressure / 22), 1, 3);
      for (let i = 0; i < zc; i++) {
        const zx = x + 18 + i * 34 + Math.sin(now * 0.0008 + i * 2 + side.length) * 8;
        const zy = y + 56 + (i % 2) * 10;
        const sway = Math.sin(now * 0.003 + i) * 2;
        ctx.fillStyle = 'rgba(18,22,28,0.88)';
        ctx.beginPath(); ctx.arc(zx + sway, zy - 12, 5.5, 0, 7); ctx.fill();
        rr(ctx, zx - 5 + sway * 0.4, zy - 6, 10, 22, 2); ctx.fill();
        ctx.strokeStyle = 'rgba(18,22,28,0.88)'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(zx + 4, zy - 2); ctx.lineTo(zx + 12, zy - 8 + sway); ctx.stroke();
        // 泛红的眼
        if (daylight < 0.5) {
          ctx.fillStyle = 'rgba(224,90,82,0.75)';
          ctx.beginPath(); ctx.arc(zx + sway + 2, zy - 12, 1, 0, 7); ctx.fill();
        }
        // 血手印拍在玻璃上
        if (Math.sin(now * 0.007 + i * 3) > 0.6) {
          ctx.fillStyle = 'rgba(150,32,28,0.5)';
          ctx.beginPath(); ctx.ellipse(zx + 10, zy - 8, 4, 5, 0.2, 0, 7); ctx.fill();
        }
      }
    }
    // 玻璃反光 + 屋内暖光反射
    ctx.fillStyle = 'rgba(220,235,250,0.09)';
    ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.lineTo(x + 32, y);
    ctx.lineTo(x + 12, y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.fill();
    if (lit) { ctx.fillStyle = 'rgba(242,169,75,0.12)'; ctx.fillRect(x, y, w, h); }
    if (lv >= 2) { ctx.fillStyle = 'rgba(10,14,20,0.55)'; ctx.fillRect(x, y, w, h); }
    ctx.restore();

    if (lv === 0) {
      // 木窗棂
      ctx.strokeStyle = '#6b5d50'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
      if (S.phase === 'disaster') {
        ctx.strokeStyle = 'rgba(220,230,240,0.42)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x + 20, y + 10); ctx.lineTo(x + 46, y + 40);
        ctx.lineTo(x + 30, y + 75); ctx.lineTo(x + 52, y + 86); ctx.stroke();
      }
    } else if (lv === 1) {
      // 斜钉木板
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
      // 铁皮 + 铆钉
      const mg = ctx.createLinearGradient(x, y, x + w, y + h);
      mg.addColorStop(0, '#6b7680'); mg.addColorStop(0.5, '#87939e'); mg.addColorStop(1, '#5c6670');
      ctx.fillStyle = mg; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(30,38,46,0.4)'; ctx.lineWidth = 1;
      for (let yy = y + 12; yy < y + h; yy += 16) {
        ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke();
      }
      for (let xx = x + 10; xx < x + w; xx += 24) {
        rivet(ctx, xx, y + 9); rivet(ctx, xx, y + h - 9);
      }
      ctx.strokeStyle = '#3b444d'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
    } else {
      // 混凝土封堵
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
    // 窗台
    ctx.fillStyle = '#6b5849'; ctx.fillRect(x - 4, y + h, w + 8, 5);
  }

  /* ---------------- 门 ---------------- */
  function drawDoor(ctx, x, y, w, h) {
    const lv = S.build.boards;
    // 门框
    ctx.fillStyle = '#4a3b30'; ctx.fillRect(x - 5, y - 5, w + 10, h + 5);
    const dg = ctx.createLinearGradient(x, y, x + w, y);
    dg.addColorStop(0, lv >= 3 ? '#6c6964' : '#5a402c');
    dg.addColorStop(0.5, lv >= 3 ? '#827e78' : '#75533a');
    dg.addColorStop(1, lv >= 3 ? '#6c6964' : '#4e3624');
    ctx.fillStyle = dg; ctx.fillRect(x, y, w, h);
    if (lv === 0) {
      woodGrain(ctx, x, y, w, h, 3, 0.22);
      ctx.strokeStyle = '#7a5a40'; ctx.lineWidth = 2; ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
      ctx.fillStyle = '#c9a24b'; ctx.beginPath(); ctx.arc(x + w - 12, y + h / 2, 3, 0, 7); ctx.fill();
    } else if (lv === 1) {
      for (let i = 0; i < 3; i++) {
        ctx.save(); ctx.translate(x + w / 2, y + 24 + i * 30); ctx.rotate(i % 2 ? 0.04 : -0.04);
        ctx.fillStyle = '#9a7448'; ctx.fillRect(-w / 2 + 3, -5, w - 6, 10);
        woodGrain(ctx, -w / 2 + 3, -5, w - 6, 10, i * 5, 0.25);
        nail(ctx, -w / 2 + 9, 0); nail(ctx, w / 2 - 9, 0);
        ctx.restore();
      }
    } else if (lv === 2) {
      ctx.fillStyle = '#5c6670'; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      ctx.strokeStyle = 'rgba(180,195,208,0.5)'; ctx.lineWidth = 1;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x + 2, y + 14 + i * 20); ctx.lineTo(x + w - 2, y + 14 + i * 20); ctx.stroke(); }
      for (let i = 0; i < 4; i++) rivet(ctx, x + 8, y + 14 + i * 22), rivet(ctx, x + w - 8, y + 14 + i * 22);
    } else {
      ctx.fillStyle = '#77746f'; ctx.fillRect(x - 3, y - 3, w + 6, h + 3);
      ctx.strokeStyle = '#a3a09a'; ctx.lineWidth = 2; ctx.strokeRect(x - 3, y - 3, w + 6, h + 3);
    }
    // 耐久条
    const hp = clamp(S.doorHP / doorMax, 0, 1);
    fillRR(ctx, x - 7, y - 14, w + 14, 6, 3, '#15181d');
    fillRR(ctx, x - 7, y - 14, (w + 14) * hp, 6, 3, hp < 0.4 ? '#e05a52' : '#74c17a');
  }

  /* ---------------- 设施 ---------------- */
  function ghost(ctx, x, y, w, h) {
    ctx.save();
    ctx.setLineDash([4, 4]);
    strokeRR(ctx, x, y, w, h, 3, 'rgba(242,169,75,0.2)', 1);
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawShelves(ctx) {
    const lv = S.build.shelves;
    const x = 197, y = 350;
    if (!lv) { ghost(ctx, x + 8, y, 100, 60, '货架'); return; }
    // 立体木架
    ctx.fillStyle = '#3d2c1e'; ctx.fillRect(x + 8, y, 100, 62);
    ctx.fillStyle = '#7a5a3c';
    for (let r = 0; r < 3; r++) ctx.fillRect(x + 7, y + r * 28, 102, 4);
    ctx.fillStyle = '#5e432c'; ctx.fillRect(x + 8, y, 5, 62); ctx.fillRect(x + 103, y, 5, 62);
    // 货物：罐头、纸箱、瓶罐
    const goods = clamp(used / Math.max(1, cap), 0, 1);
    const count = Math.round(goods * (lv * 5 + 3));
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / 5), col = i % 5;
      const gx = x + 15 + col * 18, gy = y - 11 + row * 28;
      const t = i % 3;
      if (t === 0) { // 罐头
        ctx.fillStyle = '#b9c0c6'; rr(ctx, gx, gy, 12, 11, 1.5); ctx.fill();
        ctx.fillStyle = '#c47a44'; ctx.fillRect(gx + 1, gy + 3, 10, 5);
        ctx.fillStyle = '#8a929a'; ctx.fillRect(gx, gy, 12, 1.5);
      } else if (t === 1) { // 纸箱
        ctx.fillStyle = '#b08a5a'; ctx.fillRect(gx, gy, 13, 11);
        ctx.strokeStyle = '#7d5f3c'; ctx.lineWidth = 0.8; ctx.strokeRect(gx, gy, 13, 11);
        ctx.fillStyle = '#e0d4bc'; ctx.fillRect(gx + 4, gy + 3, 5, 3);
      } else { // 瓶
        ctx.fillStyle = '#6ea8d8'; rr(ctx, gx + 2, gy + 2, 8, 9, 2); ctx.fill();
        ctx.fillStyle = '#a8d4f0'; ctx.fillRect(gx + 4, gy, 4, 3);
      }
    }
  }

  function drawGarden(ctx, lit, now) {
    const lv = S.build.garden;
    const x = 320, y = 362;
    if (!lv) { ghost(ctx, x, y, 100, 42, '种植箱'); return; }
    // 木箱
    ctx.fillStyle = '#6b4b32'; ctx.fillRect(x, y, 100, 42);
    ctx.fillStyle = '#8b6645'; ctx.fillRect(x, y, 100, 4);
    woodGrain(ctx, x, y + 4, 100, 38, 12, 0.2);
    ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, 100, 42);
    // 土壤
    ctx.fillStyle = '#3b2b1e'; ctx.fillRect(x + 5, y + 5, 90, 9);
    // 作物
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
    // 生长灯（高级菜圃）
    if (lv >= 3 && lit) {
      ctx.fillStyle = '#c9a0e0'; ctx.fillRect(x + 8, y - 10, 84, 3);
      glow(ctx, x + 50, y - 6, 55, [190, 140, 230], 0.18);
    }
  }

  function drawStove(ctx, lit, now) {
    const on = S.build.stove > 0;
    const x = 500, y = 364;
    if (!on) { ghost(ctx, x, y, 70, 40, '炉灶'); return; }
    // 铸铁炉体
    ctx.fillStyle = '#3a3e42'; rr(ctx, x, y, 70, 40, 3); ctx.fill();
    ctx.strokeStyle = '#6b7278'; ctx.lineWidth = 1.5; ctx.stroke();
    // 炉膛火焰
    const fl = 0.7 + 0.3 * Math.sin(now * 0.015);
    glow(ctx, x + 35, y + 30, 24, [240, 120, 50], 0.35 * fl);
    ctx.fillStyle = '#e8844a';
    ctx.beginPath();
    ctx.moveTo(x + 26, y + 34); ctx.quadraticCurveTo(x + 30, y + 22, x + 35, y + 26);
    ctx.quadraticCurveTo(x + 40, y + 20, x + 44, y + 34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath(); ctx.moveTo(x + 31, y + 34); ctx.quadraticCurveTo(x + 35, y + 26, x + 39, y + 34); ctx.fill();
    // 汤锅
    ctx.fillStyle = '#24282c'; rr(ctx, x + 16, y - 7, 38, 12, 2); ctx.fill();
    ctx.fillStyle = lit ? '#e8a860' : '#8a6a52';
    ctx.fillRect(x + 18, y - 7, 34, 3);
    // 锅盖微掀
    ctx.strokeStyle = '#8a9298'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 18, y - 8); ctx.lineTo(x + 54, y - 13); ctx.stroke();
    // 热气
    ctx.strokeStyle = `rgba(235,228,212,${lit ? 0.5 : 0.22})`; ctx.lineWidth = 1.6;
    const t = now * 0.002;
    for (let i = 0; i < 3; i++) {
      const sx = x + 26 + i * 9;
      ctx.beginPath(); ctx.moveTo(sx, y - 14);
      ctx.quadraticCurveTo(sx + Math.sin(t + i) * 5, y - 28, sx + Math.cos(t + i) * 4, y - 40);
      ctx.stroke();
    }
    // 旁边的柴火
    ctx.fillStyle = '#8b6645';
    ctx.save(); ctx.translate(x + 8, y + 38); ctx.rotate(-0.15); ctx.fillRect(-4, -2, 12, 3); ctx.restore();
  }

  function drawWorkbench(ctx) {
    const on = S.build.workbench > 0;
    const x = 582, y = 368;
    if (!on) { ghost(ctx, x, y, 62, 36, '工作台'); return; }
    // 台面
    ctx.fillStyle = '#8b6645'; ctx.fillRect(x, y, 62, 6);
    woodGrain(ctx, x, y, 62, 6, 21, 0.25);
    ctx.fillStyle = '#5e432c'; ctx.fillRect(x + 5, y + 6, 6, 30); ctx.fillRect(x + 51, y + 6, 6, 30);
    ctx.fillStyle = '#4a3422'; ctx.fillRect(x + 11, y + 24, 40, 3);
    // 台钳
    ctx.fillStyle = '#7a848c'; ctx.fillRect(x + 8, y - 8, 12, 8);
    ctx.fillRect(x + 6, y - 10, 4, 10);
    // 零件与工具
    ctx.fillStyle = '#d9d46a'; ctx.fillRect(x + 30, y - 4, 8, 4);
    ctx.fillStyle = '#9aa8b8'; ctx.fillRect(x + 42, y - 5, 12, 5);
    ctx.strokeStyle = '#c2ccd4'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x + 50, y - 5); ctx.lineTo(x + 56, y - 10); ctx.stroke();
  }

  function drawPurifier(ctx, now) {
    const on = S.build.purifier > 0;
    const x = 348, y = 288;
    if (!on) { ghost(ctx, x, y, 56, 46, '净水器'); return; }
    // 壁挂背板
    ctx.fillStyle = '#3d484f'; rr(ctx, x, y, 56, 46, 3); ctx.fill();
    ctx.strokeStyle = '#768690'; ctx.lineWidth = 1.2; ctx.stroke();
    // 滤桶
    ctx.fillStyle = '#6ea8d8'; rr(ctx, x + 7, y + 6, 18, 30, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(x + 9, y + 8, 3, 26);
    // 水位管
    ctx.fillStyle = '#223a4a'; ctx.fillRect(x + 33, y + 8, 7, 26);
    ctx.fillStyle = '#6ea8d8'; ctx.fillRect(x + 33, y + 16, 7, 18);
    // 滴水
    const drop = (now * 0.03) % 10;
    ctx.fillStyle = '#9ad2f0';
    ctx.beginPath(); ctx.arc(x + 46, y + 28 + drop, 1.7, 0, 7); ctx.fill();
    // 出水龙头
    ctx.strokeStyle = '#9aa8b8'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 43, y + 24); ctx.lineTo(x + 50, y + 24); ctx.stroke();
    // 接水管向下
    ctx.strokeStyle = '#5a6a72'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 28, y + 46); ctx.lineTo(x + 28, y + 56); ctx.stroke();
  }

  function drawGenerator(ctx, now, lit) {
    const on = S.build.generator > 0;
    const x = 652, y = 362;
    if (!on) { ghost(ctx, x, y, 72, 42, '发电机'); return; }
    // 机身
    ctx.fillStyle = '#3e4542'; rr(ctx, x, y, 72, 42, 3); ctx.fill();
    ctx.strokeStyle = '#6e7570'; ctx.lineWidth = 1.5; ctx.stroke();
    // 散热格栅
    ctx.strokeStyle = '#242a28'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x + 8, y + 10 + i * 7); ctx.lineTo(x + 36, y + 10 + i * 7); ctx.stroke(); }
    // 油箱与油表
    ctx.fillStyle = '#59615c'; ctx.fillRect(x + 42, y + 6, 22, 12);
    ctx.fillStyle = '#e07a52'; ctx.beginPath(); ctx.arc(x + 53, y + 12, 3, 0, 7); ctx.fill();
    // 排气管
    ctx.fillStyle = '#6e7570'; ctx.fillRect(x + 62, y - 12, 5, 18);
    // 运转震动与烟
    if (S.genOn) {
      const shake = Math.sin(now * 0.04) * 1.2;
      ctx.strokeStyle = 'rgba(190,200,190,0.28)'; ctx.lineWidth = 1;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath(); ctx.arc(x + 20 + shake, y + 26, 8 + i * 6, 0, 7); ctx.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const py = y - 16 - i * 9 - ((now * 0.015) % 9);
        const px = x + 65 + Math.sin(now * 0.002 + i) * (2 + i * 2);
        ctx.fillStyle = `rgba(200,200,195,${0.22 * (1 - i / 5)})`;
        ctx.beginPath(); ctx.arc(px, py, 2.5 + i * 1.4, 0, 7); ctx.fill();
      }
      // 运行指示灯
      glow(ctx, x + 53, y + 12, 8, [224, 122, 82], 0.4);
    }
  }

  function drawLamp(ctx, lit, now) {
    const x = 465, y = 212;
    // 吊线
    ctx.strokeStyle = '#6b625a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, RY + 4); ctx.lineTo(x, y); ctx.stroke();
    // 灯罩
    const shade = ctx.createLinearGradient(x - 15, y, x + 15, y);
    shade.addColorStop(0, '#4a3c30'); shade.addColorStop(0.5, '#6b5542'); shade.addColorStop(1, '#4a3c30');
    ctx.fillStyle = shade;
    ctx.beginPath(); ctx.moveTo(x - 15, y); ctx.lineTo(x + 15, y); ctx.lineTo(x + 9, y + 11); ctx.lineTo(x - 9, y + 11); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a7058'; ctx.lineWidth = 1; ctx.stroke();
    if (lit && S.build.lamp) {
      const flicker = 1 + Math.sin(now * 0.006) * 0.03;
      ctx.fillStyle = '#ffe6ad';
      ctx.beginPath(); ctx.ellipse(x, y + 12, 7 * flicker, 3, 0, 0, 7); ctx.fill();
      glow(ctx, x, y + 14, 52, [255, 214, 140], 0.55);
    } else {
      ctx.fillStyle = '#3a3836';
      ctx.beginPath(); ctx.ellipse(x, y + 12, 6, 2.5, 0, 0, 7); ctx.fill();
    }
  }

  function drawDronePad(ctx, now) {
    const on = S.build.drone > 0;
    const x = 692, y = 138;
    // 屋顶停机坪
    ctx.fillStyle = on ? '#3d4750' : '#2b3036';
    ctx.beginPath(); ctx.ellipse(x, y + 16, 30, 8, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = on ? '#6ea8d8' : '#454b52'; ctx.lineWidth = 1.5; ctx.stroke();
    if (on) {
      ctx.fillStyle = 'rgba(110,168,216,0.5)'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
      ctx.fillText('H', x, y + 19);
      // 无人机本体
      const bob = S.busy ? -18 + Math.sin(now * 0.01) * 3 : 0;
      ctx.save(); ctx.translate(0, bob);
      ctx.fillStyle = '#9aa7b4'; rr(ctx, x - 11, y - 2, 22, 7, 2); ctx.fill();
      ctx.fillStyle = '#e05a52'; ctx.beginPath(); ctx.arc(x, y + 1, 1.8, 0, 7); ctx.fill();
      // 旋翼
      const spin = Math.sin(now * 0.05) * 3;
      ctx.strokeStyle = '#8d99a5'; ctx.lineWidth = 1.5;
      for (const d of [-15, 15]) {
        ctx.beginPath(); ctx.moveTo(x + d * 0.6, y + 1); ctx.lineTo(x + d, y - 7); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x + d - 7 - spin, y - 8); ctx.lineTo(x + d + 7 + spin, y - 8); ctx.stroke();
      }
      if (bob < -5) glow(ctx, x, y + 4, 22, [110, 168, 216], 0.2);
      ctx.restore();
    }
  }

  function drawTraps(ctx, now) {
    if (!S.build.traps) return;
    for (const tx of [140, 780]) {
      // 绊线
      ctx.strokeStyle = 'rgba(232,138,82,0.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(tx, 388); ctx.lineTo(tx + (tx < 400 ? 34 : -34), 405); ctx.stroke();
      // 油罐
      ctx.fillStyle = '#9a5a3a'; rr(ctx, tx - 4, 378, 8, 12, 1.5); ctx.fill();
      ctx.fillStyle = '#e07a52'; ctx.beginPath(); ctx.arc(tx, 378, 2.4, 0, 7); ctx.fill();
      // 警示灯闪烁
      if (Math.sin(now * 0.005) > 0) glow(ctx, tx, 378, 12, [224, 90, 82], 0.35);
    }
  }

  /* ---------------- 标签与暗角 ---------------- */
  function drawTags(ctx) {
    ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
    const tags = [
      [250, 340, S.build.shelves ? `货架 Lv.${S.build.shelves}` : '货架'],
      [376, 280, S.build.purifier ? '净水器' : '净水器'],
      [370, 340, S.build.garden ? `菜圃 Lv.${S.build.garden}` : '种植箱'],
      [536, 340, S.build.stove ? '炉灶·热汤' : '炉灶'],
      [612, 340, S.build.workbench ? '工作台' : '工作台'],
      [688, 340, S.build.generator ? (S.genOn ? '发电机·运转' : '发电机·停机') : '发电机']
    ];
    for (const [x, y, t] of tags) {
      const w = ctx.measureText(t).width + 14;
      fillRR(ctx, x - w / 2, y - 11, w, 16, 8, 'rgba(12,14,18,0.72)');
      strokeRR(ctx, x - w / 2, y - 11, w, 16, 8, 'rgba(242,169,75,0.28)', 1);
      ctx.fillStyle = '#e6dcc8'; ctx.fillText(t, x, y + 1);
    }
  }

  function drawVignette(ctx, lit) {
    const v = ctx.createRadialGradient(W / 2, H / 2, 180, W / 2, H / 2, 560);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(0,0,0,${lit ? 0.55 : 0.68})`);
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }

  /* ---------------- 主入口 ---------------- */
  function render(ctx, state, env) {
    S = state;
    doorMax = env.doorMaxHP; cap = env.capacity; used = env.usedCap;
    const now = env.now;
    const daylight = env.daylight;
    const lit = env.lampOn;
    const disaster = S.phase === 'disaster' || S.phase === 'victory';

    drawSky(ctx, daylight, env.hour, now, disaster);
    drawSkyline(ctx, daylight, now, disaster);
    drawStreet(ctx, daylight, now, disaster);
    drawAsh(ctx, now, daylight);
    drawZombies(ctx, env.zeds, env.zedCount, daylight, now, S.phase, S.build.boards);
    drawHouseShell(ctx, daylight, now);
    drawWalls(ctx);
    drawLighting(ctx, lit, S.build.lamp, now, daylight);
    drawWindow(ctx, 197, 220, 113, 90, 'left', lit, daylight, now);
    drawWindow(ctx, 635, 220, 110, 90, 'right', lit, daylight, now);
    drawDoor(ctx, 425, 300, 65, 110);

    drawShelves(ctx);
    drawGarden(ctx, lit, now);
    drawStove(ctx, lit, now);
    drawWorkbench(ctx);
    drawPurifier(ctx, now);
    drawGenerator(ctx, now, lit);
    drawLamp(ctx, lit, now);
    drawDronePad(ctx, now);
    drawTraps(ctx, now);
    // 暖光软叠加，让家具与墙面都浸在灯光里
    if (lit) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      glow(ctx, 465, 268, 260, [255, 178, 90], 0.16);
      ctx.restore();
    }

    if (env.flash > 0.02) {
      ctx.fillStyle = `rgba(224,90,82,${env.flash * 0.18})`;
      ctx.fillRect(RX, RY, RW, RH);
    }
    drawVignette(ctx, lit);
    drawTags(ctx);
  }

  window.Scene = { render, W, H };
})();
