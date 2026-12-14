import { describe, expect, it } from "vitest";
import { FACE, FACE_COLORS, faceKinds, floorCells, selectedFloor, tileParts, wallCells } from "../src/app/modelface.js";

/** One triangle's corners and the normal at each (flat). */
const tri = (a: number[], b: number[], c: number[], n: number[]) => ({ p: [...a, ...b, ...c], n: [...n, ...n, ...n] });
const mesh = (...ts: ReturnType<typeof tri>[]) => ({ position: ts.flatMap((t) => t.p), normal: ts.flatMap((t) => t.n) });

const tile = { rotated: false, footprint: { x: 0, y: 0, w: 100, d: 80 } };
const profile = { floor: 1.2, scoop: 0 };

describe("faceKinds", () => {
  it("tints the floor and darkens the wall tops", () => {
    const m = mesh(
      tri([10, 10, 1.2], [20, 10, 1.2], [10, 20, 1.2], [0, 0, 1]),
      tri([0, 0, 40], [1.2, 0, 40], [0, 50, 40], [0, 0, 1]),
    );
    expect([...faceKinds(m.position, m.normal, tile, profile)]).toEqual([FACE.floor, FACE.top]);
  });

  it("colours sides by the axis they look along, curved ones by the nearest", () => {
    const at = [5, 5, 20];
    const m = mesh(
      tri(at, at, at, [0, -1, 0]), // front
      tri(at, at, at, [1, 0, 0]), // right
      tri(at, at, at, [0.6, 0.8, 0]), // corner radius, mostly back
      tri(at, at, at, [-0.8, 0.6, 0]), // corner radius, mostly left
      tri(at, at, at, [0, 0, -1]), // underside
    );
    expect([...faceKinds(m.position, m.normal, tile, profile)]).toEqual([FACE.sideY, FACE.sideX, FACE.sideY, FACE.sideX, FACE.sideX]);
  });

  it("keeps the scoop with the floor and top-edge finishes with the tops", () => {
    const cove = { floor: 1.2, scoop: 4 };
    const m = mesh(
      tri([2, 2, 2], [3, 2, 2], [2, 3, 2.2], [0.5, 0, 0.87]), // low on the cove: floor
      tri([2, 2, 4.6], [3, 2, 4.6], [2, 3, 4.8], [0.9, 0, 0.44]), // high on the cove: side
      tri([0, 0, 39.6], [1, 0, 39.6], [0, 1, 39.8], [0.6, 0, 0.8]), // rounded top edge: top
      tri([0, 0, 39.2], [1, 0, 39.2], [0, 1, 39.4], [0, -0.8, 0.6]), // lower on it: top too
    );
    expect([...faceKinds(m.position, m.normal, tile, cove)]).toEqual([FACE.floor, FACE.sideX, FACE.top, FACE.top]);
  });

  it("darkens a notch's steep sides with the tops, not plumb walls", () => {
    const m = mesh(
      tri([50, 10, 36], [51.2, 10, 36], [50, 11, 37], [0, -0.95, 0.31]), // steep side of a notch
      tri([50, 10, 36], [51.2, 10, 36], [50, 11, 37], [0, -1, 0]), // a sharp U's plumb side: side
    );
    expect([...faceKinds(m.position, m.normal, tile, profile)]).toEqual([FACE.top, FACE.sideY]);
  });

  it("leaves a wall face that only centres on the selected divider unmarked", () => {
    // A lowered divider at x 49.4–50.6 meets the back wall's inside face (y 78.4); that face
    // has a long triangle from the wall's top corners down to the divider's top.
    const divider = { x: 49.4, y: 1.6, w: 1.2, d: 76.8 };
    const m = mesh(
      tri([10, 78.4, 40], [90, 78.4, 40], [50, 78.4, 20], [0, -1, 0]), // the wall's sliver
      tri([49.4, 78.4, 20], [50.6, 78.4, 20], [50, 78.4, 10], [0, -1, 0]), // the divider's back end
    );
    expect([...faceKinds(m.position, m.normal, tile, profile, divider)]).toEqual([FACE.sideY, FACE.selY]);
  });

  it("marks every divider a Size row moves (#134)", () => {
    const across = { x: 1.6, y: 39.4, w: 96.8, d: 1.2 };
    const along = { x: 49.4, y: 1.6, w: 1.2, d: 76.8 };
    const m = mesh(
      tri([20, 39.4, 40], [30, 39.4, 40], [20, 40.6, 40], [0, 0, 1]), // top of the left-to-right one
      tri([49.4, 10, 40], [50.6, 10, 40], [49.4, 20, 40], [0, 0, 1]), // top of the front-to-back one
      tri([10, 10, 40], [11, 10, 40], [10, 11, 40], [0, 0, 1]), // some other top
    );
    expect([...faceKinds(m.position, m.normal, tile, profile, [across, along])]).toEqual([FACE.selTop, FACE.selTop, FACE.top]);
    expect([...faceKinds(m.position, m.normal, tile, profile, [])]).toEqual([FACE.top, FACE.top, FACE.top]);
  });

  describe("a tile printed turned 90°", () => {
    // Sits at x 200–300 in the drawer; its mesh's x runs back to front, its y left to right.
    const turned = { rotated: true, footprint: { x: 200, y: 0, w: 100, d: 80 } };

    it("names sides as they face in the drawer", () => {
      const at = [5, 5, 20];
      const m = mesh(tri(at, at, at, [0, -1, 0]), tri(at, at, at, [1, 0, 0]));
      expect([...faceKinds(m.position, m.normal, turned, profile)]).toEqual([FACE.sideX, FACE.sideY]);
    });

    it("marks the selected divider's tops and sides above the floor", () => {
      // Runs front to back at drawer x 240–241.2: mesh y 40–41.2.
      const divider = { x: 240, y: 0, w: 1.2, d: 80 };
      const m = mesh(
        tri([30, 40.2, 40], [50, 40.2, 40], [40, 41, 40], [0, 0, 1]), // its top
        tri([30, 40, 10], [50, 40, 10], [40, 40, 30], [0, -1, 0]), // its left side
        tri([10, 40, 20], [10, 41.2, 20], [10, 40.6, 30], [-1, 0, 0]), // its back end
        tri([30, 40.2, 1.2], [50, 40.2, 1.2], [40, 41, 1.2], [0, 0, 1]), // floor under it
        tri([30, 60, 40], [50, 60, 40], [40, 61, 40], [0, 0, 1]), // another divider's top
      );
      expect([...faceKinds(m.position, m.normal, turned, profile, divider)]).toEqual([
        FACE.selTop,
        FACE.selX,
        FACE.selY,
        FACE.floor,
        FACE.top,
      ]);
    });
  });
});

describe("FACE_COLORS", () => {
  it("one set for every tile, no tile tint: white for unclaimed floor, ink, two greyed sides and the teal set (#100)", () => {
    const c = FACE_COLORS;
    expect(c).toHaveLength(Object.keys(FACE).length);
    expect(c[FACE.floor]).toBe("#ffffff");
    expect(c[FACE.top]).toBe("#2a3038");
    // 26% and 42% of the way to #7D8794.
    expect(c[FACE.sideY]).toBe("#dde0e3");
    expect(c[FACE.sideX]).toBe("#c8cdd2");
    expect([c[FACE.selTop], c[FACE.selY], c[FACE.selX]]).toEqual(["#0b7a70", "#7fc1b9", "#4fa59b"]);
  });
});

describe("tileParts", () => {
  it("splits a compartment over the tiles it crosses, each part on its own tile", () => {
    const tiles = [
      { id: "A1", footprint: { x: 0, y: 0, w: 224.5, d: 500 } },
      { id: "A2", footprint: { x: 225.5, y: 0, w: 224.5, d: 500 } },
    ];
    expect(tileParts({ x: 200, y: 10, w: 50, d: 30 }, tiles)).toEqual([
      { id: "A1", x: 200, y: 10, w: 24.5, d: 30 },
      { id: "A2", x: 225.5, y: 10, w: 24.5, d: 30 },
    ]);
    expect(tileParts({ x: 10, y: 10, w: 50, d: 30 }, tiles)).toEqual([{ id: "A1", x: 10, y: 10, w: 50, d: 30 }]);
  });
});

describe("selectedFloor", () => {
  it("is the compartment's colour under 22% teal", () => {
    expect(selectedFloor("#E8F1FF")).toBe("#b7d7e0");
    expect(selectedFloor("#ffffff")).toBe("#c9e2e0");
  });
});

describe("floorCells: each floor triangle's compartment (#100)", () => {
  // Two compartments side by side (x 0–99, 101–200), the first one spanning both tiles (cut at x 50).
  const cells = [
    { x: 0, y: 0, w: 99, d: 80 },
    { x: 101, y: 0, w: 99, d: 80 },
  ];
  const left = { rotated: false, footprint: { x: 0, y: 0, w: 50, d: 80 } };
  const right = { rotated: false, footprint: { x: 50, y: 0, w: 150, d: 80 } };
  const floorAt = (x: number) => tri([x, 10, 1.2], [x + 5, 10, 1.2], [x, 20, 1.2], [0, 0, 1]);

  it("one compartment's floor on both tiles it spans: the same compartment; walls: none", () => {
    const a = mesh(floorAt(10));
    const b = mesh(floorAt(20), floorAt(70), tri([0, 0, 40], [1, 0, 40], [0, 1, 40], [0, 0, 1]));
    const on = (m: ReturnType<typeof mesh>, t: typeof left) => [...floorCells(m.position, faceKinds(m.position, m.normal, t, profile), t, cells)];
    // Tile-local x 20 on the right tile is drawer x 70: the first compartment, as on the left tile.
    expect(on(a, left)).toEqual([0]);
    expect(on(b, right)).toEqual([0, 1, -1]);
  });
});

describe("wallCells: the compartment a wall face looks into (#111)", () => {
  // Two compartments (drawer x 0–99, 101–200) either side of a divider at x 99–101.
  const cells = [
    { x: 0, y: 0, w: 99, d: 80 },
    { x: 101, y: 0, w: 99, d: 80 },
  ];
  const side = (at: number[], n: number[]) => tri(at, at, at, n);

  it("each side of a divider gets its own compartment; outer faces and undersides none", () => {
    const flat = { rotated: false, footprint: { x: 0, y: 0, w: 200, d: 80 } };
    const m = mesh(
      side([99, 40, 20], [-1, 0, 0]), // divider, left face
      side([101, 40, 20], [1, 0, 0]), // divider, right face
      side([0, 40, 20], [-1, 0, 0]), // left wall, outer face
      side([50, 0, 20], [0, 1, 0]), // front wall, inner face
      side([50, 40, 0], [0, 0, -1]), // underside
    );
    const kinds = faceKinds(m.position, m.normal, flat, profile);
    expect([...wallCells(m.position, m.normal, kinds, flat, cells)]).toEqual([0, 1, -1, 0, -1]);
  });

  it("on a tile printed turned 90°, by where its faces look in the drawer", () => {
    // Drawer x 0–200 is mesh y; drawer y = 80 − mesh x.
    const turned = { rotated: true, footprint: { x: 0, y: 0, w: 200, d: 80 } };
    const m = mesh(
      side([40, 99, 20], [0, -1, 0]), // divider's face looking to drawer −x
      side([40, 101, 20], [0, 1, 0]), // and to +x
      side([80, 50, 20], [-1, 0, 0]), // front wall (drawer y 0), looking back into the drawer
    );
    const kinds = faceKinds(m.position, m.normal, turned, profile);
    expect([...wallCells(m.position, m.normal, kinds, turned, cells)]).toEqual([0, 1, 0]);
  });
});
