// The Merges rung (#237): one story per scenario, static, plan only. Storybook
// reads each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { drawScenario } from "./draw.js";
import { scenario } from "./index.js";

export default { title: "Plan/2 Merges" } satisfies Meta;

const draw = (id: string) => () => drawScenario(scenario(id));

export const MergeInPiece: StoryObj = { name: "Merge two compartments in a piece", render: draw("merge-in-piece") };
export const MergeLeavesL: StoryObj = { name: "A merge that leaves an L", render: draw("merge-leaves-l") };
export const MergeAcrossSeam: StoryObj = { name: "Merge two pieces across a seam", render: draw("merge-across-seam") };
export const MergeAcrossSeamTooBig: StoryObj = { name: "Merge across a seam, too big for the bed", render: draw("merge-across-seam-too-big") };
export const MergeTJoints: StoryObj = { name: "Walls that don't line up meet the joined wall", render: draw("merge-t-joints") };
export const MergeChain: StoryObj = { name: "Chained merges", render: draw("merge-chain") };
export const MergeKeepsNeighbourSeams: StoryObj = { name: "A merge that must not move a neighbour's seams", render: draw("merge-keeps-neighbour-seams") };
