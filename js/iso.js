// Live ISO 1219-1 circuit diagram generated from the valve list in data.js, plus the P&ID / control overview.
import { VALVES, ACTUATORS } from "./data.js";

const NS = "http://www.w3.org/2000/svg";
const C = { air: "#22d3ee", exh: "#c084fc", vent: "#5c5048", trap: "#fb923c", coil: "#facc15", on: "#4ade80", off: "#2e2824", sym: "#a39a92", txt: "#ddd4cc", dim: "#b3a89f", hi: "#facc15" };
export const ACT_INST = { s0: "s0", s1: "s1", clamp: "clamp", grip: "gripper", press: "press", esc1: "esc1", esc2: "esc2", esc3: "esc3", esc4: "esc4", esc5: "esc5" };
const JAW = (k) => k === "grip";
const NA = VALVES.filter((v) => v.mf === "A").length, NB = VALVES.length - NA, PITCH = 116, GAPB = 60, X0 = 330, VY = 330, AY = 120, W = X0 + (VALVES.length + 1) * PITCH + GAPB + 120, H = 460;
const vx = (i) => X0 + i * PITCH + (i >= NA ? GAPB + PITCH : 0);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const T = (x, y, s, c = "t", a = "middle") => `<text x="${x}" y="${y}" class="${c}" text-anchor="${a}">${esc(s)}</text>`;

function valveSym(v, x) {
  const n = 2, w = 30, h = 26, g = [];
  const sq = (i) => {
    const sx = i * w, kind = n === 3 ? ["a", "c", "b"][i] : ["b", "a"][i];   // left square = coil 14 position
    let inner;
    if (kind === "c") inner = `<path d="M${sx + 8},${h}v-8M${sx + 4},${h - 8}h8M${sx + 22},${h}v-8M${sx + 18},${h - 8}h8M${sx + 8},0v8M${sx + 4},8h8M${sx + 22},0v8M${sx + 18},8h8" class="sym"/>`;
    else if (kind === "b") inner = `<path d="M${sx + 15},${h}L${sx + 6},2M${sx + 24},2L${sx + 24},${h}" class="sym" marker-end="url(#ah)"/>`;
    else inner = `<path d="M${sx + 15},${h}L${sx + 24},2M${sx + 6},2L${sx + 6},${h}" class="sym" marker-end="url(#ah)"/>`;
    return `<g><rect x="${sx}" width="${w}" height="${h}" class="sq" data-sq="${kind}"/>${inner}</g>`;
  };
  for (let i = 0; i < n; i++) g.push(sq(i));
  const wtot = n * w;
  const coilL = `<g data-coil="${v.coils.c14 || ""}"><rect x="-14" y="6" width="12" height="14" class="coil"/><path d="M-14,20L-2,6" class="sym"/></g>`;
  const right = v.coils.c12 ? `<g data-coil="${v.coils.c12}"><rect x="${wtot + 2}" y="6" width="12" height="14" class="coil"/><path d="M${wtot + 2},20L${wtot + 14},6" class="sym"/></g>`
    : `<path d="M${wtot},13h4l2,-5 3,10 3,-10 3,10 2,-5h3" class="sym"/>`;
  return `<g transform="translate(${x - 15},${VY})"><g class="spool" data-v="${v.id}">${g.join("")}${coilL}${right}</g></g>`;
}
function actSym(k, a, x) {
  const tag = a.tag, y = AY;
  let body;
  if (JAW(k)) body = `<rect x="-26" y="-14" width="52" height="28" class="act"/><path d="M-12,-14v-12h-8M12,-14v-12h8" class="sym" data-jaw="${k}"/>`;
  else body = `<rect x="-36" y="-12" width="72" height="24" class="act"/><g data-rod="${k}"><rect x="-30" y="-12" width="5" height="24" class="piston"/><path d="M-25,0H44" class="rod"/></g>`;
  const lab = a.title.split(":")[0];
  return `<g transform="translate(${x},${y})" data-inst="${ACT_INST[k]}" class="pick">${body}${T(0, -34, tag, "g")}${T(0, 30, lab.length > 24 ? lab.slice(0, 23) + "…" : lab, "d")}</g>`;
}

export function createIso(container, { onPick } = {}) {
  const parts = [];
  // supply: source, FRL -AZ1, dump valve -QM0, bus
  parts.push(`<g data-inst="frl" class="pick"><circle cx="40" cy="${VY + 70}" r="9" class="sym"/><path d="M36,${VY + 66}l8,4 -8,4z" fill="${C.sym}"/>
    <rect x="70" y="${VY + 52}" width="70" height="36" rx="3" class="box"/>${T(105, VY + 74, "-AZ1 FRL", "d")}</g>
    <g data-inst="dv" class="pick"><rect x="170" y="${VY + 52}" width="64" height="36" rx="3" class="box"/>${T(202, VY + 68, "-QM0", "g")}${T(202, VY + 81, "dump / soft start", "d")}</g>`);
  const xB = vx(NA);
  parts.push(`<path data-line="T00" d="M49,${VY + 70}H70M140,${VY + 70}H170" class="ln"/><path data-line="T01" d="M234,${VY + 70}H${X0 - 40}V${VY + 60}H${vx(NA - 1) + 40}" class="ln"/><path data-line="T01B" d="M234,${VY + 76}H${X0 - 48}V${VY + 104}H${xB - 40}V${VY + 60}H${vx(VALVES.length - 1) + 40}" class="ln"/>`);
  parts.push(`<g data-inst="mvA" class="pick"><rect x="${X0 - 55}" y="${VY - 18}" width="${(NA + 1) * PITCH - 20}" height="96" rx="4" class="mf"/>${T(X0 - 48, VY + 92, `-QM0A, 6 stations (${NA} valves + blank)`, "d", "start")}</g>`);
  parts.push(`<g data-inst="mvB" class="pick"><rect x="${xB - 55}" y="${VY - 18}" width="${(NB + 1) * PITCH - 20}" height="96" rx="4" class="mf"/>${T(xB - 48, VY + 92, `-QM0B escapements, 6 stations (${NB} valves + blank)`, "d", "start")}</g>`);
  VALVES.forEach((v, i) => {
    const x = vx(i);
    parts.push(`<g data-inst="${v.id}" class="pick">${valveSym(v, x)}${T(x, VY + 44, v.tag, "g")}${T(x, VY - 26, v.type === "D" ? "5/2 bistable" : "5/2", "d")}</g>`);
    parts.push(`<path d="M${x},${VY + 26}V${VY + 60}" class="ln" data-line="${v.mf === "A" ? "T01" : "T01B"}"/>`);
    const a = ACTUATORS[v.act];
    if (a) {
      parts.push(actSym(v.act, a, x));
      const pA = a.extendOn === "2" ? v.out2 : v.out4, pB = pA === v.out4 ? v.out2 : v.out4;   // left tube = the port that extends / closes
      parts.push(`<path data-line="${pA}" d="M${x - 8},${VY}V${AY + 60}H${x - 24}V${AY + 12}" class="ln"/>${T(x - 12, VY - 6, pA, "p", "end")}`);
      if (pB) parts.push(`<path data-line="${pB}" d="M${x + 8},${VY}V${AY + 48}H${x + 24}V${AY + 12}" class="ln"/>${T(x + 12, VY - 6, pB, "p", "start")}`);
      const sens = Object.values(a.sensors);
      parts.push(`<g>${sens.map((s, j) => `<g data-sens="${s}"><rect x="${x + 28}" y="${AY + 50 + j * 13}" width="10" height="8" class="sens"/></g>${T(x + 41, AY + 57 + j * 13, s, "p", "start")}`).join("")}</g>`);   // one row per sensor, right of the tubes
    }
  });
  container.innerHTML = `<svg xmlns="${NS}" viewBox="0 0 ${W} ${H}" width="100%" height="100%" class="iso" preserveAspectRatio="xMidYMid meet">
  <style>.iso text{font-family:system-ui,sans-serif;pointer-events:none}.iso .t{fill:${C.txt};font-size:11px}.iso .d{fill:${C.dim};font-size:10px}.iso .p{fill:${C.dim};font-size:8.5px}
  .iso .g{fill:#f1ebe5;font-size:11.5px;font-weight:600}.iso .o{fill:#fbbf24;font-size:12px;font-weight:600}.iso .sym{fill:none;stroke:${C.sym};stroke-width:1.3}
  .iso .sq{fill:#151210;stroke:#6b5d52;stroke-width:1.3}.iso .sq.on{fill:#3a2a1a;stroke:#f1ebe5}.iso .coil{fill:${C.off};stroke:${C.sym}}.iso .coil.on{fill:${C.coil}}
  .iso .act{fill:#1d1916;stroke:${C.sym};stroke-width:1.4}.iso .piston{fill:${C.sym}}.iso .rod{stroke:${C.sym};stroke-width:3}.iso .sens{fill:${C.off};stroke:${C.dim}}.iso .sens.on{fill:${C.on}}
  .iso .ln{fill:none;stroke:${C.vent};stroke-width:2}.iso .box{fill:#1d1916;stroke:${C.sym}}.iso .mf{fill:none;stroke:#6b5d52;stroke-dasharray:5 4}.iso .pick{cursor:pointer}.iso .hl{filter:drop-shadow(0 0 4px ${C.hi})}</style>
  <defs><marker id="ah" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L6,3L0,6z" fill="${C.sym}"/></marker></defs>
  <rect width="${W}" height="${H}" fill="#151210"/><g id="vp">${parts.join("")}</g></svg>`;
  const svg = container.querySelector("svg");
  const lines = [...svg.querySelectorAll("[data-line]")], spools = [...svg.querySelectorAll(".spool")];
  const coils = [...svg.querySelectorAll("[data-coil]")], sens = [...svg.querySelectorAll("[data-sens]")], rods = [...svg.querySelectorAll("[data-rod]")];
  let vb = [0, 0, W, H]; const apply = () => svg.setAttribute("viewBox", vb.map((n) => n.toFixed(1)).join(" "));
  svg.addEventListener("wheel", (e) => { e.preventDefault(); const r = svg.getBoundingClientRect(), k = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const mx = vb[0] + (e.clientX - r.left) / r.width * vb[2], my = vb[1] + (e.clientY - r.top) / r.height * vb[3];
    vb = [mx - (mx - vb[0]) * k, my - (my - vb[1]) * k, vb[2] * k, vb[3] * k]; apply(); }, { passive: false });
  let drag = null;
  svg.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, vb: vb.slice(), moved: false }; });
  svg.addEventListener("pointermove", (e) => { if (!drag) return; const r = svg.getBoundingClientRect(); const dx = (e.clientX - drag.x) / r.width * vb[2], dy = (e.clientY - drag.y) / r.height * vb[3];
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) drag.moved = true; vb = [drag.vb[0] - dx, drag.vb[1] - dy, vb[2], vb[3]]; apply(); });
  svg.addEventListener("pointerup", (e) => { const d = drag; drag = null; if (d && !d.moved) { const g = e.target.closest("[data-inst],[data-line]"); if (g && onPick) onPick(g.dataset.inst || "line:" + g.dataset.line); } });
  return {
    update(st) {
      for (const l of lines) { const s = st.lines[l.dataset.line] || "vent"; l.style.stroke = C[s] || C.vent; l.style.strokeWidth = s === "vent" ? 1.6 : 2.4; }
      for (const sp of spools) {
        const v = VALVES.find((x) => x.id === sp.dataset.v), pos = st.spool[v.id], n = 2;
        const idx = n === 3 ? { a: 0, c: 1, b: 2 }[pos] : pos === "b" ? 0 : 1;
        const shift = n === 3 ? (1 - idx) * 30 : (idx === 0 ? 0 : -30) + 15;
        sp.setAttribute("transform", `translate(${shift},0)`);
        sp.querySelectorAll(".sq").forEach((q) => q.classList.toggle("on", q.dataset.sq === pos));
      }
      for (const c of coils) c.querySelector("rect").classList.toggle("on", !!st.io(c.dataset.coil));
      for (const s of sens) s.querySelector("rect").classList.toggle("on", !!st.io(s.dataset.sens));
      for (const r of rods) { const x = st.act[r.dataset.rod] ?? 0; r.setAttribute("transform", `translate(${(x * 40).toFixed(1)},0)`); }
    },
    highlight(inst) { svg.querySelectorAll(".hl").forEach((e) => e.classList.remove("hl")); if (inst) svg.querySelectorAll(`[data-inst="${inst}"]`).forEach((e) => e.classList.add("hl")); },
    fit() { vb = [0, 0, W, H]; apply(); },
  };
}

export function pidSvg() {
  const bx = (x, y, w, h, t, lines = [], cls = "b") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" class="${cls}"/><text x="${x + 10}" y="${y + 20}" class="h2">${esc(t)}</text>${lines.map((l, i) => `<text x="${x + 10}" y="${y + 38 + i * 15}" class="d">${esc(l)}</text>`).join("")}`;
  const ar = (d, c = "#22d3ee") => `<path d="${d}" stroke="${c}" stroke-width="2" fill="none" marker-end="url(#pm)"/>`;
  const sig = (d) => ar(d, "#4ade80");
  return `<svg xmlns="${NS}" viewBox="0 0 1500 900" width="100%" style="display:block;background:#151210" class="pid">
  <style>.pid text{font-family:system-ui,sans-serif}.pid .h{fill:#f1ebe5;font-size:18px;font-weight:600}.pid .h2{fill:#f1ebe5;font-size:13px;font-weight:600}.pid .d{fill:#b3a89f;font-size:11.5px}.pid .b{fill:#1d1916;stroke:#a39a92}.pid .r{fill:#1d1916;stroke:#f0a050;stroke-dasharray:6 4}</style>
  <defs><marker id="pm" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L8,4L0,8z" fill="context-stroke"/></marker></defs>
  <text x="30" y="40" class="h">DIN-rail panel assembly cell - P&amp;ID / control overview</text>
  ${bx(30, 80, 160, 70, "-AZ1 FRL + ISO 6150", ["filter, regulator 6 bar", "shop-air coupling"])}${bx(220, 80, 160, 70, "-QM0 dump valve", ["soft start, AIR_OK DI11", "coil Y_AIR DO0"])}
  ${ar("M190,115H220")}${ar("M380,105H430")}${ar("M380,125H405V310H430")}
  ${bx(430, 60, 300, 170, "-QM0A manifold (6 stations)", ["QM1 / QM2 stops -> MM1 / MM2 ISO 15552 Ø32×50", "   spring position = stop up", "QM3 clamps (bistable) -> MM3 2 × guided Ø20×25", "QM4 gripper (bistable, robot) -> MM4", "QM5 press (robot) -> MM5 guided Ø16×25", "QM4 / QM5 via the dress pack to the tool"])}
  ${bx(430, 260, 300, 120, "-QM0B manifold (6 stations)", ["QM6-QM10 escapements (robot outputs ESC1-5)", "-> MM6-MM10, 2 × guided Ø16×25 each:", "   gate (spring = up) + clamp pad,", "   cross-plumbed on one 5/2 valve"])}
  ${bx(800, 60, 260, 130, "Conveyor and enclosure", ["ENC_IN, OCC0 at the infeed stop", "PANEL_W, OCC1 at the work stop, OUT_FULL", "S0_UP / S1_UP, CLAMP_OPEN / CLAMPED", "-MA1 motor via -QA1, -QA0; CONV_OK"])}
  ${bx(800, 210, 260, 120, "Feeders 1-5", ["NEST1-5: device in the pick nest", "LOW1-5: device waiting behind the gate", "MCB 1P, MCB 3P, contactor, MPCB, PSU"])}
  ${bx(800, 350, 260, 110, "Safety relay -KF2", ["E-stop -SF1, light curtain -BF2,", "rear door -BG10 -> protective stop of", "the robot, conveyor contactor off; RESET"])}
  ${bx(800, 480, 260, 90, "Smart camera -BF1 (VC1)", ["CAM_TRIG in, CAM_OK / CAM_NG out", "type, position, snap of every slot"])}
  ${ar("M730,120H800")}${ar("M730,320H800")}
  ${bx(1150, 60, 300, 270, "-KF1 PLC", ["sequence T0-T9: infeed, index, clamp, robot,", "   camera, result", "DO RA_PANEL_REQ, RA_ORD0 / RA_ORD1 -> robot", "DI RA_HOME, RA_DONE, RA_NG, RA_EMPTY <- robot", "DO Y_CONV -> -QA1 (conveyor motor)", "DO CAM_TRIG; DI CAM_OK, CAM_NG", "-SF2 START / RESET, -PF1 stack light", "NG panels flagged for rework"])}
  ${bx(1150, 380, 300, 180, "-MR1 Epson T3 (assembly)", ["In: PANEL_REQ, ORD0/1, PRESS_END, GRIP_OK,", "   NEST1-5, LOW1-5", "Out: HOME, PANEL_DONE, PANEL_NG, FEED_EMPTY,", "   Y_GRIP / Y_REL, Y_PRESS, ESC1-5", "Jump LimZ between nests and rail slots", "protective stop from the safety relay"])}
  ${sig("M1060,120H1150")}${sig("M1060,270H1110V470H1150")}${sig("M1060,405H1150")}${sig("M1060,525H1100V300H1150")}${sig("M1300,330V380")}
  ${bx(30, 620, 1030, 120, "Cycle (about 25 s per panel)", ["conveyor brings the enclosure to the work stop, the next one waits at the infeed stop | clamps close",
    "robot: for every slot of the order: nest -> grip -> jump to 25 mm above the rail -> press until PRESS_END -> open, next",
    "robot home -> camera checks the layout -> unclamp -> panel to the outfeed, next enclosure in",
    "operator: OK panels to the dispatch cart, NG panels to the rework rack; refills the feeders from behind"], "r")}
  </svg>`;
}
