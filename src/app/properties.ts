import type { NotchShape, UserDefaults } from "../core/index.js";

export const NOTCH_NAMES: Record<NotchShape, string> = { u: "U", cove: "Cove", catenary: "Catenary" };

export interface PropertyHost<T extends UserDefaults> {
  values: T;
  type(change: (x: T) => void, flips: boolean): void;
  pick(change: (x: T) => void): void;
  live: boolean;
  prefixAll: boolean;
  lastScoop: { mm: number };
}
