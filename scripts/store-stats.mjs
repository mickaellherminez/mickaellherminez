// Runs in the publish job, which can push the output branch but never sees any credential.
// Receives the figures from the collect job (STATS), refuses anything that is not
// exactly the expected totals, and writes card/data/stats.json only when a figure changed
// (or the month did, since the card shows it): no commit just for a new date.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LANGUAGE } from "./collect.mjs";

const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const sameKeys = (obj, keys) => isObject(obj) && [...Object.keys(obj)].sort().join("\n") === [...keys].sort().join("\n");

export function validateStats(stats, npmPackages) {
  const groups = {
    repos: ["total", "public", "private", "forks", "archived", "updated12m", "updated12mPublic", "updated12mPrivate"],
    contributions: ["prsOpened", "prsMerged12m", "issuesOpened"],
    npm: npmPackages,
    audit: ["themes", "passed", "total"],
  };
  const code = stats?.code;
  const ok =
    sameKeys(stats, ["updatedAt", ...Object.keys(groups), "code"]) &&
    /^\d{4}-\d{2}-\d{2}$/.test(stats.updatedAt) &&
    !Number.isNaN(Date.parse(stats.updatedAt)) &&
    Object.entries(groups).every(([group, keys]) => sameKeys(stats[group], keys) && keys.every((key) => isCount(stats[group][key]))) &&
    sameKeys(code, ["bytes", "repos", "languages"]) &&
    isCount(code.bytes) &&
    isCount(code.repos) &&
    Array.isArray(code.languages) &&
    code.languages.length <= 200 &&
    code.languages.every((name) => typeof name === "string" && LANGUAGE.test(name)) &&
    new Set(code.languages).size === code.languages.length;
  if (!ok) throw new Error("The collected figures do not have the expected shape.");
  return stats;
}

// Key order must not matter when comparing.
const canonical = (v) => (isObject(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v));

export function hasNews(next, previous) {
  const { updatedAt: nextDate, ...figures } = next;
  const { updatedAt: previousDate, ...before } = previous;
  return nextDate.slice(0, 7) !== String(previousDate).slice(0, 7) || canonical(figures) !== canonical(before);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const card = `${root}card/`;
  const read = (p) => JSON.parse(readFileSync(p, "utf8"));
  try {
    const next = validateStats(JSON.parse(process.env.STATS ?? ""), read(`${root}data/config.json`).npmPackages);
    if (hasNews(next, read(`${card}data/stats.json`))) {
      writeFileSync(`${card}data/stats.json`, `${JSON.stringify(next, null, 2)}\n`);
      console.log("Figures stored.");
    } else {
      console.log("Only the date changed: nothing to publish.");
    }
  } catch {
    console.error("The collected figures were refused.");
    process.exitCode = 1;
  }
}
