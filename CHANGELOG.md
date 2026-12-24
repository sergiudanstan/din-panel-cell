# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-12-24

### Changed
- Added CI and license badges, process overview and simulation boundaries to the README.
- Updated Playwright Core to 1.66.1.
- Station model, electrical and pneumatic examples, CAD assets and control logic unchanged.

## [0.1.0] - 2026-12-07

First release: a DIN-rail panel assembly cell with an Epson T3-401S, a press cylinder and a parallel gripper on the tool, five gravity feeders with pneumatic escapements, a roller conveyor with two pop-up stops and enclosure clamps, a FabKit smart camera checking the rail layout, a light curtain and an interlocked refill door on a 1.6 × 0.8 m table. Published at https://sergiudanstan.github.io/din-panel-cell/.

### Added
- Simulator of the PLC sequence (infeed, index, clamp, robot, camera, result), the conveyor and stops, the feeders with gate and clamp, the robot program with gripper, press and escapements, 10 valves and their actuators, the operator at the outfeed; six runs (normal, wrong device in a feeder, feeder empty, device not snapped, light curtain, enclosure missing).
- 3D replay with air and electrical views, the camera's field of view, ISO 1219 diagram and P&ID generated from the valve list, PLC and robot I/O, SPEL+ listing, a live rail layout of the panel at the work stop, quiz and run log.
- Tools that fetch the FabKit parts, build the station model and plan the robot paths; 113 checks, a perturbed run that must fail and a headless page test; CI, CodeQL, OpenSSF Scorecard, a tag-triggered release with build provenance and Dependabot.

[Unreleased]: https://github.com/sergiudanstan/din-panel-cell/compare/v0.1.1...HEAD
[0.1.0]: https://github.com/sergiudanstan/din-panel-cell/releases/tag/v0.1.0

[0.1.1]: https://github.com/sergiudanstan/din-panel-cell/compare/v0.1.0...v0.1.1
