export interface History<T> {
  record(state: T): void;
  undo(): T | undefined;
  redo(): T | undefined;
  canUndo(): boolean;
  canRedo(): boolean;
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
