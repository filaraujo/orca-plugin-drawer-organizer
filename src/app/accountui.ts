import type { Account, Provider, accountClient } from "./account.js";
import type { AccountState } from "./accountstate.js";

/** What the account UI from the locked artboard "FINAL · Accounts" (#330, #323) works with. */
export interface AccountUiDeps {
  state: AccountState;
  client: ReturnType<typeof accountClient>;
  /** In Orca's tab: the person finishes sign-in in a browser at `/link` with a code (ADR 0028). */
  orca: boolean;
  /** On the web: leave for the provider; the page comes back signed in. */
  signInHere(provider: Provider): void;
  /** In Orca: the browser finished; start syncing as this account. */
  signedIn(account: Account): void;
  signOut(): Promise<void>;
  /** Opens Settings › Devices (#338). */
  devices?(): void;
}
