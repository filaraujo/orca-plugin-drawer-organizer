import { useState } from "react";
import type { Session } from "../../account.js";
import { kindWord, signedInWords, usedWords, type Devices } from "../../devices.js";
import { useStore } from "../../store.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog.js";

/** A row's height, and the line between rows, for the loading and failed messages too. */
const MSG = "flex min-h-16 items-center justify-between gap-3 border-t border-hair text-13 text-muted2";
/** The card's small buttons: the `.btn.sm` primitive, 32 px tall and centred in their row. */
const SOFT_SM = "btn soft sm h-8 self-center rounded-7 px-3";

/** Settings › Devices, from the locked artboard "FINAL · Settings · Devices" (#338): the card for the account `email`. */
export function DevicesCard({ devices, email }: { devices: Devices; email: string }) {
  const { list, failed, busy } = useStore(devices.store, (s) => s);
  const [asking, setAsking] = useState(false);
  const others = list?.filter((s) => !s.current).length ?? 0;

  return (
    <section className="card px-6.5 pt-5 pb-3">
      <div className="flex items-center justify-between gap-3 pb-3.5">
        <h2 className="h2">Devices</h2>
        {others > 0 && (
          <div className="flex gap-2">
            <button type="button" className="btn h-10 rounded-9" onClick={() => setAsking(true)}>
              Sign out everywhere else
            </button>
          </div>
        )}
      </div>
      <p className="s13 mb-3.5 leading-4.75">{`Where you’re signed in as ${email}. A device you sign out loses access now, and its synced designs leave it the next time it opens.`}</p>
      {list ? (
        <ul role="list" aria-label="Signed-in devices" className="flex flex-col">
          {list.map((s) => (
            <Row key={s.id} s={s} busy={busy.has(s.id)} now={devices.now()} onEnd={() => void devices.end(s)} />
          ))}
        </ul>
      ) : failed ? (
        <div className={MSG}>
          <span>Couldn’t load your devices. Check your connection.</span>
          <button type="button" className={SOFT_SM} onClick={() => void devices.load()}>
            Try again
          </button>
        </div>
      ) : (
        <div className={MSG}>Loading devices…</div>
      )}
      {asking && others > 0 && <ConfirmOthers n={others} endOthers={devices.endOthers} onClose={() => setAsking(false)} />}
    </section>
  );
}

function Row({ s, busy, now, onEnd }: { s: Session; busy: boolean; now: number; onEnd: () => void }) {
  return (
    <li className="flex min-h-16 items-center gap-3 border-t border-hair px-0.5 py-2">
      <span className="flex size-9 flex-none items-center justify-center rounded-8 bg-soft text-muted2">
        <AccountGlyph name={s.kind === "orca" ? "orca" : "browser"} size={18} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="truncate text-14 font-semibold">
          {s.label}
          {s.current && <span className="ml-2 inline-flex h-5 items-center rounded-10 bg-accent-bg2 px-1.75 align-middle text-11 font-semibold text-accent-ink">This device</span>}
        </b>
        <span className="muted">{`${kindWord(s)} · ${usedWords(s, now)} · ${signedInWords(s.createdAt, now)}`}</span>
      </span>
      {!s.current && (
        <button type="button" className={SOFT_SM} disabled={busy} aria-label={`Sign out ${s.label}`} onClick={onEnd}>
          Sign out
        </button>
      )}
    </li>
  );
}

/** "Sign out N other devices?": the one action on this page that asks first. */
function ConfirmOthers({ n, endOthers, onClose }: { n: number; endOthers: () => Promise<void>; onClose: () => void }) {
  const [working, setWorking] = useState(false);
  const what = n === 1 ? "1 other device" : `${n} other devices`;
  return (
    <ConfirmDialog
      title={`Sign out ${what}?`}
      action={n === 1 ? "Sign out 1 device" : `Sign out ${n} devices`}
      busy={working ? "Signing out…" : undefined}
      onOk={async () => {
        setWorking(true);
        await endOthers();
        onClose();
      }}
      onCancel={onClose}
    >
      <span className="s13">
        {`${n === 1 ? "It loses" : "They lose"} access to your account now. ${n === 1 ? "Its synced designs leave it the next time it opens" : "Their synced designs leave them the next time each one opens"}. This device stays signed in.`}
      </span>
    </ConfirmDialog>
  );
}
