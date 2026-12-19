/**
 * Joins whole class lists, skipping the falsy ones: `cx("flex gap-2", on && "bg-accent text-white")`.
 * Each piece is a whole literal the Tailwind scanner can see (ADR 0033), never one built from parts.
 */
export const cx = (...classes: (string | false | null | undefined)[]): string => classes.filter(Boolean).join(" ");
