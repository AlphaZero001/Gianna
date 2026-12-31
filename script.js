// Snow: falling flakes, drifts on the ground and ledges, and brushing it away
const canvas = document.getElementById("snow");
const ctx = canvas.getContext("2d");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const WHITE = "#f4f1ea";
const COL = 4;
let width = 0, height = 0, groundMax = 56;
let flakes = [], clumps = [], textRects = [];
let ground = [], groundCut = [], groundCap = [];
let rollingBall = null, thrownBall = null;
let last = performance.now(), tick = 0;

function fitCanvas(target, context, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  target.width = Math.round(w * dpr);
  target.height = Math.round(h * dpr);
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function newFlake(y = -10) {
  const z = Math.random();
  return { x: Math.random() * width, y, r: 1 + z * 2.4, vy: .5 + z * 1.1, t: Math.random() * 6.28 };
}

function resizeSnow() {
  const widthChanged = innerWidth !== width;
  height = innerHeight;
  width = innerWidth;
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  fitCanvas(canvas, ctx, width, height);
  if (!widthChanged) return;
  groundMax = width < 700 ? 34 : 56;
  const n = Math.ceil(width / COL) + 1;
  ground = Array.from({ length: n }, (_, i) => 3 + Math.sin(i * .09) * 2);
  groundCut = new Array(n).fill(0);
  groundCap = new Array(n).fill(groundMax);
  flakes = Array.from({ length: reducedMotion ? 35 : Math.min(220, width / 5) }, () => newFlake(Math.random() * height));
}

// Where the words are, so snow never piles over them
function findText() {
  textRects = [];
  const range = document.createRange();
  document.querySelectorAll("h1,h2,h3,p,small,.days-card,.gift-message,.snowman-nameplate,.yes-button,.mistletoe button").forEach(el => {
    const box = el.getBoundingClientRect();
    if (box.bottom < 0 || box.top > height || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    if (el.closest('[aria-hidden="true"]') && !el.matches(".doodle-dash")) return;
    range.selectNodeContents(el);
    for (const r of range.getClientRects()) textRects.push(r);
  });
  groundCap.fill(groundMax);
  for (const r of textRects) {
    if (r.bottom < height - groundMax - 6 || r.top > height) continue;
    const from = Math.max(0, Math.floor((r.left - 12) / COL));
    const to = Math.min(groundCap.length - 1, Math.ceil((r.right + 12) / COL));
    for (let i = from; i <= to; i++) groundCap[i] = Math.max(0, Math.min(groundCap[i], height - r.bottom - 4));
  }
}

const overText = f => textRects.some(r => f.x > r.left - 3 && f.x < r.right + 3 && f.y > r.top - 3 && f.y < r.bottom + 3);

// Ledges: things on the page that snow can rest on
const ledges = [];
function addLedges(selector, shape, max) {
  document.querySelectorAll(selector).forEach(el => {
    ledges.push({ el, shape, max, pile: new Array(24).fill(0), cut: new Array(24).fill(0), line: null });
  });
}
addLedges(".polaroid", "card", 13);
addLedges(".days-card", "card", 9);
addLedges(".gift-lid", "lid", 12);
addLedges(".house", "roof", 9);
addLedges(".snowman-head", "dome", 8);

function measureLedge(ledge) {
  const el = ledge.el, box = el.getBoundingClientRect();
  ledge.line = null;
  if (box.bottom < -40 || box.top > height + 60) return;
  const cx = box.left + box.width / 2;
  if (ledge.shape === "card") {
    const a = (parseFloat(getComputedStyle(el).getPropertyValue("--rz")) || 0) * Math.PI / 180;
    const half = el.offsetWidth / 2, h = el.offsetHeight / 2, cy = box.top + box.height / 2;
    const mx = cx + Math.sin(a) * h, my = cy - Math.cos(a) * h;
    ledge.line = { left: mx - half * Math.cos(a), right: mx + half * Math.cos(a), y: x => my + (x - mx) * Math.tan(a) };
  } else if (ledge.shape === "lid") {
    if (el.closest(".gift").classList.contains("open")) return;
    ledge.line = { left: box.left + 4, right: box.right - 4, y: () => box.top + 5 };
  } else if (ledge.shape === "roof") {
    const s = box.width / el.offsetWidth, half = 55 * s, apex = box.top - 41 * s;
    if (box.height < el.offsetHeight * s * .8) return; // still folding up
    ledge.line = { left: cx - half, right: cx + half, y: x => apex + Math.abs(x - cx) / half * 45 * s };
  } else {
    const r = box.width / 2;
    ledge.line = { left: box.left + 8, right: box.right - 8, y: x => box.top + r - Math.sqrt(Math.max(0, r * r - (x - cx) ** 2)) };
  }
}

function pileUp(pile, i, amount, max) {
  for (let k = -2; k <= 2; k++) {
    const j = i + k;
    if (j >= 0 && j < pile.length && pile[j] < max) pile[j] += amount * (3 - Math.abs(k)) / 9;
  }
}

function addClump(x, y, vx, r) {
  if (reducedMotion || clumps.length > 70) return;
  clumps.push({ x, y, vx: vx + (Math.random() - .5) * 2, vy: -1 - Math.random() * 2, r, angle: 0, life: 1 });
}

function shedSnow(el) {
  for (const ledge of ledges) {
    if (ledge.el !== el || !ledge.line) continue;
    const step = (ledge.line.right - ledge.line.left) / ledge.pile.length;
    ledge.pile.forEach((h, i) => {
      if (h > 2 && i % 3 === 0) addClump(ledge.line.left + i * step, ledge.line.y(ledge.line.left + i * step), 0, 2 + h * .3);
    });
    ledge.pile.fill(0);
    ledge.cut.fill(0);
  }
}

// Brushing: mark snow for removal, the frame loop takes it away gradually
let pointer = null;
function brush(x, y) {
  const speed = pointer ? Math.max(-6, Math.min(6, (x - pointer.x) * .2)) : 0;
  pointer = { x, y };
  const radius = 36;
  let removed = 0;
  for (let i = Math.max(0, Math.floor((x - radius) / COL)); i <= Math.min(ground.length - 1, Math.ceil((x + radius) / COL)); i++) {
    if (y < height - ground[i] - radius) continue;
    const amount = (ground[i] - groundCut[i]) * (1 - Math.abs(i * COL - x) / (radius + COL)) * .7;
    if (amount > 0) { groundCut[i] += amount; removed += amount; }
  }
  if (removed > 14) addClump(x, Math.min(y, height - 8), speed, Math.min(11, 3 + removed / 25));
  for (const ledge of ledges) {
    const line = ledge.line;
    if (!line || x < line.left - radius || x > line.right + radius || Math.abs(y - line.y(x)) > radius) continue;
    const step = (line.right - line.left) / ledge.pile.length;
    let gone = 0;
    ledge.pile.forEach((h, i) => {
      const near = 1 - Math.abs(line.left + (i + .5) * step - x) / radius;
      const amount = (h - ledge.cut[i]) * near;
      if (amount > 0) { ledge.cut[i] += amount; gone += amount; }
    });
    if (gone > 6) addClump(x, line.y(x), speed, Math.min(8, 2 + gone / 12));
  }
  if (typeof brushTree === "function") brushTree(x, y, speed);
}

document.addEventListener("mousemove", e => brush(e.clientX, e.clientY));
for (const type of ["touchstart", "touchmove"]) {
  document.addEventListener(type, e => brush(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
}
document.addEventListener("touchend", () => { pointer = null; }, { passive: true });

function drawSnowball(x, y, radius, angle = 0) {
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(43, 42, 39, .25)";
  ctx.lineWidth = Math.max(1, radius / 8);
  ctx.beginPath();
  ctx.arc(x, y, radius * .65, angle - .7, angle + 1.1);
  ctx.stroke();
}

function drawDrift(left, step, pile, baseY) {
  ctx.beginPath();
  ctx.moveTo(left, baseY(left));
  pile.forEach((h, i) => {
    const x = left + (i + .5) * step;
    ctx.lineTo(x, baseY(x) - h);
  });
  const right = left + pile.length * step;
  ctx.lineTo(right, baseY(right));
  for (let i = pile.length - 1; i >= 0; i--) {
    const x = left + (i + .5) * step;
    ctx.lineTo(x, baseY(x) + (pile[i] > .5 ? 1.5 : 0));
  }
  ctx.fill();
  ctx.stroke();
}

function settle(pile, cut, ease, slope) {
  for (let i = 0; i < pile.length; i++) {
    const take = cut[i] * ease;
    pile[i] = Math.max(0, pile[i] - take);
    cut[i] -= take;
    const d = i + 1 < pile.length ? pile[i] - pile[i + 1] : 0;
    if (Math.abs(d) > slope) { pile[i] -= d / 6; pile[i + 1] += d / 6; }
  }
}

function snowFrame(now) {
  const dt = Math.min(3, Math.max(0, (now - last) / 16.67));
  last = now;
  if (tick++ % 6 === 0) findText();
  ledges.forEach(measureLedge);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = WHITE;

  for (const flake of flakes) {
    const before = flake.y;
    flake.t += .018 * dt;
    flake.y += flake.vy * dt;
    flake.x = (flake.x + Math.sin(flake.t) * .35 * dt + width) % width;
    let landed = false;
    for (const ledge of ledges) {
      const line = ledge.line;
      if (!line || flake.x < line.left || flake.x > line.right) continue;
      const surface = line.y(flake.x);
      if (before < surface && flake.y >= surface) {
        const i = Math.floor((flake.x - line.left) / (line.right - line.left) * ledge.pile.length);
        pileUp(ledge.pile, i, flake.r * 2.5, ledge.max);
        landed = true;
        break;
      }
    }
    const col = Math.floor(flake.x / COL);
    if (!landed && flake.y >= height - (ground[col] || 0)) {
      pileUp(ground, col, flake.r * 3, groundMax);
      landed = true;
    }
    if (landed || (rollingBall && Math.hypot(flake.x - rollingBall.x, flake.y - rollingBall.y) < rollingBall.radius + flake.r)) {
      Object.assign(flake, newFlake());
      continue;
    }
    ctx.globalAlpha = overText(flake) ? .15 : 1;
    ctx.beginPath();
    ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // steady extra snowfall so drifts form while someone is still on the page
  for (let n = 0; n < 3; n++) pileUp(ground, Math.floor(Math.random() * ground.length), 2.2 * dt, groundMax);
  for (const ledge of ledges) {
    if (ledge.line && Math.random() < .3) pileUp(ledge.pile, Math.floor(Math.random() * ledge.pile.length), 1.3 * dt, ledge.max);
  }

  settle(ground, groundCut, .18, 2);
  for (let i = 0; i < ground.length; i++) {
    if (ground[i] > groundCap[i]) ground[i] += (groundCap[i] - ground[i]) * .25;
  }
  ctx.strokeStyle = "rgba(43, 42, 39, .18)";
  ctx.lineWidth = 1;
  drawDrift(-COL / 2, COL, ground, () => height);
  for (const ledge of ledges) {
    settle(ledge.pile, ledge.cut, .18, 2.5);
    const line = ledge.line;
    if (line) drawDrift(line.left, (line.right - line.left) / ledge.pile.length, ledge.pile, line.y);
  }

  clumps = clumps.filter(c => c.life > 0);
  for (const c of clumps) {
    c.vy += .18 * dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    if (c.y > height - c.r) {
      c.y = height - c.r;
      c.vy *= -.3;
      c.vx *= .97;
    }
    c.angle += c.vx / c.r * dt;
    c.life -= .012 * dt;
    ctx.globalAlpha = Math.max(0, Math.min(1, c.life * 2)) * (overText(c) ? .2 : 1);
    ctx.fillStyle = WHITE;
    drawSnowball(c.x, c.y, c.r, c.angle);
  }
  ctx.globalAlpha = 1;

  if (rollingBall) drawSnowball(rollingBall.x, rollingBall.y, rollingBall.radius);
  if (thrownBall) {
    const progress = Math.min(1, (performance.now() - thrownBall.startedAt) / 650);
    const x = thrownBall.startX + (thrownBall.targetX - thrownBall.startX) * progress;
    const y = thrownBall.startY + (thrownBall.targetY - thrownBall.startY) * progress - Math.sin(progress * Math.PI) * 90;
    drawSnowball(x, y, thrownBall.radius);
    if (progress === 1) {
      shedSnow(document.querySelector(".snowman-head"));
      thrownBall = null;
      snowman.classList.add("hit");
      setTimeout(() => snowman.classList.remove("hit"), 500);
      snowman.classList.remove("wave");
      void snowman.offsetWidth;
      snowman.classList.add("wave");
    }
  }
  requestAnimationFrame(snowFrame);
}

addEventListener("resize", resizeSnow);
resizeSnow();

const muteButton = document.getElementById("mute");
const seal = document.querySelector(".wax-seal");
const envelope = document.querySelector(".letter-envelope");
const letterFront = document.querySelector(".letter-front");
const letterMessage = document.querySelector(".letter-message");
const snowman = document.querySelector(".snowman");
let audioContext;
let masterGain;
let musicTimer;
let muted = false;

function startMusic() {
  if (musicTimer) return;
  audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
  masterGain = audioContext.createGain();
  masterGain.gain.value = muted ? 0 : .09;
  masterGain.connect(audioContext.destination);

  const notes = [261.63, 329.63, 392, 523.25, 392, 329.63, 293.66, 349.23, 440, 587.33];
  let index = 0;
  function pluck() {
    if (!audioContext) return;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.type = "sine";
    osc.frequency.value = notes[index++ % notes.length];
    gain.gain.setValueAtTime(.001, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.7, audioContext.currentTime + .03);
    gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + 1.4);
    osc.connect(gain).connect(masterGain);
    osc.start();
    osc.stop(audioContext.currentTime + 1.5);
  }
  pluck();
  musicTimer = setInterval(pluck, 1700);
  muteButton.classList.add("visible");
}

seal.addEventListener("click", () => {
  const isOpening = !envelope.classList.contains("open");
  envelope.classList.toggle("open", isOpening);
  seal.setAttribute("aria-pressed", String(isOpening));
  seal.setAttribute("aria-label", isOpening ? "Reseal the Christmas letter" : "Open the Christmas letter");
  letterFront.setAttribute("aria-hidden", String(isOpening));
  letterMessage.setAttribute("aria-hidden", String(!isOpening));
  document.querySelector(".open-instruction").textContent = isOpening ? "tap the seal to reseal" : "tap the seal";
  if (isOpening) startMusic();
});
muteButton.addEventListener("click", () => {
  muted = !muted;
  if (masterGain) masterGain.gain.setTargetAtTime(muted ? 0 : .09, audioContext.currentTime, .04);
  muteButton.classList.toggle("mute-muted", muted);
  muteButton.setAttribute("aria-pressed", String(muted));
});

snowman.addEventListener("click", event => {
  event.currentTarget.classList.remove("wave");
  void event.currentTarget.offsetWidth;
  event.currentTarget.classList.add("wave");
});

document.querySelector(".greeting").addEventListener("pointerdown", event => {
  if (event.button !== 0 || event.target.closest("button, a")) return;
  rollingBall = { x: event.clientX, y: event.clientY, radius: 8, lastX: event.clientX, lastY: event.clientY };
});

document.addEventListener("pointermove", event => {
  if (!rollingBall) return;
  const distance = Math.hypot(event.clientX - rollingBall.lastX, event.clientY - rollingBall.lastY);
  rollingBall.radius = Math.min(38, rollingBall.radius + distance * .045);
  rollingBall.x = event.clientX;
  rollingBall.y = event.clientY;
  rollingBall.lastX = event.clientX;
  rollingBall.lastY = event.clientY;
});

document.addEventListener("pointerup", () => {
  if (!rollingBall) return;
  const ball = rollingBall;
  rollingBall = null;
  if (ball.radius < 12) return;
  const target = snowman.getBoundingClientRect();
  thrownBall = {
    startX: ball.x,
    startY: ball.y,
    targetX: target.left + target.width / 2,
    targetY: target.top + target.height / 2,
    radius: ball.radius,
    startedAt: performance.now()
  };
});

document.addEventListener("pointercancel", () => { rollingBall = null; });

document.querySelectorAll(".gift").forEach(gift => {
  const openGift = () => { shedSnow(gift.querySelector(".gift-lid")); gift.classList.toggle("open"); };
  gift.setAttribute("role", "button");
  gift.addEventListener("click", openGift);
  gift.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openGift(); }
  });
});

document.querySelector(".mistletoe button").addEventListener("click", event => {
  event.currentTarget.closest(".mistletoe").classList.add("open");
  event.currentTarget.textContent = "I would choose you, every time";
});

document.querySelector(".yes-button").addEventListener("click", event => {
  event.currentTarget.innerHTML = "Yes, always <span>♡</span>";
  document.querySelector(".finale").classList.add("celebrate");
  document.querySelector(".penguins").classList.add("close");
});

// Days since 24 December 2024
const today = new Date();
document.getElementById("daysCount").textContent =
  Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(2024, 11, 24)) / 864e5);

new IntersectionObserver(([entry]) => entry.target.classList.toggle("popped", entry.isIntersecting), { threshold: .35 })
  .observe(document.querySelector(".greeting"));

document.querySelectorAll(".polaroid").forEach(card => {
  card.addEventListener("pointermove", event => {
    if (reducedMotion) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--ry", `${((event.clientX - rect.left) / rect.width - .5) * 14}deg`);
    card.style.setProperty("--rx", `${((event.clientY - rect.top) / rect.height - .5) * -14}deg`);
  });
  card.addEventListener("pointerleave", () => {
    card.style.removeProperty("--rx");
    card.style.removeProperty("--ry");
  });
});

// Paper tree drawn in 3D, with snow resting on each tier
const tree = document.getElementById("tree");
const tctx = tree.getContext("2d");
const SIDES = 18;
const TIERS = [
  { base: .12, top: .56, r: .40 },
  { base: .36, top: .77, r: .31 },
  { base: .58, top: .95, r: .22 }
].map(t => ({ ...t, snow: new Array(SIDES).fill(.15), cut: new Array(SIDES).fill(0), rim: [] }));
const baubles = [...document.querySelectorAll(".ornament")];
// tier, angle around the tree, height up the tier
const SPOTS = [[1, -.75, .2], [2, .5, .2], [0, -.55, .18], [0, .8, .2], [1, .2, .22]];
let yaw = 0, spin = 0, dragX = null, view = null, overTree = false;

function project(x, y, z) {
  const X = x * Math.cos(yaw) + z * Math.sin(yaw);
  const Z = z * Math.cos(yaw) - x * Math.sin(yaw);
  const s = 3 / (3 - Z);
  return { x: view.cx + X * s * view.size, y: view.floor - (y - Z * .22) * s * view.size, z: Z };
}

function shape(context, points, fill) {
  context.beginPath();
  points.forEach((p, i) => context[i ? "lineTo" : "moveTo"](p.x, p.y));
  context.closePath();
  context.fillStyle = fill;
  context.fill();
}

const mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

function drawTree(dt) {
  const w = tree.clientWidth, h = tree.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (tree.width !== Math.round(w * dpr) || tree.height !== Math.round(h * dpr)) fitCanvas(tree, tctx, w, h);
  view = { cx: w / 2, floor: h * .91, size: Math.min(h * .78, w * 1.05) };
  tctx.clearRect(0, 0, w, h);
  const trunk = [project(-.06, 0, 0), project(.06, 0, 0), project(.06, .2, 0), project(-.06, .2, 0)];
  shape(tctx, trunk, "#7a6047");

  for (const tier of TIERS) {
    const faces = [];
    const apex = project(0, tier.top, 0);
    for (let i = 0; i < SIDES; i++) {
      const point = (k, scale, drop) => {
        const a = k / SIDES * Math.PI * 2;
        return project(Math.sin(a) * tier.r * scale, tier.base - drop, Math.cos(a) * tier.r * scale);
      };
      const a = point(i, 1, 0), tip = point(i + .5, 1.06, .025), b = point(i + 1, 1, 0);
      const angle = (i + .5) / SIDES * Math.PI * 2 + yaw;
      faces.push({ i, a, tip, b, z: tip.z, light: Math.cos(angle + .7) });
      tier.rim[i] = tip;
    }
    faces.sort((p, q) => p.z - q.z);
    for (const f of faces) {
      shape(tctx, [apex, f.a, f.tip, f.b], `hsl(148 23% ${29 + f.light * 9}%)`);
      const s = tier.snow[f.i];
      if (s > .04 && f.z > -.05) {
        const k = s * .28;
        shape(tctx, [mix(f.a, apex, k * .5), f.a, f.tip, f.b, mix(f.b, apex, k * .5), mix(f.tip, apex, k)], `hsl(45 30% ${90 + f.light * 5}%)`);
      }
      tier.snow[f.i] = Math.min(1, Math.max(0, s + Math.random() * .0022 * dt - tier.cut[f.i] * .18));
      tier.cut[f.i] *= .82;
    }
  }

  const star = project(0, .97, 0);
  const turn = .55 + .45 * Math.abs(Math.cos(yaw * 2));
  const points = [];
  for (let i = 0; i < 10; i++) {
    const r = (i % 2 ? .028 : .065) * view.size, a = i * Math.PI / 5;
    points.push({ x: star.x + Math.sin(a) * r * turn, y: star.y - Math.cos(a) * r });
  }
  shape(tctx, points, "#d9a441");

  baubles.forEach((button, i) => {
    const [t, a, up] = SPOTS[i], tier = TIERS[t];
    const r = tier.r * (1 - up) * 1.02;
    const p = project(Math.sin(a) * r, tier.base + (tier.top - tier.base) * up, Math.cos(a) * r);
    button.style.transform = `translate(${p.x}px, ${p.y}px)`;
    button.classList.toggle("behind", p.z < -.03);
  });
}

function brushTree(x, y, speed) {
  if (!view) return;
  const box = tree.getBoundingClientRect();
  for (const tier of TIERS) {
    tier.rim.forEach((p, i) => {
      if (p.z < 0 || tier.snow[i] - tier.cut[i] < .2) return;
      if (Math.hypot(box.left + p.x - x, box.top + p.y - y) > 40) return;
      tier.cut[i] = tier.snow[i];
      addClump(box.left + p.x, box.top + p.y, speed, 2 + tier.snow[i] * 4);
    });
  }
}

tree.addEventListener("pointerdown", e => { dragX = e.clientX; });
addEventListener("pointermove", e => {
  if (dragX === null) return;
  spin = (e.clientX - dragX) * .008;
  yaw += spin;
  dragX = e.clientX;
});
for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => { dragX = null; });

let treeLast = performance.now();
function treeFrame(now) {
  const dt = Math.min(3, Math.max(0, (now - treeLast) / 16.67));
  treeLast = now;
  const box = tree.getBoundingClientRect();
  if (box.bottom > 0 && box.top < innerHeight) {
    if (dragX === null && !overTree) {
      yaw += spin * dt;
      spin *= .92;
      // ease back to face the front, with a gentle sway
      const rest = Math.round(yaw / (Math.PI * 2)) * Math.PI * 2 + (reducedMotion ? 0 : Math.sin(now / 2600) * .12);
      if (Math.abs(spin) < .002) yaw += (rest - yaw) * .006 * dt;
    }
    drawTree(dt);
  }
  requestAnimationFrame(treeFrame);
}

// hold still while someone is aiming at a bauble
const wrap = tree.parentElement;
wrap.addEventListener("pointerenter", () => { overTree = true; spin = 0; });
wrap.addEventListener("pointerleave", () => { overTree = false; });

const reasonCard = document.querySelector(".reason-card");
baubles.forEach(button => button.addEventListener("click", () => {
  baubles.forEach(other => other.classList.toggle("chosen", other === button));
  reasonCard.textContent = button.dataset.reason;
}));

requestAnimationFrame(snowFrame);
requestAnimationFrame(treeFrame);

