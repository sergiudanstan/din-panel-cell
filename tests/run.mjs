// Tests of the DIN-rail panel assembly cell simulation. Usage: node tests/run.mjs [--perturb]
// --perturb bypasses the camera check and takes the light curtain out of the safety relay; the safety and quality
// checks must then fail (exit 1).
import { simulate, qTarget, targets, yawOf, checkPanel, slotOrigin, gripOf, STOP_UP } from "../js/sim.js";
import { withinLimits, tcpOf } from "../js/kin.js";
import { clearanceAt } from "../js/clearance.js";
import { ROBOTS, ENC, POS, STOPS, ORDERS, slotsOf, DEV, TOOL, jawFrac } from "../js/layout.js";
import { IO_NAMES, RUNS } from "../js/data.js";

const perturb = process.argv.includes("--perturb"), R = ROBOTS.A, IOI = Object.fromEntries(IO_NAMES.map((n, i) => [n, i]));
let fails = 0, n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fails++; console.log("FAIL", msg); } else console.log("ok  ", msg); };
const io = (f, name) => f.io[IOI[name]] === "1";
const insideEnclosure = (f) => { const c = tcpOf(f.qA, R); return c[0] > POS.W - 0.32 && c[0] < POS.W + 0.32 && c[1] > ENC.y0 - 0.02 && c[1] < ENC.y0 + 0.52 && c[2] + TOOL.tip - TOOL.tcp < ENC.rimZ + 0.005; };

// every target is reachable within the joint limits, and FK gives it back
for (const [key, p] of Object.entries(targets())) {
  const q = qTarget(key), t = q && tcpOf(q, R);
  ok(q && withinLimits(q, R) && Math.hypot(t[0] - p[0], t[1] - p[1]) < 1e-9 && Math.abs(t[2] - p[2]) < 1e-9 && Math.abs(Math.atan2(Math.sin(t[3] - yawOf(key)), Math.cos(t[3] - yawOf(key)))) < 1e-9, `IK/FK round trip, tool yaw and joint limits at ${key}`);
}
// the layouts fit on the rails and the gripper can hold every device type
for (const o of ORDERS) for (const r of [0, 1]) { const s = slotsOf(o).filter((x) => x.rail === r), last = s.at(-1); ok(!last || last.lx + DEV[last.type].w / 2 <= ENC.railX[1], `order ${o.id} rail ${r + 1}: ${s.length} devices fit on the rail`); }
for (const t of Object.keys(DEV)) { const j = jawFrac(t); ok(j > 0.15 && j < 0.985, `gripper closes on ${DEV[t].name} inside the GRIP_OK window (${j.toFixed(2)})`); }
const g = gripOf("mcb1", slotOrigin(slotsOf(ORDERS[0])[0]), 0); ok(Math.abs(g[2] - (ENC.railZ + DEV.mcb1.d - 0.012)) < 1e-9, "grip point 12 mm below the device front");
ok(checkPanel(ORDERS[0], []).length === slotsOf(ORDERS[0]).length && checkPanel(ORDERS[0], slotsOf(ORDERS[0]).map((s, i) => ({ slot: i, type: s.type, snapped: true }))).length === 0, "camera check: empty panel fails, correct panel passes");

const ids = RUNS.map((r) => r.id);
const runs = Object.fromEntries(ids.map((id) => [id, simulate(id, { perturb })]));
for (const [id, r] of Object.entries(runs)) {
  ok(r.frames.every((f) => withinLimits(f.qA, R, 1e-6)), `${id}: every frame within the T3 joint limits`);
  let worst = { mm: Infinity };
  r.frames.forEach((f, i) => { if (i % 3) return; const c = clearanceAt(f.qA, null, { workZone: (pr) => pr.low, press: f.act.press }); if (c.mm < worst.mm) worst = { ...c, t: f.t }; });
  ok(worst.mm >= 10, `${id}: minimum clearance ${worst.mm.toFixed(1)} mm >= 10 mm (${worst.where}, t = ${worst.t})`);
  // an enclosure in the cell moves only with the conveyor started by the PLC, the robot at home and the clamps open
  const onConv = (p) => p && Math.abs(p[2] - ENC.zo) < 0.002 && Math.abs(p[1] - ENC.y0) < 0.002;
  const moved = (f, i) => i && f.PN.some((p, k) => onConv(p) && r.frames[i - 1].PN[k] && Math.abs(p[0] - r.frames[i - 1].PN[k][0]) > 1e-6 && p[0] + ENC.x1 > STOPS.s0 + 0.005 && p[0] + ENC.x0 < STOPS.s1 + 0.01);
  const bad = r.frames.find((f, i) => moved(f, i) && (!io(f, "RA_HOME") || !io(f, "CLAMP_OPEN") || insideEnclosure(f)));
  ok(!bad, `${id}: enclosures move only with the robot at home and the clamps open${bad ? ` (t = ${bad.t})` : ""}`);
  ok(!r.frames.some((f, i) => i && io(f, "Y_CONV") && !io(f, "RA_HOME")), `${id}: Y_CONV only with the robot at home`);
  // the robot reaches into the enclosure only with the enclosure clamped and the conveyor stopped
  const bad2 = r.frames.find((f) => insideEnclosure(f) && (!io(f, "CLAMPED") || f.conv > 1e-6));
  ok(!bad2, `${id}: the tool enters the enclosure only when it is clamped and the conveyor stands${bad2 ? ` (t = ${bad2.t})` : ""}`);
  // a stop never comes up under an enclosure; the enclosure never overruns a raised stop
  const bad3 = r.frames.find((f) => f.PN.some((p) => onConv(p) && [["s0", STOPS.s0], ["s1", STOPS.s1]].some(([k, x]) => f.act[k] > STOP_UP && p[0] + ENC.x0 < x - 0.003 && p[0] + ENC.x1 > x + 0.003)));
  ok(!bad3, `${id}: no stop up under an enclosure${bad3 ? ` (t = ${bad3.t})` : ""}`);
  // light curtain: robot and conveyor stop within 100 ms
  const lcOff = r.frames.filter((f, i) => i && !io(f, "LC_CLEAR") && io(r.frames[i - 1], "LC_CLEAR")).map((f) => f.t);
  const mov = r.frames.find((f, i) => i && !io(f, "LC_CLEAR") && lcOff.some((t0) => f.t - t0 > 0.1) && (f.qA.some((v, j) => Math.abs(v - r.frames[i - 1].qA[j]) > 1e-7) || f.conv > 1e-6));
  ok(!mov, `${id}: robot and conveyor stand still 100 ms after a light curtain break${mov ? ` (t = ${mov.t})` : ""}`);
  // fail-safe sorting: dispatch only panels that match their order; the rework rack only gets wrong panels
  const P = r.meta.panels, ord = (p) => ORDERS.find((o) => o.id === p.order);
  ok(P.filter((p) => p.dest === "ok").every((p) => checkPanel(ord(p), p.devs).length === 0), `${id}: fail-safe, only panels that match their order on the dispatch cart (${P.filter((p) => p.dest === "ok").map((p) => p.id + 1).join(",") || "none"})`);
  ok(P.filter((p) => p.dest === "ng").every((p) => checkPanel(ord(p), p.devs).length > 0), `${id}: every panel on the rework rack really is wrong`);
  // every device that sits on a rail and is snapped went through the press; escapements never feed into an occupied nest
  ok(P.every((p) => p.devs.every((d) => d.snapped || p.dest !== "ok")), `${id}: no unsnapped device on a dispatched panel`);
}
const N = runs.normal.meta;
ok(N.completed && N.good === 3 && N.reject === 0, `normal: 3 panels with 3 orders, GOOD ${N.good} / NG ${N.reject}`);
ok(N.panels.every((p) => p.devs.length === slotsOf(ORDERS[p.order - 1]).length), `normal: every slot filled (${N.panels.map((p) => p.devs.length).join(", ")} devices)`);
ok(N.cycleTime > 18 && N.cycleTime < 35, `normal: ${N.cycleTime} s per panel (simulated)`);
const W = runs.wrong.meta;
ok(W.good === 2 && W.reject === 1 && W.panels[1].dest === "ng" && /MPCB/.test(W.panels[1].why), `wrong: camera NG on panel 2 (${W.panels[1].why}), GOOD ${W.good} / NG ${W.reject}`);
const E = runs.empty;
ok(E.meta.completed && E.meta.good === 3 && E.events.some((e) => /feeder 4 .* empty/.test(e.text)) && E.events.some((e) => /refilled/.test(e.text)), "empty: FEED_EMPTY, refill through the rear door, batch completed");
const tDoor = E.events.find((e) => /rear refill door/.test(e.text))?.t ?? 0, eDoor = E.frames.filter((f) => f.t > tDoor + 0.1 && f.t < tDoor + 2.5);
ok(eDoor.length > 100 && eDoor.every((f) => f.qA.every((v, j) => Math.abs(v - eDoor[0].qA[j]) < 1e-6) && !f.sr), "empty: robot stands while the rear door is open (safety relay open)");
const Sn = runs.snap.meta;
ok(Sn.good === 2 && Sn.reject === 1 && Sn.panels[1].why === "not snapped" && Sn.panels[1].devs.some((d) => !d.snapped), `snap: PRESS_END missing twice, panel 2 aborted and sent to rework, GOOD ${Sn.good} / NG ${Sn.reject}`);
ok(runs.snap.events.filter((e) => /second press/.test(e.text)).length === 1, "snap: exactly one second press");
const Cu = runs.curtain;
ok(Cu.meta.completed && Cu.meta.good === 3 && Cu.events.some((e) => /LC_CLEAR off/.test(e.text)), `curtain: protective stop, resumes after RESET, GOOD ${Cu.meta.good}`);
const Mi = runs.missing.meta;
ok(!Mi.completed && /missing/.test(Mi.hold || "") && Mi.good === 2 && Mi.panels[2].state === "missing", `missing: line runs empty, panel 2 still out, cell holds (${Mi.hold})`);
// the checks above are not vacuous: they see the faults they guard against
ok(runs.curtain.frames.some((f) => !io(f, "LC_CLEAR")) && runs.normal.frames.some((f) => f.conv > 0.2) && runs.normal.frames.some(insideEnclosure), "interlock checks are not vacuous (curtain break, conveyor moves, tool inside the enclosure all occur)");

console.log(`\n${n - fails}/${n} checks passed${perturb ? " (perturbed: camera check and light curtain bypassed)" : ""}`);
process.exit(fails ? 1 : 0);
