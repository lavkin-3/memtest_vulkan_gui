/**
 * Генератор реальной карты преломления (normal / displacement map) для SVG <feDisplacementMap>.
 * Использует точный SDF скруглённого прямоугольника и плавный профиль фаски (squircle),
 * чтобы края стекла оптически преломляли фон по закону Снеллиуса, а центр оставался чётким.
 */

const urlCache = new Map<string, { href: string; w: number; h: number }>();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Генерирует PNG data-URL карты смещения (R = dx, G = dy вокруг 128). */
export function getLensMap(width: number, height: number, radius: number, bevel: number): { href: string; w: number; h: number } {
  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(width, height, 1));
  const w = Math.max(16, Math.round(width * scale));
  const h = Math.max(16, Math.round(height * scale));
  const r = Math.min(radius * scale, Math.min(w, h) * 0.5);
  const b = clamp(bevel * scale, 4, Math.min(w, h) * 0.45);

  const key = `${w}x${h}r${Math.round(r)}b${Math.round(b)}`;
  const cached = urlCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { href: "", w, h };

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const hw = w * 0.5;
  const hh = h * 0.5;
  const bx = Math.max(0, hw - r);
  const by = Math.max(0, hh - r);

  for (let y = 0; y < h; y++) {
    const py = y + 0.5 - hh;
    const ay = Math.abs(py);
    const qy = ay - by;
    const sy = py < 0 ? -1 : 1;

    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hw;
      const ax = Math.abs(px);
      const qx = ax - bx;
      const sx = px < 0 ? -1 : 1;

      const idx = (y * w + x) * 4;

      // SDF к скруглённому прямоугольнику
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const outLen = Math.hypot(ox, oy);
      const dist = outLen + Math.min(Math.max(qx, qy), 0) - r; // < 0 внутри

      if (dist >= 0 || -dist >= b) {
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
        continue;
      }

      // Наружная нормаль градиента SDF
      let nx = 0;
      let ny = 0;
      if (outLen > 1e-4) {
        nx = (ox / outLen) * sx;
        ny = (oy / outLen) * sy;
      } else if (qx > qy) {
        nx = sx;
      } else {
        ny = sy;
      }

      // Нормализованная глубина от кромки внутрь фаски (0 = край, 1 = плоский центр)
      const t = clamp(-dist / b, 0, 1);
      // Профиль выпуклой линзы (сильное преломление у края, плавно в 0 к центру)
      const u = 1 - t;
      const lens = Math.pow(Math.sin(u * Math.PI * 0.5), 2.1);

      // Знак `-n` загибает фоновые линии внутрь, создавая честный эффект толстой линзы
      const dx = -nx * lens;
      const dy = -ny * lens;

      data[idx] = clamp(Math.round(128 + dx * 127), 0, 255);
      data[idx + 1] = clamp(Math.round(128 + dy * 127), 0, 255);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const res = { href: canvas.toDataURL("image/png"), w, h };

  // Ограничиваем кэш, чтобы не расти бесконечно при ресайзе окна
  if (urlCache.size > 64) {
    const oldest = urlCache.keys().next().value;
    if (oldest) urlCache.delete(oldest);
  }
  urlCache.set(key, res);
  return res;
}
