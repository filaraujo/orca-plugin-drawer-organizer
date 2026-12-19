import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "../ui/Button.js";
import { Dialog, DialogActions, DialogTitle, Scrim } from "../ui/Dialog.js";

/**
 * A yes/no dialog over a scrim, on the page's body: Cancel, or `action`. Esc and a click outside
 * cancel. While `busy` (say "Signing out…") the action shows it, and nothing closes the dialog.
 */
export function ConfirmDialog({
  title,
  children,
  action,
  danger = false,
  busy,
  onOk,
  onCancel,
}: {
  title: string;
  children?: ReactNode;
  action: string;
  danger?: boolean;
  busy?: string;
  onOk: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus(), []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (!busy) onCancel();
    };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, [onCancel, busy]);

  return createPortal(
    <Scrim onPointerDown={(e) => !busy && e.target === e.currentTarget && onCancel()}>
      <Dialog role="alertdialog" labelledBy={id}>
        <DialogTitle id={id}>{title}</DialogTitle>
        {children}
        <DialogActions end>
          <Button variant="ghost" size="dialog" disabled={!!busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button ref={go} variant={danger ? "danger" : "pri"} size="dialog" disabled={!!busy} onClick={onOk}>
            {busy ?? action}
          </Button>
        </DialogActions>
      </Dialog>
    </Scrim>,
    document.body,
  );
}
