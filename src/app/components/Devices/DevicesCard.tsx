import { useState, useSyncExternalStore } from "react";
import type { Session } from "../../account.js";
import { kindWord, signedInWords, usedWords, type Devices } from "../../devices.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog.js";
import { cx } from "../../cx.js";

/** The small "Sign out" and "Try again" buttons, and the line between rows and messages. */
const SM = "btn soft sm h-32 px-12 rounded-7 self-center";
const ROW_LINE = "border-t border-line-faint";
const MSG = cx("flex items-center justify-between gap-12 min-h-64 text-13 text-muted2", ROW_LINE);

/** Settings › Devices, from the locked artboard "FINAL · Settings · Devices" (#338): the card for the account `email`. */
export function DevicesCard({ devices, email }: { devices: Devices; email: string }) {
  const { list, failed, busy } = useSyncExternalStore(devices.on, devices.view, devices.view);
  const [asking, setAsking] = useState(false);
  const others = list?.filter((s) => !s.current).length ?? 0;

  return (
    <section className="card pt-20 px-26 pb-12">
      <div className="flex items-center justify-between gap-12 pb-14">
        <h2 className="h2">Devices</h2>
        {others > 0 && (
          <div className="flex gap-8">
            <button type="button" className="btn h-40 rounded-9" onClick={() => setAsking(true)}>
              Sign out everywhere else
            </button>
          </div>
        )}
      </div>
      <p className="s13 mb-14 leading-19">{`Where you’re signed in as ${email}. A device you sign out loses access now, and its synced designs leave it the next time it opens.`}</p>
      <div className="flex flex-col">
        {list ? (
          list.map((s) => <Row key={s.id} s={s} busy={busy.has(s.id)} now={devices.now()} onEnd={() => void devices.end(s)} />)
        ) : failed ? (
          <div className={MSG}>
            <span>Couldn’t load your devices. Check your connection.</span>
            <button type="button" className={SM} onClick={() => void devices.load()}>
              Try again
            </button>
          </div>
        ) : (
          <div className={MSG}>Loading devices…</div>
        )}
      </div>
      {asking && others > 0 && <ConfirmOthers n={others} endOthers={devices.endOthers} onClose={() => setAsking(false)} />}
    </section>
  );
}

function Row({ s, busy, now, onEnd }: { s: Session; busy: boolean; now: number; onEnd: () => void }) {
  return (
    <div className={cx("flex items-center gap-12 min-h-64 py-8 px-2 box-border", ROW_LINE)} data-device={s.id}>
      <span className="flex items-center justify-center w-36 h-36 flex-none rounded-8 bg-soft text-muted2">
        <AccountGlyph name={s.kind === "orca" ? "orca" : "browser"} size={18} />
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-2">
        <b className="text-14 font-semibold overflow-hidden text-ellipsis whitespace-nowrap">
          {s.label}
          {s.current && <span className="inline-flex items-center h-20 px-7 ml-8 rounded-10 bg-accent-bg2 text-accent-ink text-11 font-semibold align-middle">This device</span>}
        </b>
        <span className="muted">{`${kindWord(s)} · ${usedWords(s, now)} · ${signedInWords(s.createdAt, now)}`}</span>
      </span>
      {!s.current && (
        <button type="button" className={SM} disabled={busy} aria-label={`Sign out ${s.label}`} onClick={onEnd}>
          Sign out
        </button>
      )}
    </div>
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
