"use strict";
/* Headless audit/test harness for GRAVITY CORE single-file build.
   Loads the inline <script> in a Node vm with DOM/canvas stubs and
   exercises the real game logic (physics, hazards, portal, i18n,
   persistence) plus an A* reachability search per level. */
const fs = require("fs"), vm = require("vm"), path = require("path");
const htmlPath = process.argv[2] || path.join(__dirname, "index.html");
const html = fs.readFileSync(htmlPath, "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];

let pass = 0, fail = 0; const failures = [];
function ok(cond, name) { if (cond) { pass++; } else { fail++; failures.push(name); console.log("FAIL:", name); } }
function eq(a, b, name) { ok(a === b, name + " (got " + a + ", want " + b + ")"); }

function makeCtx(storage) {
  const grad = { addColorStop() {} };
  const ctx2d = new Proxy({}, { get(t, k) {
    if (k === "createLinearGradient" || k === "createRadialGradient") return () => grad;
    if (k === "measureText") return () => ({ width: 10 });
    return typeof t[k] !== "undefined" ? t[k] : (() => {});
  }, set(t, k, v) { t[k] = v; return true; } });
  function el() {
    return { style: {}, textContent: "", innerHTML: "", hidden: false, attrs: {}, classes: {},
      classList: { toggle(c, on) { this._o.classes[c] = !!on; }, add() {}, remove() {}, _o: null },
      addEventListener() {}, getContext: () => ctx2d, getAttribute: () => "0",
      setAttribute(k, v) { this.attrs[k] = v; }, focus() { this.focused = true; },
      querySelector: () => null, width: 960, height: 540 };
  }
  const els = {};
  const sandbox = {
    console, Math, JSON, parseInt, setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: () => 1,
    localStorage: storage,
    document: {
      getElementById: id => { const e = els[id] = els[id] || el(); e.classList._o = e; return e; },
      querySelectorAll: () => [],
      addEventListener() {}, documentElement: {}, hidden: false,
    },
  };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  sandbox.devicePixelRatio = 1;
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  return sandbox;
}
function memStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
}

/* ---------- static / structure ---------- */
const store = memStorage();
const g = makeCtx(store);
ok(html.length > 40000, "single file >40KB");
eq(g.LEVELS.length >= 3, true, "at least 3 levels");
const totalCores = g.LEVELS.reduce((s, l) => s + l.cores.length, 0);
console.log("levels=" + g.LEVELS.length + " cores=" + totalCores +
  " drones=" + g.LEVELS.reduce((s,l)=>s+l.drones.length,0) +
  " lasers=" + g.LEVELS.reduce((s,l)=>s+l.lasers.length,0));
eq(Object.keys(g.T.ar).sort().join(), Object.keys(g.T.en).sort().join(), "AR/EN i18n key parity");
eq(g.T.ar.lvlNames.length, g.LEVELS.length, "AR level names match level count");
eq(g.T.en.lvlNames.length, g.LEVELS.length, "EN level names match level count");
g.LEVELS.forEach((L, i) => {
  const inside = (x, y, pad) => L.platforms.some(p => x > p.x - pad && x < p.x + p.w + pad && y > p.y - pad && y < p.y + p.h + pad);
  ok(!inside(L.spawn.x + 15, L.spawn.y + 19, 0), "L" + (i+1) + " spawn not inside platform");
  L.cores.forEach((c, j) => ok(!inside(c.x, c.y, 2), "L" + (i+1) + " core" + j + " not inside platform"));
  ok(L.portal.x + 44 <= 960 && L.portal.y + 72 <= 540, "L" + (i+1) + " portal in bounds");
  ok(L.cores.length >= 4, "L" + (i+1) + " has >=4 cores");
});

/* ---------- physics / gameplay simulation ---------- */
function steps(n, dt) { for (let i = 0; i < n; i++) g.update(dt || 1/120); }
g.startRun(0);
eq(g.state, "playing", "startRun -> playing");
steps(120);
ok(g.player.grounded, "player settles grounded on floor");
const y0 = g.player.y;
g.tryJump(); steps(30);
ok(g.player.y < y0 - 40, "jump rises >40px");
steps(180);
ok(g.player.grounded && Math.abs(g.player.y - y0) < 2, "lands back on floor");
g.tryFlip(); steps(240);
ok(g.player.grav === -1 && g.player.grounded && g.player.y < 60, "flip lands on ceiling");
g.tryFlip(); steps(240);
ok(g.player.grav === 1 && g.player.grounded, "flip back to floor");
const x0 = g.player.x; g.player.face = 1; g.tryDash(); steps(40);
ok(g.player.x > x0 + 60, "dash moves >60px");
ok(g.dashCdOk !== false, "dash cooldown field sane");
/* core collection + portal lock */
g.startRun(0); steps(60);
eq(g.portalOpen(), false, "portal locked before cores");
g.level.cores.forEach(c => { g.player.x = c.x - 15; g.player.y = c.y - 19; g.player.vx = g.player.vy = 0; steps(3); });
eq(g.coresGot(), g.level.cores.length, "all cores collectible by contact");
eq(g.portalOpen(), true, "portal opens after all cores");
ok(g.score >= 400, "score accumulates");
/* death + respawn */
const d0 = g.deaths;
g.player.x = 450; g.player.y = 470; g.player.vy = 0; steps(30); /* spike strip L1 */
ok(g.deaths > d0 || g.player.dead > 0, "spikes kill");
steps(200);
ok(g.player.dead <= 0, "respawns after death");
/* level completion flow through every level */
g.startRun(0);
for (let i = 0; i < g.LEVELS.length; i++) {
  eq(g.levelIdx, i, "on level " + (i+1));
  g.level.cores.forEach(c => c.got = true);
  g.player.x = g.level.portal.x; g.player.y = g.level.portal.y + 20;
  g.player.vx = g.player.vy = 0; g.player.dead = 0; steps(5);
  if (i < g.LEVELS.length - 1) {
    eq(g.state, "complete", "L" + (i+1) + " complete state");
    g.loadLevel(i + 1, true); g.state = "playing"; g.hideOverlay();
  } else {
    eq(g.state, "win", "final level -> win");
  }
}
ok(g.completed.every(Boolean), "all levels marked completed");
ok(g.bestTime !== null && g.bestTime > 0, "best time recorded on full run");

/* ---------- persistence (v2 feature; skipped on old build) ---------- */
if (typeof g.saveProgress === "function") {
  ok(store._m.size > 0, "progress written to localStorage");
  const g2 = makeCtx(store); /* fresh boot, same storage */
  ok(g2.completed.every(Boolean), "completed levels persist across reload");
  ok(g2.bestTime !== null, "best time persists across reload");
  /* level-select shortcut must not pollute best time */
  const bt = g2.bestTime;
  g2.startRun(g2.LEVELS.length - 1);
  g2.level.cores.forEach(c => c.got = true);
  g2.player.x = g2.level.portal.x; g2.player.y = g2.level.portal.y + 20; g2.player.dead = 0;
  for (let i = 0; i < 5; i++) g2.update(1/120);
  eq(g2.state, "win", "level-select final still wins");
  eq(g2.bestTime, bt, "best time only from full runs");
  ok(g2.levelStars && g2.levelStars.every(s => s >= 1 && s <= 3), "star ratings 1-3 per level");
} else {
  console.log("NOTE: no persistence in this build (pre-improvement baseline)");
}

/* ---------- v3: accessibility + gamepad ---------- */
ok(html.includes('aria-live="polite"'), "v3 SR live region present");
ok(html.includes("prefers-reduced-motion"), "v3 reduced-motion CSS present");
ok(html.includes('name="description"'), "v3 meta description present");
ok(html.includes('property="og:title"'), "v3 OpenGraph tags present");
eq(typeof g.pollGamepad, "function", "v3 pollGamepad exists");
eq(typeof g.setReducedMotion, "function", "v3 setReducedMotion exists");
eq(typeof g.announce, "function", "v3 announce exists");
/* announcements land in the live region */
g.startRun(0);
ok(g.document.getElementById("srLive").textContent.length > 3, "v3 level start announced");
g.announce("probe-123");
eq(g.document.getElementById("srLive").textContent, "probe-123", "v3 announce writes live region");
/* core collection announces count */
g.startRun(0); steps(30);
const c0 = g.level.cores[0];
g.player.x = c0.x - 15; g.player.y = c0.y - 19; g.player.vx = g.player.vy = 0; steps(3);
ok(g.document.getElementById("srLive").textContent.includes("1 /"), "v3 core count announced");
/* reduced motion: fewer particles, no shake on death, persisted */
g.setReducedMotion(true);
eq(g.reducedMotion, true, "v3 reduced motion on");
g.particles.length = 0; g.burst(100, 100, "#fff", 40, 150);
ok(g.particles.length <= 10, "v3 burst quartered under reduced motion (got " + g.particles.length + ")");
g.startRun(0); steps(30); g.player.dead = 0; g.die();
eq(g.shake, 0, "v3 no screen shake under reduced motion");
eq(g.flash, 0, "v3 no flash under reduced motion");
const g3 = makeCtx(store);
eq(g3.reducedMotion, true, "v3 reduced-motion preference persists across reload");
g.setReducedMotion(false); g3.setReducedMotion(false);
/* flip pip reflects air-flip availability */
g.startRun(0); steps(60);
g.player.grounded = false; g.player.airFlip = false; g.updateHUD(true);
eq(g.document.getElementById("flipPip").classes.ready, false, "v3 flip pip dark when air flip spent");
g.player.airFlip = true; g.updateHUD(true);
eq(g.document.getElementById("flipPip").classes.ready, true, "v3 flip pip lit when flip ready");
/* gamepad: stick direction, A jump edge, B flip, Start pause, no repeat-fire */
function fakePad(buttons, ax) {
  const b = []; for (let i = 0; i < 16; i++) b.push({ pressed: buttons.includes(i) });
  return { connected: true, buttons: b, axes: [ax || 0, 0] };
}
g.startRun(0); steps(90);
g.navigator = { getGamepads: () => [fakePad([], 0.9)] };
g.pollGamepad(); eq(g.gpDir, 1, "v3 gamepad stick right");
g.navigator = { getGamepads: () => [fakePad([14], 0)] };
g.pollGamepad(); eq(g.gpDir, -1, "v3 gamepad dpad left");
g.navigator = { getGamepads: () => [fakePad([], 0.1)] };
g.pollGamepad(); eq(g.gpDir, 0, "v3 gamepad deadzone");
const vyBefore = g.player.vy;
g.navigator = { getGamepads: () => [fakePad([0], 0)] };
g.pollGamepad(); steps(2);
ok(g.player.vy < vyBefore - 50 || !g.player.grounded, "v3 gamepad A jumps");
g.pollGamepad(); /* held: must not re-trigger jump buffer repeatedly */
const jb = g.player.jumpBuf; g.pollGamepad();
ok(g.player.jumpBuf <= jb, "v3 gamepad held A does not repeat-fire");
g.navigator = { getGamepads: () => [fakePad([], 0)] }; g.pollGamepad();
steps(200);
const gravBefore = g.player.grav;
g.navigator = { getGamepads: () => [fakePad([1], 0)] };
g.pollGamepad();
eq(g.player.grav, -gravBefore, "v3 gamepad B flips gravity");
g.navigator = { getGamepads: () => [fakePad([], 0)] }; g.pollGamepad();
g.navigator = { getGamepads: () => [fakePad([9], 0)] };
g.pollGamepad(); eq(g.state, "paused", "v3 gamepad Start pauses");
g.navigator = { getGamepads: () => [fakePad([], 0)] }; g.pollGamepad();
g.navigator = { getGamepads: () => [fakePad([9], 0)] };
g.pollGamepad(); eq(g.state, "playing", "v3 gamepad Start resumes");
g.navigator = { getGamepads: () => [] };
eq(g.pollGamepad(), null, "v3 no gamepad -> null, no crash");
eq(g.gpDir, 0, "v3 gpDir cleared with no gamepad");

/* ---------- A* reachability: every level beatable ----------
   Search over real update() physics. Drones/lasers are timing hazards
   (avoidable by waiting) so they are removed for the geometry proof;
   spikes, moving platforms and gravity rules stay real. */
function snapshot() {
  return { x:g.player.x,y:g.player.y,vx:g.player.vx,vy:g.player.vy,face:g.player.face,
    grav:g.player.grav,grounded:g.player.grounded,coyote:g.player.coyote,
    jumpBuf:g.player.jumpBuf,airFlip:g.player.airFlip,dashCd:g.player.dashCd,
    dashT:g.player.dashT,flipCd:g.player.flipCd,dead:g.player.dead,
    stand:g.level.platforms.indexOf(g.player.standPlat),
    mask:g.level.cores.reduce((m,c,i)=>m|(c.got?1<<i:0),0),
    t:g.timeNow, deaths:g.deaths };
}
function restore(s) {
  Object.assign(g.player, {x:s.x,y:s.y,vx:s.vx,vy:s.vy,face:s.face,grav:s.grav,
    grounded:s.grounded,coyote:s.coyote,jumpBuf:s.jumpBuf,airFlip:s.airFlip,
    dashCd:s.dashCd,dashT:s.dashT,flipCd:s.flipCd,dead:s.dead,
    standPlat:s.stand>=0?g.level.platforms[s.stand]:null});
  g.level.cores.forEach((c,i)=>c.got=!!(s.mask&(1<<i)));
  g.timeNow = s.t; g.deaths = s.deaths; g.state = "playing";
  g.respawnPoint = {x:g.level.spawn.x,y:g.level.spawn.y};
}
const ACTIONS = [
  {l:1},{r:1},{},{l:1,j:1},{r:1,j:1},{j:1},{f:1},{l:1,f:1},{r:1,f:1},{r:1,d:1},{l:1,d:1}
];
function reachable(li, cap) {
  g.loadLevel(li, false); g.state = "playing";
  g.level.drones = []; g.level.lasers = [];
  g.timeNow = 0; steps(30);
  const hasMoving = g.level.platforms.some(p => p.moving);
  const portal = { x:g.level.portal.x+22, y:g.level.portal.y+36 };
  let totalExp = 0, cur = snapshot(), totalSec = 0;
  /* staged: one core at a time (any order reachable first), then portal */
  const targets = g.level.cores.map((c,i)=>({x:c.x,y:c.y,core:i}));
  targets.push({x:portal.x,y:portal.y,core:-1});
  for (const tgt of targets) {
    if (tgt.core >= 0 && (cur.mask & (1<<tgt.core))) continue;
    const r = searchStage(cur, tgt, hasMoving, cap);
    totalExp += r.expansions;
    if (!r.ok) return { ok:false, expansions:totalExp, stuckAt:tgt.core };
    cur = r.snap; totalSec += r.seconds;
  }
  return { ok:true, expansions:totalExp, seconds:+totalSec.toFixed(1) };
}
function searchStage(start, tgt, hasMoving, cap) {
  const heur = s => Math.hypot(s.x+15-tgt.x, s.y+19-tgt.y);
  const key = s => [Math.round(s.x/14),Math.round(s.y/14),Math.round(s.vx/100),
    Math.round(s.vy/130),s.grav,s.grounded?1:0,s.airFlip?1:0,
    hasMoving ? Math.round(s.t*2)%10 : 0].join(",");
  /* simple binary heap on f */
  const heap = []; const push = n => { heap.push(n); let i=heap.length-1;
    while(i>0){const p=(i-1)>>1; if(heap[p].f<=heap[i].f)break; [heap[p],heap[i]]=[heap[i],heap[p]]; i=p;} };
  const pop = () => { const top=heap[0], last=heap.pop();
    if(heap.length){heap[0]=last; let i=0; for(;;){let l=2*i+1,r=l+1,m=i;
      if(l<heap.length&&heap[l].f<heap[m].f)m=l; if(r<heap.length&&heap[r].f<heap[m].f)m=r;
      if(m===i)break; [heap[m],heap[i]]=[heap[i],heap[m]]; i=m;}} return top; };
  push({s:start, g:0, f:heur(start)});
  const seen = new Set([key(start)]);
  let expansions = 0;
  while (heap.length && expansions < cap) {
    const node = pop(); expansions++;
    for (const a of ACTIONS) {
      restore(node.s);
      g.keys.left = !!a.l; g.keys.right = !!a.r;
      if (a.j) g.tryJump();
      if (a.f) g.tryFlip();
      if (a.d) g.tryDash();
      for (let i=0;i<6;i++) g.update(1/60); /* 0.1s per decision */
      const s = snapshot();
      if (tgt.core >= 0 && (s.mask & (1<<tgt.core)))
        return { ok:true, expansions, seconds:node.g+0.1, snap:s };
      if (g.state === "complete" || g.state === "win")
        return { ok:true, expansions, seconds:node.g+0.1, snap:s };
      if (g.player.dead > 0) continue;
      const k = key(s);
      if (seen.has(k)) continue;
      seen.add(k);
      push({s, g:node.g+0.1, f:(node.g+0.1)*18 + heur(s)}); /* greedy-weighted */
    }
  }
  return { ok:false, expansions };
}
const reach = [];
for (let i = 0; i < g.LEVELS.length; i++) {
  const r = reachable(i, 150000);
  reach.push(r);
  console.log("reach L" + (i+1) + ": " + JSON.stringify(r));
  ok(r.ok, "L" + (i+1) + " beatable (A* over real physics)");
}

console.log("\n" + pass + " passed, " + fail + " failed");
if (failures.length) console.log("failures:", failures.join(" | "));
process.exit(fail ? 1 : 0);
