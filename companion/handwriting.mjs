// Fit a text strip to detected rows. Independent slopes at its top and
// bottom compensate for converging notebook lines, with an identity fallback.
const median = (a) =>
  a.length ? a.sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0;
export function notebook(boxes, width, height) {
  const h = median(boxes.map((b) => b.h)) || 1;
  const order = boxes
    .filter((b) => b.h >= h * 0.4 && b.h <= h * 2.7)
    .sort((a, b) => a.y - b.y);
  const blocks = [];
  for (const b of order) {
    if (!blocks.length || b.y - blocks.at(-1).at(-1).y > 4 * h) blocks.push([]);
    blocks.at(-1).push(b);
  }
  const region = blocks.sort((a, b) => b.length - a.length)[0] || [];
  if (region.length < 5)
    return { boxes, top: 0, bottom: height, first: 0, last: 0 };
  const top = Math.max(0, region[0].y - h * 1.5),
    bottom = Math.min(height, region.at(-1).y + h * 3);
  const lines = [];
  for (const a of region)
    for (const b of region) {
      const dx = b.x + b.w / 2 - (a.x + a.w / 2);
      if (dx < width * 0.24) continue;
      const dy = b.y + b.h / 2 - a.y - a.h / 2;
      if (Math.abs(dy) < h * 0.85 && Math.abs(dy / dx) < 0.13)
        lines.push({ y: (a.y + b.y) / 2, slope: dy / dx });
    }
  const middle = (top + bottom) / 2;
  const estimate = (upper) => {
    const subset = lines.filter((l) => l.y < middle === upper);
    return median((subset.length >= 3 ? subset : lines).map((l) => l.slope));
  };
  return {
    boxes: boxes.filter((b) => b.y + b.h > top && b.y < bottom),
    top,
    bottom,
    first: estimate(true),
    last: estimate(false),
  };
}
export function ink(p, w, h, topSlope, bottomSlope) {
  const out = new Uint8ClampedArray(p.length),
    stride = w * 4;
  for (let y = 0; y < h; y++) {
    const slope = topSlope + ((bottomSlope - topSlope) * y) / (h - 1);
    for (let x = 0; x < w; x++) {
      const j = 4 * (y * w + x),
        yy = Math.round(y + (x - w / 2) * slope),
        k = yy * stride + 4 * x;
      let value = 255;
      if (yy >= 0 && yy < h) {
        const r = p[k],
          g = p[k + 1],
          b = p[k + 2];
        let high = 0;
        for (let n = -12; n <= 12; n += 4)
          if (yy + n >= 0 && yy + n < h)
            high = Math.max(high, p[k + n * stride + 1]);
        // Faint grey grid and reverse-side writing have little contrast or blue chroma.
        const stroke = Math.max(
          (high - g - 34) * 3.9,
          (b - r - 12) * 6,
          (b - g - 18) * 5,
        );
        value = 255 - Math.min(255, Math.max(0, stroke));
      }
      out[j] = out[j + 1] = out[j + 2] = value;
      out[j + 3] = 255;
    }
  }
  return out;
}
// An x may precede or follow the number. Preserve decimal weights and pack labels.
const tail = /(?<![\d.,])(?:[x×]\s*)?([1-9]\d{0,2})\s*(?:[x×]|kpl)?\s*$/i;
const start = /^\s*([1-9]\d{0,2})\s*(?:[x×]|kpl\b)\s*(?=[a-zäöå])/i;
export function quantity(texts, neighbor) {
  const votes = new Map();
  for (const text of texts) {
    const t = text.replace(/\s+[lI]0[x×]$/i, " 10x");
    const m = t.match(tail) || t.match(start);
    if (m)
      votes.set(+m[1], (votes.get(+m[1]) || 0) + (/[×x]/i.test(m[0]) ? 2 : 1));
  }
  const n = neighbor?.match(
    /^\s*[x×]?\s*([1-9]\d{0,2})\s*(?:[x×]|kpl)?\s*$/i,
  )?.[1];
  if (n) votes.set(+n, (votes.get(+n) || 0) + 2);
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] || 1;
}
export const spellingKey = (text) =>
  text
    .toLocaleLowerCase("fi")
    .trim()
    .replace(start, "")
    .replace(tail, "")
    .trim();
