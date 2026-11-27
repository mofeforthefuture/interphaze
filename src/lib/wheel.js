// Wheel slices and canvas drawing. The pointer sits at 12 o'clock and slices
// are drawn clockwise starting there.
//
// Every win is the same mystery box (winners are told apart by claim code),
// so the wheel only needs a few short labels. `win: true` slices are where a
// win can land; the rest are where "Spin Again" lands. Keep it to 5 labels.
const RED = { bg: '#E63946', fg: '#ffffff' };
const GREEN = { bg: '#1F9D55', fg: '#ffffff' };
const AGAIN = { bg: '#1b1240', fg: '#FFD166' };

export const SLICES = [
  { label: 'MYSTERY BOX', win: true, colors: RED },
  { label: 'SPIN AGAIN', win: false, colors: AGAIN },
  { label: 'DEAR SANTA', win: true, colors: GREEN },
  { label: 'SPIN AGAIN', win: false, colors: AGAIN },
  { label: 'MYSTERY BOX', win: true, colors: RED },
  { label: 'SPIN AGAIN', win: false, colors: AGAIN },
  { label: 'DEAR SANTA', win: true, colors: GREEN },
  { label: 'SPIN AGAIN', win: false, colors: AGAIN },
  { label: 'MYSTERY BOX', win: true, colors: RED },
  { label: 'SPIN AGAIN', win: false, colors: AGAIN },
];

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

  // One font size for every slice: as big as fits the slice height, then
  // shrunk until the longest label fits between the hub and the rim.
  const maxW = r * 0.68;
  let fontSize = Math.max(10, Math.min(19, size * 0.046));
  ctx.font = `800 ${fontSize}px Outfit, system-ui, sans-serif`;
  const longest = Math.max(...segments.map((s) => ctx.measureText(s.label).width));
  if (longest > maxW) fontSize = Math.max(9, Math.floor(fontSize * (maxW / longest)));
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
    ctx.font = `800 ${fontSize}px Outfit, system-ui, sans-serif`;
    let text = s.label;
    while (ctx.measureText(text).width > maxW && text.length > 3) text = text.slice(0, -2) + '…';
    ctx.fillText(text, r - size * 0.035, 0);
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
