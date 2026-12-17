export const FUZZ_FULL = process.env.FUZZ_FULL === "1";

export const fuzzCount = (quick: number, full: number) => (FUZZ_FULL ? full : quick);
