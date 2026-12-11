// Refreshes card/data/stats.json (the output branch, checked out in card/).
// This repository and its Actions logs are PUBLIC, so:
//  - only integers, language names and today's date are ever written;
//  - nothing returned by the GitHub API is ever printed, not even in errors;
//  - credentials are sent to api.github.com only, and redirects are refused.
// Access comes from a GitHub App, so there is no token to renew: each run signs in with the
// App's private key, gets an installation token that lasts one hour and can only read
// Metadata, Issues and Pull requests, and revokes it at the end.
// No code access is ever needed: the size of the code comes from GitHub's own language
// statistics (Linguist), which only need Metadata.
import { createSign } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const API = "https://api.github.com";
const AUDIT_URL = "https://raw.githubusercontent.com/mickaellherminez/365-daynight-vscode-theme-ext/main/docs/audit-report.json";
const NPM_NAME = /^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;
const LOGIN = /^[A-Za-z0-9-]{1,39}$/;
export const LANGUAGE = /^[A-Za-z0-9#+.\/ _-]{1,40}$/;
export const READ_ONLY = { metadata: "read", issues: "read", pull_requests: "read" };
const GITHUB_HEADERS = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

class SafeError extends Error {}

function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new SafeError("A source returned an unexpected value.");
  return value;
}

async function request(fetchImpl, url, label, { headers = {}, method = "GET", body } = {}) {
  for (let attempt = 1; ; attempt++) {
    let response;
    try {
      response = await fetchImpl(url, {
        method,
        headers: { "User-Agent": "profile-card", ...headers, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
      });
      if (response.ok) return response.status === 204 ? null : await response.json();
    } catch {
      response = undefined;
    }
    if (attempt === 3) throw new SafeError(`${label} failed (HTTP ${Number(response?.status) || "no response"}).`);
    await new Promise((resolve) => setTimeout(resolve, attempt * (fetchImpl === fetch ? 5000 : 1)));
  }
}

// The App proves who it is with a JWT signed by its private key, valid for 10 minutes at most.
export function appJwt(appId, privateKey, now = Date.now()) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const iat = Math.floor(now / 1000) - 60; // allow for clock drift
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iat, exp: iat + 540, iss: String(appId) })}`;
  try {
    return `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(privateKey.replace(/\\n/g, "\n"), "base64url")}`;
  } catch {
    throw new SafeError("APP_PRIVATE_KEY is not a valid private key.");
  }
}

export async function installationToken({ appId, privateKey, login, now = Date.now(), fetchImpl = fetch }) {
  if (!appId || !privateKey) throw new SafeError("APP_ID or APP_PRIVATE_KEY is missing.");
  if (!LOGIN.test(login)) throw new SafeError("data/config.json holds an invalid login.");
  const headers = { Authorization: `Bearer ${appJwt(appId, privateKey, now)}`, ...GITHUB_HEADERS };
  const installation = await request(fetchImpl, `${API}/users/${login}/installation`, "App installation lookup", { headers });
  const id = count(installation?.id);
  // Ask for less than the App may have: read-only, and never code.
  const result = await request(fetchImpl, `${API}/app/installations/${id}/access_tokens`, "Installation token", {
    method: "POST",
    headers,
    body: { permissions: READ_ONLY },
  });
  if (typeof result?.token !== "string" || !result.token) throw new SafeError("Installation token: unexpected answer.");
  return result.token;
}

export async function revokeToken(token, fetchImpl = fetch) {
  await request(fetchImpl, `${API}/installation/token`, "Token revocation", {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}`, ...GITHUB_HEADERS },
  });
}

export async function collect({ token, config, previous, now = Date.now(), fetchImpl = fetch, rebaseline = false }) {
  if (!token) throw new SafeError("No installation token.");
  const login = config.login;
  const yearAgo = now - 365 * DAY;
  const github = (path, label) => request(fetchImpl, `${API}${path}`, label, { headers: { Authorization: `Bearer ${token}`, ...GITHUB_HEADERS } });

  const list = [];
  for (let page = 1; page <= 50; page++) {
    const batch = (await github(`/installation/repositories?per_page=100&page=${page}`, "Repository list")).repositories;
    list.push(...batch.filter((r) => r.owner?.login?.toLowerCase() === login.toLowerCase()));
    if (batch.length < 100) break;
  }
  const recent = list.filter((r) => Date.parse(r.pushed_at) >= yearAgo);
  const repos = {
    total: list.length,
    public: list.filter((r) => !r.private).length,
    private: list.filter((r) => r.private).length,
    forks: list.filter((r) => r.fork).length,
    archived: list.filter((r) => r.archived).length,
    updated12m: recent.length,
    updated12mPublic: recent.filter((r) => !r.private).length,
    updated12mPrivate: recent.filter((r) => r.private).length,
  };

  const search = async (query, label) => {
    const result = await github(`/search/issues?per_page=1&q=${encodeURIComponent(`author:${login} ${query}`)}`, label);
    if (result.incomplete_results) throw new SafeError(`${label} returned incomplete results.`);
    return count(result.total_count);
  };
  const contributions = {
    prsOpened: await search("is:pr", "Pull request count"),
    prsMerged12m: await search(`is:pr is:merged merged:>=${iso(yearAgo)}`, "Merged pull request count"),
    issuesOpened: await search("is:issue", "Issue count"),
  };

  // Size of the code, per language, as GitHub measures it (vendored and generated files excluded).
  const sources = list.filter((r) => !r.fork);
  const byLanguage = new Map();
  let bytes = 0;
  for (let i = 0; i < sources.length; i += 10) {
    const results = await Promise.all(
      sources.slice(i, i + 10).map((r) => github(`/repos/${r.full_name.split("/").map(encodeURIComponent).join("/")}/languages`, "Language statistics")),
    );
    for (const languages of results) {
      for (const [name, size] of Object.entries(languages)) {
        bytes += count(size);
        if (LANGUAGE.test(name)) byLanguage.set(name, (byLanguage.get(name) ?? 0) + size);
      }
    }
  }
  const code = { bytes, repos: sources.length, languages: [...byLanguage].sort((a, b) => b[1] - a[1]).map(([name]) => name) };

  // npm is public: no token is sent. The API serves at most 18 months per request.
  const npm = {};
  for (const name of config.npmPackages) {
    if (!NPM_NAME.test(name)) throw new SafeError("data/config.json lists an invalid npm package name.");
    // The registry wants the slash of a scoped name (@scope/name) encoded; the downloads API does not.
    const meta = await request(fetchImpl, `https://registry.npmjs.org/${name.replace("/", "%2f")}`, "npm registry");
    let total = 0;
    for (let start = Date.parse(meta.time.created.slice(0, 10)); start <= now; start += 365 * DAY) {
      const end = Math.min(start + 364 * DAY, now);
      const range = await request(fetchImpl, `https://api.npmjs.org/downloads/range/${iso(start)}:${iso(end)}/${name}`, "npm downloads");
      total += range.downloads.reduce((sum, d) => sum + count(d.downloads), 0);
    }
    // A cumulative figure cannot go down: keep the previous one if npm lags.
    npm[name] = Math.max(total, previous.npm?.[name] ?? 0);
  }

  const report = await request(fetchImpl, AUDIT_URL, "Theme audit report");
  const audit = { themes: count(report.themeCount), passed: count(report.checks.passed), total: count(report.checks.total) };

  // Refuse to publish figures that look like a badly installed App or a half-working token.
  if (!rebaseline) {
    const suspicious =
      (repos.private === 0 && previous.repos.private > 0) ||
      repos.total < previous.repos.total * 0.8 ||
      contributions.prsOpened < previous.contributions.prsOpened * 0.8 ||
      contributions.issuesOpened < previous.contributions.issuesOpened * 0.8 ||
      code.bytes < (previous.code?.bytes ?? 0) * 0.8;
    if (suspicious) {
      throw new SafeError("Figures dropped by more than 20%. Check that the App is installed on all repositories, then run the workflow by hand with 'rebaseline' ticked.");
    }
  }

  return { updatedAt: iso(now), repos, contributions, npm, audit, code };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const card = `${root}card/`;
  const read = (p) => JSON.parse(readFileSync(p, "utf8"));
  let token;
  try {
    const config = read(`${root}data/config.json`);
    token = await installationToken({ appId: process.env.APP_ID, privateKey: process.env.APP_PRIVATE_KEY ?? "", login: config.login });
    // Hide the token from the logs, should anything ever print it.
    if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${token}`);
    const stats = await collect({ token, config, previous: read(`${card}data/stats.json`), rebaseline: process.env.REBASELINE === "true" });
    writeFileSync(`${card}data/stats.json`, `${JSON.stringify(stats, null, 2)}\n`);
    // In GitHub Actions, hand the figures to the publish job, which never sees any credential.
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `stats=${JSON.stringify(stats)}\n`);
    console.log("Figures refreshed.");
  } catch (error) {
    // Only our own messages are printed: any other error text could quote private data.
    console.error(error instanceof SafeError ? error.message : "Collection failed.");
    process.exitCode = 1;
  } finally {
    if (token) await revokeToken(token).catch(() => console.error("Token revocation failed: it expires within the hour anyway."));
  }
}
