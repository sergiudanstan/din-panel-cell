// Static content of the DIN-rail panel assembly cell: valves, actuators, tubes, I/O, steps, robot program, runs, part info, quiz.
import { FEEDERS, DEV } from "./layout.js";

// Valve types: S = 5/2 single solenoid spring return, D = 5/2 bistable. Manifold A: conveyor, clamps and robot tool; B: escapements.
export const VALVES = [
  { id: "qm1", tag: "-QM1", mf: "A", type: "S", coils: { c14: "Y_S0_DOWN" }, out4: "T02", out2: "T03", act: "s0", desc: "infeed stop: spring = stop up (holds the next enclosure), 14 = stop down" },
  { id: "qm2", tag: "-QM2", mf: "A", type: "S", coils: { c14: "Y_S1_DOWN" }, out4: "T04", out2: "T05", act: "s1", desc: "work stop: spring = stop up, 14 = stop down (releases the finished panel)" },
  { id: "qm3", tag: "-QM3", mf: "A", type: "D", coils: { c14: "Y_CLAMP", c12: "Y_UNCLAMP" }, out4: "T06", out2: "T07", act: "clamp", desc: "enclosure clamps (bistable: they stay closed if power fails): 14 = clamp, 12 = open" },
  { id: "qm4", tag: "-QM4", mf: "A", type: "D", coils: { c14: "Y_GRIP", c12: "Y_REL" }, out4: "T08", out2: "T09", act: "grip", desc: "robot gripper (bistable: a device is not dropped if power fails): 14 = close, 12 = open (robot outputs)" },
  { id: "qm5", tag: "-QM5", mf: "A", type: "S", coils: { c14: "Y_PRESS" }, out4: "T10", out2: "T11", act: "press", desc: "press cylinder on the robot tool: 14 = press the device onto the rail (robot output)" },
  ...FEEDERS.map((f, i) => ({ id: `qm${6 + i}`, tag: `-QM${6 + i}`, mf: "B", type: "S", coils: { c14: `ESC${f.k}` }, out4: `T${12 + 2 * i}`, out2: `T${13 + 2 * i}`, act: `esc${f.k}`,
    desc: `feeder ${f.k} (${DEV[f.type].name}) escapement: spring = gate up, clamp off; 14 = gate down, clamp holds the 2nd device (robot output)` })),
];
export const ACTUATORS = {
  s0: { tag: "-MM1", title: "Infeed stop: ISO 15552 Ø32 × 50, pop-up", stroke: 0.05, t: [0.25, 0.25], extendOn: "2", sensors: { ext: "S0_UP" } },
  s1: { tag: "-MM2", title: "Work stop: ISO 15552 Ø32 × 50, pop-up", stroke: 0.05, t: [0.25, 0.25], extendOn: "2", sensors: { ext: "S1_UP" } },
  clamp: { tag: "-MM3", title: "Enclosure clamps: 2 × guided Ø20 × 25", stroke: 0.025, t: [0.30, 0.30], sensors: { ret: "CLAMP_OPEN", part: "CLAMPED" } },
  grip: { tag: "-MM4", title: "Gripper: parallel gripper 20, flat fingers", stroke: 0.006, t: [0.06, 0.06], sensors: { part: "GRIP_OK" } },
  press: { tag: "-MM5", title: "Press: guided Ø16 × 25 on the tool", stroke: 0.025, t: [0.12, 0.12], sensors: { ext: "PRESS_END" } },
  ...Object.fromEntries(FEEDERS.map((f, i) => [`esc${f.k}`, { tag: `-MM${6 + i}`, title: `Feeder ${f.k} escapement: 2 × guided Ø16 × 25`, stroke: 0.025, t: [0.08, 0.08], sensors: { nest: `NEST${f.k}`, low: `LOW${f.k}` } }])),
};
export const TUBES = ["T00", "T01", "T01B", ...VALVES.flatMap((v) => [v.out4, v.out2].filter(Boolean))];
export const SUPPLY_INFO = { T00: "T00 supply: shop air (ISO 6150 coupling) -> FRL -> -QM0 soft-start / dump valve", T01: "T01 supply: -QM0 -> valve manifold A", T01B: "T01B supply: -QM0 -> valve manifold B (escapements)" };

// ---------------------------------------------------------------- I/O
export const PLC_IO = [
  ["ENC_IN", "DI0"], ["OCC0", "DI1"], ["PANEL_W", "DI2"], ["OCC1", "DI3"], ["OUT_FULL", "DI4"], ["S0_UP", "DI5"], ["S1_UP", "DI6"],
  ["CLAMP_OPEN", "DI7"], ["CLAMPED", "DI8"], ["LC_CLEAR", "DI9"], ["ESTOP_OK", "DI10"], ["AIR_OK", "DI11"], ["START", "DI12"], ["RESET", "DI13"],
  ["CONV_OK", "DI14"], ["DOOR_CLOSED", "DI15"], ["CAM_OK", "DI16"], ["CAM_NG", "DI17"], ["RA_HOME", "DI18"], ["RA_DONE", "DI19"], ["RA_NG", "DI20"], ["RA_EMPTY", "DI21"], ["R_ERROR", "DI22"],
  ["Y_AIR", "DO0"], ["Y_S0_DOWN", "DO1"], ["Y_S1_DOWN", "DO2"], ["Y_CLAMP", "DO3"], ["Y_UNCLAMP", "DO4"], ["Y_CONV", "DO5"], ["CAM_TRIG", "DO6"],
  ["H_GREEN", "DO7"], ["H_AMBER", "DO8"], ["H_RED", "DO9"], ["R_RUN", "DO10"], ["RA_PANEL_REQ", "DO11"], ["RA_ORD0", "DO12"], ["RA_ORD1", "DO13"],
];
export const ROBOT_IO = [
  ["PANEL_REQ", "In 0"], ["ORD0", "In 1"], ["ORD1", "In 2"], ["PRESS_END", "In 3"], ["GRIP_OK", "In 4"],
  ...FEEDERS.map((f, i) => [`NEST${f.k}`, `In ${5 + i}`]), ...FEEDERS.map((f, i) => [`LOW${f.k}`, `In ${10 + i}`]),
  ["HOME", "Out 0"], ["PANEL_DONE", "Out 1"], ["PANEL_NG", "Out 2"], ["FEED_EMPTY", "Out 3"], ["Y_GRIP", "Out 4"], ["Y_REL", "Out 5"], ["Y_PRESS", "Out 6"],
  ...FEEDERS.map((f, i) => [`ESC${f.k}`, `Out ${7 + i}`]),
];
export const IO_NAMES = [...PLC_IO.map((r) => r[0]), ...ROBOT_IO.map((r) => r[0])];
export const IO_INFO = {
  ENC_IN: "-BG1 enclosure waiting at the infeed stop", OCC0: "-BG2 infeed stop position covered (an enclosure is over the stop)",
  PANEL_W: "-BG3 enclosure at the work stop", OCC1: "-BG4 work stop position covered", OUT_FULL: "-BG5 enclosure at the outfeed end stop",
  S0_UP: "-BG6 infeed stop up", S1_UP: "-BG7 work stop up", CLAMP_OPEN: "-BG8 clamps open", CLAMPED: "-BG9 clamps closed on the enclosure (window)",
  LC_CLEAR: "-BF2 light curtain at the front opening clear", DOOR_CLOSED: "-BG10 rear feeder refill door closed (interlock switch ISO 14119)",
  CONV_OK: "-QA1 contactor aux: conveyor motor running", CAM_OK: "-BF1 smart camera: layout matches the order", CAM_NG: "-BF1 smart camera: layout does not match",
  RA_PANEL_REQ: "robot In 0: enclosure clamped at the work stop: assemble the order on ORD0 / ORD1", RA_EMPTY: "robot Out 3: a feeder is empty, refill",
  PRESS_END: "-BG11 press at full stroke: the device is snapped onto the rail", GRIP_OK: "-BG12 gripper closed on a device (jaw position window)",
  ...Object.fromEntries(FEEDERS.map((f) => [`NEST${f.k}`, `-BG${12 + f.k * 2 - 1} feeder ${f.k}: device in the pick nest`])),
  ...Object.fromEntries(FEEDERS.map((f) => [`LOW${f.k}`, `-BG${12 + f.k * 2} feeder ${f.k}: device waiting behind the gate`])),
};

// ---------------------------------------------------------------- steps (PLC sequence = the timeline)
export const STEPS = [
  "T0 init: air on, start the robot program",
  "T1 wait for an enclosure at the infeed (and the outfeed clear)",
  "T2 open the clamps, lower the stops",
  "T3 conveyor runs, stops come up behind the enclosures",
  "T4 enclosure at the work stop: clamp",
  "T5 robot snaps the devices onto the rails",
  "T6 camera checks the layout against the order",
  "T7 result: OK, or NG flagged for rework",
  "T9 batch complete",
];
export const STEP_INDEX = Object.fromEntries(STEPS.map((s, i) => [s.split(" ")[0], i]));
export const PLC_SEQ = [
  ["T0", "set Y_AIR H_AMBER", "AIR_OK & START", "then R_RUN"],
  ["T1", "", "ENC_IN or (enclosure at work done)", "timeout 6 s: enclosure missing, line runs empty"],
  ["T2", "Y_UNCLAMP · Y_S1_DOWN (done panel) · Y_S0_DOWN (next)", "CLAMP_OPEN & stops down", "only with RA_HOME"],
  ["T3", "Y_CONV", "PANEL_W / OUT_FULL", "stop up again when OCCx goes off; LC broken -> conveyor off"],
  ["T4", "Y_CLAMP", "CLAMPED", "timeout 1.5 s"],
  ["T5", "RA_PANEL_REQ + RA_ORD0/1", "RA_DONE", "RA_EMPTY -> amber, refill"],
  ["T6", "CAM_TRIG (robot at home)", "CAM_OK or CAM_NG", "skipped if RA_NG"],
  ["T7", "NG -> flag the enclosure for rework", "", "operator: OK to the dispatch cart, NG to the rework rack"],
  ["safety", "light curtain, E-stop, rear door -> safety relay -> robot protective stop, conveyor off", "", "hard-wired, not through the PLC"],
  ["conveyor", "Y_CONV -> -QA1 contactor, motor -MA1 protected by MPCB -QA0", "CONV_OK", ""],
];

// ---------------------------------------------------------------- robot program (SPEL+, illustrative)
export const PROGRAM = [
  ["fn", "Function main                ' robot A: DIN-rail devices onto the enclosure rails"],
  ["motor", "  Motor On : Power High : Speed 60 : Accel 60, 60"],
  ["do", "  Do"],
  ["wreq", "    On HOME : Wait Sw(PANEL_REQ) : Off HOME"],
  ["ord", "    ord = Sw(ORD0) + 2 * Sw(ORD1)          ' panel order 1-3"],
  ["for", "    For i = 1 To NSlots(ord)"],
  ["feed", "      k = Feeder(Dev(ord, i)) : Call Feed(k)    ' device in the nest?"],
  ["jpick", "      Jump P_nest(k) LimZ Z_SAFE"],
  ["grip", "      Off Y_REL : On Y_GRIP : Wait 0.1"],
  ["gchk", "      If Sw(GRIP_OK) = Off Then Error 9201      ' no device in the gripper"],
  ["esc", "      Go Here +Z(40) ! D10; On ESC(k), 0.4 !   ' escapement feeds the next one"],
  ["jplace", "      Jump P_slot(ord, i) +Z(25) LimZ Z_SAFE   ' 25 mm above the rail"],
  ["press", "      On Y_PRESS : Wait Sw(PRESS_END), 0.5"],
  ["snap", "      If TW Then Off Y_PRESS : Wait 0.2 : On Y_PRESS : Wait Sw(PRESS_END), 0.5"],
  ["snapng", "      If TW Then ng = True : Exit For            ' device not snapped"],
  ["rel", "      Off Y_GRIP : On Y_REL : Wait 0.08 : Off Y_PRESS : Wait 0.12"],
  ["next", "    Next i"],
  ["home", "    Jump P_home LimZ Z_SAFE : On HOME : If ng Then On PANEL_NG : On PANEL_DONE"],
  ["wrel", "    Wait Sw(PANEL_REQ) = Off : Off PANEL_DONE, PANEL_NG"],
  ["loop", "  Loop"],
  ["fend", "Fend"],
  ["fs", "Function Feed(k)"],
  ["fwait", "  If Sw(NEST(k)) = Off And Sw(LOW(k)) = On Then On ESC(k), 0.4"],
  ["fempty", "  If Sw(NEST(k)) = Off And Sw(LOW(k)) = Off Then On FEED_EMPTY : Wait Sw(LOW(k)) : Off FEED_EMPTY : On ESC(k), 0.4"],
  ["fnest", "  Wait Sw(NEST(k))"],
  ["fend2", "Fend"],
];
export const LN = Object.fromEntries(PROGRAM.map(([k], i) => [k, i]));

// ---------------------------------------------------------------- runs
export const RUNS = [
  { id: "normal", label: "Normal run", fault: null,
    explain: "Normal run: 3 enclosures with 3 different orders (motor starter, two motor feeders, lighting and control). The conveyor brings an enclosure to the work stop and the clamps hold it; the T3 takes each device from its gravity feeder and presses it onto the rail. With the robot at home the smart camera compares the rails with the order, then the panel moves on to the outfeed and the next enclosure comes in." },
  { id: "wrong", label: "Wrong device in a feeder", fault: { wrong: { feeder: 3, index: 2, type: "mpcb" } },
    explain: "Someone loaded a motor protection breaker into the contactor feeder (both are 45 mm wide, so it slides down the chute). The robot snaps it into the second contactor slot of panel 2. The smart camera sees an MPCB where the order has a contactor: CAM_NG, the panel is flagged and the operator puts it on the rework rack. GOOD 2 / NG 1." },
  { id: "empty", label: "Feeder runs empty", fault: { stock: { 4: 2 } },
    explain: "The MPCB feeder was filled with only 2 breakers. For the second MPCB of panel 2 the nest and the queue are empty: the robot waits with FEED_EMPTY on, the PLC switches the amber lamp on, the operator opens the rear door and refills the chute, and the robot carries on. GOOD 3." },
  { id: "snap", label: "Device does not snap on", fault: { jam: { panel: 2, slot: 2 } },
    explain: "The DIN clip of the contactor for panel 2 is jammed. The press stalls 5 mm above the rail and PRESS_END does not come within 0.5 s; a second press fails too. The robot opens the gripper, aborts the panel (PANEL_NG) and the PLC sends it out flagged for rework without the camera check. GOOD 2 / NG 1." },
  { id: "curtain", label: "Light curtain broken", fault: { curtain: { panel: 2, slot: 3 } },
    explain: "While the robot assembles panel 2 the operator reaches through the front opening. LC_CLEAR drops, the safety relay makes a protective stop of the robot and switches the conveyor off. When the hand is out and RESET is pressed the robot finishes the panel. GOOD 3." },
  { id: "missing", label: "Enclosure missing at the infeed", fault: { missing: 3 },
    explain: "The third enclosure never arrives from the upstream line. The PLC waits 6 s at the infeed, switches the amber lamp on (enclosure missing) and lets the line run empty: panel 2 is still checked and sent to the outfeed, then the cell holds. GOOD 2." },
];

// ---------------------------------------------------------------- component info (Part tab)
export const PARTS = {
  robotA: ["-MR1", "Epson T3-401S, assembly robot", "Takes the devices from the gravity feeders and snaps them onto the rails. J4 turns each device 90 deg between the chute and the rail."],
  riserA: ["", "Cantilever pedestal, 368 mm", "The robot base reaches over the rear guide of the conveyor; the column stands behind it."],
  gripper: ["-MM4", "Parallel gripper 20 with flat fingers", "Grips each device across its height, 12 mm below the front; the jaw position tells a gripped device (GRIP_OK) from empty jaws."],
  press: ["-MM5", "Press: guided cylinder Ø16 × 25 on the tool", "Carries the gripper. The robot stops 25 mm above the rail, the press pushes the device down: 20 mm free travel, then 5 mm to snap the DIN clip. PRESS_END at full stroke = snapped."],
  enc: ["", "Wall enclosure 600 × 500 × 210 with two TS35 rails (FabKit)", "The product. Door removed for assembly; it lies on its back on the conveyor."],
  dev: ["", "DIN-rail device (FabKit)", ""],
  conveyor: ["-MA1", "Roller conveyor, cell section", "Driven by motor -MA1 through contactor -QA1, protected by MPCB -QA0. Infeed and outfeed are part of the line."],
  s0: ["-MM1", "Infeed stop, ISO 15552 Ø32 × 50, pop-up", "Under the table; spring position of -QM1 = up, so the next enclosure waits if the air fails."],
  s1: ["-MM2", "Work stop, ISO 15552 Ø32 × 50, pop-up", ""],
  clamp: ["-MM3", "Enclosure clamps, 2 × guided cylinder Ø20 × 25", "Push the enclosure against the datum blocks on the rear guide."],
  camera: ["-BF1", "Smart camera VC1 on an adjustable bracket", "Looks at both rails from the front at 37 deg, about 410 mm away (field about 390 × 290 mm). Compares the device types and positions with the order."],
  lcTX: ["-BF2", "Safety light curtain type 4, emitter", "Guards the front opening of the robot zone."], lcRX: ["-BF2", "Safety light curtain type 4, receiver", ""],
  door: ["-BG10", "Rear refill door with safety interlock switch ISO 14119", "The feeders are refilled from behind; opening the door stops the robot."],
  guard: ["", "Guard panels on a slot-8 frame", "Procedural panels; tunnels for the conveyor."],
  mvA: ["-QM0A", "Valve manifold A ISO 15407-1, 6 stations", "Stops, clamps, gripper, press + blanking plate."], mvB: ["-QM0B", "Valve manifold B ISO 15407-1, 6 stations", "5 escapements + blanking plate."],
  frl: ["-AZ1", "Air service unit G1/4 with ISO 6150 coupling", ""], dv: ["-QM0", "Soft-start / dump valve (FabKit M1)", ""],
  cab: ["+UC1", "Floor-standing cabinet 600 × 1000 × 350", "Main isolator -QB1, MCB 3P -FC1, MPCB -QA0, contactor -QA1, PSU -TB1, PLC -KF1."],
  plc: ["-KF1", "Compact PLC 16 DI / 16 DO + 8 DI", ""], isolator: ["-QB1", "Main switch 3P 25 A", ""], mcb: ["-FC1", "MCB 3P C16", ""],
  mpcb: ["-QA0", "Motor protection breaker 1-1.6 A", "Conveyor motor."], contactor: ["-QA1", "Contactor 9 A, 24 V DC coil", "Switches the conveyor motor; aux contact CONV_OK."], psu: ["-TB1", "24 V DC power supply, 3-phase, 10 A", ""],
  stack: ["-PF1", "Stack light (FabKit M1)", ""], estop: ["-SF1", "E-stop (FabKit M1)", ""], buttons: ["-SF2", "START / RESET (FabKit M1)", ""],
  cartOk: ["", "Dispatch cart", "Finished panels."], cartNg: ["", "Rework rack", "Panels flagged NG."],
  ...Object.fromEntries(FEEDERS.map((f) => [`feed${f.k}`, [`-UF${f.k}`, `Gravity feeder ${f.k}: ${DEV[f.type].name}`, `Inclined chute with a flat pick nest; escapement -MM${5 + f.k} (pop-up gate + clamp pad, guided Ø16 × 25); sensors NEST${f.k} and LOW${f.k}.`]])),
  ...Object.fromEntries(FEEDERS.map((f) => [`esc${f.k}`, [`-MM${5 + f.k}`, `Escapement of feeder ${f.k}: 2 × guided cylinder Ø16 × 25`, "Gate pops up from below between the nest and the queue; the clamp pad lifts the 2nd device against the chute lips while the gate is down."]])),
};

// ---------------------------------------------------------------- quiz
export const QUIZ = [
  { q: "Which component tells the PLC that the layout matches the order?", answer: ["camera"], hint: "It looks, it does not touch.", explain: "The smart camera -BF1 compares device types and positions on both rails with the order and answers CAM_OK or CAM_NG." },
  { q: "Which actuator snaps a device onto the rail?", answer: ["press"], hint: "On the robot tool.", explain: "The press -MM5 (guided Ø16 × 25) carries the gripper and pushes the device down; PRESS_END at full stroke means the clip snapped." },
  { q: "Which cylinder holds the next enclosure back while the robot works?", answer: ["s0"], hint: "It pops up between the rollers.", explain: "-MM1, ISO 15552 Ø32 × 50 under the table; its spring position is up." },
  { q: "Which valve keeps the device in the gripper if the power fails?", answer: ["qm4"], hint: "Two coils.", explain: "-QM4 is a bistable 5/2 valve: without power it stays where it is." },
  { q: "Which feeder could receive a wrong device without jamming?", answer: ["feed3", "feed4"], hint: "Two device types share a width.", explain: "Contactor and MPCB are both 45 mm wide: an MPCB slides down the contactor chute. Only the camera catches it." },
  { q: "Where does the conveyor motor get its overload protection?", answer: ["mpcb"], hint: "In the floor cabinet.", explain: "-QA0, MPCB 1-1.6 A, ahead of the contactor -QA1." },
];
