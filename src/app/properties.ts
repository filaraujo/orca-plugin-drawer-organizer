import type { NotchShape, UserDefaults } from "../core/index.js";

export const NOTCH_NAMES: Record<NotchShape, string> = { u: "U", cove: "Cove", catenary: "Catenary" };

export interface PropertyHost<T extends UserDefaults> {
  values: T;
  type(change: (x: T) => void, flips: boolean): void;
  pick(change: (x: T) => void): void;
  live: boolean;
  prefixAll: boolean;
  /** Picker buttons as wide as their words, not sharing the row's width. */
  fit?: boolean;
  lastScoop: { mm: number };
}
