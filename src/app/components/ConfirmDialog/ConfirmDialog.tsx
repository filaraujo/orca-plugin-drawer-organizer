import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useEscape } from "../../escape.js";
import { Button } from "../Button/Button.js";
import { Dialog, DialogActions, DialogTitle, Scrim } from "../Dialog/Dialog.js";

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
  // Busy, it takes the Esc and stays.
  useEscape(true, () => {
    if (!busy) onCancel();
  });

  return createPortal(
    <Scrim onDismiss={() => !busy && onCancel()}>
      <Dialog role="alertdialog" labelledBy={id}>
        <DialogTitle id={id}>{title}</DialogTitle>
        {children}
        <DialogActions end>
          <Button tone="ghost" size="flat" disabled={!!busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button ref={go} tone={danger ? "danger" : "primary"} size="flat" disabled={!!busy} onClick={onOk}>
            {busy ?? action}
          </Button>
        </DialogActions>
      </Dialog>
    </Scrim>,
    document.body,
  );
}
