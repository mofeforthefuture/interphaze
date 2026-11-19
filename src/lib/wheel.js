// Wheel slices and canvas drawing. The pointer sits at 12 o'clock and slices
// are drawn clockwise starting there.
const PALETTE = [
  { bg: '#FF4D6D', fg: '#ffffff' },
  { bg: '#FFB703', fg: '#2b1600' },
  { bg: '#06D6A0', fg: '#00281d' },
  { bg: '#3A86FF', fg: '#ffffff' },
  { bg: '#8338EC', fg: '#ffffff' },
  { bg: '#FB5607', fg: '#ffffff' },
  { bg: '#00B4D8', fg: '#00222a' },
];
const AGAIN = { bg: '#1b1240', fg: '#FFD166' };
const GONE = { bg: '#4a4560', fg: '#a7a2bd' };
export const SPIN_AGAIN_SLICES = 5;

// Every gift gets a slice, with "Spin Again" slices spread evenly between them.
// The order depends only on the gift list, never on stock, so a wheel that
// redraws after someone wins keeps every slice in the same place.
export function buildSegments(gifts) {
  const segs = [];
  const step = Math.max(1, Math.floor(gifts.length / SPIN_AGAIN_SLICES));
  let againLeft = SPIN_AGAIN_SLICES;
  let colour = 0;
  const again = () => ({ type: 'again', label: 'SPIN AGAIN', available: true, colors: AGAIN });
  gifts.forEach((g, i) => {
    const available = g.quantity - g.given > 0;
    segs.push({ type: 'gift', id: g.id, label: g.name, available,
      colors: available ? PALETTE[colour++ % PALETTE.length] : GONE });
    if (againLeft > 0 && (i + 1) % step === 0) { segs.push(again()); againLeft--; }
  });
  while (againLeft-- > 0) segs.push(again());
  return segs;
}

export function drawWheel(canvas, segments) {
  const n = segments.length;
  if (!canvas || !n) return;
  const size = canvas.clientWidth || 360;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const c = size / 2;
  const r = c - size * 0.045;
  const a = (Math.PI * 2) / n;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(c, c);

  // Gold rim
  ctx.beginPath();
  ctx.arc(0, 0, c - 1, 0, Math.PI * 2);
  const rim = ctx.createLinearGradient(-c, -c, c, c);
  rim.addColorStop(0, '#FFE08A');
  rim.addColorStop(0.5, '#E0A100');
  rim.addColorStop(1, '#FFE08A');
  ctx.fillStyle = rim;
  ctx.fill();

  const fontSize = Math.max(9, Math.min(15, size * 0.033));
  segments.forEach((s, i) => {
    const start = -Math.PI / 2 + i * a;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, start, start + a);
    ctx.closePath();
    ctx.fillStyle = s.colors.bg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.save();
    ctx.rotate(start + a / 2);
    ctx.fillStyle = s.colors.fg;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `${s.type === 'again' ? 800 : 700} ${fontSize}px Outfit, system-ui, sans-serif`;
    let text = s.label;
    while (ctx.measureText(text).width > r * 0.66 && text.length > 3) text = text.slice(0, -2) + '…';
    ctx.fillText(text, r - size * 0.03, 0);
    if (!s.available) {
      const w = ctx.measureText(text).width;
      ctx.fillRect(r - size * 0.03 - w, -0.5, w, 1.5);
    }
    ctx.restore();
  });

  // Rim lights
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(t) * (c - size * 0.022), Math.sin(t) * (c - size * 0.022), size * 0.008, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? '#fff7d6' : '#ffffff';
    ctx.fill();
  }
  ctx.restore();
}

// Degrees to add to `current` so slice `index` stops under the pointer.
export function rotationFor(index, count, current, turns) {
  const slice = 360 / count;
  const centre = (index + 0.5 + (Math.random() - 0.5) * 0.7) * slice;
  const now = ((current % 360) + 360) % 360;
  const delta = (((360 - centre - now) % 360) + 360) % 360;
  return current + turns * 360 + delta;
}
