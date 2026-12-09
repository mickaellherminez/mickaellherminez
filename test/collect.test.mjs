// node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { collect, installationToken, revokeToken, READ_ONLY } from "../scripts/collect.mjs";

const config = { login: "someone", npmPackages: ["pkg"] };
const previous = {
  repos: { total: 2, private: 1 },
  contributions: { prsOpened: 5, issuesOpened: 3 },
  npm: { pkg: 1 },
  code: { bytes: 100 },
};
const now = Date.parse("2026-12-08T00:00:00Z");

function fakeFetch({ repos, seen = [] }) {
  return async (url, options) => {
    seen.push({ url, method: options.method, auth: options.headers.Authorization, redirect: options.redirect, body: options.body });
    const body = url.includes("/installation/repositories") ? { total_count: repos.length, repositories: repos }
      : url.endsWith("/installation") ? { id: 42 }
      : url.includes("/access_tokens") ? { token: "ghs_minted", expires_at: "2026-12-08T01:00:00Z" }
      : url.endsWith("/languages") ? { JavaScript: 100, "SECRET<script>": 7 }
      : url.includes("/search/issues") ? { total_count: 7, incomplete_results: false, items: [{ title: "SECRET-title" }] }
      : url.startsWith("https://registry.npmjs.org") ? { time: { created: "2026-10-01T00:00:00Z" } }
      : url.startsWith("https://api.npmjs.org") ? { downloads: [{ downloads: 4 }, { downloads: 6 }] }
      : { themeCount: 48, checks: { passed: 10, total: 10 } };
    const status = options.method === "DELETE" ? 204 : 200;
    return { ok: true, status, json: async () => body };
  };
}

const owner = { login: "someone" };
const repos = [
  { name: "SECRET-client", full_name: "someone/SECRET-client", owner, private: true, fork: false, archived: false, pushed_at: "2026-11-01T00:00:00Z" },
  { name: "open", full_name: "someone/open", owner, private: false, fork: false, archived: false, pushed_at: "2020-01-01T00:00:00Z" },
];

test("only totals come out: no private name or title", async () => {
  const stats = await collect({ token: "t0ken", config, previous, now, fetchImpl: fakeFetch({ repos }) });
  assert.doesNotMatch(JSON.stringify(stats), /SECRET|t0ken/);
  assert.equal(stats.repos.private, 1);
  assert.equal(stats.repos.updated12m, 1);
  assert.equal(stats.npm.pkg, 10);
});

test("code size comes from GitHub's language statistics, odd names dropped", async () => {
  const stats = await collect({ token: "t", config, previous, now, fetchImpl: fakeFetch({ repos }) });
  assert.deepEqual(stats.code, { bytes: 214, repos: 2, languages: ["JavaScript"] });
});

test("repositories of another owner are not counted", async () => {
  const other = { ...repos[1], full_name: "other/x", owner: { login: "other" } };
  const stats = await collect({ token: "t", config, previous, now, fetchImpl: fakeFetch({ repos: [...repos, other] }) });
  assert.equal(stats.repos.total, 2);
});

test("the token only goes to api.github.com, without redirects", async () => {
  const seen = [];
  await collect({ token: "t0ken", config, previous, now, fetchImpl: fakeFetch({ repos, seen }) });
  for (const call of seen) {
    assert.equal(call.redirect, "error");
    assert.equal(Boolean(call.auth), call.url.startsWith("https://api.github.com/"));
  }
});

test("a token that cannot see private repositories publishes nothing", async () => {
  const onlyPublic = [repos[1], { ...repos[1], name: "open-2" }];
  await assert.rejects(collect({ token: "t", config, previous, now, fetchImpl: fakeFetch({ repos: onlyPublic }) }), /dropped/);
});

test("a scoped npm package is asked for with an encoded name", async () => {
  const seen = [];
  const scoped = { ...config, npmPackages: ["@scope/pkg"] };
  const stats = await collect({ token: "t", config: scoped, previous, now, fetchImpl: fakeFetch({ repos, seen }) });
  assert.ok(seen.some((call) => call.url === "https://registry.npmjs.org/@scope%2fpkg"));
  assert.equal(stats.npm["@scope/pkg"], 10);
});

test("an invalid npm package name is refused before any npm request", async () => {
  const seen = [];
  const bad = { ...config, npmPackages: ["../../user/repos"] };
  await assert.rejects(collect({ token: "t", config: bad, previous, now, fetchImpl: fakeFetch({ repos, seen }) }), /invalid npm package name/);
  assert.ok(!seen.some((call) => call.url.includes("npmjs")));
});

test("the App signs in with a valid JWT and asks for a read-only token, without sending its key", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  const seen = [];
  const token = await installationToken({ appId: "123", privateKey: pem, login: "someone", now, fetchImpl: fakeFetch({ repos, seen }) });
  assert.equal(token, "ghs_minted");

  const jwt = seen[0].auth.replace("Bearer ", "");
  const [header, payload, signature] = jwt.split(".");
  assert.ok(createVerify("RSA-SHA256").update(`${header}.${payload}`).verify(publicKey, signature, "base64url"));
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  assert.equal(claims.iss, "123");
  assert.ok(claims.exp - claims.iat <= 600);

  const mint = seen.find((call) => call.url.endsWith("/app/installations/42/access_tokens"));
  assert.equal(mint.method, "POST");
  assert.deepEqual(JSON.parse(mint.body).permissions, READ_ONLY);
  for (const call of seen) {
    assert.ok(call.url.startsWith("https://api.github.com/"));
    assert.doesNotMatch(`${call.url} ${call.auth} ${call.body ?? ""}`, /PRIVATE KEY/);
  }
});

test("missing or broken App credentials stop everything with a clear message", async () => {
  await assert.rejects(installationToken({ appId: "", privateKey: "", login: "someone", fetchImpl: fakeFetch({ repos }) }), /missing/);
  await assert.rejects(installationToken({ appId: "1", privateKey: "not a key", login: "someone", fetchImpl: fakeFetch({ repos }) }), /not a valid private key/);
});

test("the token is revoked with a DELETE to api.github.com", async () => {
  const seen = [];
  await revokeToken("ghs_minted", fakeFetch({ repos, seen }));
  assert.deepEqual([seen[0].method, seen[0].url, seen[0].auth], ["DELETE", "https://api.github.com/installation/token", "Bearer ghs_minted"]);
});
