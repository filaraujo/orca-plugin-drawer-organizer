import { useState, useSyncExternalStore } from "react";
import type { Account } from "../../account.js";
import type { AccountState } from "../../accountstate.js";
import { createPortal } from "react-dom";
import type { AccountUiDeps } from "../../accountui.js";
import type { SyncStatus } from "../../sync.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { Menu } from "../Menu/Menu.js";
import { SignInScrim } from "../SignInDialog/SignInDialog.js";
import { hideTip, tipProps } from "./tip.js";
import "./AccountSlot.css";

/** The account UI from the locked artboard "FINAL · Accounts" (#330, #323). */

const STATUS_GLYPH = { synced: "check", syncing: "syncing", offline: "offline" } as const;

type Seen = { account: Account | null; initials: string; status: SyncStatus };
const seen = new WeakMap<AccountState, Seen>();

/** What the slot shows of the account state: the same object until one of its parts changes. */
function snapshot(state: AccountState): Seen {
  const { account, initials } = state.view;
  const status = state.status().status;
  const was = seen.get(state);
  if (was && was.account === account && was.initials === initials && was.status === status) return was;
  const now = { account, initials, status };
  seen.set(state, now);
  return now;
}

/** The account state as it is now, kept up to date. */
export function useAccount(state: AccountState): Seen {
  return useSyncExternalStore(
    (changed) => state.on(changed),
    () => snapshot(state),
  );
}

/** The header's account slot: "Sign in", or the avatar with its status dot, tooltip and menu. */
export function AccountSlot({ deps }: { deps: AccountUiDeps }) {
  const { account, initials, status } = useAccount(deps.state);
  const [signingIn, setSigningIn] = useState(false);
  const dialog =
    signingIn &&
    createPortal(
      <SignInScrim client={deps.client} orca={deps.orca} signInHere={deps.signInHere} signedIn={deps.signedIn} close={() => setSigningIn(false)} />,
      document.body,
    );
  // The dialog in one place, so a sign-in or sign-out while it's open keeps it.
  return (
    <>
      {account ? (
        // Keyed on the account, so a sign-out from anywhere takes the open menu with it.
        <Avatar key={account.id} deps={deps} account={account} initials={initials} status={status} />
      ) : (
        <div className="acct">
          <button type="button" className="btn signin" onClick={() => setSigningIn(true)}>
            Sign in
          </button>
        </div>
      )}
      {dialog}
    </>
  );
}

function Avatar({ deps, account, initials, status }: { deps: AccountUiDeps; account: Account; initials: string; status: SyncStatus }) {
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  return (
    <div className="acct">
      <button
        type="button"
        className="av"
        aria-label={`Account: ${account.name ?? account.email}`}
        aria-haspopup="menu"
        {...tipProps(() => (menu ? null : deps.state.status().tip), "right")}
        onClick={(e) => {
          hideTip();
          setMenu(menu ? null : e.currentTarget);
        }}
      >
        <Face key={account.picture ?? ""} initials={initials} picture={account.picture} />
        {status !== "signed-out" && <StatusDot status={status} />}
      </button>
      {menu && <AccountMenu anchor={menu} account={account} initials={initials} deps={deps} onClose={() => setMenu(null)} />}
    </div>
  );
}

function StatusDot({ status }: { status: Exclude<SyncStatus, "signed-out"> }) {
  return (
    <span className={`av-dot ${status}`}>
      <AccountGlyph name={STATUS_GLYPH[status]} size={10} />
    </span>
  );
}

/**
 * The avatar's face: the initials, covered by the provider's profile picture once it loads.
 * A picture that fails goes, and the initials stay.
 */
function Face({ initials, picture }: { initials: string; picture?: string | null }) {
  const [pic, setPic] = useState<"loading" | "shown" | "failed">("loading");
  return (
    <>
      {initials}
      {picture && pic !== "failed" && <img className="av-img" alt="" referrerPolicy="no-referrer" hidden={pic !== "shown"} src={picture} onLoad={() => setPic("shown")} onError={() => setPic("failed")} />}
    </>
  );
}

function AccountMenu({ anchor, account, initials, deps, onClose }: { anchor: HTMLElement; account: Account; initials: string; deps: AccountUiDeps; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const st = deps.state.status();
  return (
    <Menu anchor={anchor} className="acct-menu" width={300} onClose={onClose}>
      <div className="acct-who">
        <span className="av" aria-hidden="true">
          <Face initials={initials} picture={account.picture} />
        </span>
        <span className="col0">
          <span className="who-name">{account.name ?? account.email}</span>
          <span className="muted">{account.email}</span>
        </span>
      </div>
      <div className="sep" />
      <div className={`acct-status ${st.status}`}>
        <AccountGlyph name={st.status === "synced" ? "cloudCheck" : st.status === "offline" ? "offline" : "syncing"} />
        {st.menu}
      </div>
      <div className="sep" />
      {deps.devices && (
        <button
          type="button"
          className="mi"
          role="menuitem"
          onClick={() => {
            onClose();
            deps.devices!();
          }}
        >
          <AccountGlyph name="devices" />
          Devices
        </button>
      )}
      <button
        type="button"
        className="mi"
        role="menuitem"
        disabled={leaving}
        onClick={async () => {
          setLeaving(true);
          try {
            await deps.signOut();
          } finally {
            onClose();
          }
        }}
      >
        {leaving ? "Signing out…" : "Sign out"}
      </button>
    </Menu>
  );
}
