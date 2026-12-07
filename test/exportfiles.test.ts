import { describe, expect, it } from "vitest";
import { exportFiles } from "../src/app/exportfiles.js";

const stl = (n: number) => new Uint8Array([n]);
const tiles = [
  { id: "A.1", stl: stl(1) },
  { id: "A.2", stl: stl(2) },
  { id: "B.1", stl: stl(3) },
];
const names = (files: { name: string }[]) => files.map((f) => f.name);

describe("exportFiles", () => {
  it("names tiles after the design, with the map and the design JSON", () => {
    const files = exportFiles({ name: "kitchen", tiles, selected: ["A.1", "A.2", "B.1"], map: "<svg/>", json: "{}" });
    expect(names(files)).toEqual(["kitchen_A.1.stl", "kitchen_A.2.stl", "kitchen_B.1.stl", "kitchen_map.svg", "kitchen.json"]);
    expect(files[1].data).toEqual(stl(2));
    expect(new TextDecoder().decode(files[4].data)).toBe("{}");
  });

  it("exports only the picked tiles, and leaves out what isn't asked for", () => {
    const files = exportFiles({ name: "kitchen", tiles, selected: ["B.1"], map: null, json: null });
    expect(names(files)).toEqual(["kitchen_B.1.stl"]);
  });

  it("a one-tile tray is just the design's name, with no map", () => {
    const files = exportFiles({ name: "desk", tiles: [tiles[0]], selected: ["A.1"], map: "<svg/>", json: "{}" });
    expect(names(files)).toEqual(["desk.stl", "desk.json"]);
  });

  it("makes the name safe for a file", () => {
    const files = exportFiles({ name: ' Top/drawer: "1" ', tiles: [tiles[0]], selected: ["A.1"], map: null, json: null });
    expect(names(files)).toEqual(["Top_drawer_ _1_.stl"]);
    expect(names(exportFiles({ name: "..", tiles: [tiles[0]], selected: ["A.1"], map: null, json: null }))).toEqual(["drawer.stl"]);
  });

  it("keeps letters and digits of any script, composing accents first (#129)", () => {
    expect(names(exportFiles({ name: "Gewu\u0308rze 収納", tiles: [tiles[0]], selected: ["A.1"], map: null, json: null }))).toEqual(["Gew\u00fcrze 収納.stl"]);
  });
});
