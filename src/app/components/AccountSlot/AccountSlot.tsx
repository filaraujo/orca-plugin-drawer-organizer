import { useState, useSyncExternalStore } from "react";
import type { Account } from "../../account.js";
import type { AccountState } from "../../accountstate.js";
import { createPortal } from "react-dom";
import type { AccountUiDeps } from "../../accountui.js";
import type { SyncStatus } from "../../sync.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { Menu } from "../Menu/Menu.js";
import { SignInScrim } from "../SignInDialog/SignInDialog.js";
import { cx } from "../../cx.js";
import { hideTip, tipProps } from "./tip.js";

/** The account UI from the locked artboard "FINAL · Accounts" (#330, #323). */

const STATUS_GLYPH = { synced: "check", syncing: "syncing", offline: "offline" } as const;
/** The status dot's colour. */
const DOT_BG = { synced: "bg-accent", syncing: "bg-muted", offline: "bg-faint" } as const;
/** The round avatar, the header's button and the menu's picture. */
const AV = "relative inline-flex items-center justify-center w-32 h-32 p-0 border-0 rounded-[50%] bg-accent-bg2 text-accent-ink text-12 font-bold flex-none cursor-pointer";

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
        <div className="flex items-center">
          <button type="button" className="btn h-40 border-0 rounded-7 bg-soft hover:bg-soft-hover" onClick={() => setSigningIn(true)}>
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
    <div className="flex items-center">
      <button
        type="button"
        className={cx(AV, "hover:shadow-[0_0_0_3px_var(--line-faint)] aria-expanded:shadow-[0_0_0_3px_var(--line-faint)]")}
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
    <span className={cx("z-1 absolute -right-3 -bottom-3 w-16 h-16 flex items-center justify-center rounded-[50%] border-2 border-white text-white", DOT_BG[status])} data-status={status}>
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
      {picture && pic !== "failed" && <img className="absolute inset-0 w-full h-full rounded-[50%] object-cover" alt="" referrerPolicy="no-referrer" hidden={pic !== "shown"} src={picture} onLoad={() => setPic("shown")} onError={() => setPic("failed")} />}
    </>
  );
}

/** A menu item with its icon, in the account menu. */
const MI = "mi flex items-center gap-10 h-34 py-0 px-10 [&_svg]:flex-none [&_svg]:text-muted2";

function AccountMenu({ anchor, account, initials, deps, onClose }: { anchor: HTMLElement; account: Account; initials: string; deps: AccountUiDeps; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const st = deps.state.status();
  return (
    <Menu anchor={anchor} className="w-300 p-6 shadow-[0_6px_20px_rgba(20,25,30,.12)]" width={300} onClose={onClose}>
      <div className="flex items-center gap-10 py-8 px-10">
        <span className={AV} aria-hidden="true">
          <Face initials={initials} picture={account.picture} />
        </span>
        <span className="flex flex-col min-w-0">
          <span className="text-14 font-semibold">{account.name ?? account.email}</span>
          <span className="muted overflow-hidden text-ellipsis whitespace-nowrap">{account.email}</span>
        </span>
      </div>
      <div className="sep" />
      <div className={cx("flex items-center gap-10 h-34 px-10 text-13 text-muted2 [&_svg]:flex-none", st.status === "synced" ? "[&_svg]:text-accent" : "[&_svg]:text-muted")} data-status={st.status}>
        <AccountGlyph name={st.status === "synced" ? "cloudCheck" : st.status === "offline" ? "offline" : "syncing"} />
        {st.menu}
      </div>
      <div className="sep" />
      {deps.devices && (
        <button
          type="button"
          className={MI}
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
        className={MI}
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
