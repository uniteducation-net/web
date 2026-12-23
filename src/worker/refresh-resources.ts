// The cron job behind the resources library: once every ten minutes it asks
// GitHub for the repo archive (a conditional request that costs no API
// quota), and only when something changed it stores one finished snapshot in
// R2. Any failure leaves the last good snapshot where it is.

import { logError } from "@/lib/log";
import {
  buildGraph,
  SNAPSHOT_KEY,
  type IcmReference,
  type StoredSnapshot,
} from "../lib/resources-graph";
import { readMarkdownArchive } from "../lib/tarball";

const ARCHIVE_URL =
  "https://codeload.github.com/uniteducation-net/Resources/tar.gz/HEAD";

// These texts go into AI prompts, so they come from one reviewed commit.
// To update: read the diff on GitHub, then change the commit.
const ICM_COMMIT = "8bc2f5610d3843b3ffa31a142effe6b6337fef3c";
const ICM_URL = `https://raw.githubusercontent.com/RinDig/icm-architect/${ICM_COMMIT}`;
const ICM_MAX_BYTES = 256 * 1024;

const TIMEOUT_MS = 30_000;

function githubFetch(url: string, etag?: string): Promise<Response> {
  return fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      "User-Agent": "united-web",
      ...(etag ? { "If-None-Match": etag } : {}),
    },
  });
}

async function fetchIcmFile(path: string): Promise<string> {
  const res = await githubFetch(`${ICM_URL}/${path}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const text = await res.text();
  if (text.length > ICM_MAX_BYTES) throw new Error(`${path}: too large`);
  return text;
}

async function fetchIcmReference(): Promise<IcmReference | null> {
  try {
    const [skill, core, forms] = await Promise.all([
      fetchIcmFile("SKILL.md"),
      fetchIcmFile("references/core.md"),
      fetchIcmFile("references/forms.md"),
    ]);
    return { commit: ICM_COMMIT, skill, core, forms };
  } catch (err) {
    logError("[resources] method reference could not be fetched", err);
    return null; // the library is still worth storing; retried next time
  }
}

export async function refreshResources(bucket: R2Bucket): Promise<void> {
  const current = await bucket.head(SNAPSHOT_KEY);
  const icmIsCurrent = current?.customMetadata?.icm === ICM_COMMIT;

  const res = await githubFetch(ARCHIVE_URL, current?.customMetadata?.archive);
  if (res.status === 304 && icmIsCurrent) return;

  let archive: string;
  let data: StoredSnapshot["data"];
  let contents: StoredSnapshot["contents"];
  let icm: IcmReference | null = null;

  const previous = current ? await bucket.get(SNAPSHOT_KEY) : null;
  const stored = previous ? await previous.json<StoredSnapshot>() : null;
  if (icmIsCurrent) icm = stored?.icm ?? null;

  if (res.status === 304) {
    if (!stored) return;
    archive = current?.customMetadata?.archive ?? "";
    ({ data, contents } = stored);
  } else {
    if (!res.ok || !res.body)
      throw new Error(`GitHub answered ${res.status} for the archive`);
    const files = await readMarkdownArchive(
      res.body as ReadableStream<Uint8Array<ArrayBuffer>>,
    );
    if (files.size === 0) throw new Error("The archive holds no markdown");
    archive = res.headers.get("etag") ?? "";
    data = buildGraph(files);
    contents = Object.fromEntries(files);
  }

  icm ??= (await fetchIcmReference()) ?? stored?.icm ?? null;

  await bucket.put(
    SNAPSHOT_KEY,
    JSON.stringify({ data, contents, icm } satisfies StoredSnapshot),
    {
      httpMetadata: { contentType: "application/json" },
      customMetadata: { archive, icm: icm?.commit ?? "" },
    },
  );
  console.info("[resources] snapshot stored", {
    docs: data.docs.length,
    links: data.links.length,
    unresolvedLinks: data.unresolvedLinks,
  });
}

const LOCK_KEY = "resources/first-fill.lock";
const LOCK_MS = 2 * 60 * 1000;

/**
 * Fills an empty bucket without waiting for the schedule, so a new deployment
 * shows the library at once. The lock keeps it to one try every two minutes,
 * whatever the number of visitors. Never throws.
 */
export function createFirstFill(refresh = refreshResources) {
  let filled = false;
  let running: Promise<void> | null = null;

  async function fill(bucket: R2Bucket): Promise<void> {
    try {
      if (await bucket.head(SNAPSHOT_KEY)) {
        filled = true;
        return;
      }
      const lock = await bucket.head(LOCK_KEY);
      if (lock && Date.now() - lock.uploaded.getTime() < LOCK_MS) return;
      const mine = await bucket.put(LOCK_KEY, "", {
        onlyIf: lock ? { etagMatches: lock.etag } : { etagDoesNotMatch: "*" },
      });
      if (mine) await refresh(bucket);
    } catch (err) {
      logError("[resources] first fill failed", err);
    }
  }

  return (bucket: R2Bucket): Promise<void> => {
    if (filled) return Promise.resolve();
    running ??= fill(bucket).finally(() => {
      running = null;
    });
    return running;
  };
}
