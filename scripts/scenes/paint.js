// Paints each adventure region as separate depth layers. scripts/scenes/render.mjs saves them as WebP,
// and src/scenery.ts stacks them. Coordinates are those of a 941 x 1672 portrait picture.
const W = 941, H = 1672, TAU = Math.PI * 2;
/** Plates reach this far past both sides of the portrait picture, so wide screens never need to zoom in. */
const SPREAD = 1030;
let ctx, rand, layers;
/** Left and right edge of the layer being painted. */
let L = 0, R = W;

/**
 * Starts a new layer. Plates are wide and centred; the others are split in half and pinned to the screen's edges.
 * Distance shows as blur, as a tint of the air in between and as light from `sun`, a point in the picture.
 */
function layer(name, { plate = false, scale = 0.9, blur = 0, tint = "#fff", air = 0, sun, shade = "70,24,70" } = {}) {
  L = plate ? -SPREAD : 0; R = plate ? W + SPREAD : W;
  const canvas = document.createElement("canvas"); canvas.width = R - L; canvas.height = H;
  ctx = canvas.getContext("2d"); ctx.translate(-L, 0);
  layers.push({ name, canvas, plate, scale, blur, tint, air, sun, shade, left: L });
}
function finish({ canvas, scale, blur, tint, air, sun, shade, left }) {
  const out = document.createElement("canvas"); out.width = Math.round(canvas.width * scale); out.height = Math.round(H * scale);
  const to = out.getContext("2d"); to.imageSmoothingQuality = "high"; to.scale(scale, scale);
  if (blur) to.filter = `blur(${blur * scale}px)`;
  to.drawImage(canvas, 0, 0); to.filter = "none"; to.globalCompositeOperation = "source-atop";
  if (air) { to.fillStyle = css(hex(tint), air); to.fillRect(0, 0, canvas.width, H); }
  if (sun) {
    const g = to.createRadialGradient(sun[0] - left, sun[1], 60, sun[0] - left, sun[1], 1000);
    g.addColorStop(0, css(hex(sun[2]), 0.42)); g.addColorStop(0.5, css(hex(sun[2]), 0.06)); g.addColorStop(1, `rgba(${shade},.3)`);
    to.fillStyle = g; to.fillRect(0, 0, canvas.width, H);
  }
  return out;
}

const seeded = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + (b - a) * rand();
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c, a = 1) => `rgba(${c.map(Math.round).join()},${a})`;
/** A colour from a list of stops, t from 0 (dark) to 1 (light). */
const ramp = (stops, t) => { const x = Math.min(0.9999, Math.max(0, t)) * (stops.length - 1), i = Math.floor(x); return mix(hex(stops[i]), hex(stops[i + 1]), x - i); };

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (hash(i, j) * (1 - s) + hash(i + 1, j) * s) * (1 - t) + (hash(i, j + 1) * (1 - s) + hash(i + 1, j + 1) * s) * t; };
const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.29 + noise(x * 4.3, y * 4.3) * 0.16;

function sky(stops, from = 0, to = H) {
  const g = ctx.createLinearGradient(0, from, 0, to);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  ctx.fillStyle = g; ctx.fillRect(L, 0, R - L, H);
}
function glow(x, y, r, color, alpha = 1, mode = "screen", squash = 1) {
  ctx.save(); ctx.globalCompositeOperation = mode; ctx.translate(x, y); ctx.scale(1, squash);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r), c = hex(color);
  [[0, 1], [0.25, 0.62], [0.55, 0.22], [1, 0]].forEach(([at, a]) => g.addColorStop(at, css(c, a * alpha)));
  ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore();
}
const poly = (points) => { const p = new Path2D(); points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };
const smooth = (points, close = true) => { const p = new Path2D(); p.moveTo(...points[0]); for (let i = 1; i < points.length - 1; i++) { const [x, y] = points[i], [a, b] = points[i + 1]; p.quadraticCurveTo(x, y, (x + a) / 2, (y + b) / 2); } p.lineTo(...points.at(-1)); if (close) p.closePath(); return p; };

/** The same, but with no start or end corner. */
const blob = (points) => { const p = new Path2D(), mid = (i) => { const [x, y] = points[i % points.length], [a, b] = points[(i + 1) % points.length]; return [(x + a) / 2, (y + b) / 2]; }; p.moveTo(...mid(0)); points.forEach((_, i) => p.quadraticCurveTo(...points[(i + 1) % points.length], ...mid(i + 1))); p.closePath(); return p; };

/** Fills a shape with lit facets, like chipped stone. */
function rock(path, stops, { cell = 30, light = 0.5, rough = 3.2, box = [L, 0, R - L, H], fade, rule = "nonzero", grain = 0.05 } = {}) {
  ctx.save(); ctx.clip(path, rule);
  const [bx, by, bw, bh] = box, cols = Math.ceil(bw / cell) + 2, rows = Math.ceil(bh / cell) + 2;
  const at = (c, r) => { const x = bx + (c - 0.5 + (hash(c + bx, r * 3.1) - 0.5) * 0.85) * cell, y = by + (r - 0.5 + (hash(c * 2.7, r + by) - 0.5) * 0.85) * cell; return [x, y, fbm(x / (cell * 3.4), y / (cell * 4.6)) * rough * cell]; };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = at(c, r), b = at(c + 1, r), d = at(c, r + 1), e = at(c + 1, r + 1);
    ((c + r) % 2 ? [[a, b, d], [b, e, d]] : [[a, b, e], [a, e, d]]).forEach((t) => {
      const [p, q, s] = t, ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = s[0] - p[0], vy = s[1] - p[1], vz = s[2] - p[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz) || 1;
      let shade = light + (nx * -0.42 + ny * -0.62) / len * Math.sign(nz || 1) * 0.55 + (rand() - 0.5) * grain * 2;
      const x = (p[0] + q[0] + s[0]) / 3, y = (p[1] + q[1] + s[1]) / 3; if (fade) shade += fade(x, y);
      ctx.fillStyle = ctx.strokeStyle = css(ramp(stops, shade)); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.lineTo(s[0], s[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
    });
  }
  ctx.restore();
}
/** Short curved strokes that take the hard edges off a painted area. */
function brush(path, stops, count, [x, y, w, h], { size = 26, alpha = 0.16, tilt = 0.3, rule = "nonzero" } = {}) {
  ctx.save(); ctx.clip(path, rule); ctx.lineCap = "round";
  for (let i = 0; i < count; i++) {
    const px = between(x, x + w), py = between(y, y + h), a = tilt + between(-0.5, 0.5), l = between(0.4, 1) * size;
    ctx.strokeStyle = css(ramp(stops, fbm(px / 60, py / 60) + between(-0.18, 0.18)), alpha); ctx.lineWidth = between(1.5, 6);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + Math.cos(a) * l * 0.5, py + Math.sin(a) * l * 0.5 - 3, px + Math.cos(a) * l, py + Math.sin(a) * l); ctx.stroke();
  }
  ctx.restore();
}
function leaf(x, y, size, angle, color, width = 0.42) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(size * 0.5, -size * width, size, 0); ctx.quadraticCurveTo(size * 0.5, size * width, 0, 0); ctx.fill(); ctx.restore();
}
/** A rounded clump of leaves, lit from the upper left. */
function bush(cx, cy, rx, ry, stops, { leafSize = 15, density = 1, lift = 0 } = {}) {
  const lobes = Array.from({ length: 7 }, () => { const a = between(0, TAU), d = Math.sqrt(rand()) * 0.62; return [cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, between(0.36, 0.56)]; }).sort((a, b) => a[1] - b[1]);
  [[cx, cy, 0.8], ...lobes].forEach(([x, y, k], n) => {
    const w = rx * k, h = ry * k, count = Math.round(w * h / (leafSize * leafSize) * 6.4 * density);
    ctx.fillStyle = css(ramp(stops, 0.1 + lift)); ctx.beginPath(); ctx.ellipse(x, y, w * 0.94, h * 0.94, 0, 0, TAU); ctx.fill();
    Array.from({ length: count }, () => { const a = between(0, TAU), d = Math.sqrt(rand()); return [Math.cos(a) * d, Math.sin(a) * d]; }).sort((a, b) => (b[0] * 0.5 + b[1]) - (a[0] * 0.5 + a[1])).forEach(([u, v]) => {
      const shade = 0.5 - v * 0.42 - u * 0.2 + between(-0.12, 0.12) + lift - (n ? 0 : 0.18);
      leaf(x + u * w, y + v * h, leafSize * between(0.65, 1.2), Math.atan2(v, u) + between(-0.9, 0.9), css(ramp(stops, shade)));
    });
  });
}
function crystal(x, y, w, h, angle, [dark, base, lit], halo = 0.45) {
  if (halo) glow(x + Math.sin(angle) * h * 0.5, y - Math.cos(angle) * h * 0.5, h * 0.95, base, halo);
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  const l = -w / 2, r = w / 2, m = -w * 0.1, s = -h * 0.8, face = (points, from, to) => { const g = ctx.createLinearGradient(0, -h, 0, 0); g.addColorStop(0, from); g.addColorStop(1, to); ctx.fillStyle = g; ctx.fill(poly(points)); };
  face([[l, 0], [l, s], [m, -h], [m, 0]], lit, base); face([[m, 0], [m, -h], [r, s * 0.96], [r, 0]], base, dark); face([[m, -h], [m + w * 0.2, s * 0.93], [m, 0], [m - w * 0.12, s * 0.9]], "rgba(255,255,255,.7)", "rgba(255,255,255,0)");
  ctx.strokeStyle = "rgba(255,255,255,.62)"; ctx.lineWidth = Math.max(1, w * 0.045); ctx.beginPath(); ctx.moveTo(l, 0); ctx.lineTo(l, s); ctx.lineTo(m, -h); ctx.lineTo(r, s * 0.96); ctx.stroke(); ctx.restore();
}
function cluster(x, y, size, colors, count = 5) {
  Array.from({ length: count }, (_, i) => { const t = count === 1 ? 0 : i / (count - 1) * 2 - 1; return [t, 1 - Math.abs(t) * 0.52 + between(-0.12, 0.08)]; }).sort((a, b) => a[1] - b[1]).reverse().forEach(([t, k], i) =>
    crystal(x + t * size * 0.42, y + Math.abs(t) * size * 0.07, size * 0.27 * between(0.8, 1.1), size * k, t * 0.52, colors[i % colors.length], i ? 0.12 : 0.5));
}
function lantern(x, y, s, color = "#ffb347") {
  glow(x, y, s * 5.2, color, 0.75);
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = "#2a1c33"; ctx.fill(poly([[-s * 0.62, -s * 0.7], [0, -s * 1.25], [s * 0.62, -s * 0.7]])); ctx.fillRect(-s * 0.6, s * 0.72, s * 1.2, s * 0.24);
  const g = ctx.createRadialGradient(0, 0.1 * s, 0, 0, 0, s * 0.9); g.addColorStop(0, "#fffbe0"); g.addColorStop(0.5, "#ffe08a"); g.addColorStop(1, color); ctx.fillStyle = g; ctx.fillRect(-s * 0.48, -s * 0.7, s * 0.96, s * 1.42);
  ctx.strokeStyle = "#2a1c33"; ctx.lineWidth = s * 0.13; ctx.strokeRect(-s * 0.48, -s * 0.7, s * 0.96, s * 1.42); ctx.beginPath(); ctx.moveTo(0, -s * 0.7); ctx.lineTo(0, s * 0.72); ctx.stroke(); ctx.restore();
}
/** Iron links along a sagging line, seen alternately from the front and the side. */
function chain(x1, y1, x2, y2, sag, size, tone = 1) {
  const point = (t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + Math.sin(Math.PI * t) * sag];
  let length = 0; for (let i = 0; i < 60; i++) { const a = point(i / 60), b = point((i + 1) / 60); length += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const links = Math.round(length / (size * 1.25)), dark = mix([24, 18, 52], [18, 12, 40], tone), body = mix([88, 82, 138], [116, 112, 168], tone), shine = mix([140, 138, 192], [216, 214, 246], tone);
  for (let i = 0; i <= links; i++) {
    const t = i / links, [x, y] = point(t), [a, b] = point(Math.min(1, t + 0.01)), [c, d] = point(Math.max(0, t - 0.01));
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(b - d, a - c));
    const wide = i % 2 ? 0.13 : 0.46;
    [[0.42, dark], [0.25, body]].forEach(([w, color]) => { ctx.strokeStyle = css(color); ctx.lineWidth = size * w; ctx.beginPath(); ctx.ellipse(0, 0, size * 0.82, size * wide, 0, 0, TAU); ctx.stroke(); });
    ctx.strokeStyle = css(shine, 0.9); ctx.lineWidth = size * 0.08; ctx.beginPath(); ctx.ellipse(0, -size * 0.05, size * 0.82, size * wide, 0, Math.PI * 1.1, Math.PI * 1.75); ctx.stroke(); ctx.restore();
  }
}
/** Rounded paving stones that shrink toward the horizon. */
function paving(cx, top, bottom, widthTop, widthBottom, stops, alpha = 1) {
  let y = top, row = 0;
  while (y < bottom) {
    const t = (y - top) / (bottom - top), h = 9 + t * 54, w = widthTop + (widthBottom - widthTop) * Math.pow(t, 1.1), n = 3 + (row % 2);
    for (let i = 0; i < n; i++) {
      if (hash(row, i) < 0.12) continue;
      const sw = w / n, x = cx - w / 2 + sw * (i + 0.5) + between(-0.08, 0.08) * sw, rx = sw * between(0.4, 0.47), ry = h * between(0.38, 0.45);
      const pts = Array.from({ length: 10 }, (_, k) => { const a = k / 10 * TAU, d = between(0.94, 1.12); return [x + Math.cos(a) * rx * d, y + h / 2 + Math.sin(a) * ry * d]; });
      const shape = blob(pts), tone = between(0.4, 0.72);
      ctx.save(); ctx.globalAlpha = alpha; ctx.translate(0, h * 0.1); ctx.fillStyle = css(ramp(stops, 0.02)); ctx.fill(shape); ctx.translate(0, -h * 0.1);
      const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, css(ramp(stops, tone + 0.24))); g.addColorStop(1, css(ramp(stops, tone - 0.16))); ctx.fillStyle = g; ctx.fill(shape); ctx.restore();
      brush(shape, stops, 14, [x - rx, y, rx * 2, h], { size: rx, alpha: 0.2, tilt: 0 });
    }
    y += h; row++;
  }
}
function boulder(x, y, w, h, stops, light = 0.5) {
  const pts = Array.from({ length: 11 }, (_, i) => { const a = Math.PI + (i / 10) * Math.PI, d = between(0.84, 1.08); return [x + Math.cos(a) * w / 2 * d, y + Math.sin(a) * h * d]; });
  const shape = poly([...pts, [x + w * 0.46, y + h * 0.1], [x - w * 0.46, y + h * 0.1]]);
  rock(shape, stops, { cell: Math.max(9, w / 5), light, rough: 3.6, box: [x - w * 0.6, y - h * 1.15, w * 1.2, h * 1.4], fade: (_, py) => (y - h * 0.5 - py) / h * 0.34 });
  ctx.strokeStyle = css(ramp(stops, 0), 0.6); ctx.lineWidth = 2; ctx.stroke(shape);
}
/** Soft beams that fan out from a light. */
function rays(x, y, color, count = 11, reach = 1500) {
  const c = hex(color), g = ctx.createRadialGradient(x, y, 40, x, y, reach);
  g.addColorStop(0, css(c, 0.5)); g.addColorStop(0.35, css(c, 0.26)); g.addColorStop(1, css(c, 0)); ctx.fillStyle = g;
  for (let i = 0; i < count; i++) { const a = (i + between(-0.25, 0.25)) / count * TAU, w = between(0.05, 0.13); ctx.fill(poly([[x, y], [x + Math.cos(a - w) * reach, y + Math.sin(a - w) * reach], [x + Math.cos(a + w) * reach, y + Math.sin(a + w) * reach]])); }
}
/** Long soft banks of cloud or mist. */
function wisps(count, [top, bottom], [r, g, b], alpha, size = 1) {
  for (let i = 0; i < count; i++) { const x = between(L, R), y = between(top, bottom), w = between(140, 360) * size; for (let k = 0; k < 16; k++) { ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`; ctx.beginPath(); ctx.ellipse(x + between(-0.5, 0.5) * w, y + between(-9, 9) * size, w * between(0.14, 0.4), between(4, 13) * size, 0, 0, TAU); ctx.fill(); } }
}
/** Rolling ground from edge to edge: the middle is given, the rest continues it. */
const spread = (points) => { const [a, b] = [points[0][1], points.at(-1)[1]]; return [[L - 30, a + 26], [L + 330, a - 34], [L + 700, a + 22], ...points, [R - 700, b + 24], [R - 330, b - 30], [R + 30, b + 26]]; };

const AMETHYST = ["#4b16a3", "#a04bff", "#ecc9ff"], AQUA = ["#0b5fa8", "#2fd3f2", "#d3fbff"], ROSE = ["#9c1562", "#ff4fa3", "#ffd2ea"], TOPAZ = ["#b05a00", "#ffb52e", "#fff0b0"], LEAFY = ["#0a7a4c", "#35e08e", "#d2ffe5"];

/** 鐵鎖洞穴: an amethyst cavern hung with iron chains and lanterns, opening onto a glowing lake. */
function cave() {
  const sun = [W / 2, 800, "#9fe6ff"];
  /** Two side halls, which only wide screens show. */
  const HALLS = [-290, 1231];
  layer("sky", { plate: true, scale: 0.4, blur: 3 });
  sky([[0, "#1a1050"], [0.3, "#3a2791"], [0.5, "#3f7fd0"], [0.62, "#2b5bb0"], [1, "#150d3e"]]);
  glow(W / 2, 800, 620, "#59d8ff", 0.95); glow(W / 2, 780, 260, "#eaffff", 0.9); HALLS.forEach((x) => { glow(x, 800, 520, "#59d8ff", 0.9); glow(x, 780, 210, "#eaffff", 0.8); });
  const STONE = ["#120a35", "#241657", "#3c2a85", "#5d49b3", "#8b78dc", "#c3b8ff"];
  /** Everything outside a rounded opening: the ceiling, the walls and the floor. */
  const wall = (left, right, top, floor, seed) => {
    rand = seeded(seed); const cy = (top + floor) / 2, rx = (right - left) / 2, ry = (floor - top) / 2;
    const opening = (cx) => blob(Array.from({ length: 34 }, (_, i) => { const a = i / 34 * TAU, c = Math.cos(a), s = Math.sin(a), k = between(0.93, 1.09); return [cx + Math.sign(c) * Math.pow(Math.abs(c), 0.62) * rx * k, cy + Math.sign(s) * Math.pow(Math.abs(s), 0.72) * ry * (s > 0 ? 1 : k)]; }));
    const path = opening((left + right) / 2); HALLS.forEach((x) => path.addPath(opening(x)));
    path.rect(L - 20, -20, R - L + 40, H + 40); return path;
  };
  const stalactite = (x, y, w, h, light, haze, amount, up = 1) => {
    const main = ctx, layerCanvas = document.createElement("canvas"); layerCanvas.width = R - L; layerCanvas.height = H; ctx = layerCanvas.getContext("2d"); ctx.translate(-L, 0);
    const lean = between(-0.12, 0.12) * w, p = new Path2D(); p.moveTo(x - w / 2, y - 26 * up); p.bezierCurveTo(x - w * 0.36, y + h * 0.2 * up, x - w * 0.1 + lean, y + h * 0.5 * up, x + lean, y + h * up); p.bezierCurveTo(x + w * 0.12 + lean, y + h * 0.5 * up, x + w * 0.38, y + h * 0.2 * up, x + w / 2, y - 26 * up); p.closePath();
    const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0); [[0, 0.02], [0.3, 0.3], [0.46, 0.12], [1, -0.26]].forEach(([at, d]) => g.addColorStop(at, css(mix(ramp(STONE, light + d), hex(haze), amount)))); ctx.fillStyle = g; ctx.fill(p);
    ctx.save(); ctx.clip(p); for (let i = 0; i < h / 13; i++) { const v = y + i * 13 * up; ctx.strokeStyle = css(ramp(STONE, light + (i % 2 ? 0.24 : -0.24)), 0.24); ctx.lineWidth = between(2, 5); ctx.beginPath(); ctx.moveTo(x - w / 2, v); ctx.quadraticCurveTo(x, v + between(4, 12), x + w / 2, v - 2); ctx.stroke(); } ctx.restore();
    // The root melts into the ceiling.
    ctx.globalCompositeOperation = "destination-out"; const m = ctx.createLinearGradient(0, y - 26, 0, y + h * 0.16); m.addColorStop(0, "#000"); m.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = m; ctx.fillRect(L, y - 30, R - L, h * 0.5 + 40);
    ctx = main; ctx.drawImage(layerCanvas, L, 0);
  };
  const shell = ([left, right, top, floor, seed], { cell, light, haze, amount, teeth, length }) => {
    const path = wall(left, right, top, floor, seed);
    rock(path, STONE, { cell, light, rule: "evenodd", rough: 2.3, grain: 0.03, fade: (x, y) => -Math.min(0.3, Math.abs(x - W / 2) / W * 0.42) + 0.2 * Math.max(0, 1 - Math.abs(y - 800) / 520) });
    brush(path, STONE, 3600, [L, 0, R - L, H], { rule: "evenodd", alpha: 0.17, tilt: 1.25, size: 44 });
    ctx.save(); ctx.clip(path, "evenodd"); ctx.fillStyle = css(hex(haze), amount); ctx.fillRect(L, 0, R - L, H);
    // Light from the opening wraps around its edge.
    [[70, 0.07], [38, 0.1], [16, 0.16], [5, 0.3]].forEach(([w, a]) => { ctx.strokeStyle = `rgba(140,225,255,${a})`; ctx.lineWidth = w; ctx.stroke(path); }); ctx.restore();
    const rx = (right - left) / 2, ry = (floor - top) / 2, edge = (t) => (top + floor) / 2 - ry * Math.pow(1 - Math.pow(Math.abs(t), 3.2), 0.36);
    [(left + right) / 2, ...HALLS].forEach((cx) => Array.from({ length: teeth }, (_, i) => -0.86 + 1.72 * (i + 0.5) / teeth + between(-0.05, 0.05)).sort((a, b) => Math.abs(b) - Math.abs(a)).forEach((t) => { const w = rx * 2 / teeth * between(0.8, 1.35); stalactite(cx + t * rx, edge(t), w, length * between(0.45, 1.1) * (0.7 + Math.abs(t) * 0.5), light, haze, amount); }));
  };
  shell([322, 622, 560, 1010, 11], { cell: 24, light: 0.7, haze: "#5fb4f0", amount: 0.5, teeth: 9, length: 90 });
  // The lake catches the light from the opening.
  ctx.save(); const lake = ctx.createLinearGradient(0, 930, 0, 1210); lake.addColorStop(0, "#bff6ff"); lake.addColorStop(0.35, "#3cb6ea"); lake.addColorStop(1, "#2a3fa0"); ctx.fillStyle = lake; ctx.beginPath(); [W / 2, ...HALLS].forEach((x) => { ctx.moveTo(x + 420, 1090); ctx.ellipse(x, 1090, 420, 160, 0, 0, TAU); }); ctx.fill();
  rand = seeded(5); for (let i = 0; i < 270; i++) { const y = between(950, 1230), x = [W / 2, ...HALLS][i % 3], w = between(20, 130) * (1 - (y - 950) / 500); ctx.fillStyle = `rgba(235,255,255,${between(0.1, 0.5)})`; ctx.fillRect(x + between(-1, 1) * (70 + (y - 950) * 0.8) - w / 2, y, w, between(1.5, 4)); } ctx.restore();
  layer("far", { plate: true, scale: 0.5, blur: 2, tint: "#4d7be0", air: 0.16, sun, shade: "14,6,60" });
  shell([212, 730, 440, 1190, 23], { cell: 34, light: 0.58, haze: "#4468d8", amount: 0.3, teeth: 9, length: 150 });
  rand = seeded(8); [[205, 1010, 90, AQUA], [742, 960, 100, AMETHYST], [258, 1150, 74, ROSE], [700, 1150, 80, AQUA]].forEach(([x, y, s, c]) => cluster(x, y, s, [c], 5));
  layer("ground", { plate: true, scale: 0.7, sun, shade: "10,4,46" });
  shell([96, 846, 286, 1420, 37], { cell: 46, light: 0.42, haze: "#1c1160", amount: 0.12, teeth: 9, length: 180 });
  // Floor, with a path of slabs.
  const ground = smooth([...spread([[-20, 1340], [140, 1300], [330, 1322], [470, 1314], [640, 1322], [820, 1298], [W + 20, 1345]]), [R + 30, H + 20], [L - 30, H + 20]]);
  rock(ground, STONE, { cell: 34, light: 0.56, box: [L, 1240, R - L, 460], fade: (x, y) => 0.18 - Math.min(0.5, Math.abs(x - W / 2) / W * 0.5) - (y - 1300) / 1600 }); brush(ground, STONE, 1500, [L, 1290, R - L, 390], { alpha: 0.2, tilt: 0, size: 46 });
  glow(W / 2, 1330, 460, "#59d8ff", 0.42, "screen", 0.36); rand = seeded(77); paving(W / 2, 1325, 1680, 300, 720, ["#1c1147", "#3f2f86", "#6a57bd", "#9a89e6", "#d8d0ff"]);
  rand = seeded(97); [[-560, 1330, 170, [AQUA, AMETHYST]], [-60, 1345, 130, [ROSE, AMETHYST]], [1010, 1345, 140, [AMETHYST, AQUA]], [1490, 1335, 180, [AQUA, ROSE]]].forEach(([x, y, s, c]) => cluster(x, y, s, c, 6));
  // Chains and lanterns hang from the top edge and swing there.
  layer("chains", { sun, shade: "10,4,46" });
  chain(-20, 90, 318, -20, 120, 17, 0.4); chain(W + 20, 90, 620, -20, 120, 17, 0.4);
  chain(150, -20, 150, 318, 0, 19); lantern(150, 366, 30); chain(792, -20, 792, 296, 0, 19); lantern(792, 344, 30);
  chain(318, -20, 318, 226, 0, 13, 0.6); lantern(318, 262, 21); chain(620, -20, 620, 250, 0, 13, 0.6); lantern(620, 286, 21);
  layer("crystals", { sun, shade: "10,4,46" });
  rand = seeded(91); [[52, 860, 170, [AMETHYST, ROSE]], [892, 930, 180, [AQUA, AMETHYST]], [40, 1190, 190, [AQUA, AMETHYST]], [905, 1230, 190, [ROSE, AMETHYST]], [96, 1440, 150, [AMETHYST, AQUA]], [850, 1452, 150, [AQUA, ROSE]], [38, 1610, 210, [ROSE, AMETHYST]], [905, 1625, 220, [AMETHYST, AQUA]]].forEach(([x, y, s, c]) => cluster(x, y, s, c, 6));
  [[170, 1478, 90, 46], [772, 1486, 84, 42], [120, 1580, 120, 60], [800, 1590, 126, 64]].forEach(([x, y, w, h]) => boulder(x, y, w, h, STONE, 0.6));
  layer("front", { scale: 0.5, blur: 8, tint: "#1b0f52", air: 0.62 });
  rand = seeded(23); boulder(30, 1690, 420, 200, STONE, 0.5); cluster(120, 1700, 330, [AMETHYST, AQUA], 5); boulder(930, 1690, 420, 170, STONE, 0.5); cluster(860, 1710, 280, [AQUA, ROSE], 5);
  [[40, 0, 170, 330], [210, -40, 90, 190], [905, 0, 190, 300], [740, -40, 80, 170]].forEach(([x, y, w, h]) => { ctx.fillStyle = css(ramp(STONE, 0.3)); ctx.fill(smooth([[x - w / 2, y - 30], [x - w * 0.3, y + h * 0.4], [x, y + h], [x + w * 0.3, y + h * 0.4], [x + w / 2, y - 30]])); });
  layer("rays", { plate: true, scale: 0.12, blur: 16 }); rand = seeded(3); rays(W / 2, 800, "#a9ecff");
}

/** 沙漠寶藏: golden ruins at sunset with palms, dunes and spilled treasure. */
function desert() {
  const sun = [560, 372, "#ffe2a0"];
  layer("sky", { plate: true, scale: 0.3 });
  sky([[0, "#1f7fc4"], [0.14, "#4fb4dc"], [0.27, "#ffd9a0"], [0.38, "#ffb765"], [0.5, "#ff9a4d"], [1, "#e58a35"]]);
  glow(560, 400, 560, "#fff0b8", 0.95); ctx.fillStyle = "#fffbe2"; ctx.beginPath(); ctx.arc(560, 372, 62, 0, TAU); ctx.fill(); glow(560, 372, 210, "#fff6cf", 0.9);
  layer("clouds", { plate: true, scale: 0.4, blur: 2 }); rand = seeded(4); wisps(38, [40, 330], [255, 240, 218], 0.1);
  const SAND = ["#8c3f12", "#c4681f", "#e8963a", "#f8bd5e", "#ffdc8c", "#fff3c4"], STONE = ["#7a3714", "#a9592a", "#cf8444", "#ecae66", "#ffd595", "#fff0c8"];
  const pyramid = (x, y, w, h) => {
    [[[x, y - h], [x + w * 0.16, y], [x - w / 2, y], 0.66], [[x, y - h], [x + w / 2, y], [x + w * 0.16, y], 0.24]].forEach(([a, b, c, light]) => { const p = poly([a, b, c]); rock(p, STONE, { cell: 16, light, rough: 1.4, box: [x - w / 2, y - h, w, h] }); });
    ctx.strokeStyle = "rgba(122,55,20,.3)"; ctx.lineWidth = 2; for (let k = 1; k < 15; k++) { const t = k / 15; ctx.beginPath(); ctx.moveTo(x - w / 2 * t, y - h * (1 - t)); ctx.lineTo(x + w * 0.16 * t, y - h * (1 - t)); ctx.lineTo(x + w / 2 * t, y - h * (1 - t)); ctx.stroke(); }
  };
  layer("far", { plate: true, scale: 0.5, blur: 2.4, tint: "#f6c89c", air: 0.56, sun });
  pyramid(-150, 756, 260, 200); pyramid(-330, 780, 470, 380); pyramid(1210, 780, 520, 430); pyramid(1420, 760, 300, 220); pyramid(690, 750, 300, 260); pyramid(330, 780, 560, 480);
  const dune = (points, light, seed) => {
    const p = smooth([...spread(points), [R + 30, H + 30], [L - 30, H + 30]]), top = Math.min(...points.map(([, y]) => y)); rand = seeded(seed);
    const g = ctx.createLinearGradient(0, top, 0, top + 420); g.addColorStop(0, css(ramp(SAND, light + 0.3))); g.addColorStop(0.25, css(ramp(SAND, light + 0.08))); g.addColorStop(1, css(ramp(SAND, light - 0.22))); ctx.fillStyle = g; ctx.fill(p);
    ctx.save(); ctx.clip(p); for (let i = 0; i < 46; i++) { const y = top + 24 + i * i * 0.36 + i * 7; ctx.strokeStyle = i % 2 ? css(ramp(SAND, light - 0.14), 0.24) : css(ramp(SAND, light + 0.34), 0.3); ctx.lineWidth = 2 + i * 0.09; ctx.beginPath(); for (let x = L - 20; x <= R + 20; x += 24) ctx.lineTo(x, y + Math.sin(x / 74 + i * 0.7 + seed) * (5 + i * 0.16) + noise(x / 120, i) * 22); ctx.stroke(); } ctx.restore();
    brush(p, SAND, 1300, [L, top, R - L, 420], { alpha: 0.12, tilt: 0.1, size: 60 });
  };
  dune([[-30, 760], [150, 700], [360, 770], [600, 730], [800, 690], [W + 30, 750]], 0.62, 3);
  // A pillar of stacked drums; broken ones end in a ragged top.
  const pillar = (x, bottom, w, h, broken) => {
    const top = bottom - h, p = poly(broken ? [[x - w / 2, bottom], [x - w / 2, top + w * 0.3], [x - w * 0.2, top], [x + w * 0.08, top + w * 0.42], [x + w / 2, top + w * 0.14], [x + w / 2, bottom]] : [[x - w / 2, bottom], [x - w / 2, top], [x + w / 2, top], [x + w / 2, bottom]]);
    rock(p, STONE, { cell: w * 0.3, light: 0.56, rough: 1.8, box: [x - w / 2, top, w, h], fade: (px) => (x - px) / w * 0.62 }); brush(p, STONE, 60, [x - w / 2, top, w, h], { tilt: 1.5, alpha: 0.22 });
    ctx.save(); ctx.clip(p); for (let y = bottom; y > top; y -= w * 0.82) { ctx.fillStyle = "rgba(110,46,14,.5)"; ctx.fillRect(x - w / 2, y, w, 5); ctx.fillStyle = "rgba(255,240,200,.5)"; ctx.fillRect(x - w / 2, y + 5, w, 3); } ctx.restore();
    ctx.strokeStyle = "rgba(96,38,12,.55)"; ctx.lineWidth = 3; ctx.stroke(p);
    if (!broken) [[1.34, 0.26, 0.26], [1.6, 0.24, 0.5]].forEach(([k, t, up]) => { const cap = poly([[x - w * k / 2, top - w * up + w * t], [x - w * k / 2, top - w * up], [x + w * k / 2, top - w * up], [x + w * k / 2, top - w * up + w * t]]); rock(cap, STONE, { cell: w * 0.3, light: 0.68, box: [x - w, top - w, w * 2, w * 1.4], fade: (px) => (x - px) / w * 0.4 }); ctx.stroke(cap); });
  };
  const tower = (x, bottom, w, h, dome) => {
    const top = bottom - h, p = poly([[x - w * 0.54, bottom], [x - w / 2, top], [x + w / 2, top], [x + w * 0.54, bottom]]);
    rock(p, STONE, { cell: 22, light: 0.56, rough: 1.7, box: [x - w * 0.6, top, w * 1.2, h], fade: (px) => (x - px) / w * 0.58 }); brush(p, STONE, 120, [x - w / 2, top, w, h], { alpha: 0.2, tilt: 0 });
    ctx.save(); ctx.clip(p); ctx.strokeStyle = "rgba(122,55,20,.26)"; ctx.lineWidth = 2; for (let y = top, r = 0; y < bottom; y += 22, r++) { ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x + w, y); ctx.stroke(); for (let k = -5; k < 6; k++) { ctx.beginPath(); ctx.moveTo(x + k * 40 + (r % 2) * 20, y); ctx.lineTo(x + k * 40 + (r % 2) * 20, y + 22); ctx.stroke(); } } ctx.restore();
    ctx.strokeStyle = "rgba(96,38,12,.5)"; ctx.lineWidth = 3; ctx.stroke(p);
    for (let k = 0; k < Math.floor(h / 190); k++) { const y = top + 74 + k * 190; ctx.fillStyle = "#4a1f3a"; ctx.beginPath(); ctx.moveTo(x - w * 0.13, y + 58); ctx.lineTo(x - w * 0.13, y + 16); ctx.quadraticCurveTo(x - w * 0.13, y - 6, x, y - 18); ctx.quadraticCurveTo(x + w * 0.13, y - 6, x + w * 0.13, y + 16); ctx.lineTo(x + w * 0.13, y + 58); ctx.fill(); ctx.strokeStyle = "#ffe1a4"; ctx.lineWidth = 4; ctx.stroke(); }
    const rim = poly([[x - w * 0.62, top + 14], [x - w * 0.62, top - 12], [x + w * 0.62, top - 12], [x + w * 0.62, top + 14]]); rock(rim, STONE, { cell: 14, light: 0.72, box: [x - w, top - 20, w * 2, 40] }); ctx.strokeStyle = "rgba(96,38,12,.5)"; ctx.lineWidth = 3; ctx.stroke(rim);
    const r = w * 0.5, d = new Path2D(); d.moveTo(x - r * 0.9, top - 12); d.bezierCurveTo(x - r * 1.35, top - r * 0.95, x - r * 0.35, top - r * 1.25, x, top - r * 1.85); d.bezierCurveTo(x + r * 0.35, top - r * 1.25, x + r * 1.35, top - r * 0.95, x + r * 0.9, top - 12); d.closePath();
    const g = ctx.createLinearGradient(x - r, 0, x + r, 0), c = dome.map(hex); g.addColorStop(0, css(c[1])); g.addColorStop(0.3, css(c[2])); g.addColorStop(0.62, css(c[1])); g.addColorStop(1, css(c[0])); ctx.fillStyle = g; ctx.fill(d); ctx.save(); ctx.clip(d); ctx.strokeStyle = css(c[0], 0.4); ctx.lineWidth = 3; [-0.6, -0.2, 0.25, 0.65].forEach((k) => { ctx.beginPath(); ctx.moveTo(x, top - r * 1.85); ctx.quadraticCurveTo(x + r * k * 1.9, top - r * 0.8, x + r * k, top); ctx.stroke(); }); ctx.restore(); ctx.strokeStyle = css(c[0], 0.8); ctx.lineWidth = 3; ctx.stroke(d);
    ctx.strokeStyle = "#ffd75e"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, top - r * 1.8); ctx.lineTo(x, top - r * 2.2); ctx.stroke(); ctx.fillStyle = "#ffe58a"; ctx.beginPath(); ctx.arc(x, top - r * 2.22, 8, 0, TAU); ctx.fill();
  };
  const TEAL = ["#0a5a72", "#1fa7b8", "#a3f3ee"], PLUM = ["#5a1f72", "#9b4fc4", "#e6bdff"];
  layer("towersfar", { scale: 0.6, blur: 1.6, tint: "#efbd92", air: 0.5, sun });
  tower(196, 1010, 96, 560, TEAL); tower(760, 1000, 104, 590, PLUM);
  // Their feet are lost in the haze.
  ctx.save(); ctx.globalCompositeOperation = "destination-out"; const mist = ctx.createLinearGradient(0, 760, 0, 1000); mist.addColorStop(0, "rgba(0,0,0,0)"); mist.addColorStop(1, "#000"); ctx.fillStyle = mist; ctx.fillRect(L, 760, R - L, 400); ctx.restore();
  layer("towers", { blur: 0.6, tint: "#a8583e", air: 0.18, sun });
  tower(78, 1120, 142, 800, PLUM); tower(872, 1120, 138, 780, TEAL);
  layer("ground", { plate: true, scale: 0.6, blur: 0.8, tint: "#e0935c", air: 0.2, sun });
  dune([[-30, 1000], [110, 950], [300, 1010], [480, 1040], [660, 1000], [830, 950], [W + 30, 990]], 0.58, 9);
  dune([[-30, 1200], [140, 1180], [330, 1240], [480, 1252], [650, 1236], [810, 1180], [W + 30, 1206]], 0.64, 14);
  rand = seeded(12); paving(W / 2, 1330, 1690, 280, 700, ["#a9561c", "#d58b3b", "#f0b763", "#ffdc94", "#fff4cf"], 0.94);
  const palm = (x, y, h, lean, size) => {
    const bend = (t) => [x + lean * t * t, y - h * t], TRUNK = ["#4d2412", "#8a4b22", "#bd7436", "#e3a55c"];
    for (let i = 0; i < 26; i++) { const [a, b] = bend(i / 26), w = size * 0.17 * (1.25 - i / 26 * 0.6); ctx.fillStyle = css(ramp(TRUNK, 0.35 + (i % 2) * 0.24)); ctx.beginPath(); ctx.ellipse(a, b, w, h / 26 * 0.86, lean / h * 1.2, 0, TAU); ctx.fill(); ctx.fillStyle = "rgba(255,214,140,.5)"; ctx.beginPath(); ctx.ellipse(a - w * 0.44, b, w * 0.3, h / 26 * 0.6, 0, 0, TAU); ctx.fill(); }
    const [cx, cy] = bend(1), GREEN = ["#0b4a33", "#17784a", "#3fae4e", "#8fd957", "#dcf58a"];
    [-2.95, -0.2, -2.55, -0.6, 2.85, 0.28, -2.1, -1.05, -1.57].forEach((a, n) => { const l = size * between(1.05, 1.28), ex = cx + Math.cos(a) * l, ey = cy + Math.sin(a) * l * 0.62 + size * 0.36, mx = cx + Math.cos(a) * l * 0.52, my = cy + Math.sin(a) * l * 0.8 - size * 0.16; for (let i = 2; i < 30; i++) { const t = i / 30, u = 1 - t, px = u * u * cx + 2 * u * t * mx + t * t * ex, py = u * u * cy + 2 * u * t * my + t * t * ey, dir = Math.atan2(2 * u * (my - cy) + 2 * t * (ey - my), 2 * u * (mx - cx) + 2 * t * (ex - mx)); [-1, 1].forEach((s) => leaf(px, py, size * 0.34 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.16)) + 6, dir + s * 0.62, css(ramp(GREEN, (s * Math.cos(a) < 0 ? 0.66 : 0.3) + n * 0.024 + between(-0.12, 0.12))), 0.15)); } });
    ctx.fillStyle = "#a35a22"; [[-0.1, 0.1], [0.12, 0.12], [0, 0.18]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(cx + a * size, cy + b * size, size * 0.085, 0, TAU); ctx.fill(); });
  };
  layer("palms", { tint: "#5a3040", air: 0.12, sun });
  rand = seeded(31); palm(128, 1330, 470, -56, 150); palm(822, 1320, 420, 60, 146); palm(30, 1420, 330, 34, 130); palm(916, 1430, 300, -30, 128);
  layer("props", { sun });
  pillar(66, 1240, 62, 330, true); pillar(880, 1250, 66, 300, false); pillar(168, 1210, 48, 190, false); pillar(786, 1190, 46, 170, true);
  // Treasure on both sides of the path, in the strip under the board.
  const coins = (x, y, w, h, n) => { for (let i = 0; i < n; i++) { const t = Math.sqrt(rand()), a = between(Math.PI, TAU), px = x + Math.cos(a) * w * t, py = y + Math.sin(a) * h * t * (1 - Math.abs(px - x) / w * 0.6), r = between(8, 12); ctx.fillStyle = "#a35b00"; ctx.beginPath(); ctx.ellipse(px, py + 3, r, r * 0.58, 0, 0, TAU); ctx.fill(); ctx.fillStyle = css(ramp(["#f0a010", "#ffd045", "#fff2a8"], rand())); ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.58, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = "rgba(160,84,0,.6)"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.ellipse(px, py, r * 0.62, r * 0.34, 0, 0, TAU); ctx.stroke(); } };
  const chest = (x, y, w) => {
    const h = w * 0.5; glow(x, y - h, w * 1.1, "#ffd75e", 0.7); const box = (px, py, pw, ph) => { const p = poly([[px, py], [px + pw, py], [px + pw, py + ph], [px, py + ph]]); const g = ctx.createLinearGradient(0, py, 0, py + ph); g.addColorStop(0, "#b8642a"); g.addColorStop(1, "#6b2f12"); ctx.fillStyle = g; ctx.fill(p); ctx.strokeStyle = "rgba(60,22,6,.5)"; ctx.lineWidth = 3; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(px, py + ph * i / 4); ctx.lineTo(px + pw, py + ph * i / 4); ctx.stroke(); } };
    const lid = new Path2D(); lid.moveTo(x - w / 2, y - h); lid.lineTo(x - w * 0.47, y - h * 1.75); lid.quadraticCurveTo(x, y - h * 2.25, x + w * 0.47, y - h * 1.75); lid.lineTo(x + w / 2, y - h); lid.closePath(); ctx.fillStyle = "#5b2610"; ctx.fill(lid); ctx.strokeStyle = "#ffc93a"; ctx.lineWidth = 8; ctx.stroke(lid); ctx.strokeStyle = "#7a3b00"; ctx.lineWidth = 2; ctx.stroke(lid);
    coins(x, y - h * 0.92, w * 0.44, h * 0.6, 60); [[-0.2, ROSE], [0.12, AQUA], [0.28, LEAFY]].forEach(([k, c]) => crystal(x + w * k, y - h * 0.95, w * 0.13, w * 0.24, k, c, 0.2)); box(x - w / 2, y - h, w, h);
    [[-0.5, 0.11], [0.39, 0.11], [-0.07, 0.14]].forEach(([k, t]) => { const g = ctx.createLinearGradient(0, y - h, 0, y); g.addColorStop(0, "#fff0a0"); g.addColorStop(0.4, "#ffc52e"); g.addColorStop(1, "#c97a00"); ctx.fillStyle = g; ctx.fillRect(x + w * k, y - h, w * t, h); }); ctx.strokeStyle = "#ffc93a"; ctx.lineWidth = 7; ctx.strokeRect(x - w / 2, y - h, w, h); ctx.strokeStyle = "#6b3300"; ctx.lineWidth = 2; ctx.strokeRect(x - w / 2 - 4, y - h - 4, w + 8, h + 8);
    ctx.fillStyle = "#5b2610"; ctx.beginPath(); ctx.arc(x, y - h * 0.62, w * 0.035, 0, TAU); ctx.fill(); ctx.fillRect(x - w * 0.014, y - h * 0.62, w * 0.028, h * 0.24);
  };
  const jar = (x, y, s, c) => { const p = new Path2D(); p.moveTo(x - s * 0.24, y - s); p.bezierCurveTo(x - s * 0.2, y - s * 0.78, x - s * 0.62, y - s * 0.7, x - s * 0.44, y - s * 0.24); p.quadraticCurveTo(x - s * 0.34, y, x, y); p.quadraticCurveTo(x + s * 0.34, y, x + s * 0.44, y - s * 0.24); p.bezierCurveTo(x + s * 0.62, y - s * 0.7, x + s * 0.2, y - s * 0.78, x + s * 0.24, y - s); p.closePath(); const g = ctx.createLinearGradient(x - s * 0.5, 0, x + s * 0.5, 0); g.addColorStop(0, c[1]); g.addColorStop(0.25, c[2]); g.addColorStop(1, c[0]); ctx.fillStyle = g; ctx.fill(p); ctx.save(); ctx.clip(p); ctx.fillStyle = "#ffe39a"; ctx.fillRect(x - s, y - s * 0.58, s * 2, s * 0.1); ctx.fillStyle = c[0]; for (let i = -5; i < 6; i++) ctx.fill(poly([[x + i * s * 0.14, y - s * 0.42], [x + (i + 0.5) * s * 0.14, y - s * 0.3], [x + (i + 1) * s * 0.14, y - s * 0.42]])); ctx.restore(); ctx.strokeStyle = "rgba(80,28,10,.65)"; ctx.lineWidth = 3; ctx.stroke(p); };
  const CLAY = ["#8d3414", "#d0622a", "#ffb070"], BLUE = ["#0c5570", "#1f9fb4", "#9cefe9"];
  rand = seeded(51); coins(150, 1478, 120, 40, 70); chest(172, 1470, 128); jar(84, 1476, 82, BLUE); jar(262, 1486, 52, CLAY); coins(800, 1490, 130, 34, 80); jar(728, 1484, 66, CLAY); jar(794, 1480, 92, BLUE); jar(868, 1488, 74, CLAY);
  [[60, 1590, 150, 74], [880, 1604, 160, 80], [186, 1626, 84, 40], [742, 1630, 90, 42]].forEach(([x, y, w, h]) => boulder(x, y, w, h, STONE, 0.6)); cluster(118, 1660, 110, [TOPAZ, ROSE], 5); cluster(822, 1664, 110, [AQUA, TOPAZ], 5);
  layer("front", { scale: 0.5, blur: 7, tint: "#4a2038", air: 0.64 });
  rand = seeded(71); palm(-40, 1500, 1330, 60, 330); boulder(60, 1665, 420, 250, STONE, 0.4); cluster(210, 1690, 170, [TOPAZ, ROSE], 4);
  rand = seeded(83); palm(1010, 1720, 1400, -30, 330); boulder(900, 1670, 440, 210, STONE, 0.4); jar(760, 1690, 190, CLAY);
  layer("rays", { plate: true, scale: 0.12, blur: 16 }); rand = seeded(3); rays(560, 372, "#fff0bd", 13);
}

/** 魔法森林: a moonlit wood of giant trees, tiny lit windows and glowing mushrooms. */
function forest() {
  const sun = [486, 350, "#e6ffd0"], night = "2,20,46";
  layer("sky", { plate: true, scale: 0.7 });
  sky([[0, "#0b3c66"], [0.2, "#137f8c"], [0.42, "#4fd0a8"], [0.6, "#1f8a74"], [1, "#06302f"]]);
  glow(W / 2, 480, 640, "#b9ffd8", 0.7); ctx.fillStyle = "#fdffe6"; ctx.beginPath(); ctx.arc(486, 350, 78, 0, TAU); ctx.fill(); ctx.fillStyle = "rgba(190,226,190,.4)"; [[466, 330, 15], [512, 366, 21], [474, 388, 10], [516, 322, 8]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }); glow(486, 350, 290, "#f3ffd0", 0.72);
  const LEAF = ["#04242c", "#07473f", "#0f7350", "#2aa65c", "#77d668", "#d5f590"], FAR = ["#1a7c78", "#2c9c88", "#4bbd9a", "#7ad9ae", "#b4f2cb"], MID = ["#0a4a4e", "#10695f", "#1d8d6d", "#43b67c", "#8fe09a"], BARK = ["#120f28", "#2a1c3d", "#4b2f4f", "#775063", "#b08079", "#e8bd98"];
  const trunk = (x, bottom, w, top, stops, lean = 0, cell = 18) => { const p = new Path2D(); p.moveTo(x - w * 1.25, bottom); p.bezierCurveTo(x - w * 0.55, bottom - w * 0.7, x - w * 0.52, bottom - w * 2, x + lean - w * 0.4, top); p.lineTo(x + lean + w * 0.4, top); p.bezierCurveTo(x + w * 0.5, bottom - w * 2, x + w * 0.6, bottom - w * 0.7, x + w * 1.25, bottom); p.closePath(); const g = ctx.createLinearGradient(x - w * 0.6, 0, x + w * 0.6, 0); [[0, 0.3], [0.3, 0.72], [0.62, 0.42], [1, 0.08]].forEach(([at, t]) => g.addColorStop(at, css(ramp(stops, t)))); ctx.fillStyle = g; ctx.fill(p);
    ctx.save(); ctx.clip(p); ctx.lineCap = "round"; const n = Math.round(w * (bottom - top) / 900); for (let i = 0; i < n; i++) { const t = rand(), y = top + (bottom - top) * t, px = x + lean * (1 - t) + between(-0.6, 0.6) * w * (t > 0.86 ? 2 : 1), l = between(24, 96); ctx.strokeStyle = css(ramp(stops, (px < x ? 0.58 : 0.2) + between(-0.26, 0.3)), 0.42); ctx.lineWidth = between(2, 6); ctx.beginPath(); ctx.moveTo(px, y); ctx.bezierCurveTo(px + between(-9, 9), y + l * 0.33, px + between(-9, 9), y + l * 0.66, px + (px - x) * 0.06, y + l); ctx.stroke(); } ctx.restore(); return p; };
  layer("clouds", { plate: true, scale: 0.3, blur: 14 }); rand = seeded(4); wisps(34, [620, 1010], [214, 255, 232], 0.05, 3);
  layer("far", { plate: true, scale: 0.5, blur: 2.2, tint: "#7fd8b4", air: 0.3, sun, shade: night });
  rand = seeded(2); [-960, -820, -700, -560, -450, -310, -200, -70, 130, 236, 330, 610, 706, 812, 1010, 1130, 1260, 1370, 1500, 1640, 1760, 1900].forEach((x) => trunk(x, 1130, between(26, 44), 250, FAR, between(-20, 20)));
  for (let i = -9; i < 18; i++) bush(i * 118 + between(-20, 20), 1010 - Math.min(4, Math.abs(i - 4)) * 26, 110, 90, FAR, { leafSize: 12 }); [[-860, 250], [-640, 300], [-420, 240], [-180, 290], [70, 330], [220, 260], [740, 250], [880, 330], [1090, 270], [1320, 310], [1560, 240], [1800, 290]].forEach(([x, y]) => bush(x, y, 170, 130, FAR, { leafSize: 13 }));
  layer("ground", { plate: true, scale: 0.7, blur: 0.6, tint: "#0f5f5a", air: 0.12, sun, shade: night });
  rand = seeded(6); [[-720, 74], [-400, 58], [-130, 80], [1090, 78], [1380, 60], [1680, 76]].forEach(([x, w]) => { trunk(x, 1200, w, 120, MID, between(-30, 30)); bush(x + 40, 1120, 150, 90, MID, { leafSize: 15 }); bush(x, 110, 230, 150, MID, { leafSize: 17 }); });
  trunk(236, 1190, 62, 180, MID, -30); trunk(716, 1200, 66, 170, MID, 34); [[150, 1080, 150, 96], [800, 1070, 160, 100], [270, 1150, 110, 66], [690, 1150, 110, 66]].forEach(([x, y, w, h]) => bush(x, y, w, h, MID, { leafSize: 14 })); [[210, 230, 190, 120], [740, 220, 190, 120]].forEach(([x, y, w, h]) => bush(x, y, w, h, MID, { leafSize: 15 }));
  // Mossy clearing.
  const ground = smooth([...spread([[-20, 1230], [150, 1210], [330, 1262], [480, 1274], [640, 1258], [800, 1206], [W + 20, 1230]]), [R + 30, H + 20], [L - 30, H + 20]]), g = ctx.createLinearGradient(0, 1210, 0, H); g.addColorStop(0, "#3fbd77"); g.addColorStop(0.3, "#1d8a5c"); g.addColorStop(1, "#073b37"); ctx.fillStyle = g; ctx.fill(ground);
  ctx.save(); ctx.clip(ground); rand = seeded(19); for (let i = 0; i < 7200; i++) { const y = 1215 + Math.pow(rand(), 0.8) * 460, x = between(L, R), s = 6 + (y - 1215) * 0.034; leaf(x, y, s * between(0.8, 1.7), -Math.PI / 2 + between(-0.5, 0.5), css(ramp(LEAF, 0.7 - Math.min(0.42, Math.abs(x - W / 2) / W * 0.7) - (y - 1215) / 1300 + between(-0.16, 0.16)), 0.8)); } ctx.restore();
  glow(W / 2, 1360, 420, "#c6ffb8", 0.36, "screen", 0.4); rand = seeded(41); paving(W / 2, 1320, 1690, 250, 640, ["#0c3a3c", "#2b6a62", "#5a9a83", "#93c9a3", "#d9f3c4"], 0.95);
  layer("giants", { sun, shade: night });
  // Two giants frame the scene; someone lives in them.
  rand = seeded(9); const giants = [[34, 1420, 168, -40, BARK, 20], [908, 1430, 172, -40, BARK, -22]].map((a) => trunk(...a));
  const window = (x, y, s) => { glow(x, y, s * 4.4, "#ffc04d", 0.72); const p = new Path2D(); p.moveTo(x - s * 0.5, y + s * 0.7); p.lineTo(x - s * 0.5, y - s * 0.1); p.arc(x, y - s * 0.1, s * 0.5, Math.PI, 0); p.lineTo(x + s * 0.5, y + s * 0.7); p.closePath(); const f = ctx.createLinearGradient(0, y - s * 0.6, 0, y + s * 0.7); f.addColorStop(0, "#fff6bd"); f.addColorStop(1, "#ffa830"); ctx.fillStyle = f; ctx.fill(p); ctx.strokeStyle = "#2a1530"; ctx.lineWidth = s * 0.17; ctx.stroke(p); ctx.lineWidth = s * 0.09; ctx.beginPath(); ctx.moveTo(x, y - s * 0.6); ctx.lineTo(x, y + s * 0.7); ctx.moveTo(x - s * 0.5, y + s * 0.12); ctx.lineTo(x + s * 0.5, y + s * 0.12); ctx.stroke(); ctx.fillStyle = "#6b3c3a"; ctx.fillRect(x - s * 0.68, y + s * 0.68, s * 1.36, s * 0.17); };
  window(72, 700, 40); window(48, 930, 34); window(868, 620, 40); window(890, 860, 34);
  [[96, 1130], [848, 1090]].forEach(([x, y]) => { glow(x, y, 150, "#ffb84d", 0.5); const p = new Path2D(); p.moveTo(x - 34, y + 66); p.lineTo(x - 34, y); p.arc(x, y, 34, Math.PI, 0); p.lineTo(x + 34, y + 66); p.closePath(); const f = ctx.createLinearGradient(x - 34, 0, x + 34, 0); f.addColorStop(0, "#c96a35"); f.addColorStop(1, "#7a2f28"); ctx.fillStyle = f; ctx.fill(p); ctx.strokeStyle = "#2a1530"; ctx.lineWidth = 6; ctx.stroke(p); ctx.lineWidth = 2; [-12, 10].forEach((d) => { ctx.beginPath(); ctx.moveTo(x + d, y - 30); ctx.lineTo(x + d, y + 66); ctx.stroke(); }); ctx.fillStyle = "#ffd75e"; ctx.beginPath(); ctx.arc(x + 20, y + 22, 5, 0, TAU); ctx.fill(); });
  const mushroom = (x, y, s, [dark, base, lit], tilt = 0) => { glow(x, y - s * 0.8, s * 1.9, base, 0.55); ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); const stem = new Path2D(); stem.moveTo(-s * 0.17, 0); stem.quadraticCurveTo(-s * 0.08, -s * 0.4, -s * 0.13, -s * 0.8); stem.lineTo(s * 0.13, -s * 0.8); stem.quadraticCurveTo(s * 0.08, -s * 0.4, s * 0.17, 0); stem.closePath(); const f = ctx.createLinearGradient(-s * 0.2, 0, s * 0.2, 0); f.addColorStop(0, "#fffbe6"); f.addColorStop(1, "#b9a6c8"); ctx.fillStyle = f; ctx.fill(stem); ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(0, -s * 0.74, s * 0.58, s * 0.13, 0, 0, TAU); ctx.fill(); ctx.fillStyle = "rgba(255,240,220,.7)"; ctx.beginPath(); ctx.ellipse(0, -s * 0.73, s * 0.44, s * 0.08, 0, 0, TAU); ctx.fill();
    const cap = new Path2D(); cap.moveTo(-s * 0.62, -s * 0.74); cap.bezierCurveTo(-s * 0.6, -s * 1.5, s * 0.6, -s * 1.5, s * 0.62, -s * 0.74); cap.quadraticCurveTo(0, -s * 0.9, -s * 0.62, -s * 0.74); const c = ctx.createRadialGradient(-s * 0.2, -s * 1.15, s * 0.05, 0, -s, s * 0.8); c.addColorStop(0, lit); c.addColorStop(0.45, base); c.addColorStop(1, dark); ctx.fillStyle = c; ctx.fill(cap); ctx.fillStyle = "rgba(255,255,255,.85)"; [[-0.26, -1.06, 0.09], [0.08, -1.2, 0.07], [0.32, -0.98, 0.08], [0.02, -0.96, 0.05]].forEach(([a, b, r]) => { ctx.beginPath(); ctx.ellipse(a * s, b * s, r * s, r * s * 0.8, 0, 0, TAU); ctx.fill(); }); ctx.restore(); };
  rand = seeded(71); [[50, 1330, 130, 70], [900, 1340, 130, 70], [40, 1560, 170, 96], [905, 1570, 170, 96]].forEach(([x, y, w, h]) => bush(x, y, w, h, LEAF, { leafSize: 20 }));
  [[128, 1452, 92, AQUA, -0.1], [206, 1476, 60, ROSE, 0.12], [72, 1482, 58, AMETHYST, -0.16], [818, 1456, 96, ROSE, 0.1], [738, 1480, 58, AQUA, -0.1], [884, 1486, 60, LEAFY, 0.14], [104, 1626, 120, ROSE, -0.08], [838, 1636, 120, AQUA, 0.08], [214, 1650, 70, AMETHYST, 0.1], [728, 1652, 66, LEAFY, -0.1]].forEach(([x, y, s, c, t]) => mushroom(x, y, s, c, t));
  // Canopy and hanging vines, pinned to the top edge.
  layer("canopy", { sun, shade: night });
  rand = seeded(63); [[180, 60, 220, 130], [760, 56, 220, 130], [40, 190, 170, 150], [905, 184, 170, 150], [22, 420, 110, 110], [925, 400, 110, 110]].forEach(([x, y, w, h]) => bush(x, y, w, h, LEAF, { leafSize: 20, density: 0.9 }));
  [[120, 270, 210], [196, 190, 190], [272, 150, 150], [360, 96, 120], [596, 96, 130], [672, 150, 170], [752, 190, 200], [826, 270, 190]].forEach(([x, y, l]) => { ctx.strokeStyle = "#0b4a3c"; ctx.lineWidth = 5; ctx.beginPath(); for (let t = 0; t <= 1; t += 0.05) ctx.lineTo(x + Math.sin(t * 5 + x) * 9, y + l * t); ctx.stroke(); for (let k = 0; k < l / 11; k++) { const t = k / (l / 11), px = x + Math.sin(t * 5 + x) * 9; leaf(px, y + l * t, between(15, 24), (k % 2 ? 0.5 : Math.PI - 0.5) + between(-0.3, 0.3), css(ramp(LEAF, between(0.42, 0.86)))); } const ex = x + Math.sin(5 + x) * 9; glow(ex, y + l + 8, 56, "#ffd9f2", 0.8); for (let k = 0; k < 5; k++) leaf(ex, y + l + 4, 17, k / 5 * TAU, k % 2 ? "#ff9bd8" : "#ffc6ea"); ctx.fillStyle = "#fff3b0"; ctx.beginPath(); ctx.arc(ex, y + l + 4, 4.5, 0, TAU); ctx.fill(); });
  layer("front", { scale: 0.5, blur: 8, tint: "#062433", air: 0.66 });
  rand = seeded(29); [[-10, 1660, 250, 150], [950, 1670, 240, 140], [-30, 60, 210, 170], [975, 40, 200, 180]].forEach(([x, y, w, h]) => bush(x, y, w, h, LEAF, { leafSize: 52, density: 1.1 }));
  mushroom(196, 1700, 190, AQUA, 0.08); mushroom(770, 1706, 170, ROSE, -0.08);
  layer("rays", { plate: true, scale: 0.12, blur: 14 }); rand = seeded(8); rays(486, 350, "#e4ffcf", 15);
}

/** 城堡花園: the original painting, cut along its sky, in front of new hills, clouds and lawn. */
function garden(picture) {
  const sun = [700, 60, "#fff3bf"], shade = "20,60,90";
  layer("sky", { plate: true, scale: 0.3 });
  sky([[0, "#0a63cf"], [0.16, "#1f8be6"], [0.34, "#6cc6f3"], [0.5, "#d2f1f6"], [1, "#a9e2dc"]]); glow(700, 60, 620, "#fff6cf", 0.6);
  layer("clouds", { plate: true, scale: 0.4, blur: 2.5 }); rand = seeded(12);
  // Heaped clouds: many soft puffs on a flat base, white where the sun reaches and blue below.
  [[-900, 330, 1.5], [-420, 210, 1.1], [-120, 420, 1.2], [200, 330, 0.9], [660, 230, 1.2], [560, 520, 0.8], [1080, 400, 1.3], [1420, 200, 1], [1800, 380, 1.5]].forEach(([x, y, k]) => {
    const puffs = Array.from({ length: 90 }, () => { const t = between(-1, 1), room = Math.pow(1 - t * t, 0.7), up = rand(); return [x + t * 210 * k, y - up * room * 105 * k, between(24, 50) * k * (0.45 + room * 0.6), up]; }).sort((p, q) => p[3] - q[3]);
    [["#b9dcf5", 14, 0.5], ["#ffffff", 0, 0.62]].forEach(([color, down, a]) => puffs.forEach(([px, py, size]) => { const g = ctx.createRadialGradient(px, py + down * k, 0, px, py + down * k, size), c = hex(color); g.addColorStop(0, css(c, a)); g.addColorStop(0.5, css(c, a * 0.8)); g.addColorStop(1, css(c, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(px, py + down * k, size, size * 0.8, 0, 0, TAU); ctx.fill(); }));
  });
  const HILL = ["#3d9d92", "#58b79d", "#83cfaa", "#aee4bd", "#dcf6d6"], WOOD = ["#1c6a3c", "#2f8f3f", "#58b447", "#96d352", "#d8f07c"], LAWN = ["#3f7a1c", "#6da329", "#a3c93a", "#d4e35a", "#f6f6a0"];
  layer("far", { plate: true, scale: 0.5, blur: 2.4, tint: "#a5e3e6", air: 0.42, sun, shade }); rand = seeded(15);
  // Rows of trees come closer and greener; each stands in front of the last.
  [[830, 170, 0.12], [960, 130, 0], [1080, 90, -0.08]].forEach(([base, swing, lift], row) => { for (let x = L; x < R + 80; x += 96) { const y = base - swing * noise(x / 230 + row * 7, row + 2) + between(-16, 16); ctx.fillStyle = css(ramp(HILL, 0.25 + lift)); ctx.fillRect(x - 70, y + 30, 170, 420); bush(x, y, 116, between(90, 140), HILL, { leafSize: 13 + row * 2, lift }); } });
  layer("ground", { plate: true, scale: 0.7, blur: 0.5, sun: [W / 2, 1000, "#fff0a0"], shade: "120,120,10" }); rand = seeded(18);
  for (let x = L; x < R + 80; x += 104) if (Math.abs(x - W / 2) > 250) bush(x, 1236 + between(-46, 10), between(100, 140), between(80, 130), WOOD, { leafSize: 17, lift: between(-0.06, 0.06) });
  for (let x = L; x < R; x += 46) if (Math.abs(x - W / 2) > 280) { const y = between(1250, 1290), c = ["#ff7fb4", "#ffd0e6", "#ffb04d", "#c9a0ff"][Math.floor(rand() * 4)]; for (let k = 0; k < 5; k++) leaf(x, y, 13, k / 5 * TAU, c, 0.7); }
  const lawn = smooth([...spread([[-20, 1290], [150, 1262], [330, 1280], [480, 1286], [640, 1280], [800, 1258], [W + 20, 1290]]), [R + 30, H + 20], [L - 30, H + 20]]), g = ctx.createLinearGradient(0, 1250, 0, H);
  g.addColorStop(0, "#d9e05a"); g.addColorStop(0.4, "#c0cf42"); g.addColorStop(1, "#93ab30"); ctx.fillStyle = g; ctx.fill(lawn); ctx.save(); ctx.clip(lawn);
  for (let i = 0; i < 7600; i++) { const y = 1256 + Math.pow(rand(), 0.8) * 420; leaf(between(L, R), y, (6 + (y - 1256) * 0.03) * between(0.8, 1.7), -Math.PI / 2 + between(-0.5, 0.5), css(ramp(LAWN, 0.78 - (y - 1256) / 1500 + between(-0.18, 0.18)), 0.7)); } ctx.restore();
  paving(W / 2, 1330, 1690, 270, 700, ["#8a5a22", "#c08a3c", "#dcae5a", "#f0cf84", "#fff0bd"], 0.94);
  // Flood the painting's sky from the top and cut it out, so the castles stand free.
  layer("castle", {}); ctx.drawImage(picture, 0, 0, W, H);
  const image = ctx.getImageData(0, 0, W, H), d = image.data, seen = new Uint8Array(W * H), stack = [];
  const isSky = (p) => { const i = p * 4, [r, g, b] = [d[i], d[i + 1], d[i + 2]]; return b > 120 && b >= g - 4 && b > r - 6; };
  for (let x = 90; x < W - 90; x += 4) stack.push(x);
  while (stack.length) { const p = stack.pop(); if (seen[p] || p >= W * 1230 || !isSky(p)) continue; seen[p] = 1; const x = p % W; if (x) stack.push(p - 1); if (x < W - 1) stack.push(p + 1); if (p >= W) stack.push(p - W); stack.push(p + W); }
  const mask = document.createElement("canvas"); mask.width = W; mask.height = H; const m = mask.getContext("2d"), cut = m.createImageData(W, H); seen.forEach((v, p) => { if (v) cut.data[p * 4 + 3] = 255; }); m.putImageData(cut, 0, 0);
  ctx.save(); ctx.globalCompositeOperation = "destination-out"; ctx.filter = "blur(1.4px)"; ctx.drawImage(mask, 0, 0); ctx.drawImage(mask, 0, 0); ctx.filter = "none";
  // The middle dissolves into the lawn behind it.
  const fade = ctx.createLinearGradient(0, 0, W, 0); [[0, 0], [0.3, 0], [0.46, 1], [0.54, 1], [0.7, 0], [1, 0]].forEach(([at, a]) => fade.addColorStop(at, `rgba(0,0,0,${a})`)); ctx.fillStyle = fade; ctx.fillRect(0, 0, W, H); ctx.restore();
  const flower = (x, y, s, c) => { for (let k = 0; k < 5; k++) leaf(x, y, s, k / 5 * TAU, c, 0.7); ctx.fillStyle = "#fff0a0"; ctx.beginPath(); ctx.arc(x, y, s * 0.28, 0, TAU); ctx.fill(); };
  layer("front", { scale: 0.5, blur: 7, tint: "#12443a", air: 0.4 }); rand = seeded(37);
  [[-10, 1660, 250, 140], [955, 1670, 240, 130], [-40, 50, 200, 150], [985, 40, 190, 160]].forEach(([x, y, w, h]) => bush(x, y, w, h, WOOD, { leafSize: 54, density: 1.1 }));
  [[60, 1560, 46, "#ff7fb4"], [176, 1620, 38, "#ffd0e6"], [880, 1570, 44, "#ff9a4d"], [780, 1630, 36, "#ff7fb4"]].forEach((f) => flower(...f)); cluster(250, 1700, 150, [AMETHYST, AQUA], 4);
  layer("rays", { plate: true, scale: 0.12, blur: 18 }); rand = seeded(5); rays(760, -120, "#fff7d0", 17, 1900);
}

const SCENES = { garden, cave, desert, forest };
/** Paints a region. Returns [layer name, WebP data URL] pairs, plus a tiny blurred poster of the whole. */
window.paint = async (name, pictureUrl) => {
  const picture = new Image(); if (pictureUrl) { picture.src = pictureUrl; await picture.decode(); }
  layers = []; rand = seeded(1); SCENES[name](picture);
  const poster = document.createElement("canvas"); poster.width = 94; poster.height = 167; const p = poster.getContext("2d"); p.scale(0.1, 0.1); p.filter = "blur(1px)";
  const files = layers.map((one) => { const out = finish(one); if (one.name !== "rays") p.drawImage(out, one.left, 0, one.canvas.width, H); return [one.name, out.toDataURL("image/webp", 0.84)]; });
  return JSON.stringify([...files, ["poster", poster.toDataURL("image/webp", 0.8)]]);
};
