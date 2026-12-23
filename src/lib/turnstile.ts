// Cloudflare Turnstile in the browser: loaded the first time a route asks for
// it, invisible for nearly everybody, a small box in the middle when it wants
// a click. Checked in lib/request-guard.ts.

/** Public by design; belongs to this site's own host names. */
const SITE_KEY = "0x4AAAAAAG9XGBw_whZPSEAU";
/** Cloudflare's documented key that always passes; real ones refuse localhost. */
const LOCAL_TEST_KEY = "1x00000000000000000000AA";

const SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const TIMEOUT_MS = 120_000;

interface Turnstile {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      language: string;
      appearance: "interaction-only";
      callback(token: string): void;
      "error-callback"(): boolean;
      "unsupported-callback"(): void;
      "before-interactive-callback"(): void;
    },
  ): string;
  remove(id: string): void;
}

const german = () => document.documentElement.lang === "de";

const failure = () =>
  new Error(
    german()
      ? "Die Sicherheitsprüfung konnte nicht geladen werden. Bitte prüfen Sie Ihre Verbindung oder Ihren Werbeblocker und versuchen Sie es erneut."
      : "The security check couldn't load. Please check your connection or ad blocker and try again.",
  );

let loading: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.onload = () => {
      const { turnstile } = window as unknown as { turnstile?: Turnstile };
      if (turnstile) resolve(turnstile);
      else reject(failure());
    };
    script.onerror = () => {
      script.remove();
      reject(failure());
    };
    document.head.appendChild(script);
  }).catch((error) => {
    loading = null; // the next attempt may load it
    throw error;
  });
  return loading;
}

/** Resolves with a token for exactly one request. */
export async function solveHumanCheck(): Promise<string> {
  const turnstile = await loadTurnstile();
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);

  const box = document.createElement("div");
  box.className =
    "fixed top-1/2 left-1/2 z-[100] -translate-x-1/2 -translate-y-1/2";
  document.body.appendChild(box);
  const before = document.activeElement;

  let id: string | undefined;
  let timer: number | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      timer = window.setTimeout(() => reject(failure()), TIMEOUT_MS);
      id = turnstile.render(box, {
        sitekey: local ? LOCAL_TEST_KEY : SITE_KEY,
        language: german() ? "de" : "en",
        appearance: "interaction-only",
        callback: resolve,
        "error-callback": () => {
          reject(failure());
          return true;
        },
        "unsupported-callback": () => reject(failure()),
        "before-interactive-callback": () => {
          box.classList.add(
            "rounded-xl",
            "border",
            "border-border",
            "bg-card",
            "p-4",
            "shadow-lg",
          );
          box.setAttribute("role", "dialog");
          box.setAttribute(
            "aria-label",
            german() ? "Sicherheitsprüfung" : "Security check",
          );
          box.tabIndex = -1;
          box.focus();
        },
      });
    });
  } finally {
    window.clearTimeout(timer);
    if (id !== undefined) turnstile.remove(id);
    box.remove();
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  }
}
