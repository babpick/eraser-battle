import * as THREE from 'three';
import type { DeskThemeId, EraserId } from './types';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy = 4,
  repeat = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawDeskBaseHelpers(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  rand: () => number,
  lineColor: string,
  carvedColor: string
) {
  const midX = W * 0.5;
  const drawSketchLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color = lineColor,
    width = 2.2
  ) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const j = i === steps ? 0 : (rand() - 0.5) * 2.0;
      ctx.lineTo(x1 + (x2 - x1) * t + j, y1 + (y2 - y1) * t + j * 0.6);
    }
    ctx.stroke();
    ctx.restore();
  };

  ctx.strokeStyle = 'rgba(30, 20, 12, 0.36)';
  ctx.lineWidth = 7;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  ctx.strokeStyle = 'rgba(130, 52, 22, 0.14)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.strokeRect(42, 42, W - 84, H - 84);
  ctx.setLineDash([]);

  drawSketchLine(midX - 2, 22, midX + 1, H - 22, lineColor, 3.4);
  drawSketchLine(midX + 2, 26, midX - 1, H - 26, carvedColor, 1.8);
  for (let ty = 64; ty <= H - 64; ty += 48) {
    drawSketchLine(midX - 10, ty, midX + 10, ty, lineColor, 1.6);
  }

  ctx.save();
  ctx.strokeStyle = lineColor;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.arc(midX, H * 0.5, 126, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  return { midX, drawSketchLine };
}

/**
 * Generates one of 4 nostalgic 90s–2000s Korean school desk surfaces with procedural doodles!
 */
export function createDeskTopTexture(theme: DeskThemeId = 'classic_wood'): THREE.CanvasTexture {
  const W = 1408;
  const H = 940;
  const [canvas, ctx] = makeCanvas(W, H);

  if (theme === 'retro_green') {
    const rand = createRng(19980515);
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#628a6f');
    grad.addColorStop(0.5, '#537a60');
    grad.addColorStop(1, '#446851');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 160; i++) {
      const y = rand() * H;
      ctx.strokeStyle =
        rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(20,40,28,0.08)';
      ctx.lineWidth = 1 + rand() * 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y + (rand() - 0.5) * 8);
      ctx.stroke();
    }

    const worn = ctx.createRadialGradient(W * 0.5, H * 0.5, 90, W * 0.5, H * 0.5, W * 0.62);
    worn.addColorStop(0, 'rgba(235, 250, 235, 0.09)');
    worn.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
    worn.addColorStop(1, 'rgba(18, 34, 24, 0.32)');
    ctx.fillStyle = worn;
    ctx.fillRect(0, 0, W, H);

    const WHITE_OUT = 'rgba(252, 254, 255, 0.84)';
    const CHALK = 'rgba(244, 250, 246, 0.74)';
    const YELLOW_CHALK = 'rgba(254, 240, 138, 0.84)';
    const DARK_PEN = 'rgba(18, 28, 24, 0.65)';

    const { midX, drawSketchLine } = drawDeskBaseHelpers(ctx, W, H, rand, CHALK, DARK_PEN);

    ctx.save();
    ctx.translate(midX + 20, 132);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = CHALK;
    ctx.font = 'bold 21px "Malgun Gothic", sans-serif';
    ctx.fillText('◀ 선 넘으면 압수!! 98년식 국방 경계선 ▶', 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(185, 112);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.roundRect(-118, -28, 236, 56, 18);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 21px "Malgun Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('화이트 낭비 금지!!', 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(80, H - 175);
    ctx.fillStyle = YELLOW_CHALK;
    ctx.font = 'bold 24px "Malgun Gothic", sans-serif';
    ctx.fillText('★ 98년 6-2 전설의 자리 ★', 0, 0);
    ctx.fillStyle = WHITE_OUT;
    ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
    ctx.fillText('방과후 오락실 철권 100원 내기!!', 0, 32);
    ctx.fillText('삐삐: 012-8282 (빨리빨리ㅋ)', 0, 60);
    ctx.restore();

    ctx.save();
    ctx.translate(W - 265, 72);
    ctx.rotate(0.04);
    for (let g = 0; g <= 5; g++) {
      drawSketchLine(g * 28, 0, g * 28, 140, CHALK, 1.8);
      drawSketchLine(0, g * 28, 140, g * 28, CHALK, 1.8);
    }
    const stones: [number, number, boolean][] = [
      [2, 2, true],
      [3, 2, false],
      [2, 3, true],
      [3, 3, false],
      [2, 4, true],
      [1, 2, false],
    ];
    for (const [gx, gy, isWhite] of stones) {
      ctx.fillStyle = isWhite ? WHITE_OUT : DARK_PEN;
      ctx.beginPath();
      ctx.arc(gx * 28, gy * 28, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = YELLOW_CHALK;
    ctx.font = 'bold 17px "Malgun Gothic", sans-serif';
    ctx.fillText('수업시간 오목 고수 구함', -8, 166);
    ctx.restore();

    ctx.save();
    ctx.translate(W - 355, H - 150);
    ctx.rotate(-0.05);
    ctx.fillStyle = WHITE_OUT;
    ctx.font = 'bold 22px "Malgun Gothic", sans-serif';
    ctx.fillText('오늘 문방구 뽑기 100원빵!', 0, 0);
    ctx.fillStyle = YELLOW_CHALK;
    ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
    ctx.fillText('지우개 따먹기 국룰: 올라타면 끝!', 8, 28);
    ctx.fillStyle = CHALK;
    ctx.font = '16px "Malgun Gothic", sans-serif';
    ctx.fillText('분필 던지기 금지 -선생님-', 24, 54);
    ctx.restore();

    return finalizeTexture(canvas, 8);
  }

  if (theme === 'art_desk') {
    const rand = createRng(20040420);
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#f3ecdf');
    grad.addColorStop(0.5, '#eae0ce');
    grad.addColorStop(1, '#dfd2bc');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 120; i++) {
      const y = rand() * H;
      ctx.strokeStyle = 'rgba(148, 128, 98, 0.08)';
      ctx.lineWidth = 1 + rand() * 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y + (rand() - 0.5) * 5);
      ctx.stroke();
    }

    const paintColors = [
      'rgba(37, 99, 235, 0.24)',
      'rgba(239, 68, 68, 0.22)',
      'rgba(234, 179, 8, 0.28)',
      'rgba(16, 185, 129, 0.22)',
      'rgba(168, 85, 247, 0.22)',
    ];
    for (let s = 0; s < 34; s++) {
      const sx = rand() * W;
      const sy = rand() * H;
      if (Math.abs(sx - W * 0.5) < 230 && Math.abs(sy - H * 0.5) < 170) continue;
      ctx.fillStyle = paintColors[s % paintColors.length];
      ctx.beginPath();
      ctx.ellipse(sx, sy, 14 + rand() * 34, 10 + rand() * 26, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
      for (let d = 0; d < 3; d++) {
        ctx.beginPath();
        ctx.arc(sx + (rand() - 0.5) * 60, sy + (rand() - 0.5) * 50, 2 + rand() * 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const PENCIL = 'rgba(38, 38, 46, 0.72)';
    const { midX } = drawDeskBaseHelpers(ctx, W, H, rand, PENCIL, 'rgba(255,255,255,0.65)');

    ctx.save();
    ctx.translate(midX + 20, 130);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = PENCIL;
    ctx.font = 'bold 21px "Malgun Gothic", sans-serif';
    ctx.fillText('◀ 미술실 구역 경계선 · 물통 조심 ▶', 0, 0);
    ctx.restore();

    const crayonCols = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6'];
    crayonCols.forEach((col, i) => {
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.32;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(74, 72 + i * 10);
      ctx.quadraticCurveTo(180, 58 + i * 10, 290, 78 + i * 10);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(78, 165);
    ctx.fillStyle = 'rgba(29, 78, 216, 0.8)';
    ctx.font = 'bold 23px "Malgun Gothic", sans-serif';
    ctx.fillText('🎨 미술시간 수채화 물통 엎지름ㅋㅋ', 0, 0);
    ctx.fillStyle = PENCIL;
    ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
    ctx.fillText('준비물: 8절 도화지 · 팔레트 · 12색 크레파스', 0, 32);
    ctx.restore();

    ctx.save();
    ctx.translate(78, H - 142);
    ctx.fillStyle = 'rgba(190, 24, 93, 0.78)';
    ctx.font = 'bold 23px "Malgun Gothic", sans-serif';
    ctx.fillText('검정 크레파스 누가 가져갔냐 ㅡㅡ', 0, 0);
    ctx.fillStyle = PENCIL;
    ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
    ctx.fillText('자수하면 용서해줌 (진짜로)', 0, 30);
    ctx.restore();

    ctx.save();
    ctx.translate(W - 365, H - 142);
    ctx.fillStyle = 'rgba(21, 128, 61, 0.8)';
    ctx.font = 'bold 23px "Malgun Gothic", sans-serif';
    ctx.fillText('★ 미술실 몰래 지우개 따먹기 ★', 0, 0);
    ctx.fillStyle = PENCIL;
    ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
    ctx.fillText('선생님 잠깐 나가신 틈에 딱 한판!!', 0, 30);
    ctx.restore();

    return finalizeTexture(canvas, 8);
  }

  if (theme === 'study_cherry') {
    const rand = createRng(20061108);
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#96503c');
    grad.addColorStop(0.5, '#864331');
    grad.addColorStop(1, '#753726');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 190; i++) {
      const y = rand() * H;
      ctx.strokeStyle =
        rand() > 0.45 ? 'rgba(42, 14, 8, 0.14)' : 'rgba(240, 176, 144, 0.08)';
      ctx.lineWidth = 1 + rand() * 2.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y + (rand() - 0.5) * 6);
      ctx.stroke();
    }

    const worn = ctx.createRadialGradient(W * 0.5, H * 0.5, 90, W * 0.5, H * 0.5, W * 0.62);
    worn.addColorStop(0, 'rgba(255, 224, 200, 0.1)');
    worn.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
    worn.addColorStop(1, 'rgba(32, 10, 4, 0.34)');
    ctx.fillStyle = worn;
    ctx.fillRect(0, 0, W, H);

    const CREAM = 'rgba(255, 248, 236, 0.84)';
    const NEON_YELLOW = 'rgba(254, 240, 138, 0.9)';
    const NEON_MINT = 'rgba(134, 239, 172, 0.86)';

    const { midX } = drawDeskBaseHelpers(ctx, W, H, rand, CREAM, 'rgba(40,15,10,0.45)');

    ctx.save();
    ctx.translate(midX + 20, 128);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = CREAM;
    ctx.font = 'bold 21px "Malgun Gothic", sans-serif';
    ctx.fillText('◀ 독서실 집중 구역 · 딴짓 금지 ▶', 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(78, 92);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
    ctx.fillRect(-6, -20, 298, 30);
    ctx.fillStyle = NEON_YELLOW;
    ctx.font = 'bold 23px "Malgun Gothic", sans-serif';
    ctx.fillText('영어단어 50개 암기 지옥…', 0, 0);
    ctx.fillStyle = CREAM;
    ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
    ctx.fillText('apple=사과 · study=졸림 · D-3 시험', 0, 34);
    ctx.restore();

    ctx.save();
    ctx.translate(78, H - 155);
    ctx.fillStyle = NEON_MINT;
    ctx.font = 'bold 24px "Arial", sans-serif';
    ctx.fillText('a² + b² = c²  (피타고라스)', 0, 0);
    ctx.fillStyle = CREAM;
    ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
    ctx.fillText('이 각도로 지우개 치면 100% 장외각ㅋㅋ', 0, 32);
    ctx.restore();

    ctx.save();
    ctx.translate(W - 355, 92);
    ctx.fillStyle = 'rgba(255, 245, 225, 0.16)';
    ctx.fillRect(-10, -26, 290, 90);
    ctx.strokeStyle = 'rgba(255, 245, 225, 0.34)';
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(-10, -26, 290, 90);
    ctx.setLineDash([]);
    ctx.fillStyle = NEON_YELLOW;
    ctx.font = 'bold 20px "Malgun Gothic", sans-serif';
    ctx.fillText('학원 끝나고 떡꼬치 먹으러 ㄱㄱ', 0, 6);
    ctx.fillStyle = CREAM;
    ctx.font = 'bold 17px "Malgun Gothic", sans-serif';
    ctx.fillText('매운맛 500원 · 달콤맛 500원', 0, 38);
    ctx.restore();

    ctx.save();
    ctx.translate(W - 355, H - 155);
    ctx.fillStyle = NEON_MINT;
    ctx.font = 'bold 23px "Malgun Gothic", sans-serif';
    ctx.fillText('★ 자습시간 몰래 1판 승부 ★', 0, 0);
    ctx.fillStyle = CREAM;
    ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
    ctx.fillText('원장쌤 발소리 들리면 책 펴기!!', 0, 32);
    ctx.restore();

    return finalizeTexture(canvas, 8);
  }

  // === DEFAULT: 'classic_wood' (2000년대 연갈색 국민 나무 책상) ===
  const rand = createRng(20030901);

  const baseGrad = ctx.createLinearGradient(0, 0, W, H);
  baseGrad.addColorStop(0, '#d9ad74');
  baseGrad.addColorStop(0.5, '#cfa064');
  baseGrad.addColorStop(1, '#c18d4f');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  const plankCount = 7;
  const plankH = H / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const toneShift = (rand() - 0.5) * 14;
    ctx.fillStyle = `rgba(${165 + toneShift}, ${110 + toneShift * 0.7}, ${56 + toneShift * 0.4}, 0.14)`;
    ctx.fillRect(0, y0, W, plankH);

    if (p > 0) {
      ctx.strokeStyle = 'rgba(102, 65, 30, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.lineTo(W, y0);
      ctx.stroke();
    }

    for (let i = 0; i < 45; i++) {
      const gy = y0 + rand() * plankH;
      const alpha = 0.04 + rand() * 0.08;
      ctx.strokeStyle =
        rand() > 0.4 ? `rgba(110, 68, 28, ${alpha})` : `rgba(246, 218, 172, ${alpha})`;
      ctx.lineWidth = 1 + rand() * 2.2;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      const amp = 2 + rand() * 6;
      const freq = 0.004 + rand() * 0.008;
      const phase = rand() * Math.PI * 2;
      for (let x = 44; x <= W; x += 44) {
        ctx.lineTo(x, gy + Math.sin(x * freq + phase) * amp);
      }
      ctx.stroke();
    }
  }

  for (let k = 0; k < 5; k++) {
    const kx = 120 + rand() * (W - 240);
    const ky = 90 + rand() * (H - 180);
    const rx = 24 + rand() * 28;
    const ry = 8 + rand() * 9;
    ctx.save();
    ctx.translate(kx, ky);
    ctx.rotate((rand() - 0.5) * 0.15);
    for (let ring = 3; ring >= 1; ring--) {
      ctx.strokeStyle = `rgba(98, 58, 24, ${0.09 + (4 - ring) * 0.04})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * (ring / 3), ry * (ring / 3), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  const wornGrad = ctx.createRadialGradient(W * 0.5, H * 0.5, 90, W * 0.5, H * 0.5, W * 0.62);
  wornGrad.addColorStop(0, 'rgba(255, 242, 214, 0.14)');
  wornGrad.addColorStop(0.72, 'rgba(0, 0, 0, 0)');
  wornGrad.addColorStop(1, 'rgba(68, 38, 14, 0.28)');
  ctx.fillStyle = wornGrad;
  ctx.fillRect(0, 0, W, H);

  const PENCIL = 'rgba(38, 38, 46, 0.72)';
  const PENCIL_SOFT = 'rgba(46, 44, 52, 0.56)';
  const BLUE_PEN = 'rgba(24, 68, 160, 0.74)';
  const RED_PEN = 'rgba(176, 30, 30, 0.74)';
  const CARVED = 'rgba(250, 228, 190, 0.58)';

  const { midX, drawSketchLine } = drawDeskBaseHelpers(
    ctx,
    W,
    H,
    rand,
    'rgba(40, 40, 48, 0.68)',
    CARVED
  );

  ctx.save();
  ctx.translate(midX + 20, 126);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = PENCIL;
  ctx.font = 'bold 21px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText('◀ 넘으면 다 내꺼!! 절대 경계선 (1대 맞기) ▶', 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(78, 86);
  ctx.rotate(-0.02);
  ctx.fillStyle = RED_PEN;
  ctx.font = 'bold 25px "Malgun Gothic", sans-serif';
  ctx.fillText('지우개 따먹기 적발시 압수!!', 0, 0);
  ctx.font = 'bold 17px "Malgun Gothic", sans-serif';
  ctx.fillText('- 5학년 3반 반장 -', 135, 28);
  drawSketchLine(228, -9, 286, -4, BLUE_PEN, 3.0);
  ctx.fillStyle = BLUE_PEN;
  ctx.font = 'bold 19px "Malgun Gothic", sans-serif';
  ctx.fillText('응~ 안걸리면 그만이야ㅋㅋ 즐~', 0, 60);
  ctx.restore();

  ctx.save();
  ctx.translate(78, 224);
  ctx.fillStyle = PENCIL;
  ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
  ctx.fillText('4교시 수학 (졸려 zZz…)', 0, 0);
  ctx.fillText('5교시 체육 피구!! 🏐', 0, 28);
  ctx.fillStyle = PENCIL_SOFT;
  ctx.font = 'bold 15px "Malgun Gothic", sans-serif';
  ctx.fillText('공부는 내일부터…', 0, 54);
  ctx.restore();

  const drawCoolS = (cx: number, cy: number, s: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.14);
    ctx.strokeStyle = PENCIL;
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const dx of [-s, 0, s]) {
      ctx.beginPath();
      ctx.moveTo(dx, -s * 1.6);
      ctx.lineTo(dx, -s * 0.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(dx, s * 0.45);
      ctx.lineTo(dx, s * 1.6);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-s, -s * 0.45);
    ctx.lineTo(0, s * 0.45);
    ctx.moveTo(0, -s * 0.45);
    ctx.lineTo(s, s * 0.45);
    ctx.moveTo(s, -s * 0.45);
    ctx.lineTo(s * 0.55, 0);
    ctx.moveTo(-s * 0.55, 0);
    ctx.lineTo(-s, s * 0.45);
    ctx.moveTo(-s, -s * 1.6);
    ctx.lineTo(0, -s * 2.45);
    ctx.lineTo(s, -s * 1.6);
    ctx.moveTo(-s, s * 1.6);
    ctx.lineTo(0, s * 2.45);
    ctx.lineTo(s, s * 1.6);
    ctx.stroke();
    ctx.restore();
  };
  drawCoolS(126, 452, 21);

  ctx.save();
  ctx.translate(250, 392);
  ctx.strokeStyle = 'rgba(56, 52, 58, 0.28)';
  ctx.lineWidth = 1.7;
  const cr = 46;
  ctx.beginPath();
  ctx.arc(0, 0, cr, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * cr, Math.sin(a) * cr, cr, a + Math.PI * 0.67, a + Math.PI * 1.33);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(96, H - 220);
  ctx.rotate(0.06);
  ctx.fillStyle = RED_PEN;
  ctx.font = 'bold 23px "Malgun Gothic", sans-serif';
  ctx.fillText('철수 ♥ 영희', 16, 0);
  ctx.fillStyle = PENCIL;
  ctx.font = 'bold 16px "Malgun Gothic", sans-serif';
  ctx.fillText('8  5  9  7', 34, 26);
  ctx.fillText('  3  4  6', 36, 46);
  ctx.fillText('    7  0', 40, 66);
  ctx.fillStyle = RED_PEN;
  ctx.font = 'bold 20px "Malgun Gothic", sans-serif';
  ctx.fillText('  → 97%!! 얼레리ㅋㅋ', 105, 58);
  ctx.strokeStyle = 'rgba(178, 34, 34, 0.34)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(98, 22, 114, 62, -0.04, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(390, H - 96);
  ctx.rotate(-0.03);
  ctx.font = 'bold 21px "Malgun Gothic", sans-serif';
  ctx.fillStyle = 'rgba(72, 42, 16, 0.45)';
  ctx.fillText('▣ 5-3 김민수 자리 (건들면 죽음)', 2, 2);
  ctx.fillStyle = CARVED;
  ctx.fillText('▣ 5-3 김민수 자리 (건들면 죽음)', 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(W - 235, 76);
  ctx.rotate(0.05);
  drawSketchLine(34, 0, 34, 102, PENCIL, 2.4);
  drawSketchLine(68, 0, 68, 102, PENCIL, 2.4);
  drawSketchLine(0, 34, 102, 34, PENCIL, 2.4);
  drawSketchLine(0, 68, 102, 68, PENCIL, 2.4);
  ctx.strokeStyle = BLUE_PEN;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(17, 17, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(51, 51, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(85, 85, 10, 0, Math.PI * 2);
  ctx.stroke();
  drawSketchLine(6, 6, 96, 96, RED_PEN, 2.8);
  drawSketchLine(77, 9, 93, 25, PENCIL, 2.3);
  drawSketchLine(93, 9, 77, 25, PENCIL, 2.3);
  drawSketchLine(9, 77, 25, 93, PENCIL, 2.3);
  drawSketchLine(25, 77, 9, 93, PENCIL, 2.3);
  ctx.restore();

  ctx.save();
  ctx.translate(midX + 68, 86);
  ctx.rotate(0.03);
  ctx.fillStyle = BLUE_PEN;
  ctx.font = 'bold 21px "Malgun Gothic", sans-serif';
  ctx.fillText('방가방가 ^^* 일촌신청 ㄱㄱ', 0, 0);
  ctx.fillStyle = PENCIL;
  ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
  ctx.fillText('학교 끝나고 피시방 카트 한판?', 8, 30);
  ctx.fillStyle = PENCIL_SOFT;
  ctx.font = 'bold 16px "Malgun Gothic", sans-serif';
  ctx.fillText('버디ID: 지우개신94  (접속필수★)', 14, 56);
  ctx.restore();

  ctx.save();
  ctx.translate(W - 240, 420);
  ctx.rotate(-0.04);
  ctx.strokeStyle = PENCIL;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(24, 18, 11, 0, Math.PI * 2);
  ctx.moveTo(24, 29);
  ctx.lineTo(20, 62);
  ctx.moveTo(22, 38);
  ctx.lineTo(48, 36);
  ctx.moveTo(22, 44);
  ctx.lineTo(48, 43);
  ctx.moveTo(20, 62);
  ctx.lineTo(8, 88);
  ctx.moveTo(20, 62);
  ctx.lineTo(34, 86);
  ctx.stroke();

  ctx.strokeStyle = BLUE_PEN;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(74, 39, 13, -1.1, 1.1);
  ctx.stroke();
  drawSketchLine(52, 35, 68, 35, BLUE_PEN, 1.8);
  drawSketchLine(52, 43, 68, 43, BLUE_PEN, 1.8);

  ctx.strokeStyle = PENCIL;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(124, 22, 11, 0, Math.PI * 2);
  ctx.moveTo(122, 33);
  ctx.lineTo(136, 62);
  ctx.moveTo(126, 40);
  ctx.lineTo(104, 26);
  ctx.moveTo(128, 46);
  ctx.lineTo(150, 32);
  ctx.moveTo(136, 62);
  ctx.lineTo(118, 86);
  ctx.moveTo(136, 62);
  ctx.lineTo(152, 82);
  ctx.stroke();

  ctx.fillStyle = PENCIL;
  ctx.font = 'bold 16px "Malgun Gothic", sans-serif';
  ctx.fillText('장풍!! 💨', 46, 16);
  ctx.fillText('으악!', 114, 102);
  ctx.restore();

  ctx.save();
  ctx.translate(W - 355, H - 150);
  ctx.rotate(-0.055);
  ctx.fillStyle = PENCIL;
  ctx.font = 'bold 23px "Malgun Gothic", sans-serif';
  ctx.fillText('★ 쉬는시간 10분 빅매치 ★', 0, 0);
  ctx.fillStyle = RED_PEN;
  ctx.font = 'bold 19px "Malgun Gothic", sans-serif';
  ctx.fillText('지면 문방구 500원 컵떡볶이 쏘기!', 4, 30);
  ctx.fillStyle = PENCIL_SOFT;
  ctx.font = 'bold 15px "Malgun Gothic", sans-serif';
  ctx.fillText('(불법 개조 지우개 반칙 주의ㅋㅋ)', 26, 56);
  ctx.restore();

  ctx.save();
  ctx.translate(midX + 120, H - 115);
  const smudge = ctx.createRadialGradient(0, 0, 8, 0, 0, 58);
  smudge.addColorStop(0, 'rgba(42, 42, 48, 0.24)');
  smudge.addColorStop(1, 'rgba(42, 42, 48, 0)');
  ctx.fillStyle = smudge;
  ctx.beginPath();
  ctx.ellipse(0, 0, 62, 26, -0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(218, 174, 114, 0.65)';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-36, 6);
  ctx.lineTo(36, -8);
  ctx.stroke();
  ctx.restore();

  for (let c = 0; c < 56; c++) {
    const cx = rand() * W;
    const cy = rand() * H;
    if (Math.abs(cx - midX) < 190 && Math.abs(cy - H * 0.5) < 140) continue;
    ctx.fillStyle = rand() > 0.3 ? 'rgba(238, 235, 228, 0.42)' : 'rgba(84, 82, 88, 0.26)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 1.6 + rand() * 3.8, 1 + rand() * 1.9, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, 8);
}

export function createWoodTexture(baseHex: string, darkHex: string, seed = 42): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const rand = createRng(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  const planks = 6;
  const ph = 512 / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    ctx.strokeStyle = darkHex;
    ctx.globalAlpha = 0.26;
    ctx.lineWidth = 2;
    ctx.strokeRect(0, y0, 512, ph);

    const jointX = ((p * 173 + 90) % 420) + 40;
    ctx.beginPath();
    ctx.moveTo(jointX, y0);
    ctx.lineTo(jointX, y0 + ph);
    ctx.stroke();

    for (let i = 0; i < 18; i++) {
      const gy = y0 + rand() * ph;
      ctx.globalAlpha = 0.06 + rand() * 0.08;
      ctx.lineWidth = 1 + rand() * 2;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(512, gy + (rand() - 0.5) * 6);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  return finalizeTexture(canvas, 4, true);
}

export function createRubberTexture(eraserId: EraserId): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rand = createRng(eraserId.length * 1019);

  const bg =
    eraserId === 'jumbo'
      ? '#f7f3e8'
      : eraserId === 'half'
      ? '#f3f1eb'
      : eraserId === 'modded'
      ? '#eceae4'
      : '#f7f8fa';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 900; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const shade = 215 + Math.floor(rand() * 36);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.25)`;
    ctx.fillRect(x, y, 2, 2);
  }

  const smudgeLeft = ctx.createRadialGradient(18, 128, 6, 18, 128, 64);
  smudgeLeft.addColorStop(0, 'rgba(62, 65, 74, 0.24)');
  smudgeLeft.addColorStop(1, 'rgba(62, 65, 74, 0)');
  ctx.fillStyle = smudgeLeft;
  ctx.fillRect(0, 0, 100, 256);

  const smudgeRight = ctx.createRadialGradient(238, 128, 6, 238, 128, 56);
  smudgeRight.addColorStop(0, 'rgba(68, 70, 78, 0.16)');
  smudgeRight.addColorStop(1, 'rgba(68, 70, 78, 0)');
  ctx.fillStyle = smudgeRight;
  ctx.fillRect(160, 0, 96, 256);

  if (eraserId === 'half') {
    for (let p = 0; p < 14; p++) {
      const px = 22 + rand() * 212;
      const py = 24 + rand() * 208;
      ctx.fillStyle = 'rgba(42, 44, 52, 0.65)';
      ctx.beginPath();
      ctx.arc(px, py, 2.2 + rand() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeTexture(canvas, 4);
}

export function createEraserSleeveTexture(
  eraserId: EraserId,
  playerBadge?: { label: string; color: string }
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);

  if (eraserId === 'aing') {
    ctx.fillStyle = '#14171f';
    ctx.fillRect(0, 0, 512, 256);

    const blueGrad = ctx.createLinearGradient(0, 0, 512, 0);
    blueGrad.addColorStop(0, '#1d4ed8');
    blueGrad.addColorStop(0.5, '#2563eb');
    blueGrad.addColorStop(1, '#1e40af');
    ctx.fillStyle = blueGrad;
    ctx.fillRect(0, 0, 512, 46);
    ctx.fillRect(0, 210, 512, 46);

    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 46, 512, 5);
    ctx.fillRect(0, 205, 512, 5);

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(24, 66, 306, 124);

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 72px "Arial Black", "Malgun Gothic", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('AING', 34, 128);

    ctx.fillStyle = '#2563eb';
    ctx.fillRect(246, 78, 72, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px "Malgun Gothic", sans-serif';
    ctx.fillText('SOFT', 258, 93);

    ctx.fillStyle = '#334155';
    ctx.font = 'bold 18px "Malgun Gothic", sans-serif';
    ctx.fillText('부드럽게~', 238, 146);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 28px "Malgun Gothic", sans-serif';
    ctx.fillText('아잉', 356, 108);
    ctx.fillStyle = '#93c5fd';
    ctx.font = '17px "Malgun Gothic", sans-serif';
    ctx.fillText('BALANCED', 344, 146);
  } else if (eraserId === 'jumbo') {
    ctx.fillStyle = '#f5efe0';
    ctx.fillRect(0, 0, 512, 256);

    ctx.fillStyle = '#166534';
    ctx.fillRect(0, 0, 512, 58);
    ctx.fillRect(0, 206, 512, 50);

    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 58, 512, 12);

    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 82, 472, 112);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px "Malgun Gothic", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('특대형 미술·학습용 · HEAVY DUTY', 26, 30);

    ctx.fillStyle = '#14532d';
    ctx.font = '900 66px "Arial Black", "Malgun Gothic", sans-serif';
    ctx.fillText('JUMBO', 36, 138);

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.roundRect(354, 98, 116, 78, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 38px "Arial Black", sans-serif';
    ctx.fillText('4B', 384, 138);

    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 22px "Malgun Gothic", sans-serif';
    ctx.fillText('점보 탱커 지우개 ★ 잘 안 밀림', 95, 232);
  } else if (eraserId === 'half') {
    ctx.fillStyle = '#fffbeb';
    ctx.fillRect(0, 0, 512, 256);

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 0, 512, 74);
    ctx.fillStyle = '#fb7185';
    ctx.fillRect(0, 74, 512, 20);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 198, 512, 58);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 42px "Malgun Gothic", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('MINI JUMP!', 30, 38);

    ctx.fillStyle = '#1e293b';
    ctx.font = '900 54px "Malgun Gothic", sans-serif';
    ctx.fillText('반토막', 34, 148);

    ctx.fillStyle = '#e11d48';
    ctx.font = 'bold 28px "Malgun Gothic", sans-serif';
    ctx.fillText('초탄성 깡충!', 228, 148);

    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(492, 0);
    for (let y = 0; y <= 256; y += 22) {
      ctx.lineTo(486 + ((y / 22) % 2 === 0 ? 12 : -4), y);
    }
    ctx.lineTo(512, 256);
    ctx.lineTo(512, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(0, 0, 512, 256);

    const drawHazard = (y: number, h: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y, 512, h);
      ctx.clip();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, y, 512, h);
      ctx.fillStyle = '#18181b';
      for (let x = -40; x < 560; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 20, y);
        ctx.lineTo(x + 2, y + h);
        ctx.lineTo(x - 18, y + h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };
    drawHazard(0, 42);
    drawHazard(214, 42);

    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(0, 52);
    ctx.lineTo(512, 52);
    ctx.lineTo(486, 204);
    ctx.lineTo(0, 204);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(76, 62);
    ctx.lineTo(42, 134);
    ctx.lineTo(74, 134);
    ctx.lineTo(56, 194);
    ctx.lineTo(114, 114);
    ctx.lineTo(80, 114);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 58px "Malgun Gothic", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('불법 개조', 124, 114);

    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 26px "Malgun Gothic", sans-serif';
    ctx.fillText('⚡ 호치키스·샤프심 터보 ⚡', 126, 170);
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 508, 252);

  if (playerBadge) {
    ctx.save();
    ctx.fillStyle = playerBadge.color;
    ctx.beginPath();
    ctx.roundRect(398, 12, 102, 50, 12);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 26px "Malgun Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(playerBadge.label, 449, 38);
    ctx.restore();
  }

  return finalizeTexture(canvas, 4);
}

export function createRulerTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 192);

  const grad = ctx.createLinearGradient(0, 0, 0, 192);
  grad.addColorStop(0, '#f8e6b8');
  grad.addColorStop(0.5, '#f2d594');
  grad.addColorStop(1, '#e4be73');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 192);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillStyle = 'rgba(130, 88, 28, 0.25)';
  ctx.fillRect(0, 180, 1024, 12);

  const padX = 36;
  const usableW = 1024 - padX * 2;
  const mmTotal = 300;

  ctx.strokeStyle = '#292524';
  ctx.fillStyle = '#292524';
  ctx.font = 'bold 22px "Arial", sans-serif';
  ctx.textAlign = 'center';

  for (let mm = 0; mm <= mmTotal; mm++) {
    const x = padX + (mm / mmTotal) * usableW;
    const isCm = mm % 10 === 0;
    const isHalf = mm % 5 === 0 && !isCm;
    const tickH = isCm ? 56 : isHalf ? 38 : 22;
    ctx.lineWidth = isCm ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, tickH);
    ctx.stroke();

    if (isCm && (mm / 10) % 2 === 0) {
      ctx.fillText(String(mm / 10), x, 84);
    }
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(68, 52, 30, 0.65)';
  ctx.font = 'bold 26px "Malgun Gothic", sans-serif';
  ctx.fillText('추억문구 30cm 자', 48, 148);
  ctx.textAlign = 'right';
  ctx.font = 'bold 22px "Arial", sans-serif';
  ctx.fillText('METRIC · KOREA', 976, 148);

  return finalizeTexture(canvas, 4);
}

export function createSteelRulerTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(768, 160);
  const grad = ctx.createLinearGradient(0, 0, 768, 160);
  grad.addColorStop(0, '#e2e8f0');
  grad.addColorStop(0.35, '#cbd5e1');
  grad.addColorStop(0.65, '#f1f5f9');
  grad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 768, 160);

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  for (let y = 4; y < 160; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(768, y);
    ctx.stroke();
  }

  const padX = 34;
  const usableW = 660;
  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px "Arial", sans-serif';
  ctx.textAlign = 'center';

  for (let mm = 0; mm <= 150; mm++) {
    const x = padX + (mm / 150) * usableW;
    const isCm = mm % 10 === 0;
    const isHalf = mm % 5 === 0 && !isCm;
    const tickH = isCm ? 52 : isHalf ? 36 : 20;
    ctx.lineWidth = isCm ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, tickH);
    ctx.stroke();
    if (isCm) {
      ctx.fillText(String(mm / 10), x, 78);
    }
  }

  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(730, 80, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 24px "Malgun Gothic", sans-serif';
  ctx.fillText('STAINLESS 15cm 쇠자', 46, 130);

  return finalizeTexture(canvas, 4);
}

export function createYellowPencilTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 90, 512, 38);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 26px "Malgun Gothic", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ 추억문구  2B  연필 ★', 92, 54);
  return finalizeTexture(canvas, 4);
}

export function createGlueLabelTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#fef08a';
  ctx.fillRect(0, 0, 512, 46);
  ctx.fillRect(0, 210, 512, 46);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(24, 62, 464, 132);

  ctx.fillStyle = '#b91c1c';
  ctx.font = '900 72px "Malgun Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('딱 풀', 256, 114);

  ctx.fillStyle = '#1c1917';
  ctx.font = 'bold 22px "Malgun Gothic", sans-serif';
  ctx.fillText('강력한 고체풀 · 미술시간 필수!', 256, 170);

  return finalizeTexture(canvas, 4);
}

export function createMonaniBarrelTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 96, 512, 32);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 26px "Arial", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('monani  153  0.7mm', 110, 54);

  return finalizeTexture(canvas, 4);
}
