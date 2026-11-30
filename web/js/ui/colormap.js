/** Air-speed colour scale shared by particles, heatmaps and legends (0 .. 0.8+ m/s). */
const STOPS = [
  [0.0, [30, 58, 138]],
  [0.1, [14, 165, 233]],
  [0.2, [34, 197, 94]],
  [0.5, [250, 204, 21]],
  [0.8, [239, 68, 68]],
];

export function speedRGB(v) {
  if (!Number.isFinite(v) || v <= 0) return STOPS[0][1];
  for (let i = 0; i < STOPS.length - 1; i++) {
    const [a, ca] = STOPS[i], [b, cb] = STOPS[i + 1];
    if (v <= b) {
      const t = (v - a) / (b - a);
      return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t];
    }
  }
  return STOPS[STOPS.length - 1][1];
}

/** Writes into a THREE.Color-like object with r,g,b in 0..1. */
export function speedColor(v, out) {
  const [r, g, b] = speedRGB(v);
  out.r = r / 255; out.g = g / 255; out.b = b / 255;
  return out;
}

export const speedCss = (v) => { const [r, g, b] = speedRGB(v); return `rgb(${r | 0},${g | 0},${b | 0})`; };

/** Draw an n*n speed field onto a 2D canvas (top view, +x right, +y down). */
export function drawHeatmap(canvas, values, n, { grid = null, labels = true, people = [], zones = null } = {}) {
  const g = canvas.getContext('2d');
  const W = canvas.width, Hh = canvas.height;
  const img = g.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const [r, gg, b] = speedRGB(values[j * n + i]);
    const k = (j * n + i) * 4;
    img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 255;
  }
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = n;
  tmp.getContext('2d').putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(tmp, 0, 0, W, Hh);
  // zone sector lines
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.setLineDash([4, 4]);
  if (zones) for (let i = 0; i < 6; i++) {
    const a = (i * 60 + 30) * Math.PI / 180;
    g.beginPath(); g.moveTo(W / 2, Hh / 2); g.lineTo(W / 2 + Math.cos(a) * W, Hh / 2 + Math.sin(a) * Hh); g.stroke();
  }
  g.setLineDash([]);
  // unit outline
  g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2;
  g.beginPath(); g.arc(W / 2, Hh / 2, W * (0.38 / 3), 0, Math.PI * 2); g.stroke();
  // grid values
  if (grid) {
    const m = Math.sqrt(grid.length);
    g.font = `600 ${Math.round(W / 30)}px Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const x = (i + 0.5) * W / m, y = (j + 0.5) * Hh / m;
      const v = grid[j * m + i];
      g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(x, y, W / 22, 0, Math.PI * 2); g.fill();
      g.fillStyle = v >= 0.2 ? '#fff' : '#fca5a5';
      if (labels) g.fillText(v.toFixed(2), x, y);
    }
  }
  for (const p of people) {
    const x = (p.x / 3 + 0.5) * W, y = (p.y / 3 + 0.5) * Hh;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, W / 40, 0, Math.PI * 2); g.fill();
  }
}
