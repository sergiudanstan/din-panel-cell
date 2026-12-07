// Downloads the FabKit catalogue parts this cell uses (GLB + JSON spec) into assets/components/.
// FabKit parts are CC BY 4.0 (attribution: FabKit, https://fabkit.dev); the licence of every file is
// copied from the catalogue into assets/components/SOURCES.json.
// Usage: node tools/fetch_components.mjs
import { mkdirSync, writeFileSync, existsSync } from "node:fs";

const BASE = "https://fabkit.dev/";
export const PARTS = [
  ["enclosure_2rail_v2", "600x500x210"],    // the product: wall enclosure with two TS35 rails (door removed for assembly)
  ["mcb_v2", "C10"],                        // devices snapped onto the rails
  ["mcb_3p_v2", "C16"],
  ["contactor_v2", "9A-24VDC"],
  ["mpcb_v2", "1-1.6A"],
  ["psu_24v_v2", "2.5A"],
  ["parallel_gripper_v2", "20"],            // robot gripper -MM6 on the press cylinder
  ["gripper_finger_v2", "20-flat"],
  ["guided_cylinder_v2", "16_S25"],         // feeder escapements (gate + clamp per feeder) and the press on the robot tool
  ["guided_cylinder_v2", "20_S25"],         // enclosure clamps at the work stop
  ["cylinder_iso15552", "32_S50"],          // pop-up stops on the conveyor and the enclosure clamp
  ["smart_camera", "VC1"],                  // layout check at the inspection stop -BF1
  ["camera_bracket_v2", "S"],
  ["valve_52_iso15407_v2", "18-S"],
  ["valve_52_iso15407_v2", "18-D"],
  ["valve_manifold_iso15407_v2", "18_S6"],
  ["valve_blank_plate_v2", "18"],
  ["silencer_v2", "G1-8"],
  ["frl_unit_v2", "G1-4"],
  ["quick_plug_iso6150_v2", "G1-4"],
  ["interlock_switch_v2", "T2-M12"],        // rear refill door -BG10
  ["safety_light_curtain_v2", "TX-450"],
  ["safety_light_curtain_v2", "RX-450"],
  ["dress_pack_clamp_v2", "4"],
  ["profile_slot8_v2", "40x40_L1000"],      // table frame, guard posts
  ["control_cabinet_v2", "600x1000x350"],   // floor-standing cabinet +UC1 of the cell
  ["main_isolator_v2", "3P-25A"],          // cabinet: isolator, PSU, PLC; MCB 3P, MPCB and contactor as above (conveyor motor)
  ["psu_24v_3ph_v2", "10A"],
  ["plc_compact_v2", "16DI-16DO-8DI"],
];

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = new URL("../assets/components/", import.meta.url);
  mkdirSync(out, { recursive: true });
  const cat = await (await fetch(BASE + "data/components.json")).json();
  const sources = [];
  for (const [id, v] of PARTS) {
    const fam = cat.families.find((f) => f.id === id);
    const variant = fam?.variants.find((x) => x.id === v);
    if (!variant) throw new Error(`not in the FabKit catalogue: ${id} ${v}`);
    const name = `${id}_${v}`;
    for (const [kind, ext] of [["glb", "glb"], ["json", "json"]]) {
      const file = new URL(`${name}.${ext}`, out);
      if (existsSync(file)) continue;
      const r = await fetch(BASE + variant.files[kind].href);
      if (!r.ok) throw new Error(`${r.status} ${variant.files[kind].href}`);
      writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    }
    sources.push({ file: `${name}.glb`, title: fam.title, variant: v, standard: fam.standard_short, licence: fam.licence,
      url: `${BASE}component.html?id=${id}&v=${encodeURIComponent(v)}` });
    console.log("ok", name);
  }
  writeFileSync(new URL("SOURCES.json", out), JSON.stringify(sources, null, 2) + "\n");
}
