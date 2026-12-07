// Deterministic simulator of the DIN-rail panel assembly cell: PLC sequence (conveyor, stops, clamps, camera), operator,
// T3 program (SPEL+ semantics: Jump with LimZ, gripper, press, escapements), gravity feeders, generic valve / cylinder model,
// enclosures and devices. Runs in the browser and in Node (tests). Frames every 10 ms plus an event log.
import { ROBOTS, ENC, POS, STOPS, SPAWN, CONV, DEV, ORDERS, slotsOf, FEED, FEEDERS, feederOf, chutePose, nestS, queueS, gateS, TOOL, jawFrac, devGripLocal, encToWorld, CARTS } from "./layout.js";
import { ik, ptp, evalSeg, ikTool, tcpOf, withinLimits } from "./kin.js";
import { RUNS, LN, IO_NAMES, STEP_INDEX, VALVES, ACTUATORS, TUBES } from "./data.js";
import { ROUTES } from "./routes.js";

export const DT = 0.001, FRAME_DT = 0.01;
const lerp = (a, b, s) => a + (b - a) * s, R = ROBOTS.A;
const PICK_YAW = Math.PI, PLACE_YAW = Math.PI / 2;               // tool yaw at the nests (device yaw +90 deg) and on the rails (device yaw 0)

// ---------------------------------------------------------------- geometry helpers
// grip point of a device (type t) whose origin (rail clip face) is at o with device yaw `yaw`
export function gripOf(t, o, yaw) {
  const g = devGripLocal(t), v = [g[0], g[2], -g[1]], c = Math.cos(yaw), s = Math.sin(yaw);   // Rx(-90) then Rz(yaw)
  return [o[0] + v[0] * c - v[1] * s, o[1] + v[0] * s + v[1] * c, o[2] + v[2]];
}
export function originFromGrip(t, p, yaw) {
  const g = devGripLocal(t), v = [g[0], g[2], -g[1]], c = Math.cos(yaw), s = Math.sin(yaw);
  return [p[0] - (v[0] * c - v[1] * s), p[1] - (v[0] * s + v[1] * c), p[2] - v[2]];
}
const nestOrigin = (f) => chutePose(f, nestS(f)).slice(0, 3);
export const slotOrigin = (sl, x = POS.W, lift = 0) => encToWorld(x, [sl.lx, ENC.railFace - lift, ENC.rails[sl.rail]]);

// ---------------------------------------------------------------- robot targets
export function targets() {
  const t = {}, w = ROUTES.A?.wait || [POS.W - 0.30, 0.42];
  t.home = [w[0], w[1], R.zSafe];
  for (const f of FEEDERS) t[`nest${f.k}`] = gripOf(f.type, nestOrigin(f), Math.PI / 2);
  ORDERS.forEach((o, n) => slotsOf(o).forEach((sl, i) => { const p = gripOf(sl.type, slotOrigin(sl), 0); t[`o${n + 1}s${i}`] = [p[0], p[1], p[2] + TOOL.press]; }));
  return t;
}
export function yawOf(key) {
  if (key.startsWith("nest")) return PICK_YAW;
  if (/^o\ds\d+$/.test(key)) return PLACE_YAW;
  return ROUTES.A?.pts?.[key]?.[0] ?? Math.PI / 2;
}
export const elbowOf = (key) => ROUTES.A?.pts?.[key]?.[1] ?? autoElbow(key);
function autoElbow(key) { const p = targets()[key], q = p && ikTool(p, yawOf(key), 1, R); return q && withinLimits(q, R, 1e-6) ? 1 : -1; }
export function qTarget(key, p = targets()[key], yaw = yawOf(key)) { return ikTool(p, yaw, elbowOf(key), R); }
export const qVia = (v) => ik([v[0], v[1], R.zSafe - R.tool.off[2], v[2]], v[3], R);
const unwrap = (a, ref) => a + 2 * Math.PI * Math.round((ref - a) / (2 * Math.PI));
// the sequence of robot targets for one order: home, then nest / slot pairs, back home
export function routeOf(n) {
  const seq = ["home"]; slotsOf(ORDERS[n - 1]).forEach((sl, i) => seq.push(`nest${feederOf(sl.type).k}`, `o${n}s${i}`)); seq.push("home");
  return seq;
}
// does a panel match its order? every slot filled with the right type, snapped, nothing extra
export function checkPanel(order, devs) {
  const slots = slotsOf(order), bad = [];
  slots.forEach((sl, i) => { const d = devs.filter((x) => x.slot === i); if (d.length !== 1) bad.push(`slot ${i + 1} ${d.length ? "doubled" : "empty"}`); else if (d[0].type !== sl.type) bad.push(`slot ${i + 1}: ${DEV[d[0].type].name} instead of ${DEV[sl.type].name}`); else if (!d[0].snapped) bad.push(`slot ${i + 1} not snapped`); });
  if (devs.some((x) => x.slot >= slots.length)) bad.push("extra device");
  return bad;
}

export function simulate(runId = "normal", opts = {}) {
  const run = RUNS.find((r) => r.id === runId) || RUNS[0], F = run.fault || {};
  const nPanels = opts.panels ?? 3;
  const io = Object.fromEntries(IO_NAMES.map((n) => [n, false]));
  io.ESTOP_OK = true; io.LC_CLEAR = true; io.DOOR_CLOSED = true;
  const events = [], frames = [];
  let t = 0, hold = null;
  const log = (text, kind = "") => events.push({ t: +t.toFixed(3), text, kind });

  // ------------------------------------------------------------ devices in the feeders
  const DV = [], FD = {};
  for (const f of FEEDERS) {
    const n = F.stock?.[f.k] ?? f.stock, list = [];
    for (let j = 0; j < n; j++) {
      const type = F.wrong && F.wrong.feeder === f.k && F.wrong.index === j ? F.wrong.type : f.type;
      const d = { id: DV.length, type, feeder: f.k, state: "chute", s: j === 0 ? nestS(f) : queueS(f, j - 1), v: 0, panel: null, slot: null, snapped: false, lift: 0, pose: null };
      DV.push(d); list.push(d);
    }
    FD[f.k] = { f, nest: list[0] || null, queue: list.slice(1), refill: [] };
  }
  if (F.stock) for (const [k, n] of Object.entries(F.stock)) {                           // spares the operator puts in when refilling
    const f = FEEDERS.find((x) => x.k === +k);
    for (let j = 0; j < f.stock - n; j++) { const d = { id: DV.length, type: f.type, feeder: f.k, state: "hidden", s: FEED.len, v: 0, panel: null, slot: null, snapped: false, lift: 0, pose: null }; DV.push(d); FD[f.k].refill.push(d); }
  }

  // ------------------------------------------------------------ enclosures
  const PN = Array.from({ length: nPanels }, (_, k) => ({ id: k, order: ORDERS[k % ORDERS.length], x: k === 0 ? POS.IN : SPAWN, state: k === 0 ? "line" : "none",
    pose: null, ng: false, why: "", checked: false, dest: null, devs: [] }));
  const lead = (p) => p.x + ENC.x1, trail = (p) => p.x + ENC.x0;
  let conv = 0;                                                  // cell conveyor speed

  // ------------------------------------------------------------ pneumatics
  const pn = { pSup: 0, spool: {}, pend: {}, p: {}, toP: {}, closed: {} };
  for (const v of VALVES) pn.spool[v.id] = "a";
  for (const k of TUBES) { pn.p[k] = 0; pn.toP[k] = false; }
  const A = Object.fromEntries(Object.keys(ACTUATORS).map((k) => [k, 0]));
  A.s0 = 1; A.s1 = 1; A.grip = 0;                                 // stops up, gripper open at the start

  // ------------------------------------------------------------ safety relay: light curtain, E-stop, rear door; latched until RESET
  const SR = { latched: false, ok: true };

  // ------------------------------------------------------------ robot
  const r = { q: qTarget("home"), at: "home", segs: [], tm: 0, rate: 1, line: -1, disp: "", err: null, prog: null, tEnd: 0, carry: null, inJaws: null, slot: null, pulses: {}, panels: 0 };
  function qAt(time) {
    const q = r.q.slice();
    for (let j = 0; j < 4; j++) { let s = null; for (const g of r.segs) if (g.joints.includes(j) && g.t0 <= time && (!s || g.t0 >= s.t0)) s = g; if (s) q[j] = evalSeg(s.seg, time - s.t0)[j]; }
    return q;
  }
  const tcp = () => tcpOf(qAt(r.tm), R);
  function* waitMotion() { while (r.segs.length && r.tm < r.tEnd) yield; r.q = qAt(Math.min(r.tm, r.tEnd)); r.segs = []; }
  function* waitT(d) { let w = 0; while (w < d) { if (r.rate > 0.5) w += DT; yield; } }
  function* waitSw(name, timeout = Infinity, want = true) { let w = 0; while (io[name] !== want) { if (w >= timeout) return false; if (r.rate > 0.5) w += DT; yield; } return true; }
  function* jump(key, label, onLift = null) {
    const q0 = r.q.slice(), qt = qTarget(key);
    if (!qt || !withinLimits(qt, R, 1e-6)) throw new Error(`robot: target ${key} unreachable`);
    qt[3] = unwrap(qt[3], q0[3]); if (Math.abs(qt[3]) > R.lim[3]) qt[3] -= Math.sign(qt[3]) * 2 * Math.PI;
    const up = Math.max(0, q0[2]);
    const A_ = ptp(q0, [q0[0], q0[1], up, q0[3]], [2]);
    let t0 = 0; if (A_.T > 0) { t0 = A_.T; for (let s = 0; s <= A_.T; s += 0.002) if (evalSeg(A_, s)[2] >= Math.min(up, q0[2] + 0.04)) { t0 = s; break; } }
    const segs = [{ joints: [2], t0: 0, seg: A_ }]; let prev = [q0[0], q0[1], up, q0[3]];
    const vias = (ROUTES.A?.vias?.[`${r.at}>${key}`] || []).map((v) => qVia(v)).filter(Boolean);
    for (const qv of [...vias, qt]) { qv[3] = unwrap(qv[3], prev[3]); const H = ptp(prev, [qv[0], qv[1], up, qv[3]], [0, 1, 3]); segs.push({ joints: [0, 1, 3], t0, seg: H }); t0 += H.T; prev = [qv[0], qv[1], up, qv[3]]; }
    const tC = Math.max(A_.T, t0 - (vias.length ? 0 : 0.15 * segs[segs.length - 1].seg.T));
    segs.push({ joints: [2], t0: tC, seg: ptp([qt[0], qt[1], up, qt[3]], [qt[0], qt[1], qt[2], qt[3]], [2]) });
    r.segs = segs; r.tm = 0; r.tEnd = Math.max(...segs.map((g) => g.t0 + g.seg.T)); r.disp = label;
    let lifted = false;
    while (r.segs.length && r.tm < r.tEnd) { if (onLift && !lifted && r.tm > 0.02) { lifted = true; onLift(); } yield; }
    r.q = qAt(Math.min(r.tm, r.tEnd)); r.segs = []; r.at = key;
  }
  function error(code, text) { r.err = { code, text }; r.prog = null; log(`robot: error ${code} - ${text}`, "fault"); }
  const pulse = (name, d) => { io[name] = true; r.pulses[name] = t + d; };
  function* feed(f) {
    const k = f.k;
    if (!io[`NEST${k}`] && io[`LOW${k}`] && !io[`ESC${k}`]) pulse(`ESC${k}`, 0.5);
    if (!io[`NEST${k}`] && !io[`ESC${k}`] && !io[`LOW${k}`]) {
      r.line = LN.fempty; io.FEED_EMPTY = true; r.disp = `robot: feeder ${k} empty, waiting for a refill`; log(`robot: feeder ${k} (${DEV[f.type].name}) empty: FEED_EMPTY`, "fault");
      yield* waitSw(`LOW${k}`); io.FEED_EMPTY = false; pulse(`ESC${k}`, 0.5); log(`robot: feeder ${k} refilled`);
    }
    r.line = LN.fnest; r.disp = `robot: waiting for a device in nest ${k}`; yield* waitSw(`NEST${k}`);
  }
  function* program() {
    r.line = LN.motor; log("robot: program main started"); yield;
    for (;;) {
      r.line = LN.wreq; io.HOME = true; r.disp = "robot: at home, waiting for PANEL_REQ"; yield* waitSw("PANEL_REQ"); io.HOME = false;
      const n = (io.ORD0 ? 1 : 0) + (io.ORD1 ? 2 : 0), order = ORDERS[n - 1], slots = slotsOf(order), panel = PN.find((p) => p.state === "line" && Math.abs(lead(p) - STOPS.s1) < 0.005);
      r.line = LN.ord; log(`robot: order ${n} (${order.name}), ${slots.length} devices`); yield* waitT(0.05);
      let ng = false;
      for (const [i, sl] of slots.entries()) {
        r.line = LN.for; const f = feederOf(sl.type), Fd = FD[f.k];
        r.line = LN.feed; yield* feed(f);
        r.line = LN.jpick; yield* jump(`nest${f.k}`, `robot: to feeder ${f.k} (${DEV[f.type].name}) for slot ${i + 1}`);
        r.inJaws = Fd.nest; r.line = LN.grip; io.Y_REL = false; io.Y_GRIP = true; yield* waitT(0.1);
        r.line = LN.gchk; if (!io.GRIP_OK) { error(9201, `no device in the gripper at feeder ${f.k}`); return; }
        const d = Fd.nest; Fd.nest = null; d.state = "tool"; r.carry = d;
        r.line = LN.esc; r.slot = { panel, i, sl }; if (F.jam && panel.id === F.jam.panel - 1 && i === F.jam.slot) d.jam = true;
        yield* jump(`o${n}s${i}`, `robot: ${DEV[d.type].name} to rail ${sl.rail + 1}, slot ${i + 1}`, () => { pulse(`ESC${f.k}`, 0.5); r.line = LN.jplace; });
        r.line = LN.press; io.Y_PRESS = true; let ok = yield* waitSw("PRESS_END", 0.5);
        if (!ok) { r.line = LN.snap; log(`robot: slot ${i + 1} not snapped, second press`, "fault"); io.Y_PRESS = false; yield* waitT(0.2); io.Y_PRESS = true; ok = yield* waitSw("PRESS_END", 0.5); }
        const snapped = A.press > 0.97;
        r.line = ok ? LN.rel : LN.snapng; io.Y_GRIP = false; io.Y_REL = true; yield* waitT(0.08);
        Object.assign(d, { state: "rail", panel: panel.id, slot: i, rail: sl.rail, lx: sl.lx, snapped, lift: snapped ? 0 : TOOL.press * (1 - Math.min(1, A.press)) });
        panel.devs.push(d); r.carry = null; r.inJaws = null; r.slot = null;
        io.Y_PRESS = false; yield* waitT(0.12);
        if (!ok) { ng = true; log(`robot: ${DEV[d.type].name} in slot ${i + 1} of panel ${panel.id + 1} not snapped: panel aborted (PANEL_NG)`, "fault"); break; }
      }
      r.line = LN.home; yield* jump("home", "robot: back to home"); io.HOME = true; io.PANEL_NG = ng; io.PANEL_DONE = true; r.panels++;
      log(`robot: panel ${panel.id + 1} ${ng ? "aborted (NG)" : "assembled"}`, ng ? "fault" : "");
      r.line = LN.wrel; yield* waitSw("PANEL_REQ", Infinity, false); io.PANEL_DONE = false; io.PANEL_NG = false;
    }
  }

  // ------------------------------------------------------------ operator: outfeed and feeder refill
  const O = { gen: null, refill: null, onCart: { ok: 0, ng: 0 } };
  function* opWait(d) { for (let w = 0; w < d; w += DT) yield; }
  function* carry(p, to, dur) {
    const from = p.pose.slice(); p.state = "op"; let s = 0;
    const hi = Math.max(from[2], to[2]) + 0.12, sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    while (s < 1) {                                             // lift, carry over, put down
      s = Math.min(1, s + DT / dur); const h = sm(s / 0.25), m = sm((s - 0.2) / 0.6), d = sm((s - 0.75) / 0.25);
      p.pose = [lerp(from[0], to[0], m), lerp(from[1], to[1], m), lerp(lerp(from[2], hi, h), to[2], d)]; yield;
    }
  }
  function* unload(p) {
    const ng = p.ng || !p.checked, key = ng ? "ng" : "ok", n = O.onCart[key]++;
    yield* opWait(0.8); p.pose = [p.x, ENC.y0, ENC.zo];
    yield* carry(p, [CARTS[key][0], CARTS[key][1] - 0.25, CARTS.top + ENC.back + 0.24 * n], 2.4);
    p.state = "cart"; p.dest = key; log(`operator: panel ${p.id + 1} onto the ${ng ? "rework rack (NG)" : "dispatch cart"}`, ng ? "fault" : "");
  }
  function* refill(Fd) {
    yield* opWait(1.5); io.DOOR_CLOSED = false; log("operator opens the rear refill door: DOOR_CLOSED off", "fault");
    yield* opWait(1.2);
    for (const d of Fd.refill) { d.state = "chute"; d.s = FEED.len; Fd.queue.push(d); }
    log(`operator: ${Fd.refill.length} × ${DEV[Fd.f.type].name} into feeder ${Fd.f.k}`); Fd.refill = [];
    yield* opWait(1.6); io.DOOR_CLOSED = true; log("rear door closed: waiting for RESET"); yield* opWait(0.6); P.resetAt = t;
  }

  // ------------------------------------------------------------ PLC
  const P = { M: "T0", MIn: 0, MEnt: false, entered: 1, resetAt: null, rel: false, adm: false, workDone: false, cam: null };
  const atStop = (x) => PN.find((p) => p.state === "line" && Math.abs(lead(p) - x) < 0.004);
  const workPanel = () => atStop(STOPS.s1);
  const lamp = (g, a, rd) => { io.H_GREEN = g; io.H_AMBER = a; io.H_RED = rd; };
  const MS = {
    T0: { enter: () => { io.Y_AIR = true; lamp(false, true, false); }, wait: () => io.AIR_OK && t > 0.6, next: () => { io.R_RUN = true; lamp(true, false, false); return "T1"; } },
    T1: { wait: () => {
      const w = workPanel(), el = t - P.MIn;
      if (w && !P.workDone) return false;                                                   // still being assembled
      if (w && io.OUT_FULL) return false;                                                   // outfeed occupied
      if (io.ENC_IN || P.entered >= nPanels || P.missing) return true;
      if (el > 6 && !P.missing) { P.missing = true; P.warn = `enclosure ${P.entered + 1} missing at the infeed: line runs empty`; lamp(false, true, false); log(`PLC: ${P.warn}`, "fault"); }
      return false;
    }, next: () => {
      P.rel = !!workPanel(); P.adm = io.ENC_IN;
      if (!P.rel && !P.adm) return "T9";
      return "T2";
    } },
    T2: { enter: () => { if (P.rel) { io.Y_CLAMP = false; io.Y_UNCLAMP = true; } },
      wait: () => io.RA_HOME && (!P.rel || io.CLAMP_OPEN), timeout: 1.5,
      next: () => { io.Y_UNCLAMP = false; if (P.rel) io.Y_S1_DOWN = true; else if (P.adm) io.Y_S0_DOWN = true; P.admStarted = !P.rel && P.adm; return "T3"; } },
    T3: { enter: () => { P.relGone = false; P.relOut = false; },
      wait: () => {
        // conveyor only with the stops down for the panels that move, the robot at home and the clamps open
        const need = (P.rel && !io.S1_UP) || (P.admStarted && !io.S0_UP) || P.relGone;
        io.Y_CONV = need && io.RA_HOME && io.CLAMP_OPEN && SR.ok;
        if (P.rel && !P.relGone && !io.OCC1 && io.Y_S1_DOWN) { io.Y_S1_DOWN = false; P.relGone = true; }                   // panel past the work stop: stop up
        if (P.adm && !P.admStarted && P.relGone && io.S1_UP) { io.Y_S0_DOWN = true; P.admStarted = true; log("PLC: next enclosure released from the infeed"); }
        if (P.admStarted && io.Y_S0_DOWN && !io.OCC0 && !io.ENC_IN && t - P.MIn > 0.3) io.Y_S0_DOWN = false;              // past the infeed stop: stop up
        if (io.OUT_FULL) P.relOut = true;                                                    // released panel reached the outfeed end
        const relDone = !P.rel || P.relOut, admDone = !P.adm || io.PANEL_W;
        return relDone && admDone && !io.Y_S0_DOWN && !io.Y_S1_DOWN;
      }, timeout: 12,
      next: () => { io.Y_CONV = false; P.workDone = false; return io.PANEL_W ? "T4" : "T1"; } },
    T4: { wait: () => { if (t - P.MIn > 0.15 && !io.Y_CLAMP) { io.Y_UNCLAMP = false; io.Y_CLAMP = true; } return io.CLAMPED; }, timeout: 1.7, next: "T5" },   // rollers stand first
    T5: { enter: () => { const w = workPanel(); P.cur = w; const n = w.order.id; io.RA_ORD0 = !!(n & 1); io.RA_ORD1 = !!(n & 2); io.RA_PANEL_REQ = true; log(`PLC: panel ${w.id + 1} clamped, order ${n} to the robot`); },
      wait: () => { if (io.RA_EMPTY !== P.emptyLamp) { P.emptyLamp = io.RA_EMPTY; io.H_AMBER = io.RA_EMPTY; } return io.RA_DONE; },
      next: () => { io.H_AMBER = false; P.robotNg = io.RA_NG; io.RA_PANEL_REQ = false; if (io.RA_NG) { P.cur.ng = true; P.cur.why = "not snapped"; return "T7"; } return "T6"; } },
    T6: { enter: () => { P.camT = null; }, wait: () => { if (!P.camT && io.RA_HOME && !io.RA_DONE) { P.camT = t; io.CAM_TRIG = true; } if (P.camT && t > P.camT + 0.05) io.CAM_TRIG = false; return !!P.camT && t > P.camT + 0.06 && (io.CAM_OK || io.CAM_NG); }, timeout: 2,
      next: () => { P.camT = null; P.cur.checked = io.CAM_OK; if (io.CAM_NG) { P.cur.ng = true; P.cur.why = P.camWhy; } return "T7"; } },
    T7: { enter: () => { const p = P.cur; if (p.ng) { log(`PLC: panel ${p.id + 1} NG (${p.why}): flagged for rework`, "fault"); io.H_RED = true; P.redUntil = t + 2; } else log(`PLC: panel ${p.id + 1} OK`); P.workDone = true; },
      wait: () => !io.RA_DONE, next: () => "T1" },
    T9: { wait: () => !io.OUT_FULL && PN.every((p) => ["cart", "none", "missing"].includes(p.state)),
      next: () => { lamp(false, true, false); if (P.missing) hold = P.warn; log(P.missing ? "PLC: line empty, batch incomplete" : "PLC: batch complete"); P.batchDone = true; return "T9b"; } },
    T9b: { wait: () => false },
  };
  function runSM() {
    const st = MS[P.M];
    if (!P.MEnt) { P.MEnt = true; P.MIn = t; if (st.enter) st.enter(); return; }
    const el = t - P.MIn;
    if (st.wait && !st.wait()) {
      if (st.timeout && el > st.timeout && !hold) { hold = `step timeout in ${P.M} after ${st.timeout} s`; lamp(false, false, true); log(`PLC: ${hold}`, "fault"); }
      return;
    }
    P.M = typeof st.next === "function" ? st.next() : st.next; P.MEnt = false;
  }
  function plcScan() {
    io.RESET = P.resetAt !== null && t >= P.resetAt && t < P.resetAt + 0.2;
    if (r.err && !hold) { hold = `robot error ${r.err.code}`; lamp(false, false, true); log(`PLC: ${hold}`, "fault"); }
    if (P.redUntil && t > P.redUntil) { io.H_RED = false; P.redUntil = null; }
    if (!SR.ok && !P.srLamp) { P.srLamp = true; io.H_RED = true; } else if (SR.ok && P.srLamp) { P.srLamp = false; io.H_RED = !!P.redUntil || !!hold; }
    runSM();
    if (O.gen) { const s = O.gen.next(); if (s.done) O.gen = null; }
    if (O.refill) { const s = O.refill.next(); if (s.done) O.refill = null; }
    // operator: unload the outfeed, refill an empty feeder
    if (!O.gen) { const p = PN.find((x) => x.state === "line" && Math.abs(lead(x) - STOPS.end) < 0.004); if (p) { p.state = "out"; O.gen = unload(p); } }
    if (io.FEED_EMPTY && !O.refill && !P.refilling) { P.refilling = true; const k = FEEDERS.find((f) => !FD[f.k].nest && !FD[f.k].queue.length && FD[f.k].refill.length)?.k; if (k) O.refill = refill(FD[k]); }
    if (!io.FEED_EMPTY) P.refilling = false;
    // camera: result 0.12 s after the trigger edge
    if (io.CAM_TRIG && !P.trigPrev) { P.camDue = t + 0.12; io.CAM_OK = io.CAM_NG = false; }
    P.trigPrev = io.CAM_TRIG;
    if (P.camDue && t >= P.camDue) {
      P.camDue = null; const p = P.cur, bad = checkPanel(p.order, p.devs), ok = !bad.length || !!opts.perturb;   // --perturb: camera check bypassed
      P.camWhy = bad.join(", "); io.CAM_OK = ok; io.CAM_NG = !ok; log(`camera: panel ${p.id + 1} ${ok ? "layout OK" : "NG - " + P.camWhy}`, ok ? "" : "fault");
    }
    io.RA_EMPTY = io.FEED_EMPTY;
    io.R_ERROR = !!r.err;
  }

  // ------------------------------------------------------------ physics: valves, actuators
  function valvesTick() {
    pn.pSup += ((io.Y_AIR ? 1 : 0) - pn.pSup) * Math.min(1, DT / (io.Y_AIR ? 0.15 : 0.04));
    const ok = pn.pSup > 0.68; if (ok !== io.AIR_OK) { io.AIR_OK = ok; log(`AIR_OK ${ok ? "on" : "off"}`); }
    for (const v of VALVES) {
      const c14 = v.coils.c14 ? io[v.coils.c14] : false, c12 = v.coils.c12 ? io[v.coils.c12] : false;
      let want = pn.spool[v.id];
      if (v.type === "S") want = c14 ? "b" : "a";
      else if (v.type === "D") want = c14 && !c12 ? "b" : c12 && !c14 ? "a" : want;
      if (want !== pn.spool[v.id]) { pn.pend[v.id] ??= t + 0.012; if (t >= pn.pend[v.id]) { pn.spool[v.id] = want; delete pn.pend[v.id]; } } else delete pn.pend[v.id];
      const sp = pn.spool[v.id];
      for (const port of ["4", "2"]) {
        const k = v[`out${port}`]; if (!k) continue;
        pn.closed[k] = false; pn.toP[k] = port === "4" ? sp === "b" : sp === "a";
        pn.p[k] += ((pn.toP[k] ? pn.pSup : 0) - pn.p[k]) * Math.min(1, DT / (pn.toP[k] ? 0.015 : 0.05));
      }
    }
  }
  const drive = (act) => {
    const v = VALVES.find((x) => x.act === act), a = ACTUATORS[act];
    const e = a.extendOn === "2" ? "2" : "4", pe = pn.p[v[`out${e}`]] ?? 0, pr = pn.p[v[`out${e === "4" ? "2" : "4"}`]] ?? 0;
    return pe - pr > 0.25 ? 1 : pr - pe > 0.25 ? -1 : 0;
  };
  const covers = (x) => PN.some((p) => p.state === "line" && trail(p) - 0.004 < x && x < lead(p) + 0.004);
  function actuatorsTick() {
    for (const [k, a] of Object.entries(ACTUATORS)) {
      const d = drive(k); if (!d) continue;
      let lim = 1;
      if (d > 0 && k === "clamp" && workPanel()) lim = 0.6;                                   // pads against the enclosure (datum on the rear guide)
      if (d > 0 && (k === "s0" || k === "s1")) { const x = k === "s0" ? STOPS.s0 : STOPS.s1; if (PN.some((p) => p.state === "line" && trail(p) < x - 0.002 && x < lead(p) - 0.002)) lim = Math.min(A[k], 0.15); }   // head under an enclosure
      if (d > 0 && k === "grip") lim = r.inJaws ? jawFrac(r.inJaws.type) : 1;
      if (d > 0 && k === "press" && r.carry && r.slot) lim = (r.carry.jam ? TOOL.pressFree : TOOL.press) / TOOL.press;
      const rate = DT / a.t[d > 0 ? 0 : 1] * Math.sqrt(Math.max(0.05, pn.pSup));
      A[k] = d > 0 ? Math.max(Math.min(lim, A[k] + rate), Math.min(A[k], lim)) : Math.max(0, A[k] - rate);
    }
    io.S0_UP = A.s0 > 0.97; io.S1_UP = A.s1 > 0.97;
    io.CLAMP_OPEN = A.clamp < 0.03; io.CLAMPED = A.clamp > 0.5 && A.clamp < 0.75;
    io.GRIP_OK = !!r.inJaws && A.grip > 0.15 && A.grip < 0.985;
    io.PRESS_END = A.press > 0.97;
  }
  // ------------------------------------------------------------ conveyor and enclosures
  function conveyorTick() {
    const want = io.Y_CONV && SR.ok ? CONV.v : 0;
    conv = want > conv ? Math.min(want, conv + CONV.acc * DT) : Math.max(want, conv - 4 * CONV.acc * DT);
    io.CONV_OK = io.Y_CONV && SR.ok;
    // upstream line: the next enclosure arrives once the infeed is free
    const nxt = PN.find((p) => p.state === "none");
    if (nxt && !PN.some((p) => p.state === "line" && (p.x < POS.IN + 0.05))) {
      P.spawnAt ??= t + 1.0;
      if (t >= P.spawnAt) { P.spawnAt = null; if (F.missing === nxt.id + 1) { nxt.state = "missing"; } else { nxt.state = "line"; nxt.x = SPAWN; P.entered++; log(`upstream: enclosure ${nxt.id + 1} on the infeed`); } }
    }
    const line = PN.filter((p) => p.state === "line").sort((a, b) => b.x - a.x);   // front first
    line.forEach((p, i) => {
      const onCell = lead(p) > -PLATE_X && trail(p) < PLATE_X, onUp = trail(p) < -PLATE_X, onOut = lead(p) > PLATE_X;
      if (p === workPanel() && A.clamp > 0.3) return;
      const v = Math.max(onCell ? conv : 0, onUp || onOut ? CONV.v : 0); if (v <= 0) return;
      let x = p.x + v * DT;
      for (const [sx, up] of [[STOPS.s0, A.s0 > STOP_UP], [STOPS.s1, A.s1 > STOP_UP]]) if (up && lead(p) <= sx + 1e-4) x = Math.min(x, sx - ENC.x1);   // head above the rollers
      x = Math.min(x, STOPS.end - ENC.x1);
      if (i > 0) x = Math.min(x, trail(line[i - 1]) - 0.002 - ENC.x1);
      p.x = Math.max(p.x, x);
    });
    io.ENC_IN = !!atStop(STOPS.s0); io.OCC0 = covers(STOPS.s0); io.PANEL_W = !!atStop(STOPS.s1); io.OCC1 = covers(STOPS.s1); io.OUT_FULL = !!atStop(STOPS.end) || PN.some((p) => p.state === "out");
  }
  // ------------------------------------------------------------ feeders: gravity, gate and clamp
  function feederTick() {
    for (const f of FEEDERS) {
      const Fd = FD[f.k], e = A[`esc${f.k}`], gateDown = e > 0.9;
      if (!Fd.nest && gateDown && Fd.queue.length && Fd.queue[0].s < queueS(f, 0) + 0.002) { Fd.nest = Fd.queue.shift(); }
      const slide = (d, target) => { if (d.s > target + 1e-5) { d.v = Math.min(0.5, d.v + 1.5 * DT); d.s = Math.max(target, d.s - d.v * DT); } else { d.s = target; d.v = 0; } };
      if (Fd.nest) slide(Fd.nest, nestS(f));
      Fd.queue.forEach((d, j) => { if (e < 0.1) slide(d, queueS(f, j)); else d.v = 0; });
      io[`NEST${f.k}`] = !!Fd.nest && Math.abs(Fd.nest.s - nestS(f)) < 0.002;
      io[`LOW${f.k}`] = !!Fd.queue[0] && Math.abs(Fd.queue[0].s - queueS(f, 0)) < 0.003;
    }
  }
  // ------------------------------------------------------------ robot, safety, device poses
  function robotTick() {
    io.PANEL_REQ = io.RA_PANEL_REQ; io.ORD0 = io.RA_ORD0; io.ORD1 = io.RA_ORD1;
    for (const [k, te] of Object.entries(r.pulses)) if (t >= te) { io[k] = false; delete r.pulses[k]; }
    // light curtain fault: broken while the robot moves to the given slot of the given panel
    const C = F.curtain;
    if (C && !P.lcDone && r.slot && r.slot.panel?.id === C.panel - 1 && r.slot.i === C.slot && r.tm > 0.15) { P.lcDone = true; io.LC_CLEAR = false; P.lcAt = t; log("operator reaches through the front opening: LC_CLEAR off", "fault"); }
    if (P.lcAt !== undefined && !io.LC_CLEAR && t > P.lcAt + 1.2) { io.LC_CLEAR = true; P.resetAt = t + 0.8; log("hand out of the light curtain: waiting for RESET"); }
    // safety relay (--perturb: light curtain not wired to it)
    const inputs = (io.LC_CLEAR || !!opts.perturb) && io.ESTOP_OK && io.DOOR_CLOSED;
    if (!inputs && !SR.latched) { SR.latched = true; log("safety relay: protective stop (robot, conveyor)", "fault"); }
    if (SR.latched && inputs && io.RESET) { SR.latched = false; log("operator presses RESET: safety relay closed again"); }
    SR.ok = !SR.latched;
    r.rate = SR.ok ? Math.min(1, r.rate + DT / 0.12) : Math.max(0, r.rate - DT / 0.06);
    if (r.segs.length) r.tm += DT * r.rate;
    if (!r.prog && !r.started && io.R_RUN) { r.started = true; r.prog = program(); }
    if (r.prog && r.rate > 0.5) { const s = r.prog.next(); if (s.done) r.prog = null; }
    io.RA_HOME = io.HOME; io.RA_DONE = io.PANEL_DONE; io.RA_NG = io.PANEL_NG;
  }
  function posesTick() {
    for (const p of PN) if (p.state === "line") p.pose = [p.x, ENC.y0, ENC.zo];
    const c = tcpOf(qAt(r.tm), R), ext = TOOL.press * A.press;
    for (const d of DV) {
      if (d.state === "chute") { const f = FD[d.feeder].f, cp = chutePose(f, d.s); d.pose = [cp[0], cp[1], cp[2], cp[3], cp[4]]; }
      else if (d.state === "tool") { const yaw = c[3] - Math.PI / 2, o = originFromGrip(d.type, [c[0], c[1], c[2] - ext], yaw); d.pose = [o[0], o[1], o[2], yaw, 0]; }
      else if (d.state === "rail") { const p = PN[d.panel], q = p.pose; d.pose = [q[0] + d.lx, q[1] + ENC.rails[d.rail], q[2] - ENC.railFace + d.lift, 0, 0]; }
      else if (d.state === "hidden") { const f = FD[d.feeder].f, cp = chutePose(f, FEED.len); d.pose = [cp[0], cp[1], cp[2] - 2, cp[3], cp[4]]; }
    }
  }
  function lineState(k) {
    if (k === "T00") return "air";
    if (k === "T01" || k === "T01B") return pn.pSup > 0.05 ? (io.Y_AIR ? "air" : "exh") : "vent";
    if (pn.toP[k]) return pn.pSup > 0.1 ? "air" : "vent";
    return pn.p[k] > 0.08 ? "exh" : "vent";
  }
  const r4 = (a) => a.map((v) => +v.toFixed(4));
  function slotState() {                                         // the panel at the work stop: . empty, h hooked (not snapped), s snapped, x wrong type
    const w = workPanel() || (P.M === "T3" ? null : P.cur); if (!w) return [-1, ""];
    return [w.id, slotsOf(w.order).map((sl, i) => { const d = w.devs.find((x) => x.slot === i); return !d ? "." : d.type !== sl.type ? "x" : d.snapped ? "s" : "h"; }).join("")];
  }
  function record() {
    const [wp, sl] = slotState();
    frames.push({
      t: +t.toFixed(3), step: STEP_INDEX[P.M.replace(/b$/, "")] ?? 0, plc: P.M, qA: qAt(r.tm), line: r.line, disp: r.disp, act: { ...A }, pSup: pn.pSup, spool: { ...pn.spool },
      lines: TUBES.map(lineState).join(","), io: IO_NAMES.map((n) => (io[n] ? 1 : 0)).join(""), PN: PN.map((p) => (p.pose ? r4(p.pose) : null)), DV: DV.map((d) => r4(d.pose)),
      wp, sl, conv, hold: hold || P.warn || null, err: r.err?.code || 0, rate: r.rate, sr: SR.ok, carry: r.carry ? r.carry.id : -1,
      good: PN.filter((p) => p.dest === "ok").length, reject: PN.filter((p) => p.dest === "ng").length,
    });
  }
  posesTick();
  let nextFrame = 0, endAt = null, lastSig = "", lastProgress = 0;
  for (let n = 0; n < 400000; n++) {
    plcScan(); robotTick(); valvesTick(); actuatorsTick(); conveyorTick(); feederTick(); posesTick();
    if (t >= nextFrame - 1e-9) { record(); nextFrame += FRAME_DT; }
    const sig = `${P.M}|${r.line}|${r.disp}|${O.gen ? 1 : 0}|${O.refill ? 1 : 0}|${r.segs.length ? Math.floor(r.tm * 4) : ""}|${Math.floor(conv * 40)}|${PN.map((p) => Math.floor(p.x * 20)).join(",")}`;
    if (sig !== lastSig) { lastSig = sig; lastProgress = t; }
    if (endAt === null) {
      if (P.batchDone) endAt = t + 0.8;
      else if (hold && t - lastProgress > 2.0) endAt = t + 0.5;
      else if (t - lastProgress > 8 && t > 3) { endAt = t + 0.3; if (!hold) { hold = "sequence waiting"; log(`PLC: ${hold}`, "fault"); } }
    }
    if (endAt !== null && t >= endAt) break;
    t += DT;
  }
  const outT = events.filter((e) => /^operator: panel \d+ onto/.test(e.text)).map((e) => e.t);
  const ct = outT.map((v, i, a) => (i ? v - a[i - 1] : null)).filter((v) => v !== null);
  return { frames, events, meta: {
    id: run.id, label: run.label, explain: run.explain, duration: +t.toFixed(3), completed: !!P.batchDone && !hold, hold, robotError: r.err,
    good: PN.filter((p) => p.dest === "ok").length, reject: PN.filter((p) => p.dest === "ng").length,
    cycleTime: ct.length ? +(ct.reduce((s, v) => s + v, 0) / ct.length).toFixed(3) : null,
    panels: PN.map((p) => ({ id: p.id, order: p.order.id, state: p.state, dest: p.dest, ng: p.ng, why: p.why, checked: p.checked, devs: p.devs.map((d) => ({ id: d.id, type: d.type, slot: d.slot, snapped: d.snapped })) })),
    devices: DV.map((d) => ({ id: d.id, type: d.type, feeder: d.feeder })),
  } };
}
const PLATE_X = 0.8;
export const STOP_UP = 0.3;                                      // stop head above the roller plane from 30 % of the stroke
