// Builds assets/station.glb + assets/ports.json for the DIN-rail panel assembly cell from FabKit catalogue parts
// (assets/components, CC BY 4.0) and a few nodes of the FabKit M1 machine model (stack light, E-stop, buttons,
// dump valve; CC BY 4.0). Usage: node tools/build_station.mjs <FabKit_M1_machine.glb>
// The enclosure and the five device types are placed once as templates (group "tpl"); the page clones them.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, meshopt, weld, mergeDocuments, unpartition } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { writeFileSync, readFileSync } from "node:fs";
import { PLATE, ENC, STOPS, DEV, FEEDERS, FEED, gateS, queueS, chutePose, TOOL, CLAMPS, CAMERA, GUARD, CURTAIN, CABINET, MANIFOLD, FRL, ROBOTS, deg } from "../js/layout.js";

const src = process.argv[2];
if (!src) { console.error("usage: node tools/build_station.mjs <FabKit_M1_machine.glb>"); process.exit(2); }
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(src);
const zup = doc.getRoot().listNodes().find((n) => n.getName() === "ZupToYup");
const inst = (n) => n.getName().replace(/\/.*$/, "");
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qRot = (q, v) => { const p = qMul(qMul(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]]); return [p[0], p[1], p[2]]; };
const qAx = (ax, d) => { const h = d * deg / 2, s = Math.sin(h); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)]; };
const qFromTo = (a, b) => { const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], w = 1 + a[0] * b[0] + a[1] * b[1] + a[2] * b[2], n = Math.hypot(...c, w); return [c[0] / n, c[1] / n, c[2] / n, w / n]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const I = [0, 0, 0, 1];

// ---------------------------------------------------------------- 1. FabKit M1 nodes we keep, and where they go
// rigid move per instance: [rotation about z (deg), pivot, translation]
const KEEP = {
  stack: [0, [-0.38, 0.146, 0.44], [GUARD.x1 - 0.02, GUARD.y0 + 0.02, GUARD.h]],          // on the front-right guard post
  dv: [0, [-0.406, 0.10, 0.325], [FRL.x - 0.15, FRL.y, 0.07]],                              // dump valve next to the FRL
  estop: [0, [0.33, -0.2, 0], [0.40, -0.33, 0]], buttons: [0, [0.2, -0.2, 0], [0.55, -0.33, 0]],   // operator station at the outfeed
};
const isFastener = (s) => /^(F\d{3}_|N\d{3}_|tie_)/.test(s);
function aabb(n) {
  const mesh = n.getMesh(); if (!mesh) return null; const m = n.getMatrix(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const prim of mesh.listPrimitives()) { const a = prim.getAttribute("POSITION"), mn = a.getMin([]), mx = a.getMax([]);
    for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) { const w = [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); } } }
  return { lo, hi, vol: (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]) };
}
const boxes = [];
for (const n of zup.listChildren()) { const s = n.getName(); if (isFastener(s) || s.startsWith("line_") || ["plate", "table"].includes(inst(n))) continue; const b = aabb(n); if (b) boxes.push({ inst: inst(n), ...b }); }
const owner = (n) => { const c = n.getTranslation(); let best = null; for (const b of boxes) if ([0, 1, 2].every((k) => c[k] >= b.lo[k] - 0.004 && c[k] <= b.hi[k] + 0.004) && (!best || b.vol < best.vol)) best = b; return best; };
let kept = 0;
for (const n of [...zup.listChildren()]) {
  const s = n.getName(); let i = inst(n);
  if (isFastener(s)) { const o = owner(n); i = o ? o.inst : null; }
  if (s === "con_W12/base") i = "stack"; if (s === "con_W16/base") i = "dv";
  if (!i || !KEEP[i] || s.startsWith("line_")) { n.dispose(); continue; }
  const [rz, pivot, to] = KEEP[i], q = qAx([0, 0, 1], rz), p = n.getTranslation(), rel = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]];
  n.setTranslation(add(qRot(q, rel), to)); n.setRotation(qMul(q, n.getRotation())); kept++;
}

// ---------------------------------------------------------------- 2. catalogue parts
const COMP = new URL("../assets/components/", import.meta.url), PORTS = {}, placed = [];
async function part(name, file, pos, q = I, opts = {}) {
  const pdoc = await io.read(new URL(`${file}.glb`, COMP).pathname);
  const spec = JSON.parse(readFileSync(new URL(`${file}.json`, COMP), "utf8"));
  const map = mergeDocuments(doc, pdoc);
  const pz = pdoc.getRoot().listNodes().find((n) => n.getName() === "ZupToYup");
  for (const pn of pz.listChildren()) {
    const n = map.get(pn), link = pn.getName(), sc = opts.scale || [1, 1, 1];
    if (opts.skip?.includes(link)) { n.dispose(); continue; }
    n.setTranslation(add(pos, qRot(q, pn.getTranslation()))); n.setRotation(qMul(q, pn.getRotation())); if (opts.scale) n.setScale(sc);
    const joint = (spec.joints || []).find((j) => j.child === link);
    n.setName(`${name}/${link}`);
    n.setExtras({ comp: file, link, ...(opts.group ? { group: opts.group } : {}), ...(joint ? { axis: qRot(q, joint.axis), lim: joint.limits } : {}) });
    zup.addChild(n);
  }
  for (const pt of spec.ports || []) if (["pneumatic", "signal"].includes(pt.kind)) {
    const pp = pt.position_m || pt.frame?.origin_m; if (!pp) continue; const sc = opts.scale || [1, 1, 1];
    PORTS[`${name}.${pt.name}`] = { p: add(pos, qRot(q, [pp[0] * sc[0], pp[1] * sc[1], pp[2] * sc[2]])).map((v) => +v.toFixed(5)), ...(opts.group ? { group: opts.group } : {}) };
  }
  map.get(pz).dispose(); map.get(pdoc.getRoot().listScenes()[0]).dispose();
  placed.push(name);
}
const down = qAx([1, 0, 0], 180), up = qAx([0, 1, 0], -90), toY = qAx([1, 0, 0], 90);
// templates of the product (cloned by the page): enclosure without its door, the five devices
await part("tpl_enc", "enclosure_2rail_v2_600x500x210", [0, 0, -3], I, { group: "tpl", skip: ["door"] });
for (const [k, d] of Object.entries(DEV)) await part(`tpl_${k}`, d.file, [0, 0, -3], I, { group: "tpl" });
// pop-up stops under the table: ISO 15552 32x50 pointing up, head just ahead of the stopped enclosure
const STOP_Z = 0.085 - 0.02 - 0.177;
for (const [k, x] of [["s0", STOPS.s0], ["s1", STOPS.s1]]) await part(k, "cylinder_iso15552_32_S50", [x + 0.012, ENC.y0 + 0.25, STOP_Z], up);
// enclosure clamps at the front guide, pushing +y
for (const [i, x] of CLAMPS.xs.entries()) await part(`clamp${i}`, "guided_cylinder_v2_20_S25", [x, CLAMPS.y, CLAMPS.z], toY);
// feeders: gate cylinder under the chute floor between nest and queue, clamp cylinder under the 2nd device
for (const f of FEEDERS) {
  const sg = gateS(f), sc = queueS(f, 1), zc = chutePose(f, sc)[2];
  await part(`gate${f.k}`, "guided_cylinder_v2_16_S25", [f.x, FEED.nestY + sg, f.floor - 0.069 - 0.030], down);
  await part(`hold${f.k}`, "guided_cylinder_v2_16_S25", [f.x, FEED.nestY + sc, zc - 0.004 - 0.069 - 0.020], down);
}
// robot tool in tool coordinates: press cylinder, gripper on its plate, fingers on 6 mm jaw extensions
await part("press", "guided_cylinder_v2_16_S25", [0, 0, TOOL.pressTop], I, { group: "toolA" });
await part("grip", "parallel_gripper_v2_20", [0, 0, TOOL.plate], down, { group: "toolP" });
const fx = TOOL.closed / 2 + 0.013;
for (const s of [-1, 1]) await part(`fing${s > 0 ? "R" : "L"}`, "gripper_finger_v2_20-flat", [s * fx, 0, TOOL.jaw - TOOL.ext], qMul(down, qAx([0, 0, 1], s > 0 ? 180 : 0)), { group: s < 0 ? "toolP_jl" : "toolP_jr" });
// smart camera looking at both rails from the front, on an adjustable bracket
const aim = CAMERA.aim, d = [aim[0] - CAMERA.x, aim[1] - CAMERA.y, aim[2] - CAMERA.z], dn = Math.hypot(...d), dir = d.map((v) => v / dn);
const qc = qMul(qFromTo([0, 0, 1], dir), I);
await part("camera", "smart_camera_VC1", [CAMERA.x, CAMERA.y, CAMERA.z], qc);
const nb = [-0.906308, 0, 0.422618], qb = qFromTo(nb, dir), camPort = qRot(qb, [0, 0.074, 0.018]);
await part("cbr", "camera_bracket_v2_S", [CAMERA.x - camPort[0], CAMERA.y - camPort[1], CAMERA.z - camPort[2]], qb);
// safety: light curtain at the front opening, interlock switch at the rear refill door
await part("lcTX", "safety_light_curtain_v2_TX-450", [CURTAIN.x0, CURTAIN.y, 0], qAx([0, 0, 1], -90));
await part("lcRX", "safety_light_curtain_v2_RX-450", [CURTAIN.x1, CURTAIN.y, 0], qAx([0, 0, 1], 90));
await part("door", "interlock_switch_v2_T2-M12", [-0.17, GUARD.y1 - 0.03, 0.42], qAx([0, 0, 1], 90));
const RA = ROBOTS.A;
await part("dpc", "dress_pack_clamp_v2_4", [RA.x + 0.09, RA.y + 0.12, RA.riser - 0.08], qAx([1, 0, 0], 90));
// air: FRL with shop-air coupling, two valve manifolds, silencers
await part("frl", "frl_unit_v2_G1-4", [FRL.x, FRL.y, 0.09], I);
await part("qp", "quick_plug_iso6150_v2_G1-4", [FRL.x + 0.054, FRL.y, 0.09], qAx([0, 1, 0], 90));
const VA = { A: ["18-S", "18-S", "18-D", "18-D", "18-S"], B: ["18-S", "18-S", "18-S", "18-S", "18-S"] };
for (const [m, list] of Object.entries(VA)) {
  const [mx, my] = MANIFOLD[m], z0 = m === "B" ? 0.006 : 0.006;
  await part(`mv${m}`, "valve_manifold_iso15407_v2_18_S6", [mx, my, z0], qAx([0, 0, 1], 180));
  for (let k = 0; k < list.length; k++) await part(`qm${(m === "A" ? 1 : 6) + k}`, `valve_52_iso15407_v2_${list[k]}`, [mx + 0.0475 - 0.019 * k, my, z0 + 0.036], qAx([0, 0, 1], 180));
  await part(`blank${m}`, "valve_blank_plate_v2_18", [mx + 0.0475 - 0.019 * 5, my, z0 + 0.036], qAx([0, 0, 1], 180));
  await part(`sil${m}`, "silencer_v2_G1-8", [mx + 0.10, my + 0.013, z0 + 0.008], qAx([0, 0, 1], -90));
}
// floor-standing cabinet behind the table, devices on the mounting plate
await part("cab", "control_cabinet_v2_600x1000x350", [CABINET.x, CABINET.y, CABINET.z], I);
const dev = (name, file, dx, dz) => part(name, file, [CABINET.x + dx, CABINET.y + 0.11, CABINET.z + dz], I);
await dev("isolator", "main_isolator_v2_3P-25A", -0.20, 0.86); await dev("mcb", "mcb_3p_v2_C16", -0.12, 0.86); await dev("mpcb", "mpcb_v2_1-1.6A", -0.05, 0.86);
await dev("contactor", "contactor_v2_9A-24VDC", 0.02, 0.86); await dev("psu", "psu_24v_3ph_v2_10A", 0.14, 0.86);
await dev("plc", "plc_compact_v2_16DI-16DO-8DI", -0.06, 0.62);
// guard posts (slot-8 40x40)
let gp = 0; for (const [x, y] of [[GUARD.x0, GUARD.y0], [GUARD.x0, GUARD.y1], [GUARD.x1, GUARD.y0], [GUARD.x1, GUARD.y1], [-0.45, GUARD.y1], [-0.15, GUARD.y1]])
  await part(`gpost${gp++}`, "profile_slot8_v2_40x40_L1000", [x, y, y > 0.45 ? -0.10 : 0], I, { scale: [1, 1, GUARD.h + (y > 0.45 ? 0.10 : 0)] });
// table frame: slot-8 40x40 profiles
const L = PLATE.legH, hx = PLATE.w / 2 - 0.02, hy = PLATE.d / 2 - 0.02; let t = 0;
for (const x of [-hx, hx]) for (const y of [-hy, hy]) await part(`leg${t++}`, "profile_slot8_v2_40x40_L1000", [x, y, -PLATE.t - L], I, { scale: [1, 1, L] });
for (const [i, z] of [-0.02 - PLATE.t, -0.75].entries()) {
  for (const y of [-hy, hy]) await part(`railX${i}${y > 0 ? "b" : "f"}`, "profile_slot8_v2_40x40_L1000", [-hx + 0.02, y, z], qAx([0, 1, 0], 90), { scale: [1, 1, 2 * hx - 0.04] });
  for (const x of [-hx, hx]) await part(`railY${i}${x > 0 ? "r" : "l"}`, "profile_slot8_v2_40x40_L1000", [x, -hy + 0.02, z], qAx([1, 0, 0], -90), { scale: [1, 1, 2 * hy - 0.04] });
}
// ---------------------------------------------------------------- 3. compress and write
await doc.transform(unpartition(), prune(), dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
writeFileSync(new URL("../assets/station.glb", import.meta.url), await io.writeBinary(doc));
writeFileSync(new URL("../assets/ports.json", import.meta.url), JSON.stringify(PORTS) + "\n");
console.log(`station.glb: ${kept} FabKit M1 nodes kept, ${placed.length} catalogue instances`);
