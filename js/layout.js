// Layout of the DIN-rail panel assembly cell. Metres, Z up. Origin: centre of the 1.6 x 0.8 m plate top,
// +x to the right (conveyor flow), -y to the operator.
export const deg = Math.PI / 180;
export const PLATE = { w: 1.6, d: 0.8, t: 0.015, legH: 0.85 };

// ---------------------------------------------------------------- conveyor (roller conveyor along +x through the cell)
// Inner guides at y0 / y1; the cell section on the table is driven by motor -MA1 (contactor -QA1); the infeed and outfeed
// extensions are part of the line outside the table.
export const CONV = { top: 0.10, rollerR: 0.02, pitch: 0.075, y0: -0.330, y1: 0.188, x0: -1.75, x1: 1.05, v: 0.25, acc: 0.6 };

// ---------------------------------------------------------------- the product: FabKit enclosure_2rail_v2 600x500x210, door removed
// Lies on its back, opening up. Enclosure frame (lx, ly, lz): x along the rails, -y = front (opening), z = height (0 = bottom).
// World: (x + lx, y0 + lz, zo - ly). Rails: TS35 front face at ly = railFace, at lz = 0.29 (lower) and 0.415 (upper).
export const ENC = { x0: -0.303, x1: 0.318, back: 0.109, rim: -0.085, wall: 0.0015, lz: [0, 0.5], lugs: [-0.045, 0.545],
  rails: [0.415, 0.29], railFace: 0.0835, railX: [-0.27, 0.27], start: -0.262, y0: -0.320 };
ENC.zo = CONV.top + ENC.back;                                    // world z of the enclosure origin
ENC.rimZ = ENC.zo - ENC.rim;                                     // world z of the open rim
ENC.railZ = ENC.zo - ENC.railFace;                               // world z of the rail front faces
export const encToWorld = (x, [lx, ly, lz]) => [x + lx, ENC.y0 + lz, ENC.zo - ly];
// conveyor positions of the enclosure origin: waiting at the infeed stop, work stop, outfeed end stop
export const POS = { IN: -0.81, W: -0.15, OUT: 0.51 };
export const STOPS = { s0: POS.IN + ENC.x1, s1: POS.W + ENC.x1, end: POS.OUT + ENC.x1 };   // x of the leading edge at each stop
export const SPAWN = -1.6;                                       // where the next enclosure appears on the upstream line

// ---------------------------------------------------------------- DIN-rail devices (FabKit catalogue parts)
// w = width along the rail, d = depth (rail face to front), z = height extent across the rail (device z, lz direction)
export const DEV = {
  mcb1: { file: "mcb_v2_C10", name: "MCB 1P C10", tag: "FC", w: 0.0176, d: 0.0770, z: [-0.046, 0.043] },
  mcb3: { file: "mcb_3p_v2_C16", name: "MCB 3P C16", tag: "FC", w: 0.0532, d: 0.0775, z: [-0.046, 0.043] },
  cont: { file: "contactor_v2_9A-24VDC", name: "Contactor 9 A", tag: "QA", w: 0.0448, d: 0.0861, z: [-0.044, 0.041] },
  mpcb: { file: "mpcb_v2_1-1.6A", name: "MPCB 1-1.6 A", tag: "QA", w: 0.0448, d: 0.0944, z: [-0.048, 0.045] },
  psu: { file: "psu_24v_v2_2.5A", name: "PSU 24 V 2.5 A", tag: "TB", w: 0.0358, d: 0.0626, z: [-0.048, 0.045] },
};
export const GAP = 0.0005;                                       // between neighbouring devices on a rail
export const GRIP_DEPTH = 0.012;                                 // fingers grip 12 mm below the device front
export const devGripLocal = (t) => [0, -DEV[t].d + GRIP_DEPTH, (DEV[t].z[0] + DEV[t].z[1]) / 2];

// panel orders: rail 0 = upper rail (near the robot), rail 1 = lower rail; devices left-justified from ENC.start
export const ORDERS = [
  { id: 1, name: "Motor starter", rails: [["mcb3", "mpcb", "cont"], ["psu", "mcb1", "mcb1"]] },
  { id: 2, name: "Two motor feeders", rails: [["mcb3", "mpcb", "cont", "mpcb", "cont"], ["psu", "mcb1", "mcb1"]] },
  { id: 3, name: "Lighting and control", rails: [["mcb3", "mcb1", "mcb1", "mcb1", "mcb1"], ["psu", "mcb1", "mcb1", "cont"]] },
];
// slots of an order in placing order (upper rail first, left to right): enclosure-local x of the device centre
export function slotsOf(order) {
  const out = [];
  order.rails.forEach((row, r) => { let x = ENC.start; row.forEach((t, i) => { out.push({ rail: r, i, type: t, lx: x + DEV[t].w / 2 }); x += DEV[t].w + GAP; }); });
  return out;
}

// ---------------------------------------------------------------- gravity feeders behind the robot
// Each chute runs along +y from its nest (end stop at y = nestY) up to the rack behind the table. Devices lie on their backs,
// width along the chute (device yaw +90 deg). Escapement: a pop-up gate (guided cylinder from below) between the nest and the
// queue, and a clamp pad from below pressing the 2nd device against the chute's top lips; one 5/2 valve, cross-plumbed.
export const FEED = { nestY: 0.245, front: 0.210, slope: 12 * deg, len: 0.36, inner: 0.097, wall: 0.004, flat: 0.10, gateGap: 0.012 };
export const FEEDERS = [
  { k: 1, type: "mcb1", x: -0.297, stock: 13 },
  { k: 2, type: "mcb3", x: -0.603, stock: 4 },
  { k: 3, type: "cont", x: -0.194, stock: 5 },
  { k: 4, type: "mpcb", x: -0.706, stock: 4 },
  { k: 5, type: "psu", x: -0.091, stock: 4 },
];
FEEDERS.forEach((f) => { f.floor = FEED.front - DEV[f.type].d; });   // nest floor height: all device fronts at FEED.front
export const feederOf = (type) => FEEDERS.find((f) => f.type === type);
// device origin (rail clip face) at chute coordinate s (distance of the device centre from the end stop)
export function chutePose(f, s) {
  const w = DEV[f.type].w, ds = Math.max(0, s - FEED.flat), tilt = s > FEED.flat ? FEED.slope : 0;
  return [f.x, FEED.nestY + s, f.floor + ds * Math.tan(FEED.slope), Math.PI / 2, tilt, w];
}
export const nestS = (f) => DEV[f.type].w / 2;
export const queueS = (f, j) => DEV[f.type].w + FEED.gateGap + (j + 0.5) * DEV[f.type].w;   // j = 0: first device behind the gate
export const gateS = (f) => DEV[f.type].w + FEED.gateGap / 2;

// ---------------------------------------------------------------- robot tool (tool coordinates: shaft end = origin, z down)
// adapter 10 mm, guided cylinder 16x25 as press, parallel gripper 20 flipped on its plate, 6 mm jaw extensions, flat fingers 20.
// Grip faces 84.5 mm apart with the jaws closed, 96.5 mm open; TCP = grip point (finger port), press retracted.
export const TOOL = { adapter: 0.010, pressTop: -0.010, plate: -0.079, jaw: -0.161, ext: 0.006, fingerL: 0.045, gripZ: 0.037,
  closed: 0.0845, stroke: 0.006, press: 0.025, pressFree: 0.020 };
TOOL.tcp = TOOL.jaw - TOOL.ext - TOOL.gripZ;                    // -0.204
TOOL.tip = TOOL.jaw - TOOL.ext - TOOL.fingerL;                  // -0.212
TOOL.open = TOOL.closed + 2 * TOOL.stroke;
export const jawFrac = (t) => Math.min(1, Math.max(0, (TOOL.open - (DEV[t].z[1] - DEV[t].z[0])) / (2 * TOOL.stroke)));   // closing fraction at contact

// ---------------------------------------------------------------- Epson T3-401S on a cantilever pedestal behind the conveyor, facing -y
const T3BASE = { L1: 0.225, L2: 0.175, stroke: 0.150, lim: [132 * deg, 141 * deg, 0.150, 360 * deg],
  shaftEnd0: 0.1607, shaftLen: 0.330, arm1: [0.1923, 0.2273], arm2: [0.2362, 0.4127] };
export const Z_SAFE = ENC.rimZ + 0.031;                          // travel height of the TCP: finger tips 23 mm above the rim
export const ROBOTS = { A: { ...T3BASE, id: "A", x: POS.W - 0.30, y: 0.24, face: -90 * deg, riser: 0, tool: { off: [0, 0, TOOL.tcp], grip: 0 }, zSafe: Z_SAFE } };
for (const r of Object.values(ROBOTS)) { r.zTop = r.zSafe - r.tool.off[2]; r.riser = +(r.zTop - r.shaftEnd0).toFixed(4); }

// ---------------------------------------------------------------- periphery
export const CLAMPS = { xs: [POS.W - 0.20, POS.W + 0.17], y: -0.402, z: 0.165, stroke: 0.025, contact: 0.52 };   // guided 20x25, push +y
export const CAMERA = { x: POS.W - 0.146, y: -0.300, z: 0.455, aim: [POS.W - 0.146, ENC.y0 + 0.352, 0.20] };   // VC1 looking at both rails
export const GUARD = { x0: -0.80, x1: 0.19, y0: -0.40, y1: 0.64, h: 0.95, tunnel: 0.36 };   // rear wall behind the feeder rack
export const CURTAIN = { y: -0.415, x0: -0.76, x1: 0.15 };
export const MANIFOLD = { A: [0.30, 0.33], B: [-0.42, 0.355] };   // A: conveyor, clamp and tool valves; B: escapements behind the robot
export const FRL = { x: 0.62, y: 0.34 };
export const CABINET = { x: 0.62, y: 0.80, z: -(PLATE.legH + PLATE.t) };   // floor-standing, behind the table on the right
export const CARTS = { ok: [1.45, 0.48], ng: [1.45, -0.62], top: -0.42 };   // dispatch cart and rework rack beyond the outfeed end
