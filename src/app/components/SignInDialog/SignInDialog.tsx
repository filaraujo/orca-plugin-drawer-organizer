import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Account, Handoff, Provider, accountClient } from "../../account.js";
import { copyText } from "../../clipboard.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { Button, IconButton } from "../ui/Button.js";
import { Dialog, DialogActions, DialogTitle, Scrim } from "../ui/Dialog.js";

const PROVIDERS: { id: Provider; label: string; mark: string }[] = [
  { id: "google", label: "Google", mark: "G" },
  { id: "github", label: "GitHub", mark: "GH" },
  { id: "microsoft", label: "Microsoft", mark: "MS" },
];

const EXPIRED = "The code expired. Get a new one and try again.";
const UNREACHABLE = "Couldn’t reach the sign-in server. Check your connection and try again.";

export interface SignInProps {
  client: Pick<ReturnType<typeof accountClient>, "providers" | "startHandoff">;
  /** In Orca's tab: the person finishes sign-in in a browser at `/link` with a code (ADR 0028). */
  orca: boolean;
  /** On the web: leave for the provider; the page comes back signed in. */
  signInHere(provider: Provider): void;
  /** In Orca: the browser finished; start syncing as this account. */
  signedIn(account: Account): void;
  close(): void;
}

/**
 * The sign-in dialog (Sign in · B). Orca's tab can't open the system browser and providers block
 * sign-in inside it, so there the dialog is the hand-off panel: a code to type at `/link` in any
 * browser, where the person picks the provider (ADR 0028).
 */
export function SignInDialog(props: SignInProps) {
  return props.orca ? <OrcaCode {...props} /> : <Providers {...props} />;
}

/** The dialog over the dimmed page; Escape or a click on the dim around it closes it. */
export function SignInScrim(props: SignInProps) {
  const { close } = props;
  // On as the dialog is drawn: an Escape straight away closes it.
  useLayoutEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, [close]);
  return (
    <Scrim onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <SignInDialog {...props} />
    </Scrim>
  );
}

function CloseButton({ close }: { close(): void }) {
  return (
    <IconButton variant="close" aria-label="Close" onClick={close}>
      <AccountGlyph name="close" />
    </IconButton>
  );
}

/** On the web: one button per provider the server has set up, all three until it says. */
function Providers({ client, signInHere, close }: SignInProps) {
  const [available, setAvailable] = useState<Provider[] | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let live = true;
    client.providers().then(
      (ps) => live && setAvailable(ps),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [client]);
  const list = PROVIDERS.filter((p) => !available || available.includes(p.id));
  // The server's list can leave out the button that had focus.
  useEffect(() => first.current?.focus(), [available]);
  return (
    <Dialog labelledBy="signin-h">
      <div className="flex items-center justify-between">
        <DialogTitle id="signin-h">Sign in</DialogTitle>
        <CloseButton close={close} />
      </div>
      <span className="text-13 text-muted2">Your designs follow you to every machine you sign in on.</span>
      <div className="flex flex-col gap-8" data-providers="">
        {list.length ? (
          list.map((p, i) => (
            <button key={p.id} ref={i === 0 ? first : undefined} type="button" className="flex items-center gap-10 w-full h-44 px-12 border-0 rounded-7 bg-soft text-14 font-medium text-left cursor-pointer hover:bg-soft-hover" data-provider={p.id} onClick={() => signInHere(p.id)}>
              <span className="inline-flex items-center justify-center w-20 h-20 flex-none border border-line2 rounded-5 bg-white text-ink2 text-10 font-bold">{p.mark}</span>
              {`Continue with ${p.label}`}
            </button>
          ))
        ) : (
          <span className="text-13 text-muted2">Sign-in isn’t set up on this server.</span>
        )}
      </div>
      <span className="text-12 text-muted">
        We store your email, name and designs.{" "}
        <a className="text-accent hover:text-[#075E56]" href="/privacy" target="_blank" rel="noopener">
          Privacy
        </a>
      </span>
    </Dialog>
  );
}

type Step = { at: "starting" } | { at: "waiting"; handoff: Handoff } | { at: "failed"; message: string };

/** In Orca's tab: gets a code, shows it, and waits for the browser to finish; "Try again" gets a new one. */
function OrcaCode({ client, signedIn, close }: SignInProps) {
  const [step, setStep] = useState<Step>({ at: "starting" });
  const [attempt, setAttempt] = useState(0);
  const done = useEffectEvent((account: Account) => {
    close();
    signedIn(account);
  });
  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    (async () => {
      try {
        const handoff = await client.startHandoff();
        signal.throwIfAborted();
        setStep({ at: "waiting", handoff });
        const account = await handoff.wait({ signal });
        if (signal.aborted) return;
        if (!account) return setStep({ at: "failed", message: EXPIRED });
        done(account);
      } catch {
        if (!signal.aborted) setStep({ at: "failed", message: UNREACHABLE });
      }
    })();
    return () => abort.abort();
  }, [client, attempt]);

  if (step.at === "starting") {
    return (
      <Dialog labelledBy="signin-h" wait>
        <span className="flex text-accent animate-spin motion-reduce:[animation-duration:3s]">
          <AccountGlyph name="spinner" size={32} />
        </span>
        <DialogTitle id="signin-h">Sign in</DialogTitle>
        <span className="text-13 text-muted2">Getting a code…</span>
      </Dialog>
    );
  }
  const cancel = (
    <Button variant="ghost" size="dialog" onClick={close}>
      Cancel
    </Button>
  );
  if (step.at === "failed") {
    return (
      <Dialog labelledBy="signin-h">
        <div className="flex items-center justify-between">
          <DialogTitle id="signin-h">Sign in</DialogTitle>
          <CloseButton close={close} />
        </div>
        <div className="flex min-h-40 items-center rounded-7 bg-warn-tint px-12 py-8 text-13 font-medium text-warn-ink shadow-[inset_0_0_0_1px_var(--warn)]" role="alert">
          {step.message}
        </div>
        <DialogActions>
          <Button variant="soft" size="dialog" onClick={() => {
              setStep({ at: "starting" });
              setAttempt((n) => n + 1);
            }}>
            Try again
          </Button>
          {cancel}
        </DialogActions>
      </Dialog>
    );
  }
  return <Waiting handoff={step.handoff} cancel={cancel} />;
}

/** The code to type at `/link`, with "Copy link" for the whole address. */
function Waiting({ handoff, cancel }: { handoff: Handoff; cancel: ReactNode }) {
  const [copied, setCopied] = useState("");
  const copy = useRef<HTMLButtonElement>(null);
  useEffect(() => copy.current?.focus(), []);
  return (
    <Dialog labelledBy="signin-h" wait>
      <span className="flex text-accent animate-spin motion-reduce:[animation-duration:3s]">
        <AccountGlyph name="spinner" size={32} />
      </span>
      <DialogTitle id="signin-h">Sign in in your browser</DialogTitle>
      <span className="text-13 text-muted2">
        Open <b className="text-ink font-semibold select-all" data-link="">{handoff.page}</b> in your browser and enter
      </span>
      <b className="text-ink tabular-nums text-32 font-semibold tracking-[.18em] font-mono select-all" aria-label={`Code ${handoff.code.split("").join(" ")}`}>
        {handoff.code}
      </b>
      <span className="text-12 text-muted">Sign in there and this tab finishes by itself.</span>
      <DialogActions>
        <Button
          ref={copy}
          variant="soft"
          size="dialog"
          onClick={async () => {
            const ok = await copyText(handoff.url);
            setCopied(ok ? "Link copied. Paste it in your browser." : `Couldn’t copy. Type ${handoff.page} instead.`);
          }}
        >
          <AccountGlyph name="copy" />
          Copy link
        </Button>
        {cancel}
      </DialogActions>
      <span className="text-12 text-muted" role="status">
        {copied}
      </span>
    </Dialog>
  );
}
