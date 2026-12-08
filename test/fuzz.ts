// The full randomized sweeps run only with FUZZ_FULL=1 (CI's nightly workflow sets it);
// a plain `npm test` runs a smaller sample of the same seeded sequences.
export const FUZZ_FULL = process.env.FUZZ_FULL === "1";

/** `full` under FUZZ_FULL=1, `quick` otherwise. */
export const fuzzCount = (quick: number, full: number) => (FUZZ_FULL ? full : quick);
