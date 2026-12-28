// Stands in for GitHub in the end-to-end tests: sign-in, one installation per
// account and the few repository calls the workspace makes, all in memory.
// Everything a test needs to know or break goes through /test/….

import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";

const PORT = 4010;
const SELF = `http://localhost:${PORT}`;
const PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
/** GitHub's contents API leaves larger files empty. */
const CONTENTS_LIMIT = 1_000_000;

/** login → { id, installed, copying, unlisted, repos: Map<name, { description, files, head }> } */
const accounts = new Map();
const codes = new Map(); // code → login
const tokens = new Map(); // user token → login
const installationTokens = new Map(); // token → login
const objects = new Map(); // sha → blob (Buffer), tree (Map) or commit
let nextId = 1;

const sha = (value) => createHash("sha1").update(value).digest("hex");

function account(login) {
  if (!accounts.has(login)) {
    accounts.set(login, { id: nextId++, installed: false, repos: new Map() });
  }
  return accounts.get(login);
}

function blob(bytes) {
  // Like git: the workspace compares these with its own.
  const id = sha(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes]));
  objects.set(id, bytes);
  return id;
}

function commit(repo, files) {
  repo.files = files;
  repo.head = randomUUID().replaceAll("-", "");
  objects.set(repo.head, files);
}

function createRepo(login, name, description) {
  const repo = { name, description, files: new Map(), head: "", commits: [] };
  commit(repo, new Map([["README.md", blob(Buffer.from("# hello\n"))]]));
  account(login).repos.set(name, repo);
  return repo;
}

// ── The resources archive ─────────────────────────────────────────────────

function tar(files) {
  const blocks = [];
  for (const [name, text] of Object.entries(files)) {
    const body = Buffer.from(text);
    const header = Buffer.alloc(512);
    header.write(name, 0);
    header.write("0000644\0", 100);
    header.write("0000000\0", 108);
    header.write("0000000\0", 116);
    header.write(`${body.length.toString(8).padStart(11, "0")}\0`, 124);
    header.write("00000000000\0", 136);
    header.write("        0ustar\u000000", 148);
    const sum = header.reduce((total, byte) => total + byte, 0);
    header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
    blocks.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

const resource = (category, title) =>
  `---\ntype: native\ncategory: ${category}\n---\n\n# ${title}\n\nA short text about it. See [[Clear routines]].\n`;

const ARCHIVE = tar({
  "Resources-main/20-resources/10_native/routines.md": resource(
    "1.3",
    "Clear routines",
  ),
  "Resources-main/20-resources/10_native/groups.md": resource(
    "1.3",
    "Group work",
  ),
  "Resources-main/20-resources/10_native/goals.md": resource(
    "1.1",
    "Lesson goals",
  ),
});

// ── Requests ──────────────────────────────────────────────────────────────

async function handle(request, response) {
  const url = new URL(request.url, SELF);
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString();
  const type = request.headers["content-type"] ?? "";
  const body = type.includes("json") && raw ? JSON.parse(raw) : {};
  const token = (request.headers.authorization ?? "").split(" ").pop();

  const send = (status, data, headers = {}) => {
    const json = typeof data === "object" && !Buffer.isBuffer(data);
    response.writeHead(status, {
      "content-type": json ? "application/json" : "text/html",
      ...headers,
    });
    response.end(json ? JSON.stringify(data) : data);
  };
  const missing = () => send(404, { message: "Not Found" });
  const route = (pattern, method = "GET") =>
    request.method === method
      ? new RegExp(`^${pattern}$`).exec(decodeURIComponent(url.pathname))
      : null;
  // Who is sitting at this browser, set by the test.
  const visitor = /fake_login=([\w-]+)/.exec(request.headers.cookie ?? "")?.[1];
  let match;

  // Test controls
  if (route("/test/file", "PUT")) {
    const repo = account(body.login).repos.get(body.repo);
    commit(
      repo,
      new Map(repo.files).set(
        body.path,
        blob(Buffer.from(body.content, body.encoding)),
      ),
    );
    return send(200, {});
  }
  if (route("/test/file")) {
    const repo = account(url.searchParams.get("login")).repos.get(
      url.searchParams.get("repo"),
    );
    const id = repo?.files.get(url.searchParams.get("path"));
    return id ? send(200, objects.get(id).toString()) : missing();
  }
  if (route("/test/repo", "PUT")) {
    createRepo(body.login, body.repo, body.description);
    return send(200, {});
  }
  // copying: how many milliseconds the template's files arrive after the new
  // repo does, or "refused". unlisted: true hides the repos from the list until
  // one of their names is asked for.
  if (route("/test/account", "PUT")) {
    Object.assign(account(body.login), body.set);
    return send(200, {});
  }
  if (route("/test/ready")) return send(200, {});

  // The resources library
  if (url.pathname.startsWith("/codeload/")) {
    if (request.headers["if-none-match"] === '"one"') return send(304, "");
    return send(200, ARCHIVE, {
      "content-type": "application/gzip",
      etag: '"one"',
    });
  }
  if (url.pathname.startsWith("/raw/"))
    return send(200, "# Method\n\nOne folder, one job.\n");

  // Sign-in pages
  if (route("/login/oauth/authorize")) {
    if (!visitor) {
      return send(302, "", {
        location: `${url.searchParams.get("redirect_uri")}?error=access_denied&state=${url.searchParams.get("state")}`,
      });
    }
    const code = randomUUID();
    codes.set(code, visitor);
    return send(302, "", {
      location: `${url.searchParams.get("redirect_uri")}?code=${code}&state=${url.searchParams.get("state")}`,
    });
  }
  if (route("/login/oauth/access_token", "POST")) {
    const code = new URLSearchParams(raw).get("code");
    const login = codes.get(code);
    codes.delete(code);
    if (!login) return send(200, { error: "bad_verification_code" });
    const access = `user-${randomUUID()}`;
    tokens.set(access, login);
    return send(200, {
      access_token: access,
      refresh_token: `refresh-${access}`,
      expires_in: 28800,
    });
  }
  if (route("/apps/[^/]+/installations/new")) {
    const it = account(visitor);
    it.installed = true;
    return send(302, "", {
      location: `http://localhost:3000/api/auth/github/installed?installation_id=${it.id}&setup_action=install`,
    });
  }

  if (!url.pathname.startsWith("/api/")) return missing();
  // Like the real one: no User-Agent, no answer.
  if (!request.headers["user-agent"])
    return send(403, { message: "User-Agent missing" });

  // As a user
  const user = tokens.get(token);
  if (route("/api/user")) {
    return user
      ? send(200, { login: user, name: "Test Teacher", avatar_url: PIXEL })
      : missing();
  }
  if (route("/api/user/installations")) {
    const it = account(user);
    return send(200, {
      installations: it.installed
        ? [{ id: it.id, account: { login: user } }]
        : [],
    });
  }
  if (route("/api/user/repos", "POST")) {
    if (account(user).repos.has(body.name))
      return send(422, { message: "name exists" });
    createRepo(user, body.name, body.description);
    return send(201, { name: body.name, owner: { login: user } });
  }

  // As the app
  if ((match = route("/api/app/installations/(\\d+)/access_tokens", "POST"))) {
    const login = [...accounts].find(
      ([, it]) => it.id === Number(match[1]),
    )?.[0];
    // A signed app token has three parts.
    if (!login || token.split(".").length !== 3) return missing();
    const access = `installation-${randomUUID()}`;
    installationTokens.set(access, login);
    return send(201, {
      token: access,
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      permissions: {},
    });
  }

  // As an installation
  const owner = installationTokens.get(token);
  if (!owner) return send(401, { message: "Bad credentials" });
  if (route("/api/installation/repositories")) {
    const { repos, unlisted } = account(owner);
    const repositories = (unlisted ? [] : [...repos.values()]).map((repo) => ({
      name: repo.name,
      description: repo.description,
      owner: { login: owner },
    }));
    return send(200, { total_count: repositories.length, repositories });
  }
  if (route("/api/repos/united-test/template/generate", "POST")) {
    const it = account(owner);
    if (body.owner !== owner || it.copying === "refused") return missing();
    if (it.repos.has(body.name)) {
      it.unlisted = false;
      return send(422, { message: "name exists" });
    }
    const repo = createRepo(owner, body.name, body.description);
    if (it.copying) {
      const files = repo.files;
      commit(repo, new Map());
      repo.copying = true;
      setTimeout(() => {
        commit(repo, files);
        repo.copying = false;
      }, it.copying);
    }
    return send(201, { name: body.name, owner: { login: owner } });
  }
  match = /^\/api\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(
    decodeURIComponent(url.pathname),
  );
  const repo =
    match && match[1] === owner
      ? account(owner).repos.get(match[2])
      : undefined;
  if (!repo) return missing();
  const base = `/api/repos/${owner}/${repo.name}`;
  if (repo.copying && request.method !== "GET")
    return send(500, { message: "written to while the template was copied" });

  if (route(base)) {
    return send(200, {
      name: repo.name,
      owner: { login: owner },
      default_branch: "main",
    });
  }
  if (route(`${base}/git/trees/[^/]+`)) {
    if (!repo.files.size)
      return send(409, { message: "Git Repository is empty." });
    return send(200, {
      sha: repo.head,
      tree: [...repo.files].map(([path, id]) => ({
        path,
        sha: id,
        type: "blob",
      })),
    });
  }
  if (route(`${base}/git/ref/heads/main`)) {
    return send(200, { ref: "refs/heads/main", object: { sha: repo.head } });
  }
  if ((match = route(`${base}/git/commits/(\\w+)`))) {
    return send(200, { sha: match[1], tree: { sha: match[1] } });
  }
  if (route(`${base}/git/blobs`, "POST")) {
    return send(201, { sha: blob(Buffer.from(body.content, "utf8")) });
  }
  if ((match = route(`${base}/git/blobs/(\\w+)`))) {
    return send(200, {
      sha: match[1],
      encoding: "base64",
      content: objects.get(match[1]).toString("base64"),
    });
  }
  if (route(`${base}/git/trees`, "POST")) {
    const files = new Map(objects.get(body.base_tree));
    for (const entry of body.tree) files.set(entry.path, entry.sha);
    const id = randomUUID().replaceAll("-", "");
    objects.set(id, files);
    return send(201, { sha: id });
  }
  if (route(`${base}/git/commits`, "POST")) {
    objects.set(`c${body.tree}`, objects.get(body.tree));
    return send(201, { sha: `c${body.tree}` });
  }
  if (route(`${base}/git/refs/heads/main`, "PATCH")) {
    repo.head = body.sha;
    repo.files = objects.get(body.sha);
    return send(200, {});
  }
  if ((match = route(`${base}/contents/(.+)`))) {
    const id = repo.files.get(match[1]);
    if (!id) return missing();
    const bytes = objects.get(id);
    const large = bytes.length > CONTENTS_LIMIT;
    return send(200, {
      type: "file",
      path: match[1],
      sha: id,
      size: bytes.length,
      encoding: large ? "none" : "base64",
      content: large ? "" : bytes.toString("base64"),
    });
  }
  if ((match = route(`${base}/contents/(.+)`, "PUT"))) {
    const id = repo.files.get(match[1]);
    if (id && !body.sha) return send(422, { message: "sha wasn't supplied" });
    if (id !== body.sha) return send(409, { message: "does not match" });
    const next = blob(Buffer.from(body.content, "base64"));
    commit(repo, new Map(repo.files).set(match[1], next));
    return send(id ? 200 : 201, { content: { sha: next } });
  }
  return missing();
}

createServer((request, response) => {
  handle(request, response).catch((error) => {
    console.error(request.method, request.url, error);
    response.writeHead(500).end();
  });
}).listen(PORT, () => console.log(`fake GitHub on ${SELF}`));
