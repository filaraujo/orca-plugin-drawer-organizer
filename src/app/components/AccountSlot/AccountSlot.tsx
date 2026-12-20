import { useState } from "react";
import type { Account } from "../../account.js";
import type { AccountState } from "../../accountstate.js";
import { createPortal } from "react-dom";
import type { AccountUiDeps } from "../../accountui.js";
import type { SyncStatus } from "../../sync.js";
import { useStore } from "../../store.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { Menu } from "../Menu/Menu.js";
import { SignInScrim } from "../SignInDialog/SignInDialog.js";
import { cx } from "../../cx.js";
import { useTip } from "./tip.js";

/** The account UI from the locked artboard "FINAL · Accounts" (#330, #323). */

const STATUS_GLYPH = { synced: "check", syncing: "syncing", offline: "offline" } as const;
const DOT_GROUND = { synced: "bg-accent", syncing: "bg-muted", offline: "bg-faint" } as const;

/** The round avatar, the header's button and the menu's picture alike. */
const AVATAR = "relative inline-flex size-8 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-accent-bg2 p-0 text-12 font-bold text-accent-ink";
/** A row of the menu: a glyph and its text. */
const ROW = "flex h-8.5 items-center gap-2.5 px-2.5 py-0 [&_svg]:flex-none";

/** What the slot shows of the account state, kept up to date. */
export function useAccount(state: AccountState): { account: Account | null; initials: string; status: SyncStatus } {
  const account = useStore(state.store, (s) => s.account);
  const initials = useStore(state.store, (s) => s.initials);
  const status = useStore(state.store, (s) => s.status);
  return { account, initials, status };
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
          <button type="button" className="btn h-10 rounded-7 border-0 bg-soft hover:bg-soft-hover" onClick={() => setSigningIn(true)}>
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
  const { props: tipProps, tip, hide: hideTip } = useTip(() => (menu ? null : deps.state.status().tip), "right");
  return (
    <div className="flex items-center">
      <button
        type="button"
        className={cx(AVATAR, "hover:ring-3 hover:ring-hair aria-expanded:ring-3 aria-expanded:ring-hair")}
        aria-label={`Account: ${account.name ?? account.email}`}
        aria-haspopup="menu"
        {...tipProps}
        onClick={(e) => {
          hideTip();
          setMenu(menu ? null : e.currentTarget);
        }}
      >
        <Face key={account.picture ?? ""} initials={initials} picture={account.picture} />
        {status !== "signed-out" && <StatusDot status={status} />}
      </button>
      {tip}
      {menu && <AccountMenu anchor={menu} account={account} initials={initials} deps={deps} onClose={() => setMenu(null)} />}
    </div>
  );
}

function StatusDot({ status }: { status: Exclude<SyncStatus, "signed-out"> }) {
  return (
    <span
      className={cx("absolute -right-0.75 -bottom-0.75 z-1 flex size-4 items-center justify-center rounded-full border-2 border-white text-white", DOT_GROUND[status])}
      data-sync={status}
    >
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
      {picture && pic !== "failed" && <img className="absolute inset-0 size-full rounded-full object-cover" alt="" referrerPolicy="no-referrer" hidden={pic !== "shown"} src={picture} onLoad={() => setPic("shown")} onError={() => setPic("failed")} />}
    </>
  );
}

function AccountMenu({ anchor, account, initials, deps, onClose }: { anchor: HTMLElement; account: Account; initials: string; deps: AccountUiDeps; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const st = deps.state.status();
  return (
    <Menu anchor={anchor} className="p-1.5 shadow-lifted" width={300} onClose={onClose}>
      <div className="flex items-center gap-2.5 px-2.5 py-2">
        <span className={AVATAR} aria-hidden="true">
          <Face initials={initials} picture={account.picture} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-14 font-semibold">{account.name ?? account.email}</span>
          <span className="truncate text-12 text-muted">{account.email}</span>
        </span>
      </div>
      <div className="sep" />
      <div className={cx(ROW, "text-13 text-muted2", st.status === "synced" ? "[&_svg]:text-accent" : "[&_svg]:text-muted")} data-sync={st.status}>
        <AccountGlyph name={st.status === "synced" ? "cloudCheck" : st.status === "offline" ? "offline" : "syncing"} />
        {st.menu}
      </div>
      <div className="sep" />
      {deps.devices && (
        <button
          type="button"
          className={cx("mi", ROW, "[&_svg]:text-muted2")}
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
        className={cx("mi", ROW, "[&_svg]:text-muted2")}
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
