// node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateStats, hasNews } from "../scripts/store-stats.mjs";

const good = () => ({
  updatedAt: "2026-12-08",
  repos: { total: 3, public: 1, private: 2, forks: 0, archived: 0, updated12m: 2, updated12mPublic: 1, updated12mPrivate: 1 },
  contributions: { prsOpened: 5, prsMerged12m: 2, issuesOpened: 1 },
  npm: { pkg: 10 },
  audit: { themes: 48, passed: 9, total: 9 },
  code: { bytes: 1000, repos: 2, languages: ["TypeScript", "C#"] },
});

test("well-formed figures are accepted", () => {
  assert.deepEqual(validateStats(good(), ["pkg"]), good());
});

test("anything other than the expected totals is refused", () => {
  const cases = [
    (s) => (s.repos.private = "SECRET-client"),
    (s) => (s.repos.names = ["SECRET-client"]),
    (s) => (s.extra = 1),
    (s) => (s.contributions.prsOpened = -1),
    (s) => (s.audit.total = 1.5),
    (s) => (s.updatedAt = "<script>"),
    (s) => (s.npm = { other: 1 }),
    (s) => delete s.audit,
    (s) => (s.code.languages = ["<script>"]),
    (s) => (s.code.languages = ["x".repeat(41)]),
    (s) => (s.code.languages = ["TypeScript", "TypeScript"]),
    (s) => (s.code.repoNames = ["SECRET-client"]),
    (s) => (s.code.bytes = "1000"),
  ];
  for (const change of cases) {
    const stats = good();
    change(stats);
    assert.throws(() => validateStats(stats, ["pkg"]), /expected shape/);
  }
});

test("a new date alone is not news, a new figure or a new month is", () => {
  const before = good();
  assert.equal(hasNews({ ...good(), updatedAt: "2026-12-09" }, before), false);
  assert.equal(hasNews({ ...good(), updatedAt: "2026-12-09", npm: { pkg: 11 } }, before), true);
  assert.equal(hasNews({ ...good(), updatedAt: "2027-01-01" }, before), true);
});
