// Undo / redo for the editor: a list of whole-design snapshots (serialized
// design text) and a cursor. Pure; the editor decides when a change is done.

export interface History<T> {
  /** A finished edit becomes the current state; the same state again is not a step. */
  record(state: T): void;
  /** Step back: the state before the current one, or undefined at the start. */
  undo(): T | undefined;
  /** Step forward: the state undone last, or undefined when there is none. */
  redo(): T | undefined;
  canUndo(): boolean;
  canRedo(): boolean;
  /** Forget everything; `state` is the new starting point (another design opened). */
  reset(state: T): void;
}

export function createHistory<T>(initial: T): History<T> {
  let states: T[] = [initial];
  let at = 0;
  return {
    record(state) {
      if (states[at] === state) return;
      states.splice(at + 1);
      states.push(state);
      at++;
    },
    undo() {
      return at > 0 ? states[--at] : undefined;
    },
    redo() {
      return at < states.length - 1 ? states[++at] : undefined;
    },
    canUndo: () => at > 0,
    canRedo: () => at < states.length - 1,
    reset(state) {
      states = [state];
      at = 0;
    },
  };
}
