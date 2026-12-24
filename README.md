# DIN-rail panel assembly cell — Epson T3, gravity feeders, conveyor stops and a smart camera

[![CI](https://github.com/sergiudanstan/din-panel-cell/actions/workflows/ci.yml/badge.svg)](https://github.com/sergiudanstan/din-panel-cell/actions/workflows/ci.yml)
[![CodeQL](https://github.com/sergiudanstan/din-panel-cell/actions/workflows/codeql.yml/badge.svg)](https://github.com/sergiudanstan/din-panel-cell/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/sergiudanstan/din-panel-cell/badge)](https://scorecard.dev/viewer/?uri=github.com/sergiudanstan/din-panel-cell)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)


Interactive browser demo of a robotic panel assembly cell on a 1.6 × 0.8 m table: an **Epson T3-401S** takes DIN-rail devices
(FabKit MCB 1P, MCB 3P, contactor, motor protection breaker and 24 V power supply) from five **gravity feeders with pneumatic
escapements** and snaps them onto the two TS35 rails of a FabKit **wall enclosure 600 × 500 × 210** according to the panel order.
A roller conveyor with two **pop-up stops (ISO 15552 Ø32 × 50)** brings the enclosures in and out, two guided-cylinder clamps hold
the enclosure at the work stop, a **press cylinder on the robot tool** seats every device and confirms the snap, and a **FabKit VC1
smart camera** compares both rails with the order before the panel leaves; NG panels are flagged and set aside for rework.
Air and electrical views, live ISO 1219 diagram, P&ID, PLC and robot I/O, SPEL+ listing, a live rail layout per panel, quiz, run log
and six runs with faults.

**[Launch the panel assembly demo](https://sergiudanstan.github.io/din-panel-cell/)** · [Releases](https://github.com/sergiudanstan/din-panel-cell/releases) · [Third-party assets](THIRD_PARTY_NOTICES.md)

> Educational browser simulation. The pneumatic and electrical diagrams, PLC I/O, robot listing, virtual safety devices and fault runs are teaching models. They are not certified wiring or control specifications, supply-chain approvals or physical machine safety validation.

## Process overview

```mermaid
flowchart LR
  A[Enclosure infeed] --> B[Positioned work station]
  C[Device feeders] --> D[Simulated SCARA]
  D --> B
  B --> E[Vision check]
  E -->|Pass| F[Dispatch]
  E -->|Fail| G[Rework]
```

## Quick start

Locally: open `Open demo.command` (macOS), or run `python3 -m http.server 8768 --bind 127.0.0.1` in this folder and visit
http://127.0.0.1:8768/. Tests: `npm ci --ignore-scripts && npm test && npm run test:smoke` (see CONTRIBUTING.md).

## The cell

1. **Conveyor**: the cell section is driven by motor -MA1 through contactor -QA1 (MPCB -QA0). The infeed stop holds the next
   enclosure while the robot works; the work stop positions the enclosure, two guided cylinders Ø20 × 25 clamp it against datum
   blocks on the rear guide. The stops' valves have their spring position "up", and a stop only comes up again once its sensor sees
   the gap behind the enclosure that passed.
2. **The product**: the enclosure lies on its back with the door removed; the upper rail (near the robot) and the lower rail are
   filled left to right. Three orders: motor starter (6 devices), two motor feeders (8) and lighting and control (9).
3. **Feeders**: five inclined chutes behind the robot with a flat pick nest each. The escapement is a pop-up gate between the nest
   and the queue plus a clamp pad that lifts the 2nd device against the chute lips, both guided cylinders Ø16 × 25 on one 5/2 valve
   (cross-plumbed). Sensors NEST and LOW per feeder; the robot drives the escapements itself.
4. **Robot and tool**: a cantilever pedestal puts the T3 base over the rear conveyor guide. Tool: press cylinder (guided Ø16 × 25)
   carrying a parallel gripper 20 with flat fingers that grip each device across its height, 12 mm below the front. The robot stops
   25 mm above the rail, the press pushes the device 20 mm free and 5 mm onto the clip; PRESS_END at full stroke means "snapped".
   J4 turns each device 90° between the chute and the rail. Paths are planned offline (`tools/plan_paths.mjs`).
5. **Smart camera**: VC1 on a post at the front, about 410 mm from the rails at 37°; with the robot at home it checks type, position
   and snap of every slot (CAM_OK / CAM_NG).
6. **Safety**: light curtain at the front opening, E-stop and the interlocked rear refill door in a safety relay that makes a
   protective stop of the robot and drops the conveyor contactor; guards with conveyor tunnels; dump valve.

Simulated cycle about 25 s per panel.

## Runs

Normal (3 enclosures, 3 orders) · wrong device in a feeder (an MPCB in the contactor chute: camera NG, rework) · feeder runs empty
(FEED_EMPTY, refill through the rear door, robot continues) · device does not snap on (press stalls twice, panel aborted, rework) ·
light curtain broken during assembly (protective stop, resumes after RESET) · enclosure missing at the infeed (line runs empty, cell holds).

## Files

- `js/sim.js` — simulator: PLC sequence (infeed, index, clamp, robot, camera), conveyor and stops, feeders with gravity, gate and
  clamp, the T3 program (SPEL+ semantics: Jump with LimZ, gripper, press, escapements), generic valve / cylinder model, operator.
  `js/data.js` — valves, actuators, I/O, steps, program, runs, part info, quiz.
- `js/kin.js`, `js/layout.js`, `js/routes.js` (generated) — T3 kinematics, cell layout incl. orders and slot positions, planned paths.
- `js/clearance.js` — coarse clearance model of the robot and the tool. `js/iso.js` — ISO 1219 diagram and P&ID.
- `tools/fetch_components.mjs` downloads the FabKit catalogue parts; `tools/build_station.mjs` builds `assets/station.glb` and
  `assets/ports.json` from them and from `FabKit_M1_machine.glb` (the enclosure and the devices go in once as templates the page
  clones); `tools/plan_paths.mjs` writes `js/routes.js`.
- `tests/run.mjs` — 113 checks (reach, joint limits, clearance ≥ 10 mm, conveyor / clamp / stop interlocks, light curtain stop,
  fail-safe sorting against the orders, every fault run); `--perturb` bypasses the camera check and takes the light curtain out of
  the safety relay and must fail. `tests/smoke.mjs` — headless Chrome page test.

## FabKit catalogue parts used

| Part | Size | Standard | Source |
|---|---|---|---|
| Wall enclosure, 2 rails | 600x500x210 | IEC 62208 | [catalogue](https://fabkit.dev/component.html?id=enclosure_2rail_v2&v=600x500x210) |
| Miniature circuit breaker 1P | C10 | IEC 60898-1 | [catalogue](https://fabkit.dev/component.html?id=mcb_v2&v=C10) |
| Miniature circuit breaker 3P | C16 | IEC 60898-1 | [catalogue](https://fabkit.dev/component.html?id=mcb_3p_v2&v=C16) |
| Motor contactor | 9A-24VDC | IEC 60947-4-1 | [catalogue](https://fabkit.dev/component.html?id=contactor_v2&v=9A-24VDC) |
| Motor protection circuit breaker | 1-1.6A | IEC 60947-2 | [catalogue](https://fabkit.dev/component.html?id=mpcb_v2&v=1-1.6A) |
| 24 V DC power supply, 1-phase | 2.5A | IEC 61204-7 | [catalogue](https://fabkit.dev/component.html?id=psu_24v_v2&v=2.5A) |
| Pneumatic parallel gripper | 20 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=parallel_gripper_v2&v=20) |
| Gripper finger | 20-flat | Custom tooling | [catalogue](https://fabkit.dev/component.html?id=gripper_finger_v2&v=20-flat) |
| Guided cylinder | 16_S25 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=guided_cylinder_v2&v=16_S25) |
| Guided cylinder | 20_S25 | Catalogue pattern | [catalogue](https://fabkit.dev/component.html?id=guided_cylinder_v2&v=20_S25) |
| ISO 15552 cylinder | 32_S50 | ISO 15552 | [catalogue](https://fabkit.dev/component.html?id=cylinder_iso15552&v=32_S50) |
| Smart camera | VC1 | IEC 61131-2 I/O | [catalogue](https://fabkit.dev/component.html?id=smart_camera&v=VC1) |
| Adjustable camera bracket | S | Catalogue (generic) | [catalogue](https://fabkit.dev/component.html?id=camera_bracket_v2&v=S) |
| ISO 15407 5/2 valve | 18-S | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-S) |
| ISO 15407 5/2 valve | 18-D | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_52_iso15407_v2&v=18-D) |
| ISO 15407 valve manifold | 18_S6 | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_manifold_iso15407_v2&v=18_S6) |
| ISO 15407 blanking plate | 18 | ISO 15407-1 | [catalogue](https://fabkit.dev/component.html?id=valve_blank_plate_v2&v=18) |
| Exhaust silencer | G1-8 | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=silencer_v2&v=G1-8) |
| FRL unit | G1-4 | ISO 228-1 | [catalogue](https://fabkit.dev/component.html?id=frl_unit_v2&v=G1-4) |
| Quick-coupling plug ISO 6150 B | G1-4 | ISO 6150 B | [catalogue](https://fabkit.dev/component.html?id=quick_plug_iso6150_v2&v=G1-4) |
| Safety interlock switch | T2-M12 | ISO 14119 | [catalogue](https://fabkit.dev/component.html?id=interlock_switch_v2&v=T2-M12) |
| Safety light curtain Type 4 | TX-450 | IEC 61496 | [catalogue](https://fabkit.dev/component.html?id=safety_light_curtain_v2&v=TX-450) |
| Safety light curtain Type 4 | RX-450 | IEC 61496 | [catalogue](https://fabkit.dev/component.html?id=safety_light_curtain_v2&v=RX-450) |
| Dress-pack clamp | 4 | Catalogue (generic) | [catalogue](https://fabkit.dev/component.html?id=dress_pack_clamp_v2&v=4) |
| Slot-8 aluminium profile | 40x40_L1000 | Slot 8 series (industry) | [catalogue](https://fabkit.dev/component.html?id=profile_slot8_v2&v=40x40_L1000) |
| Floor-standing control cabinet | 600x1000x350 | IEC 62208 | [catalogue](https://fabkit.dev/component.html?id=control_cabinet_v2&v=600x1000x350) |
| Main switch-disconnector 3P 25 A | 3P-25A | IEC 60947-3 | [catalogue](https://fabkit.dev/component.html?id=main_isolator_v2&v=3P-25A) |
| 24 V DC power supply, 3-phase | 10A | IEC 61204-7 | [catalogue](https://fabkit.dev/component.html?id=psu_24v_3ph_v2&v=10A) |
| Compact PLC | 16DI-16DO-8DI | IEC 61131-2 | [catalogue](https://fabkit.dev/component.html?id=plc_compact_v2&v=16DI-16DO-8DI) |

From the FabKit M1 machine model: stack light, E-stop, START / RESET box and dump valve.
Procedural (drawn in code): roller conveyor and its stands, guides and datum blocks, stop heads and clamp pads, feeder chutes, gates
and clamp pads, the robot pedestal and jaw extensions, guards and the rear door, the camera post, dispatch cart and rework rack.

## Credits and limits

FabKit M1 machine model and the catalogue parts above: © FabKit, https://fabkit.dev, CC BY 4.0, modified and assembled as described
(see THIRD_PARTY_NOTICES.md). Robot model: Epson T3-401S CAD, Seiko Epson retains all rights. Three.js (MIT). Code: MIT.
This is a teaching model, not a validated machine design: snap forces and the press stroke, gripping devices across their terminal
faces, chute and escapement geometry, cycle time, clearances (coarse envelopes), the camera's field of view and the safety concept
(conveyor tunnels without muting, for example) need checking on real equipment and in Epson RC+.
