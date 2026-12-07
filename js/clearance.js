// Coarse clearance model: the T3 (links, press, gripper, fingers) as vertical prisms against station boxes.
// The fingers are "low": at a work point (nest, rail slot) they may go down next to the device, into the nest and the enclosure.
import { ROBOTS, ENC, POS, FEEDERS, FEED, gateS, TOOL, GUARD, CURTAIN, CAMERA, CLAMPS } from "./layout.js";
import { fk } from "./kin.js";

const bx = (name, x0, y0, z0, x1, y1, z1) => [name, [x0, y0, z0], [x1, y1, z1]];
const R0 = ROBOTS.A;
const W = POS.W, ey0 = ENC.y0, top = ENC.rimZ, bot = ENC.zo - ENC.back, tW = 0.003;
const chuteHalf = FEED.inner / 2 + FEED.wall, rise = (FEED.len - FEED.flat) * Math.tan(FEED.slope);
export const OBSTACLES = [
  // enclosure at the work stop (walls up to the rim)
  bx("enclosure front wall", W - 0.30, ey0 - tW, bot, W + 0.30, ey0, top), bx("enclosure rear wall", W - 0.30, ey0 + 0.5, bot, W + 0.30, ey0 + 0.5 + tW, top),
  bx("enclosure left wall", W - 0.30 - tW, ey0, bot, W - 0.30, ey0 + 0.5, top), bx("enclosure right wall", W + 0.30, ey0, bot, W + 0.30 + tW, ey0 + 0.5, top),
  bx("wiring duct", W - 0.27, ey0 + 0.124, bot, W + 0.27, ey0 + 0.166, ENC.zo - 0.036),
  // feeders: queue walls (flat part and inclined part), low nest walls
  ...FEEDERS.flatMap((f) => [
    bx(`feeder ${f.k} chute`, f.x - chuteHalf, FEED.nestY + gateS(f), 0, f.x + chuteHalf, FEED.nestY + FEED.flat, FEED.front - 0.004),
    bx(`feeder ${f.k} chute (inclined)`, f.x - chuteHalf, FEED.nestY + FEED.flat, 0, f.x + chuteHalf, FEED.nestY + FEED.len, FEED.front - 0.004 + rise),
    bx(`feeder ${f.k} nest`, f.x - chuteHalf, FEED.nestY - 0.006, 0, f.x + chuteHalf, FEED.nestY + gateS(f), f.floor + 0.015),
  ]),
  // guards, light curtain, camera, clamps
  bx("guard rear", GUARD.x0, GUARD.y1, 0, GUARD.x1, GUARD.y1 + 0.02, GUARD.h),
  bx("guard left", GUARD.x0 - 0.02, GUARD.y0, GUARD.tunnel, GUARD.x0, GUARD.y1, GUARD.h), bx("guard right", GUARD.x1, GUARD.y0, GUARD.tunnel, GUARD.x1 + 0.02, GUARD.y1, GUARD.h),
  bx("light curtain TX", CURTAIN.x0 - 0.02, CURTAIN.y - 0.02, 0, CURTAIN.x0 + 0.02, CURTAIN.y + 0.02, 0.52),
  bx("light curtain RX", CURTAIN.x1 - 0.02, CURTAIN.y - 0.02, 0, CURTAIN.x1 + 0.02, CURTAIN.y + 0.02, 0.52),
  bx("camera", CAMERA.x - 0.045, CAMERA.y - 0.09, CAMERA.z - 0.05, CAMERA.x + 0.045, CAMERA.y + 0.05, CAMERA.z + 0.06),
  bx("camera post", CAMERA.x - 0.02, GUARD.y0 + 0.005, 0, CAMERA.x + 0.02, GUARD.y0 + 0.045, CAMERA.z + 0.06),
  ...CLAMPS.xs.map((x, i) => bx(`clamp ${i + 1}`, x - 0.03, CLAMPS.y, CLAMPS.z - 0.02, x + 0.03, CLAMPS.y + 0.075, CLAMPS.z + 0.02)),
  // the robot's own base and pedestal: only the tool and the shaft can hit them (the arms are above, J1 limits keep arm 1 off the back)
  [...bx("robot base", R0.x - 0.075, R0.y - 0.056, R0.riser - 0.015, R0.x + 0.075, R0.y + 0.185, R0.riser + R0.arm1[0] - 0.02), true],
  [...bx("robot pedestal", R0.x - 0.07, R0.y + 0.02, 0, R0.x + 0.07, R0.y + 0.185, R0.riser), true],
];
function segRect(a, b, lo, hi) {
  let best = Infinity;
  for (let i = 0; i <= 16; i++) { const s = i / 16, p = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]; best = Math.min(best, Math.hypot(Math.max(lo[0] - p[0], 0, p[0] - hi[0]), Math.max(lo[1] - p[1], 0, p[1] - hi[1]))); }
  return best;
}
export function prisms(q, R, press = 0) {
  const k = fk(q, R), Rz = R.riser, j3 = k.tcp, ze = k.tcp[2], c = Math.cos(k.yaw), s = Math.sin(k.yaw);
  const u = [(j3[0] - k.j2[0]) / R.L2, (j3[1] - k.j2[1]) / R.L2], z2 = [Rz + R.arm2[0], Rz + R.arm2[1]];
  const at = (x) => [j3[0] + x * c, j3[1] + x * s];                   // point on the tool x axis (jaw direction)
  const pz = ze - press * TOOL.press, fx = TOOL.closed / 2 + 0.013;
  return [
    { name: "arm 1", a: [R.x, R.y], b: k.j2, r: 0.039, z0: Rz + R.arm1[0], z1: Rz + R.arm1[1] },
    { name: "arm 2 rear", a: [k.j2[0] - u[0] * 0.048, k.j2[1] - u[1] * 0.048], b: [k.j2[0] + u[0] * 0.066, k.j2[1] + u[1] * 0.066], r: 0.0647, z0: z2[0], z1: z2[1] },
    { name: "arm 2 front", a: [k.j2[0] + u[0] * 0.066, k.j2[1] + u[1] * 0.066], b: j3, r: 0.048, z0: z2[0], z1: z2[1] },
    { name: "shaft", a: j3, b: j3, r: 0.010, z0: ze, z1: ze + R.shaftLen },
    { name: "press", a: j3, b: j3, r: 0.029, z0: ze + TOOL.plate, z1: ze, tool: true },
    { name: "gripper", a: at(-0.035), b: at(0.035), r: 0.017, z0: pz + TOOL.jaw, z1: pz + TOOL.plate, tool: true },
    { name: "finger L", a: at(-fx), b: at(-fx), r: 0.014, z0: pz + TOOL.tip, z1: pz + TOOL.jaw, tool: true, low: true },
    { name: "finger R", a: at(fx), b: at(fx), r: 0.014, z0: pz + TOOL.tip, z1: pz + TOOL.jaw, tool: true, low: true },
  ];
}
// at a work point the fingers may touch the nest and the enclosure: such pairs are skipped by workZone
export function clearanceAt(qA, _qB = null, opt = {}) {
  let best = { mm: Infinity, where: "" };
  for (const pr of prisms(qA, ROBOTS.A, opt.press || 0)) for (const b of OBSTACLES) {
    if (pr.tool && opt.workZone && opt.workZone(pr, b)) continue;
    if (b[3] && pr.name.startsWith("arm")) continue;
    const d = Math.hypot(Math.max(0, segRect(pr.a, pr.b, b[1], b[2]) - pr.r), Math.max(0, b[1][2] - pr.z1, pr.z0 - b[2][2])) * 1000;
    if (d < best.mm) best = { mm: d, where: `${pr.name} - ${b[0]}` };
  }
  return best;
}
