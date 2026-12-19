import { useState, useSyncExternalStore } from "react";
import type { Session } from "../../account.js";
import { kindWord, signedInWords, usedWords, type Devices } from "../../devices.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog.js";
import "./DevicesCard.css";

/** Settings › Devices, from the locked artboard "FINAL · Settings · Devices" (#338): the card for the account `email`. */
export function DevicesCard({ devices, email }: { devices: Devices; email: string }) {
  const { list, failed, busy } = useSyncExternalStore(devices.on, devices.view, devices.view);
  const [asking, setAsking] = useState(false);
  const others = list?.filter((s) => !s.current).length ?? 0;

  return (
    <section className="card">
      <div className="head">
        <h2 className="h2">Devices</h2>
        {others > 0 && (
          <div className="acts">
            <button type="button" className="btn" onClick={() => setAsking(true)}>
              Sign out everywhere else
            </button>
          </div>
        )}
      </div>
      <p className="s13 dv-intro">{`Where you’re signed in as ${email}. A device you sign out loses access now, and its synced designs leave it the next time it opens.`}</p>
      <div className="dvs">
        {list ? (
          list.map((s) => <Row key={s.id} s={s} busy={busy.has(s.id)} now={devices.now()} onEnd={() => void devices.end(s)} />)
        ) : failed ? (
          <div className="dv-msg">
            <span>Couldn’t load your devices. Check your connection.</span>
            <button type="button" className="btn soft sm" onClick={() => void devices.load()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="dv-msg">Loading devices…</div>
        )}
      </div>
      {asking && others > 0 && <ConfirmOthers n={others} endOthers={devices.endOthers} onClose={() => setAsking(false)} />}
    </section>
  );
}

function Row({ s, busy, now, onEnd }: { s: Session; busy: boolean; now: number; onEnd: () => void }) {
  return (
    <div className="dv">
      <span className="di">
        <AccountGlyph name={s.kind === "orca" ? "orca" : "browser"} size={18} />
      </span>
      <span className="dn">
        <b>
          {s.label}
          {s.current && <span className="me">This device</span>}
        </b>
        <span className="muted">{`${kindWord(s)} · ${usedWords(s, now)} · ${signedInWords(s.createdAt, now)}`}</span>
      </span>
      {!s.current && (
        <button type="button" className="btn soft sm" disabled={busy} aria-label={`Sign out ${s.label}`} onClick={onEnd}>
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
