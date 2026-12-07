// DIN-rail panel assembly cell: replays simulated runs (Epson T3 with gripper + press, gravity feeders, conveyor with pop-up
// stops, smart camera) in the browser.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { ROBOTS, ENC, POS, STOPS, CONV, DEV, FEED, FEEDERS, gateS, queueS, chutePose, TOOL, CLAMPS, CAMERA, GUARD, CURTAIN, MANIFOLD, FRL, CABINET, CARTS, PLATE, ORDERS, slotsOf, deg } from "./layout.js";
import { fk } from "./kin.js";
import { simulate, FRAME_DT, checkPanel } from "./sim.js";
import { PLC_IO, ROBOT_IO, IO_NAMES, IO_INFO, STEPS, PROGRAM, RUNS, PARTS, QUIZ, VALVES, ACTUATORS, TUBES, SUPPLY_INFO } from "./data.js";
import { createIso, pidSvg } from "./iso.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const COL = { air: 0x22d3ee, exh: 0xc084fc, vent: 0x5c5048, trap: 0xfb923c, sig: 0x4ade80, p24: 0xfacc15, m0: 0x60a5fa, off: 0x3a322c };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const IOI = Object.fromEntries(IO_NAMES.map((n, i) => [n, i]));
const S = { run: null, frames: [], events: [], meta: null, t: 0, playing: false, speed: 1, air: false, elec: false, door: false, fov: true, explode: 0,
  sel: null, quiz: 0, quizDone: new Set(), named: new Map(), objs: new Map(), pick: [], ghost: new Set(), lamps: [], tubes: {}, cables: {}, dyn: [], ports: {}, tpl: {}, encs: [], devs: [], dist: [] };

// ------------------------------------------------------------------------------------------------ three
const canvas = $("c3d");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.8;
const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(2, 4, 3);
scene.add(sun, new THREE.HemisphereLight(0xfff1e6, 0x2a221c, 0.5), new THREE.GridHelper(5, 50, 0x3a322c, 0x27211d));
const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 50);
const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.screenSpacePanning = true;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
let world;
const Z2Y = (p) => world.localToWorld(V(...p));
const wpos = (obj, local = V()) => world.worldToLocal(obj.localToWorld(local.clone()));
new ResizeObserver(() => { const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix(); }).observe(canvas.parentElement);

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.1, ...o });
const M = {
  plate: mat(0x6f747a, { metalness: 0.5, roughness: 0.5 }), alu: mat(0xc9ced4, { metalness: 0.6, roughness: 0.35 }), aluDark: mat(0x3a4048, { metalness: 0.5, roughness: 0.4 }),
  t3White: mat(0xe9e8e3, { roughness: 0.5 }), t3Grey: mat(0x9aa0a6), t3Dark: mat(0x1d2125, { roughness: 0.6 }), t3Blue: mat(0x2350d8),
  chrome: mat(0xf2f4f6, { metalness: 1, roughness: 0.15 }), led: mat(0x7a3a05, { emissive: 0xff9020, emissiveIntensity: 0 }),
  steel: mat(0x8d939a, { metalness: 0.7, roughness: 0.45 }), black: mat(0x18191b, { roughness: 0.7 }), roller: mat(0xb9bec4, { metalness: 0.8, roughness: 0.3 }),
  screen: mat(0x9fb4c8, { transparent: true, opacity: 0.16, roughness: 0.2, depthWrite: false, side: THREE.DoubleSide }), rubber: mat(0x1b1b1b, { roughness: 0.9 }),
  pom: mat(0xece8e0, { roughness: 0.6 }), pu: mat(0x2f6fd6, { roughness: 0.55 }), cable: mat(0x2b2f36, { roughness: 0.7 }), yellow: mat(0xe0b020, { roughness: 0.5 }),
  green: mat(0x2f8a4a, { roughness: 0.5 }), red: mat(0xb3261e, { roughness: 0.5 }), sensor: mat(0x2a2d31, { roughness: 0.5, emissive: 0x22ff66, emissiveIntensity: 0 }),
  fov: new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.8 }), ng: new THREE.LineBasicMaterial({ color: 0xff4040 }),
  flash: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false }),
};
const ghostOf = (m) => { if (!m.userData.ghost) { const g = m.clone(); g.transparent = true; g.opacity = 0.09; g.depthWrite = false; g.emissive?.setHex(0); m.userData.ghost = g; } return m.userData.ghost; };
function register(obj, inst) {
  obj.userData.inst = inst; if (!S.objs.has(inst)) S.objs.set(inst, []); S.objs.get(inst).push(obj);
  obj.traverse((o) => { if (o.isMesh) { o.userData.inst = inst; S.pick.push(o); if (!inst.startsWith("line:")) { S.ghost.add(o); o.userData.mat0 ??= o.material; } } });
}
function box(w, d, h, m, x, y, z, parent) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), m); o.position.set(x, y, z); parent.add(o); return o; }
function boxZ(x0, y0, z0, x1, y1, z1, m, parent) { return box(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, parent); }
function cyl(r, z0, z1, m, x, y, parent, seg = 32) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, seg), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, (z0 + z1) / 2); parent.add(o); return o; }
function rod(a, b, r, m, parent, seg = 16) { const d = b.clone().sub(a), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), m); o.position.copy(a.clone().add(b).multiplyScalar(0.5)); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); parent.add(o); return o; }
const group = (parent = world) => { const g = new THREE.Group(); parent.add(g); return g; };
function localBox(obj) {
  const b = new THREE.Box3().setFromObject(obj), out = new THREE.Box3();
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) out.expandByPoint(world.worldToLocal(V(x, y, z)));
  return out;
}

// ------------------------------------------------------------------------------------------------ loading
const RB = {}, GP = {};
function instOf(name) {
  let inst = name.replace(/\/.*$/, "");
  if (/^[FN]\d{3}_/.test(inst)) return "fastener:" + inst;
  if (/^(leg|railX|railY)/.test(inst)) return "table";
  if (/^gpost/.test(inst)) return "guard";
  if (/^clamp\d$/.test(inst)) return "clamp";
  const m = /^(gate|hold)(\d)$/.exec(inst); if (m) return `esc${m[2]}`;
  if (/^(grip|fing[LR])$/.test(inst)) return "gripper";
  if (inst === "cbr") return "camera";
  if (/^(blank|sil)A$/.test(inst)) return "mvA"; if (/^(blank|sil)B$/.test(inst)) return "mvB";
  if (inst === "qp") return "frl"; if (inst === "dpc") return "robotA";
  return inst;
}
async function init() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const prog = (e) => { if (e.total) $("loading").textContent = `Loading model ... ${Math.round(100 * e.loaded / e.total)} %`; };
  const [st, t3, ports] = await Promise.all([loader.loadAsync("./assets/station.glb", prog), loader.loadAsync("./assets/t3.glb"), fetch("./assets/ports.json").then((r) => r.json())]);
  S.ports = ports;
  scene.add(st.scene); world = st.scene.getObjectByName("ZupToYup");
  const jn = st.parser.json.nodes;
  for (const o of [...world.children]) {
    const a = st.parser.associations.get(o), name = a && a.nodes !== undefined ? jn[a.nodes].name : o.name;
    o.userData.name = name; S.named.set(name, o);
    o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    if (name.startsWith("tpl_")) { S.tpl[name.slice(4).replace(/\/.*$/, "")] = o; o.visible = false; continue; }
    register(o, instOf(name));
  }
  buildPivots();
  buildRobot(t3);
  buildAdditions();
  findLamps();
  buildLines();
  for (const m of S.ghost) m.userData.mat0 = m.material;
  S.iso = createIso($("iso"), { onPick: (i) => select(i) });
  $("pidBody").innerHTML = pidSvg();
  setupUI(); setPreset("overview");
  $("loading").classList.add("hidden");
  await loadRun(RUNS[0].id);
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------------------------------------ pivots
// Moving links go under pivot groups (meshopt baked offsets into the node transforms). The tool: the press plate pivot sits
// under toolA, the gripper (toolP) under the press plate, the fingers under the jaw pivots. Joint axes go to the parent frame.
function buildPivots() {
  GP.toolA = group();
  world.updateMatrixWorld(true);
  const wq = world.getWorldQuaternion(new THREE.Quaternion()).invert();
  const ax = {}, nodes = [...world.children];
  const mkAxis = (o) => {
    const e = o.userData, n = e.name || "", parent = GP[e.group] || world, p = new THREE.Group();
    const pq = wq.clone().multiply(parent.getWorldQuaternion(new THREE.Quaternion()));
    p.userData.axis = V(...e.axis).applyQuaternion(pq.invert()); parent.add(p); ax[n] = p;
  };
  const isAxis = (o) => { const n = o.userData.name || ""; return n.includes("/") && o.userData.axis && n !== "cab/door" && !n.startsWith("tpl_"); };
  for (const o of nodes) if (isAxis(o) && o.userData.name === "press/plate") mkAxis(o);
  GP.toolP = group(ax["press/plate"]);
  for (const o of nodes) if (isAxis(o) && !ax[o.userData.name]) mkAxis(o);
  const JAWS = { toolP_jl: "grip/jaw_l", toolP_jr: "grip/jaw_r" };
  for (const o of nodes) {
    const e = o.userData, n = e.name || "";
    let parent = null;
    if (ax[n]) parent = ax[n];
    else if (JAWS[e.group]) parent = ax[JAWS[e.group]];
    else if (e.group && GP[e.group]) parent = GP[e.group];
    if (parent) parent.attach(o);
  }
  GP.ax = ax;
}
const setAxis = (name, v) => { const p = GP.ax[name]; if (p) p.position.copy(p.userData.axis).multiplyScalar(v); };

// ------------------------------------------------------------------------------------------------ robot + tool
function buildRobot(gltf) {
  const R = ROBOTS.A;
  const root = group(); root.position.set(R.x, R.y, R.riser); root.rotation.z = R.face;
  const j1 = new THREE.Group(); root.add(j1); const j2 = new THREE.Group(); j2.position.set(R.L1, 0, 0); j1.add(j2);
  const quill = group(); quill.add(GP.toolA);
  const mats = { mat_0: M.t3White, mat_1: M.led, mat_2: M.t3Grey, mat_3: M.t3Dark, mat_4: M.t3Blue, mat_5: M.chrome };
  for (const [name, parent, pos] of [["NAUO1", root, [-0.145, 0, 0]], ["NAUO2", j1, [0, 0, 0.1923]], ["NAUO3", j2, [0.175, 0, 0.2392]], ["NAUO4", quill, [0, 0, 0.32]], ["NAUO5", j1, [0, 0, 0.4103]]]) {
    const o = gltf.scene.getObjectByName(name).clone();
    o.traverse((m) => { if (m.isMesh) { m.material = mats[m.material.name] || m.material; m.castShadow = true; } });
    o.position.set(...pos); o.quaternion.setFromAxisAngle(V(1, 0, 0), Math.PI / 2); o.scale.set(1, 1, 1); parent.add(o);
  }
  // cantilever pedestal: column behind, top plate reaching over the rear conveyor guide (robot frame: +x = facing direction)
  const riser = group(root), Rz = R.riser;
  box(0.25, 0.17, 0.015, M.steel, -0.064, 0, -0.0075, riser);
  box(0.14, 0.12, Rz - 0.03, M.aluDark, -0.10, 0, -Rz / 2 - 0.0075, riser);
  box(0.20, 0.18, 0.015, M.steel, -0.10, 0, -Rz + 0.0075, riser);
  for (const s of [-1, 1]) boxZ(-0.16, s * 0.06 - 0.006, -Rz + 0.015, -0.03, s * 0.06 + 0.006, -0.10, M.steel, riser);   // gussets
  register(riser, "riserA");
  // tool: adapter, jaw extensions out to the fingers
  const ad = group(GP.toolA); cyl(0.022, TOOL.pressTop, 0, M.aluDark, 0, 0, ad); register(ad, "press");
  const fx = TOOL.closed / 2 + 0.013;
  for (const s of ["l", "r"]) {
    const g = group(GP.ax[`grip/jaw_${s}`] || GP.toolP), k = s === "l" ? -1 : 1;
    boxZ(k * 0.008, -0.008, TOOL.jaw - TOOL.ext, k * (fx + 0.013), 0.008, TOOL.jaw, M.aluDark, g); register(g, "gripper");
  }
  for (const o of [root, j1, j2, quill]) o.traverse((m) => { if (m.isMesh && !m.userData.inst) { m.userData.inst = "robotA"; S.pick.push(m); S.ghost.add(m); } });
  S.objs.set("robotA", [root, quill]);
  Object.assign(RB, { root, j1, j2, quill });
}
function setRobot(q) {
  const k = fk(q, ROBOTS.A);
  RB.j1.rotation.z = q[0]; RB.j2.rotation.z = q[1]; RB.quill.position.set(k.tcp[0], k.tcp[1], k.tcp[2]); RB.quill.rotation.z = k.yaw;
}

// ------------------------------------------------------------------------------------------------ procedural parts
const FLOOR = -(PLATE.legH + PLATE.t);
function buildAdditions() {
  const pg = group(); box(PLATE.w, PLATE.d, PLATE.t, M.plate, 0, 0, -PLATE.t / 2, pg); register(pg, "plate");
  // ---------------- conveyor: side frames, rollers (instanced), guides, datum blocks, stands outside the table, motor
  const cv = group(), zr = CONV.top - CONV.rollerR;
  for (const y of [CONV.y0 - 0.035, CONV.y1 + 0.035]) boxZ(CONV.x0, y - 0.012, zr - 0.035, CONV.x1, y + 0.012, zr + 0.012, M.alu, cv);
  for (const [y0, y1] of [[CONV.y0 - 0.012, CONV.y0], [CONV.y1, CONV.y1 + 0.012]]) boxZ(CONV.x0, y0, 0.118, CONV.x1, y1, 0.140, M.pom, cv);
  for (const x of [CONV.x0 + 0.05, -0.95, -PLATE.w / 2 - 0.05, PLATE.w / 2 + 0.05, CONV.x1 - 0.05]) for (const y of [CONV.y0 - 0.035, CONV.y1 + 0.035])
    if (Math.abs(x) > PLATE.w / 2) boxZ(x - 0.02, y - 0.02, FLOOR, x + 0.02, y + 0.02, zr - 0.035, M.alu, cv);
  for (const x of [POS.W - 0.2, POS.W + 0.17]) boxZ(x - 0.02, CONV.y1 + 0.012, 0.115, x + 0.02, CONV.y1 + 0.024, 0.16, M.steel, cv);   // datum blocks
  const mo = group(cv); cyl(0.04, -0.07, 0.07, M.aluDark, 0, 0, mo, 24); mo.rotation.x = Math.PI / 2; mo.position.set(0.62, CONV.y0 - 0.12, zr - 0.04);
  boxZ(0.55, CONV.y0 - 0.06, zr - 0.08, 0.69, CONV.y0 - 0.03, zr, M.aluDark, cv);
  register(cv, "conveyor");
  const nR = Math.floor((CONV.x1 - CONV.x0) / CONV.pitch), rg = new THREE.CylinderGeometry(CONV.rollerR, CONV.rollerR, CONV.y1 - CONV.y0 + 0.05, 20);
  GP.rollers = new THREE.InstancedMesh(rg, M.roller, nR); GP.rollerX = [];
  for (let i = 0; i < nR; i++) GP.rollerX.push(CONV.x0 + (i + 0.5) * CONV.pitch);
  world.add(GP.rollers); register(GP.rollers, "conveyor");
  // ---------------- stop heads (on the rods), clamp pads (on the plates)
  for (const [k, x] of [["s0", STOPS.s0], ["s1", STOPS.s1]]) { const g = group(GP.ax[`${k}/rod`] || world); boxZ(x + 0.002, ENC.y0 + 0.2, 0.064, x + 0.024, ENC.y0 + 0.3, 0.085, M.pom, g); register(g, k); }
  CLAMPS.xs.forEach((x, i) => { const g = group(GP.ax[`clamp${i}/plate`] || world); boxZ(x - 0.03, CLAMPS.y + 0.075, CLAMPS.z - 0.02, x + 0.03, CLAMPS.y + 0.083, CLAMPS.z + 0.02, M.rubber, g); register(g, "clamp"); });
  // ---------------- feeders: chute floor, walls, lips, nest end stop, gate blade, clamp pad, sensors; rack behind the table
  const rack = group();
  for (const x of [GUARD.x0 + 0.02, -0.45, GUARD.x1 - 0.02]) for (const y of [PLATE.d / 2 + 0.02, GUARD.y1 - 0.02]) boxZ(x - 0.02, y - 0.02, FLOOR, x + 0.02, y + 0.02, -0.015, M.alu, rack);
  boxZ(GUARD.x0, PLATE.d / 2, -0.03, GUARD.x1, GUARD.y1, -0.015, M.plate, rack);
  register(rack, "guard");
  S.sensors = [];
  for (const f of FEEDERS) {
    const g = group(), w = DEV[f.type].w, hw = FEED.inner / 2, wt = FEED.wall, sg = gateS(f), rise = (FEED.len - FEED.flat) * Math.tan(FEED.slope);
    const y0 = FEED.nestY, yf = y0 + FEED.flat, y1 = y0 + FEED.len, fl = f.floor;
    boxZ(f.x - hw - wt, y0 - 0.004, fl - 0.006, f.x + hw + wt, yf, fl, M.alu, g);                                 // flat floor (nest + gate + first devices)
    const inc = box(2 * hw + 2 * wt, FEED.len - FEED.flat, 0.006, M.alu, f.x, (yf + y1) / 2, fl - 0.003 + rise / 2, g); inc.rotation.x = FEED.slope; inc.scale.y = 1 / Math.cos(FEED.slope);
    for (const s of [-1, 1]) {
      const xw = f.x + s * (hw + wt / 2);
      boxZ(xw - wt / 2, y0 - 0.004, fl, xw + wt / 2, y0 + sg, fl + 0.015, M.alu, g);                              // low nest walls (finger room)
      boxZ(xw - wt / 2, y0 + sg, fl, xw + wt / 2, yf, FEED.front - 0.004, M.alu, g);
      const wall = box(wt, FEED.len - FEED.flat, FEED.front - 0.004 - fl, M.alu, xw, (yf + y1) / 2, (fl + FEED.front - 0.004) / 2 + rise / 2, g); wall.rotation.x = FEED.slope; wall.scale.y = 1 / Math.cos(FEED.slope);
      boxZ(xw - s * 0.006 - 0.003, y0 + sg, FEED.front - 0.006, xw + 0.003 - s * 0.006 + (s > 0 ? 0 : 0.006), yf, FEED.front - 0.003, M.chrome, g);   // lip
    }
    boxZ(f.x - hw, y0 - 0.008, fl, f.x + hw, y0 - 0.002, fl + 0.03, M.aluDark, g);                                 // end stop
    for (const y of [y1 - 0.02, (yf + y1) / 2]) boxZ(f.x - 0.015, y - 0.015, -0.015, f.x + 0.015, y + 0.015, fl + (y - yf) * Math.tan(FEED.slope) - 0.006, M.alu, g);   // supports
    boxZ(f.x - 0.015, y0, -0.015 + 0.0001, f.x + 0.015, y0 + 0.02, fl - 0.006, M.alu, g);
    const sn = boxZ(f.x - hw - wt - 0.016, y0 + w / 2 - 0.006, fl + 0.004, f.x - hw - wt, y0 + w / 2 + 0.006, fl + 0.02, M.sensor.clone(), g);
    const sl = boxZ(f.x - hw - wt - 0.016, y0 + queueS(f, 0) - 0.006, fl + 0.004, f.x - hw - wt, y0 + queueS(f, 0) + 0.006, fl + 0.02, M.sensor.clone(), g);
    S.sensors.push({ m: sn, sig: `NEST${f.k}` }, { m: sl, sig: `LOW${f.k}` });
    register(g, `feed${f.k}`);
    const gb = group(GP.ax[`gate${f.k}/plate`] || world); boxZ(f.x - hw + 0.004, y0 + sg - 0.003, fl - 0.030, f.x + hw - 0.004, y0 + sg + 0.003, fl, M.steel, gb); register(gb, `esc${f.k}`);
    const sc = queueS(f, 1), zc = chutePose(f, sc)[2], hp = group(GP.ax[`hold${f.k}/plate`] || world);
    boxZ(f.x - 0.006, y0 + sc - 0.006, zc - 0.024, f.x + 0.006, y0 + sc + 0.006, zc - 0.004, M.chrome, hp); boxZ(f.x - 0.02, y0 + sc - 0.012, zc - 0.008, f.x + 0.02, y0 + sc + 0.012, zc - 0.004, M.rubber, hp); register(hp, `esc${f.k}`);
  }
  // ---------------- guards: rear wall with refill door, side walls with conveyor tunnels, small front panels; camera post
  const gd = group(), G = GUARD, h = G.h, tz = G.tunnel;
  boxZ(G.x0, G.y1 - 0.003, 0.0, -0.45, G.y1 + 0.003, h, M.screen, gd); boxZ(-0.15, G.y1 - 0.003, 0.0, G.x1, G.y1 + 0.003, h, M.screen, gd);
  for (const x of [G.x0, G.x1]) {
    boxZ(x - 0.003, G.y0, 0.02, x + 0.003, CONV.y0 - 0.05, h, M.screen, gd); boxZ(x - 0.003, CONV.y1 + 0.05, 0.02, x + 0.003, G.y1, h, M.screen, gd);
    boxZ(x - 0.003, CONV.y0 - 0.05, tz, x + 0.003, CONV.y1 + 0.05, h, M.screen, gd);
  }
  for (const [a, b] of [[[G.x0, G.y0], [G.x1, G.y0]], [[G.x0, G.y1], [G.x1, G.y1]], [[G.x0, G.y0], [G.x0, G.y1]], [[G.x1, G.y0], [G.x1, G.y1]]]) boxZ(Math.min(a[0], b[0]) - 0.02, Math.min(a[1], b[1]) - 0.02, h - 0.04, Math.max(a[0], b[0]) + 0.02, Math.max(a[1], b[1]) + 0.02, h, M.alu, gd);
  boxZ(CAMERA.x - 0.02, G.y0 + 0.005, 0, CAMERA.x + 0.02, G.y0 + 0.045, CAMERA.z + 0.05, M.alu, gd);
  register(gd, "guard");
  const door = group(); door.position.set(-0.15, G.y1 + 0.01, 0); GP.door = door;
  boxZ(-0.295, -0.004, 0.03, -0.005, 0.004, h - 0.05, M.screen, door); boxZ(-0.295, -0.006, 0.03, -0.005, 0.006, 0.06, M.alu, door); boxZ(-0.295, -0.006, h - 0.09, -0.005, 0.006, h - 0.05, M.alu, door);
  boxZ(-0.04, -0.03, 0.40, -0.025, -0.006, 0.44, M.chrome, door);
  register(door, "door");
  // camera: field of view (pyramid to the rails), strobe flash
  const cpos = V(CAMERA.x, CAMERA.y, CAMERA.z), aim = V(...CAMERA.aim), d = aim.clone().sub(cpos), dist = d.length(); d.normalize();
  const side = V(1, 0, 0), upv = side.clone().cross(d).normalize(), hx = Math.tan(51.28 * deg / 2) * dist, hy = Math.tan(39.6 * deg / 2) * dist;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => aim.clone().addScaledVector(side, a * hx).addScaledVector(upv, b * hy));
  const pts = []; for (const c of corners) pts.push(cpos, c); for (let i = 0; i < 4; i++) pts.push(corners[i], corners[(i + 1) % 4]);
  GP.fov = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), M.fov); world.add(GP.fov);
  GP.flash = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), M.flash); GP.flash.position.copy(cpos.clone().addScaledVector(d, 0.065)); world.add(GP.flash);
  // carts: dispatch cart and rework rack on the floor in front of the outfeed
  for (const [key, c, m] of [["ok", CARTS.ok, M.green], ["ng", CARTS.ng, M.red]]) {
    const g = group(), [x, y] = c;
    boxZ(x - 0.34, y - 0.30, CARTS.top - 0.02, x + 0.34, y + 0.30, CARTS.top, m, g);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) boxZ(x + sx * 0.32 - 0.015, y + sy * 0.28 - 0.015, FLOOR + 0.06, x + sx * 0.32 + 0.015, y + sy * 0.28 + 0.015, CARTS.top - 0.02, M.alu, g);
    boxZ(x - 0.34, y - 0.30, FLOOR + 0.10, x + 0.34, y + 0.30, FLOOR + 0.115, M.aluDark, g);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) cyl(0.03, FLOOR, FLOOR + 0.06, M.black, x + sx * 0.3, y + sy * 0.26, g, 16);
    register(g, key === "ok" ? "cartOk" : "cartNg");
  }
  S.ngMark = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), M.ng); S.ngMark.visible = false; world.add(S.ngMark);
}
// enclosures and devices are clones of the templates in station.glb (placed at z = -3 with the identity rotation)
function cloneOf(key) {
  const outer = new THREE.Group(), inner = new THREE.Group(); inner.position.set(0, 0, 3); outer.add(inner);
  const c = S.tpl[key].clone(true); c.visible = true; inner.add(c); world.add(outer); return outer;
}
const Q90 = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
function buildProducts(meta) {
  for (const o of [...S.encs, ...S.devs]) { world.remove(o); o.traverse((m) => S.ghost.delete(m)); S.pick = S.pick.filter((m) => !o.getObjectById(m.id)); }
  S.objs.delete("enc"); for (const t of Object.keys(DEV)) S.objs.delete(`dev:${t}`);
  S.encs = meta.panels.map(() => { const g = cloneOf("enc"); g.quaternion.copy(Q90); register(g, "enc"); return g; });
  S.devs = meta.devices.map((d) => { const g = cloneOf(d.type); register(g, `dev:${d.type}`); return g; });
}

// ------------------------------------------------------------------------------------------------ lamps
function findLamps() {
  S.named.get("stack/base")?.traverse((m) => {
    if (!m.isMesh) return; const nm = m.material.name;
    const sig = /green/.test(nm) ? "H_GREEN" : /amber|orange/.test(nm) ? "H_AMBER" : /red/.test(nm) ? "H_RED" : null; if (!sig) return;
    m.material = m.material.clone(); m.material.emissive = new THREE.Color(sig === "H_GREEN" ? 0x22ff66 : sig === "H_AMBER" ? 0xffb020 : 0xff3030);
    S.lamps.push({ m, sig, k: /lamp|led/.test(nm) ? 3 : 1.2 });
  });
}

// ------------------------------------------------------------------------------------------------ tubes and cables
const nodeCentre = (name) => { const o = S.named.get(name); return o ? localBox(o).getCenter(V()) : null; };
function portPos(key) {
  if (key.startsWith("node:")) return nodeCentre(key.slice(5));
  if (key.startsWith("rb:")) { const [x, y, z] = key.slice(3).split(",").map(Number); return wpos(RB.root, V(x, y, z)); }
  if (key.startsWith("xyz:")) return V(...key.slice(4).split(",").map(Number));
  const p = S.ports[key]; if (!p) return null;
  return p.group && GP[p.group] ? wpos(GP[p.group], V(...p.p)) : V(...p.p);
}
function route(a, b, { z = 0.006, mid = null, out = 0.02 } = {}) {
  if (!a || !b) return null;
  const pts = [a, V(a.x, a.y, Math.max(z, Math.min(a.z, a.z - out))), V(a.x, a.y, z)];
  if (mid) for (const m of mid) pts.push(m.length === 3 ? V(...m) : V(m[0], m[1], z));
  pts.push(V(b.x, b.y, z), V(b.x, b.y, Math.max(z, b.z - out)), b);
  return pts.filter((p, i, arr) => !i || p.distanceTo(arr[i - 1]) > 0.002);
}
function curveMesh(pts, r) { const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"); return new THREE.TubeGeometry(c, Math.max(24, pts.length * 10), r, 6, false); }
function stationPort(v, port) {
  const vx = S.named.get(`${v.id}/base`) ? localBox(S.named.get(`${v.id}/base`)).getCenter(V()).x : 0;
  let best = null; for (let k = 1; k <= 6; k++) { const key = `mv${v.mf}.st${k}_${port}`, p = S.ports[key]; if (p && (!best || Math.abs(p.p[0] - vx) < Math.abs(best.p[0] - vx))) best = { key, p: p.p }; }
  return best?.key;
}
function addTube(id, pts, parent = world, r = 0.002) {
  if (!pts) return; const m = new THREE.Mesh(curveMesh(pts, r), M.pu.clone()); m.userData.base = M.pu; parent.add(m); register(m, `line:${id}`); (S.tubes[id] ||= []).push(m); return m;
}
const DP = () => portPos(`rb:-0.12,0,-0.09`);                                    // dress pack exit on the pedestal
function buildLines() {
  const P = (k) => portPos(k), v = (id) => VALVES.find((x) => x.id === id);
  // supply: shop air -> FRL -> dump valve -> manifolds A and B
  addTube("T00", route(V(PLATE.w / 2 - 0.01, FRL.y, 0.09), P("qp.supply") || V(FRL.x + 0.08, FRL.y, 0.09), { z: 0.09 }), world, 0.003);
  addTube("T01", route(P("frl.out"), P("mvA.p"), { mid: [[FRL.x - 0.2, 0.385], [MANIFOLD.A[0] - 0.12, 0.385]] }), world, 0.003);
  addTube("T01B", route(P("frl.out"), P("mvB.p"), { z: -0.01, mid: [[FRL.x - 0.2, 0.39, 0.006], [0.25, 0.39, 0.006], [0.25, 0.47], [MANIFOLD.B[0] - 0.12, 0.47]] }), world, 0.003);
  // stops under the table, clamps at the front: along the rear edge, then along the right end of the table
  const lane = (i) => 0.375 - 0.004 * i;
  for (const [i, [id, vk, port, to]] of [["T02", "qm1", "4", "s0.port_b"], ["T03", "qm1", "2", "s0.port_a"], ["T04", "qm2", "4", "s1.port_b"], ["T05", "qm2", "2", "s1.port_a"]].entries()) {
    const a = P(stationPort(v(vk), port)), b = P(to); addTube(id, route(a, b, { z: -0.03, mid: [[a.x, lane(i), 0.006], [0.75 - 0.004 * i, lane(i), 0.006], [0.75 - 0.004 * i, lane(i), -0.03], [0.75 - 0.004 * i, b.y + 0.06 + 0.004 * i], [b.x, b.y + 0.06 + 0.004 * i]] }));
  }
  for (const [j, id] of ["T06", "T07"].entries()) {
    const a = P(stationPort(v("qm3"), j ? "2" : "4"));
    for (const c of [0, 1]) { const b = P(`clamp${c}.port_${j ? "b" : "a"}`), dd = 0.004 * (j * 2 + c); addTube(id, route(a, b, { mid: [[a.x, 0.36 - dd], [0.70 - dd, 0.36 - dd], [0.70 - dd, -0.385 + dd], [b.x, -0.385 + dd]] })); }
  }
  // escapements: manifold B on the rack -> under the chutes to the gate and hold cylinders (cross-plumbed)
  VALVES.filter((x) => x.mf === "B").forEach((vb, i) => {
    const f = FEEDERS[i];
    for (const [port, id] of [["4", vb.out4], ["2", vb.out2]]) {
      const a = P(stationPort(vb, port));
      for (const [cyl, cp] of [[`gate${f.k}`, port === "4" ? "port_b" : "port_a"], [`hold${f.k}`, port === "4" ? "port_a" : "port_b"]]) {
        const b = P(`${cyl}.${cp}`), dd = (port === "4" ? 0 : 0.004) + (cyl.startsWith("hold") ? 0.008 : 0);
        addTube(id, route(a, b, { z: -0.012, mid: [[a.x, 0.47 + dd], [b.x + 0.025 + dd, 0.47 + dd], [b.x + 0.025 + dd, b.y]] }));
      }
    }
  });
  // robot tool: static part manifold A -> pedestal, dynamic part pedestal -> arm -> tool ports
  for (const [i, [id, vk, port, to]] of [["T08", "qm4", "4", "grip.port_close"], ["T09", "qm4", "2", "grip.port_open"], ["T10", "qm5", "4", "press.port_a"], ["T11", "qm5", "2", "press.port_b"]].entries()) {
    const a = P(stationPort(v(vk), port)), b = DP().add(V(0, 0, -0.004 * i));
    addTube(id, route(a, b, { mid: [[a.x, 0.39 - 0.004 * i], [b.x + 0.004 * i, 0.39 - 0.004 * i]] }));
    const m = new THREE.Mesh(new THREE.BufferGeometry(), M.pu.clone()); m.userData.base = M.pu; world.add(m); register(m, `line:${id}`); (S.tubes[id] ||= []).push(m);
    S.dyn.push({ m, kind: "tool", i, to });
  }
  // cables into the floor cabinet behind the table (roof glands)
  const roofZ = CABINET.z + 1.0, gl = (i) => V(CABINET.x - 0.22 + 0.04 * (i % 11), CABINET.y + 0.06, roofZ);
  const tray = (y, i) => [[0.30 + 0.004 * i, y], [0.30 + 0.004 * i, 0.395 - 0.003 * i], [CABINET.x - 0.22 + 0.04 * i, 0.395 - 0.003 * i], [CABINET.x - 0.22 + 0.04 * i, 0.395 - 0.003 * i, roofZ + 0.10], [CABINET.x - 0.22 + 0.04 * i, CABINET.y + 0.06, roofZ + 0.08]];
  const cables = [
    ["W20", DP().clone().add(V(0, 0.02, 0)), 0, [[ROBOTS.A.x, 0.395], ...tray(0.395, 0).slice(2)]],
    ["W22", "lcTX.m12", 1, [[CURTAIN.x0, -0.395], [0.29, -0.395], ...tray(-0.395, 1)]], ["W23", "lcRX.m12", 2, [[CURTAIN.x1, -0.392], [0.29, -0.392], ...tray(-0.392, 2)]],
    ["W24", "door.m12", 3, [[-0.17, GUARD.y1 - 0.03], [-0.17, 0.43], [0.30, 0.43], ...tray(0.43, 3).slice(1)]],
    ["W25", "node:estop/base", 4, [[0.40, -0.389], ...tray(-0.389, 4)]], ["W26", "node:buttons/base", 5, [[0.55, -0.386], [0.31, -0.386], ...tray(-0.386, 5)]],
    ["W27", "mvA.multipole", 6, [[MANIFOLD.A[0], 0.39], ...tray(0.39, 6).slice(1)]], ["W28", "mvB.multipole", 7, [[MANIFOLD.B[0] + 0.15, 0.45], [0.30, 0.45], ...tray(0.45, 7).slice(1)]],
    ["W29", "node:dv/base", 8, [[FRL.x - 0.15, 0.392], ...tray(0.392, 8).slice(2)]], ["W30", "camera.m12", 9, [[CAMERA.x + 0.03, -0.38, CAMERA.z], [CAMERA.x + 0.025, -0.383], [0.29, -0.383], ...tray(-0.383, 9)]],
    ["W31", "xyz:0.62,-0.45,0.03", 10, [[0.62, -0.40], [0.29, -0.40], ...tray(-0.40, 10)]],
  ];
  for (const [id, a, gi, mid] of cables) {
    const pts = route(typeof a === "string" ? portPos(a) : a, gl(gi), { mid }); if (!pts) continue;
    const m = new THREE.Mesh(curveMesh(pts, 0.003), M.cable.clone()); m.userData.base = M.cable; world.add(m); register(m, `line:${id}`); (S.cables[id] ||= []).push(m);
  }
}
function updateLines() {
  for (const d of S.dyn) {
    if (d.kind !== "tool") continue;
    const top = (x, y, z) => wpos(RB.j2, V(x, y, z)), j1 = (x, y, z) => wpos(RB.j1, V(x, y, z)), dy = 0.004 * d.i - 0.006;
    const pts = [DP().add(V(0, 0, -0.004 * d.i)), wpos(RB.root, V(-0.20, dy, 0.10)), wpos(RB.root, V(-0.12, dy, 0.42)), j1(0.12, dy, 0.44), top(0.06, dy, 0.44), top(0.15, dy, 0.42), wpos(GP.toolA, V(0.035, dy, 0.03)), wpos(GP.toolA, V(0.04, dy, -0.05)), portPos(d.to)];
    d.m.geometry.dispose(); d.m.geometry = curveMesh(pts, 0.002);
  }
}

// ------------------------------------------------------------------------------------------------ explode
function applyExplode() {
  const k = S.explode;
  if (!S.exBase) {
    S.exBase = [];
    for (const o of world.children) {
      const n = o.userData.name || "";
      if (!n || /^(leg|railX|railY|line_|tpl_)/.test(n) || o.isGroup) continue;
      const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) continue;
      const c = world.worldToLocal(b.getCenter(V())); S.exBase.push({ o, p0: o.position.clone(), d: c.sub(V(0, 0, 0.1)).multiplyScalar(0.8) });
    }
  }
  for (const e of S.exBase) e.o.position.copy(e.p0).addScaledVector(e.d, k);
  for (const list of [...Object.values(S.tubes), ...Object.values(S.cables)]) for (const o of list) o.visible = k < 0.01;
}

// ------------------------------------------------------------------------------------------------ views
const keepAir = /^(mv|qm\d+|dv|frl|s0|s1|clamp|press|gripper|esc\d|line:T)/;
const keepElec = /^(cab|plc|isolator|mcb|mpcb|contactor|psu|stack|estop|buttons|con_|line:W|lc|door|camera|robot|conveyor|feed\d)/;
function applyViewMode() {
  const on = S.air || S.elec;
  for (const m of S.ghost) { const i = m.userData.inst || ""; const keep = (S.air && keepAir.test(i)) || (S.elec && keepElec.test(i)); m.material = on && !keep ? ghostOf(m.userData.mat0) : m.userData.mat0; }
  if (S.sel) highlight(S.sel);
}
function colourLines(f, io) {
  const st = f.lines.split(","), byId = Object.fromEntries(TUBES.map((k, i) => [k, st[i]]));
  for (const [id, list] of Object.entries(S.tubes)) for (const o of list) {
    const s = byId[id] || "vent";
    if (S.air) { const c = COL[s] ?? COL.vent; o.material.color.setHex(c); o.material.emissive.setHex(s === "vent" ? 0 : c); o.material.emissiveIntensity = 0.7; }
    else { o.material.color.copy(o.userData.base.color); o.material.emissive.setHex(0); }
  }
  const sigOf = { W20: ["RA_PANEL_REQ", "RA_HOME", "RA_DONE", "RA_EMPTY"].some(io), W22: io("LC_CLEAR"), W23: io("LC_CLEAR"), W24: io("DOOR_CLOSED"), W25: io("ESTOP_OK"), W26: io("START") || io("RESET"),
    W27: ["Y_S0_DOWN", "Y_S1_DOWN", "Y_CLAMP", "Y_UNCLAMP", "Y_GRIP", "Y_REL", "Y_PRESS"].some(io), W28: FEEDERS.some((x) => io(`ESC${x.k}`)), W29: io("Y_AIR"), W30: io("CAM_TRIG") || io("CAM_OK") || io("CAM_NG"), W31: io("CONV_OK") };
  for (const [id, list] of Object.entries(S.cables)) {
    const c = !S.elec ? null : sigOf[id] ? COL.sig : COL.off;
    for (const o of list) { if (c !== null) { o.material.color.setHex(c); o.material.emissive.setHex(c === COL.off ? 0 : c); o.material.emissiveIntensity = 0.6; } else { o.material.color.copy(o.userData.base.color); o.material.emissive.setHex(0); } }
  }
}

// ------------------------------------------------------------------------------------------------ selection
function highlight(inst) {
  for (const m of S.pick) {
    const sel = m.userData.inst === inst;
    if (sel && !m.userData.hl) { m.userData.hl = m.material; m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xb08a00); m.material.emissiveIntensity = 0.9; m.material.opacity = 1; m.material.transparent = false; m.material.depthWrite = true; }
    else if (!sel && m.userData.hl) { m.material = m.userData.hl; m.userData.hl = null; }
  }
}
function select(inst) {
  for (const m of S.pick) if (m.userData.hl) { m.material = m.userData.hl; m.userData.hl = null; }
  S.sel = inst; highlight(inst); S.iso.highlight(inst);
  if ($("tab-quiz").dataset.active === "1") { checkQuiz(inst); return; }
  showTab("part"); $("tab-part").innerHTML = partHtml(inst);
}
function partHtml(inst) {
  if (inst.startsWith("line:")) {
    const id = inst.slice(5), v = VALVES.find((x) => x.out2 === id || x.out4 === id);
    const txt = SUPPLY_INFO[id] || (v ? `${id}: ${v.tag} port ${v.out2 === id ? 2 : 4} -> ${ACTUATORS[v.act]?.tag} (${v.desc})` : `${id}: cable into the control cabinet`);
    return `<h3>${esc(id)}</h3><p>${esc(txt)}</p>`;
  }
  if (inst.startsWith("fastener:")) return `<h3>${esc(inst.slice(9))}</h3><p>Fastener (FabKit M1).</p>`;
  if (inst.startsWith("dev:")) { const d = DEV[inst.slice(4)]; return `<h3>${esc(d.name)}</h3><p>DIN-rail device (FabKit <span class="mono">${esc(d.file)}</span>): ${(d.w * 1000).toFixed(1)} mm wide, ${(d.d * 1000).toFixed(1)} mm deep. Snapped onto a TS35 rail by the robot press.</p>`; }
  const v = VALVES.find((x) => x.id === inst);
  if (v) return `<h3><span class="tag">${esc(v.tag)}</span> ${esc(v.type === "D" ? "5/2 bistable valve" : "5/2 valve, spring return")}</h3><p>${esc(v.desc)}</p><p class="dim">coils: ${esc(Object.values(v.coils).join(", "))}</p>`;
  const p = PARTS[inst];
  if (!p) return `<h3>${esc(inst)}</h3><p class="dim">FabKit component.</p>`;
  return `<h3>${p[0] ? `<span class="tag">${esc(p[0])}</span> ` : ""}${esc(p[1])}</h3><p>${esc(p[2])}</p><p class="dim">instance: ${esc(inst)}</p>`;
}
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null;
canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
canvas.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || e.button !== 0) return;
  const r = canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObjects(S.pick.filter((m) => m.visible && m.isMesh && !(m.material.transparent && m.material.opacity < 0.2)), false);
  if (hits.length) select(hits[0].object.userData.inst);
});

// ------------------------------------------------------------------------------------------------ frames
async function loadRun(id) {
  S.run = RUNS.find((r) => r.id === id);
  const res = simulate(id); S.frames = res.frames; S.events = res.events; S.meta = res.meta;
  S.dist = []; let d = 0; for (const f of S.frames) { d += f.conv * FRAME_DT; S.dist.push(d); }
  // devices the camera found wrong, and when it found them
  S.ngMarks = res.meta.panels.flatMap((p) => { const ev = res.events.find((e) => e.text.startsWith(`camera: panel ${p.id + 1} NG`)); if (!ev) return []; const o = ORDERS.find((x) => x.id === p.order), sl = slotsOf(o);
    return p.devs.filter((x) => sl[x.slot] && sl[x.slot].type !== x.type).map((x) => ({ dev: x.id, t: ev.t, panel: p.id })); });
  S.t = 0; S.playing = false; $("play").textContent = "Play";
  $("bannerLabel").textContent = S.run.label; $("bannerLabel").classList.toggle("fault", !!S.run.fault);
  $("bannerText").textContent = S.run.explain;
  buildProducts(res.meta); renderRunLog(); renderSeq(); applyViewMode(); applyFrame(0);
}
function frameAt(t) {
  const n = S.frames.length, u = Math.min(n - 1, Math.max(0, t / FRAME_DT)), i = Math.min(n - 2, Math.floor(u)), s = u - i, a = S.frames[i], b = S.frames[i + 1] || a;
  if (s <= 0) return a;
  const L = (x, y) => x + (y - x) * s, LP = (A, B) => A.map((p, k) => (!p || !B[k] || Math.abs(p[0] - B[k][0]) + Math.abs(p[1] - B[k][1]) + Math.abs(p[2] - B[k][2]) > 0.05 ? p : p.map((v, j) => L(v, B[k][j]))));
  return { ...a, qA: a.qA.map((v, k) => L(v, b.qA[k])), act: Object.fromEntries(Object.entries(a.act).map(([k, v]) => [k, L(v, b.act[k])])), PN: LP(a.PN, b.PN), DV: LP(a.DV, b.DV) };
}
const ioOf = (f) => (n) => f.io[IOI[n]] === "1";
const _m = new THREE.Matrix4(), _p = V(), _s = V(1, 1, 1), _qr = new THREE.Quaternion();
function applyFrame(t) {
  S.t = Math.max(0, Math.min(t, S.meta.duration));
  const fi = Math.min(S.frames.length - 1, Math.round(S.t / FRAME_DT)), f = frameAt(S.t), io = ioOf(f), A = f.act;
  setRobot(f.qA);
  setAxis("press/plate", TOOL.press * A.press);
  setAxis("grip/jaw_l", TOOL.stroke * (1 - A.grip)); setAxis("grip/jaw_r", TOOL.stroke * (1 - A.grip));
  setAxis("s0/rod", 0.05 * A.s0); setAxis("s1/rod", 0.05 * A.s1);
  CLAMPS.xs.forEach((_, i) => setAxis(`clamp${i}/plate`, CLAMPS.stroke * A.clamp));
  for (const fd of FEEDERS) { const e = A[`esc${fd.k}`]; setAxis(`gate${fd.k}/plate`, 0.025 * (1 - e)); setAxis(`hold${fd.k}/plate`, 0.006 * e); }
  // rollers turn with the conveyor
  const ang = (S.dist[fi] || 0) / CONV.rollerR;
  GP.rollerX.forEach((x, i) => { _qr.setFromAxisAngle(V(0, 1, 0), ang); _m.compose(_p.set(x, (CONV.y0 + CONV.y1) / 2, CONV.top - CONV.rollerR), _qr, _s); GP.rollers.setMatrixAt(i, _m); });
  GP.rollers.instanceMatrix.needsUpdate = true;
  // enclosures and devices
  f.PN.forEach((p, i) => { const g = S.encs[i]; g.visible = !!p; if (p) g.position.set(p[0], p[1], p[2]); });
  f.DV.forEach((p, i) => {
    const g = S.devs[i]; g.visible = p[2] > -1; if (!g.visible) return;
    g.position.set(p[0], p[1], p[2]); _qa.setFromAxisAngle(V(1, 0, 0), p[4] || 0); _qb.setFromAxisAngle(V(0, 0, 1), p[3]); g.quaternion.copy(_qa).multiply(_qb).multiply(Q90);
  });
  const mk = S.ngMarks.find((m) => S.t >= m.t && f.PN[m.panel] && Math.abs(f.PN[m.panel][2] - ENC.zo) < 0.01);
  S.ngMark.visible = !!mk;
  if (mk) { const p = f.DV[mk.dev], d = DEV[S.meta.devices[mk.dev].type]; S.ngMark.scale.set(d.w + 0.01, d.z[1] - d.z[0] + 0.01, d.d + 0.01); S.ngMark.position.set(p[0], p[1] + (d.z[0] + d.z[1]) / 2, p[2] + d.d / 2); }
  // camera field of view and strobe
  const trig = S.frames.slice(Math.max(0, fi - 30), fi + 1).some((x) => x.io[IOI.CAM_TRIG] === "1");
  GP.fov.visible = S.fov && trig; M.flash.opacity = io("CAM_TRIG") ? 0.95 : 0;
  for (const s of S.sensors) s.m.material.emissiveIntensity = io(s.sig) ? 1.6 : 0;
  for (const L of S.lamps) L.m.material.emissiveIntensity = io(L.sig) ? L.k : 0.02;
  M.led.emissiveIntensity = io("R_RUN") && !f.err ? 2 : 0;
  GP.door.rotation.z = io("DOOR_CLOSED") ? 0 : -75 * deg;
  const cdoor = S.named.get("cab/door"); if (cdoor) cdoor.visible = !S.door;
  updateLines(); colourLines(f, io);
  S.iso.update({ lines: Object.fromEntries(TUBES.map((k, i) => [k, f.lines.split(",")[i]])), spool: f.spool, io, act: A });
  updateUI(f, io);
}

// ------------------------------------------------------------------------------------------------ UI
const PRESETS = {
  overview: [[-1.05, -2.45, 1.65], [0.0, 0.05, 0.0]], robot: [[-0.05, -0.75, 0.95], [-0.40, 0.15, 0.30]], tool: null,
  feeders: [[-0.40, -0.10, 0.80], [-0.40, 0.38, 0.15]], panel: [[-0.15, -0.30, 1.05], [-0.25, -0.05, 0.15]], conveyor: [[0.30, -1.55, 0.65], [-0.10, -0.05, 0.10]],
  camera: [[0.15, -0.85, 0.75], [-0.30, -0.15, 0.30]], outfeed: [[1.75, -1.65, 0.55], [1.00, 0.0, -0.10]], cabinet: [[1.10, 1.95, 0.55], [0.62, 0.80, -0.38]],
  valves: [[0.30, -0.10, 0.50], [0.10, 0.40, 0.03]],
};
function setPreset(name) {
  let p = PRESETS[name];
  if (name === "tool") { const k = fk(frameAt(S.t || 0).qA, ROBOTS.A), t = [k.tcp[0], k.tcp[1], k.tcp[2] + TOOL.tcp]; p = [[t[0] + 0.25, t[1] - 0.30, t[2] + 0.18], [t[0], t[1], t[2] + 0.03]]; }
  camera.position.copy(Z2Y(p[0])); controls.target.copy(Z2Y(p[1])); controls.update();
}
function showTab(name) {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  document.querySelectorAll(".tab").forEach((d) => d.classList.toggle("on", d.id === `tab-${name}`));
  $("tab-quiz").dataset.active = name === "quiz" ? "1" : "0";
}
function setupUI() {
  for (const r of RUNS) $("runSel").add(new Option(r.label, r.id));
  $("runSel").onchange = () => loadRun($("runSel").value);
  const tog = (id, key) => { $(id).onclick = () => { S[key] = !S[key]; $(id).classList.toggle("on", S[key]); applyViewMode(); applyFrame(S.t); }; };
  tog("tAir", "air"); tog("tElec", "elec"); tog("tFov", "fov");
  $("tDoor").onclick = () => { S.door = !S.door; $("tDoor").classList.toggle("on", S.door); $("tDoor").textContent = S.door ? "Show cabinet door" : "Hide cabinet door"; applyFrame(S.t); };
  $("tPid").onclick = () => $("pid").classList.toggle("hidden"); $("pidClose").onclick = () => $("pid").classList.add("hidden");
  $("explode").oninput = (e) => { S.explode = +e.target.value; applyExplode(); };
  for (const name of Object.keys(PRESETS)) { const b = document.createElement("button"); b.textContent = name[0].toUpperCase() + name.slice(1); b.onclick = () => setPreset(name); $("presets").append(b); }
  document.querySelectorAll("#tabs button").forEach((b) => { b.onclick = () => { showTab(b.dataset.tab); applyFrame(S.t); }; });
  $("play").onclick = togglePlay;
  $("nextStep").onclick = () => { const i0 = Math.round(S.t / FRAME_DT), s0 = S.frames[Math.min(i0, S.frames.length - 1)].step; const j = S.frames.findIndex((f, i) => i > i0 && f.step !== s0); applyFrame(j < 0 ? S.meta.duration : S.frames[j].t); };
  $("speed").onchange = (e) => { S.speed = +e.target.value; };
  $("scrub").oninput = (e) => { S.playing = false; $("play").textContent = "Play"; applyFrame(+e.target.value / 1000 * S.meta.duration); };
  $("isoFit").onclick = () => S.iso.fit();
  $("isoBig").onclick = () => { $("dock").classList.toggle("big"); $("isoBig").textContent = $("dock").classList.contains("big") ? "Shrink" : "Enlarge"; };
  window.addEventListener("keydown", (e) => { if (e.code === "Space" && e.target.tagName !== "SELECT") { e.preventDefault(); togglePlay(); } });
  buildIoTab(); buildRobotTab(); renderQuiz();
}
function togglePlay() { if (S.t >= S.meta.duration - 1e-6) S.t = 0; S.playing = !S.playing; $("play").textContent = S.playing ? "Pause" : "Play"; }
function buildIoTab() {
  const cell = (r, out) => `<div class="io ${out ? "out" : ""}" data-io="${r[0]}" title="${esc(IO_INFO[r[0]] || "")}"><span>${r[0]}</span><span class="a">${r[1]}</span></div>`;
  $("tab-io").innerHTML = `<h4>PLC -KF1 inputs</h4><div class="iogrid">${PLC_IO.filter((r) => r[1].startsWith("DI")).map((r) => cell(r)).join("")}</div>
    <h4>PLC -KF1 outputs</h4><div class="iogrid">${PLC_IO.filter((r) => r[1].startsWith("DO")).map((r) => cell(r, true)).join("")}</div>
    <h4>Robot controller (T3 standard I/O)</h4><div class="iogrid">${ROBOT_IO.map((r) => cell(r, r[1].startsWith("Out"))).join("")}</div>`;
  S.ioCells = [...document.querySelectorAll("[data-io]")];
}
function buildRobotTab() {
  $("tab-robot").innerHTML = `<div class="sub" id="rdisp"></div><h4>SPEL+ program (illustrative)</h4><div class="prog" id="prog">${PROGRAM.map(([, s], i) => `<div data-l="${i}">${esc(s)}</div>`).join("")}</div>
    <h4>Joints</h4><div class="joints" id="joints">${["J1", "J2", "J3", "J4"].map((j) => `<span>${j}</span><div class="bar"><i id="bar${j}"></i></div><span class="mono" id="val${j}"></span>`).join("")}</div>
    <h4>Tool</h4><div class="kv"><span class="k">Gripper</span><span id="tGrip"></span><span class="k">Press</span><span id="tPress"></span></div>`;
  S.progLines = [...document.querySelectorAll("#prog div")];
}
function renderSeq() {
  $("tab-seq").innerHTML = `<h4>PLC sequence (timeline)</h4><table class="seq">${STEPS.map((s) => `<tr data-s="${s.split(" ")[0]}"><td class="tag">${s.split(" ")[0]}</td><td>${esc(s.split(" ").slice(1).join(" "))}</td></tr>`).join("")}</table>
    <h4>In parallel</h4><div class="kv"><span class="k">Robot</span><span id="seqR"></span><span class="k">Conveyor</span><span id="seqT"></span><span class="k">Camera</span><span id="seqC"></span></div>`;
  S.seqRows = [...document.querySelectorAll("#tab-seq tr")];
}
function renderRunLog() {
  const m = S.meta;
  $("tab-run").innerHTML = `<h3>${esc(m.label)}</h3><p>${esc(m.explain)}</p><div class="kv"><span class="k">Completed</span><span>${m.completed ? "yes, batch of 3" : "no"}</span>
    <span class="k">Cycle time</span><span>${m.cycleTime ? m.cycleTime.toFixed(1) + " s per panel (simulated)" : "-"}</span><span class="k">Counters</span><span>GOOD ${m.good}, NG ${m.reject}</span>
    ${m.hold ? `<span class="k">Stop</span><span>${esc(m.hold)}</span>` : ""}</div>
    <h4>Events</h4><div class="events">${S.events.map((e) => `<div data-t="${e.t}" class="${e.kind}"><span class="t">${e.t.toFixed(2)} s</span>${esc(e.text)}</div>`).join("")}</div>`;
  $("tab-run").querySelectorAll(".events div").forEach((d) => { d.onclick = () => applyFrame(+d.dataset.t); });
}
function renderQuiz() {
  const q = QUIZ[S.quiz];
  $("tab-quiz").innerHTML = `<p class="dim">Answer by clicking in the 3D view or the ISO diagram. ${S.quizDone.size} / ${QUIZ.length} solved.</p>
    <div class="quizq ${S.quizDone.has(S.quiz) ? "ok" : ""}"><b>Q${S.quiz + 1}.</b> ${esc(q.q)}<div id="quizFb" class="dim"></div><div class="quizbtns"><button id="qHint">Hint</button><button id="qNext">Next question</button></div></div>`;
  $("qHint").onclick = () => { $("quizFb").textContent = q.hint; };
  $("qNext").onclick = () => { S.quiz = (S.quiz + 1) % QUIZ.length; renderQuiz(); showTab("quiz"); };
}
function checkQuiz(inst) {
  const q = QUIZ[S.quiz];
  if (q.answer.includes(inst)) { S.quizDone.add(S.quiz); renderQuiz(); $("quizFb").innerHTML = `<span style="color:var(--sig)">Correct.</span> ${esc(q.explain)}`; }
  else $("quizFb").textContent = `Not ${PARTS[inst]?.[0] || inst}. Try again or take a hint.`;
}
// the panel at the work stop drawn as two rails, slot by slot
const SLOTCOL = { ".": "#2e2824", h: "#fbbf24", s: "#4ade80", x: "#ff5c5c" };
function renderPanels(f) {
  const el = $("tab-panels"); if (!el.classList.contains("on")) return;
  const outAt = (p) => S.events.find((e) => e.text.startsWith(`operator: panel ${p.id + 1} onto`))?.t ?? Infinity, missAt = S.events.find((e) => /missing at the infeed/.test(e.text))?.t ?? Infinity;
  const done = S.meta.panels.map((p) => (S.t >= outAt(p) ? (p.dest === "ok" ? "dispatched" : "rework") : p.state === "missing" && S.t >= missAt ? "missing" : ""));
  const key = `${f.wp}|${f.sl}|${done.join()}`; if (S.panelKey === key) return; S.panelKey = key;
  const rows = S.meta.panels.map((p, i) => { const o = ORDERS.find((x) => x.id === p.order); return `<tr><td>${p.id + 1}</td><td>${esc(o.name)}</td><td>${slotsOf(o).length}</td><td>${done[i]}</td></tr>`; }).join("");
  let svg = `<div class="dim">no enclosure at the work stop</div>`;
  if (f.wp >= 0) {
    const p = S.meta.panels[f.wp], o = ORDERS.find((x) => x.id === p.order), sl = slotsOf(o), sc = 1100, X = (lx) => 20 + (lx - ENC.start) * sc;
    const devAt = (i) => p.devs.find((d) => d.slot === i);
    svg = `<svg viewBox="0 0 320 170" width="100%" class="panelsvg"><rect x="4" y="4" width="312" height="162" rx="6" fill="#151210" stroke="#3a322c"/>` +
      [0, 1].map((r) => `<rect x="14" y="${46 + r * 70}" width="296" height="8" fill="#6b6f74"/><text x="14" y="${20 + r * 70}" class="t">rail ${r + 1}</text>`).join("") +
      sl.map((s, i) => { const d = DEV[s.type], st = f.sl[i] || ".", y = 26 + s.rail * 70, real = devAt(i), lab = st === "x" && real ? DEV[real.type].name.split(" ")[0] : d.name.split(" ")[0];
        return `<g><rect x="${X(s.lx - d.w / 2).toFixed(1)}" y="${y}" width="${(d.w * sc - 1).toFixed(1)}" height="48" rx="2" fill="${SLOTCOL[st]}" fill-opacity="${st === "." ? 1 : 0.85}" stroke="#a39a92" stroke-dasharray="${st === "." ? "3 2" : ""}"/><text x="${X(s.lx).toFixed(1)}" y="${y + 28}" class="s" text-anchor="middle">${esc(lab)}</text></g>`; }).join("") + `</svg>`;
    svg = `<h4>Panel ${f.wp + 1}: order ${o.id} (${esc(o.name)})</h4>${svg}<div class="legendrow"><span><i style="background:#2e2824"></i>empty</span><span><i style="background:#fbbf24"></i>on the rail, not snapped</span><span><i style="background:#4ade80"></i>snapped</span><span><i style="background:#ff5c5c"></i>wrong device</span></div>`;
  }
  el.innerHTML = `${svg}<h4>Orders of this run</h4><table class="seamtab"><tr><th>panel</th><th>order</th><th>devices</th><th>out</th></tr>${rows}</table>
    <div class="sub">Rail 1 is the upper rail (near the robot), rail 2 the lower one. Devices are placed left to right from 8 mm after the rail start; the camera compares type, position and snap state with the order.</div>`;
}
function updateUI(f, io) {
  $("time").textContent = `${S.t.toFixed(2)} s`; $("scrub").value = String(Math.round(S.t / S.meta.duration * 1000));
  $("stepName").textContent = f.hold ? `${STEPS[f.step]}  ·  ${f.hold}` : STEPS[f.step]; $("stepName").style.color = f.hold ? "#ff8a8a" : "";
  for (const c of S.ioCells) c.classList.toggle("on", io(c.dataset.io));
  S.progLines.forEach((d, i) => { d.classList.toggle("cur", i === f.line && !f.err); d.classList.toggle("err", i === f.line && !!f.err); });
  const R = ROBOTS.A;
  ["J1", "J2", "J3", "J4"].forEach((j, i) => { const v = f.qA[i], fr = i === 2 ? -v / R.lim[2] : (v / R.lim[i] + 1) / 2; $(`bar${j}`).style.left = `calc(${(fr * 100).toFixed(1)}% - 1px)`; $(`val${j}`).textContent = i === 2 ? `${(v * 1000).toFixed(1)} mm` : `${(v / deg).toFixed(1)}°`; });
  $("tGrip").textContent = f.act.grip < 0.02 ? "open" : io("GRIP_OK") ? `closed on a device (${(f.act.grip * 100).toFixed(0)} %)` : f.act.grip > 0.98 ? "closed, empty" : "moving";
  $("tPress").textContent = `${(f.act.press * 25).toFixed(1)} mm${io("PRESS_END") ? " · PRESS_END" : ""}`;
  $("rdisp").textContent = f.disp || ""; $("seqR").textContent = f.disp || "";
  $("seqT").textContent = f.conv > 0.001 ? `running ${(f.conv * 1000).toFixed(0)} mm/s` : `stopped · stops ${io("S0_UP") ? "up" : "down"} / ${io("S1_UP") ? "up" : "down"} · clamps ${io("CLAMPED") ? "closed" : io("CLAMP_OPEN") ? "open" : "moving"}`;
  $("seqC").textContent = io("CAM_TRIG") ? "trigger" : io("CAM_OK") ? "OK" : io("CAM_NG") ? "NG" : "idle";
  S.seqRows.forEach((r) => r.classList.toggle("cur", r.dataset.s === f.plc.replace(/b$/, "")));
  $("hud").innerHTML = `<span class="lamp g ${io("H_GREEN") ? "on" : ""}"></span><span class="lamp a ${io("H_AMBER") ? "on" : ""}"></span><span class="lamp r ${io("H_RED") ? "on" : ""}"></span>
    &nbsp;GOOD <b>${f.good}</b> · NG <b>${f.reject}</b><br>${f.wp >= 0 ? `panel ${f.wp + 1}: ${[...f.sl].filter((c) => c === "s").length}/${f.sl.length} snapped · ` : ""}air ${(f.pSup * 6).toFixed(1)} bar${!["T6", "T7"].includes(f.plc) ? "" : io("CAM_OK") ? ` · <span style="color:#4ade80">camera OK</span>` : io("CAM_NG") ? ` · <span style="color:#ff8a8a">camera NG</span>` : ""}${io("LC_CLEAR") ? "" : ` · <span style="color:#ff8a8a">light curtain</span>`}${io("DOOR_CLOSED") ? "" : ` · <span style="color:#ff8a8a">rear door open</span>`}${io("FEED_EMPTY") ? ` · <span style="color:#fbbf24">feeder empty</span>` : ""}`;
  $("tab-run").querySelectorAll(".events div").forEach((d) => d.classList.toggle("past", +d.dataset.t > S.t));
  renderPanels(f);
}
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.playing && S.meta) { let t = S.t + dt * S.speed; if (t >= S.meta.duration) { t = S.meta.duration; S.playing = false; $("play").textContent = "Play"; } applyFrame(t); }
  controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop);
}
window.__demo = { S, applyFrame, loadRun, setPreset, select, RB, GP, camera, controls, frameAt, checkPanel };
init().catch((e) => { console.error(e); $("loading").textContent = "Failed to load: " + e.message; });
