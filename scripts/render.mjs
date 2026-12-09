// Draws assets/profile-night.svg and assets/profile-day.svg from the files in data/.
// No dependencies and no network access.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const text = (p) => readFileSync(root + p, "utf8");
const json = (p) => JSON.parse(text(p));

const config = json("data/config.json");
const stats = json("data/stats.json");
const themes = json("data/themes.json");

const W = 1200;
const MONO = "'JetBrains Mono', monospace";
const SANS = "'DM Sans', sans-serif";
const DISP = "'Bricolage Grotesque', sans-serif";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Brand kit colours
const PALETTES = {
  night: { bg: "#0B1A1C", panel: "#10282B", fg: "#F3FAF8", mute: "#AFE2DB", line: "#2C5557", accent: "#5FC4B8", second: "#8FD6CC", box: "#5FC4B8", onBox: "#0B1A1C" },
  day: { bg: "#F3FAF8", panel: "#DCEFEB", fg: "#0B1A1C", mute: "#3E6461", line: "#8FC8BF", accent: "#1F5C57", second: "#2A9A8E", box: "#123F42", onBox: "#F3FAF8" },
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v) => {
  if (!Number.isSafeInteger(v) || v < 0) throw new Error("data/ holds a value that is not a positive integer");
  return v.toLocaleString("en-US");
};

const fontFace = (family, file, weight) =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(`${root}assets/fonts/${file}-${weight}.woff2`).toString("base64")}) format('woff2')}`;

const FONTS = [
  fontFace("JetBrains Mono", "jetbrains-mono", 400),
  fontFace("JetBrains Mono", "jetbrains-mono", 700),
  fontFace("DM Sans", "dm-sans", 400),
  fontFace("DM Sans", "dm-sans", 500),
  fontFace("DM Sans", "dm-sans", 700),
  fontFace("Bricolage Grotesque", "bricolage-grotesque", 800),
].join("\n");

// Every element is complete without animation: keyframes only describe where it comes from.
const MOTION = `
.in{animation:in .7s cubic-bezier(.2,.8,.2,1) both}
.fade{animation:fade .6s ease-out both}
.grow{transform-box:fill-box;transform-origin:left;animation:grow 1.1s cubic-bezier(.2,.8,.2,1) both}
.pop{transform-box:fill-box;transform-origin:center;animation:pop .9s cubic-bezier(.3,1.4,.5,1) both}
.cover{transform-box:fill-box;transform-origin:right;transform:scaleX(0);animation:cover 1.6s steps(17,end) .5s both}
.caret{animation:caret 1.6s steps(17,end) .5s both}
.blink{animation:blink 1.1s steps(1,end) infinite}
.sweep{opacity:0;transform-origin:386px 700px;animation:sweep 24s steps(12,end) 4s infinite}
@keyframes in{from{opacity:0;transform:translateY(16px)}}
@keyframes fade{from{opacity:0}}
@keyframes grow{from{transform:scaleX(0)}}
@keyframes pop{from{opacity:0;transform:scale(.6)}}
@keyframes cover{from{transform:scaleX(1)}}
@keyframes caret{from{transform:translateX(-714px)}}
@keyframes blink{50%{opacity:0}}
@keyframes sweep{from{opacity:1;transform:rotate(0deg)}to{opacity:1;transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

function t(x, y, str, { size = 20, fill, font = SANS, weight = 400, anchor = "start", spacing = 0 } = {}) {
  return `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" letter-spacing="${spacing}">${esc(str)}</text>`;
}
const anim = (cls, delay, inner) => `<g class="${cls}" style="animation-delay:${delay.toFixed(2)}s">${inner}</g>`;

const CX = 386;
const CY = 700;
function point(r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(CX + r * Math.cos(a)).toFixed(1)} ${(CY + r * Math.sin(a)).toFixed(1)}`;
}
const sector = (r0, r1, a0, a1) =>
  `M${point(r1, a0)} A${r1} ${r1} 0 0 1 ${point(r1, a1)} L${point(r0, a1)} A${r0} ${r0} 0 0 0 ${point(r0, a0)} Z`;

function wheel(p, month) {
  let out = "";
  for (let i = 0; i < 12; i++) {
    let cells = "";
    for (let j = 0; j < 4; j++) {
      const [bg, fg, accent, keyword, fn] = themes[i][j];
      const r1 = 296 - j * 47;
      const a0 = i * 30 + 0.45;
      const a1 = i * 30 + 29.55;
      cells += `<path d="${sector(r1 - 44, r1, a0, a1)}" fill="${bg}" stroke="${p.line}" stroke-width="1"/>`;
      const s = (i * 7 + j * 5) % 6;
      const k = 192 / (r1 - 22);
      const start = a0 + 2.4;
      const end = a1 - 2.4;
      const dash = (r, from, length, color) => {
        const to = Math.min(from + length, end);
        if (to - from > 1) cells += `<path d="M${point(r, from)} A${r} ${r} 0 0 1 ${point(r, to)}" stroke="${color}" stroke-width="5" stroke-linecap="round" fill="none"/>`;
      };
      dash(r1 - 11, start, (5 + s) * k, keyword);
      dash(r1 - 11, start + (8 + s) * k, (7 + ((s * 2) % 5)) * k, fg);
      dash(r1 - 22, start + 3.5 * k, (8 + ((s * 3) % 7)) * k, fn);
      dash(r1 - 33, start + 3.5 * k, (4 + ((s * 5) % 6)) * k, accent);
      dash(r1 - 33, start + (10.5 + ((s * 5) % 6)) * k, (4 + (s % 4)) * k, fg);
    }
    out += anim("fade", 1.0 + i * 0.11, cells);
    const [x, y] = point(317, i * 30 + 15).split(" ");
    out += t(x, Number(y) + 6, MONTHS[i].slice(0, 3).toUpperCase(), { size: 16, font: MONO, anchor: "middle", fill: i === month ? p.accent : p.mute, weight: i === month ? 700 : 400 });
  }
  // slow hand that walks through the year
  out += `<g class="sweep"><path d="${sector(105, 300, 0, 30)}" fill="none" stroke="${p.fg}" stroke-width="2" stroke-opacity=".7" stroke-linejoin="round"/></g>`;
  // current month
  out += anim("fade", 2.5, `<path d="${sector(105, 302, month * 30, month * 30 + 30)}" fill="none" stroke="${p.accent}" stroke-width="5" stroke-linejoin="round"/>`);
  // 365 Day & Night mark: its twelve segments line up with the twelve months
  const mark = text("assets/brand/365-mark.svg").replace(/^[\s\S]*?<\/title>/, "").replace(/<\/svg>\s*$/, "");
  out += `<g transform="translate(${CX - 100} ${CY - 100}) scale(${200 / 512})">${anim("pop", 2.3, mark)}</g>`;
  return out;
}

// Days and whole years since the start of the career, computed so nothing goes stale.
function experience(today) {
  const exact = config.careerStartDate;
  if (exact && !/^\d{4}-\d{2}-\d{2}$/.test(exact)) throw new Error("careerStartDate in data/config.json must be YYYY-MM-DD");
  const start = exact ?? `${config.careerStartYear}-01-01`;
  const s = new Date(`${start}T00:00:00Z`);
  const d = new Date(`${today}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || s > d) throw new Error("The career start date in data/config.json is not a valid past date");
  const days = Math.floor((d - s) / 86400000);
  const beforeAnniversary = d.getUTCMonth() < s.getUTCMonth() || (d.getUTCMonth() === s.getUTCMonth() && d.getUTCDate() < s.getUTCDate());
  const years = d.getUTCFullYear() - s.getUTCFullYear() - (beforeAnniversary ? 1 : 0);
  if (exact) {
    return { value: n(days), caption: `${years} years · since ${MONTHS[s.getUTCMonth()].slice(0, 3)} ${s.getUTCFullYear()}` };
  }
  return { value: `~${n(Math.round(days / 50) * 50)}`, caption: `${years}+ years · since ${config.careerStartYear}` };
}

function render(mode) {
  const p = PALETTES[mode];
  const today = stats.updatedAt;
  const month = Number(today.slice(5, 7)) - 1;
  const date = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const { repos, contributions: c, npm, audit } = stats;
  const out = [];

  // Header: logo, then the name typed like in a console
  const mark = text("assets/brand/lm-mark.svg").replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replaceAll("{{INK}}", p.fg).replaceAll("{{ACC}}", p.second);
  out.push(`<g transform="translate(540 30) scale(${120 / 512})">${anim("pop", 0.05, mark)}</g>`);
  out.push(t(222, 232, "Mickaël Lherminez", { size: 70, font: MONO, weight: 700, fill: p.fg }));
  out.push(`<rect class="cover" x="220" y="166" width="718" height="90" fill="${p.bg}"/>`);
  out.push(`<g class="caret"><rect class="blink" x="940" y="232" width="38" height="9" rx="2" fill="${p.second}"/></g>`);
  out.push(anim("in", 1.9, t(600, 284, "Senior Frontend Engineer & Tech Lead · Vue.js · React · TypeScript", { size: 24, weight: 500, anchor: "middle", fill: p.accent })));
  out.push(anim("in", 2.1, t(600, 322, "I build interfaces people can read, and the tools that prove it.", { size: 22, anchor: "middle", fill: p.mute })));

  // Year wheel and 365 Day & Night
  out.push(wheel(p, month));
  let side = t(752, 468, "// open source", { size: 17, font: MONO, fill: p.accent });
  side += t(752, 526, "365 Day & Night", { size: 46, font: DISP, weight: 800, fill: p.fg, spacing: -1 });
  side += t(752, 572, `${n(audit.themes)} accessible VS Code themes:`, { size: 22, fill: p.fg });
  side += t(752, 604, "12 months, each in Light, Dark", { size: 22, fill: p.fg });
  side += t(752, 636, "and two High Contrast variants.", { size: 22, fill: p.fg });
  out.push(anim("in", 2.4, side));
  let box = `<rect x="752" y="670" width="392" height="144" rx="18" fill="${p.box}"/>`;
  box += t(776, 718, "Recommended in the", { size: 31, font: DISP, weight: 800, fill: p.onBox });
  box += t(776, 754, "official VS Code docs", { size: 31, font: DISP, weight: 800, fill: p.onBox });
  box += t(776, 790, "for color vision accessibility", { size: 15, font: MONO, fill: p.onBox });
  out.push(anim("in", 2.7, box));
  let today4 = t(752, 862, `this month · ${MONTHS[month]}`, { size: 15, font: MONO, fill: p.mute });
  ["Light", "HC Light", "Dark", "HC Dark"].forEach((label, j) => {
    const x = 752 + j * 101;
    const [bg, fg, accent, keyword, fn] = themes[month][j];
    today4 += `<rect x="${x}" y="878" width="89" height="86" rx="12" fill="${bg}" stroke="${p.line}"/>`;
    [[keyword, 14, 28, 896], [fg, 48, 26, 896], [fn, 24, 46, 912], [accent, 24, 30, 928], [fg, 14, 40, 944]].forEach(([color, dx, w, y]) => {
      today4 += `<rect x="${x + dx}" y="${y}" width="${w}" height="6" rx="3" fill="${color}"/>`;
    });
    today4 += t(x + 44.5, 988, label, { size: 14, font: MONO, anchor: "middle", fill: p.mute });
  });
  out.push(anim("in", 3.0, today4));

  // Four headline numbers
  out.push(`<line x1="56" y1="1056" x2="1144" y2="1056" stroke="${p.line}"/>`);
  const exp = experience(today);
  const npmTotal = Object.values(npm).reduce((a, b) => a + b, 0);
  const packages = Object.keys(npm);
  const bar = (x, share, color) =>
    `<rect x="${x}" y="1222" width="224" height="12" rx="4" fill="${p.line}" fill-opacity=".6"/><rect class="grow" style="animation-delay:1.4s" x="${x}" y="1222" width="${Math.max(6, Math.round(224 * share))}" height="12" rx="4" fill="${color}"/>`;
  const headline = [
    { value: exp.value, label: ["days of building", config.careerStartDate ? "and counting" : "so far"], share: 1, color: p.second, caption: [exp.caption] },
    { value: n(repos.updated12m), label: ["repositories updated", "in the last 12 months"], share: repos.updated12m ? repos.updated12mPublic / repos.updated12m : 0, color: p.second, caption: [`${n(repos.updated12mPublic)} public · ${n(repos.updated12mPrivate)} private`] },
    packages.length === 1
      ? { value: n(npmTotal), label: ["npm downloads of", packages[0]], share: 1, color: p.second, caption: ["all-time total"] }
      : { value: n(npmTotal), label: ["npm downloads", `across ${packages.length} packages`], share: npmTotal ? Math.max(...Object.values(npm)) / npmTotal : 0, color: p.second, caption: Object.entries(npm).map(([name, v]) => `${name} ${n(v)}`) },
    { value: n(audit.passed), label: ["automated theme", "checks passed"], share: audit.total ? audit.passed / audit.total : 0, color: p.second, caption: [`${n(audit.passed)} of ${n(audit.total)}`] },
  ];
  headline.forEach((h, i) => {
    const x = 56 + i * 272 + (i ? 24 : 0);
    if (i) out.push(`<line x1="${56 + i * 272}" y1="1080" x2="${56 + i * 272}" y2="1296" stroke="${p.line}"/>`);
    let g = t(x, 1136, h.value, { size: 60, font: DISP, weight: 800, fill: p.fg, spacing: -1 });
    g += t(x, 1174, h.label[0], { size: 20, fill: p.fg }) + t(x, 1200, h.label[1], { size: 20, fill: p.fg });
    g += bar(x, h.share, h.color);
    h.caption.forEach((line, k) => (g += t(x, 1264 + k * 22, line, { size: 14, font: MONO, fill: p.mute })));
    out.push(anim("in", 0.8 + i * 0.15, g));
  });

  // Code size from GitHub's language statistics, shown as an estimated line count (see docs/profile-card.md)
  const { code } = stats;
  const bytesPerLine = config.bytesPerLine;
  if (!Number.isSafeInteger(bytesPerLine) || bytesPerLine < 1) throw new Error("bytesPerLine in data/config.json must be a positive integer");
  const categories = code.languages.filter((s) => /^[A-Za-z0-9#+.\/ _-]{1,40}$/.test(s));
  const cw = 10.2;
  let tx = 56;
  let line = 0;
  const tags = categories.map((name, i) => {
    const w = name.length * cw;
    if (tx + w > 1144) {
      tx = 56;
      line++;
    }
    const color = [p.accent, p.fg, p.mute][i % 3];
    const el = anim("fade", 1.2 + i * 0.04, t(tx, 1512 + line * 30, name, { size: 17, font: MONO, fill: color }));
    tx += w + 22;
    return el;
  });
  const panelBottom = 1512 + line * 30 + 30;
  out.push(`<rect x="32" y="1320" width="1136" height="${panelBottom - 1320}" rx="20" fill="${p.panel}"/>`);
  const big = `≈${n(Math.round(code.bytes / bytesPerLine / 1000) * 1000)}`;
  const labelX = 56 + Math.round(big.replace(/,/g, "").length * 66 + (big.split(",").length - 1) * 30) + 28;
  out.push(t(56, 1448, big, { size: 108, font: DISP, weight: 800, fill: p.fg, spacing: -3 }));
  out.push(t(labelX, 1414, `lines of code (estimated), ${n(code.repos)} non-fork repos`, { size: 21, fill: p.fg }));
  out.push(t(labelX, 1444, `${(code.bytes / 1e6).toFixed(1)} MB in ${categories.length} languages · GitHub Linguist`, { size: 19, fill: p.mute }));
  out.push(...tags);

  // Contributions
  let y = panelBottom + 76;
  [
    [`${n(c.prsOpened)}+`, "pull requests opened"],
    [`${n(c.prsMerged12m)}+`, "merged in 12 months"],
    [`${n(c.issuesOpened)}+`, "issues opened"],
    [n(repos.total), `repos · ${n(repos.public)} public, ${n(repos.private)} private`],
  ].forEach(([value, label], i) => {
    const x = 56 + i * 272 + (i ? 24 : 0);
    out.push(anim("in", 1.0 + i * 0.12, t(x, y, value, { size: 48, font: DISP, weight: 800, fill: i === 3 ? p.fg : p.accent }) + t(x, y + 30, label, { size: i === 3 ? 16 : 18, fill: p.mute })));
  });

  y += 66;
  out.push(`<line x1="56" y1="${y}" x2="1144" y2="${y}" stroke="${p.line}"/>`);
  out.push(t(56, y + 38, `Checked daily · last change ${date}`, { size: 15, font: MONO, fill: p.mute }));
  out.push(t(1144, y + 38, "private repos are counted, never named", { size: 15, font: MONO, fill: p.mute, anchor: "end" }));
  const H = y + 66;

  const label = `Mickaël Lherminez, Senior Frontend Engineer and Tech Lead. 365 Day & Night, ${audit.themes} themes, recommended in the VS Code docs. ${n(npmTotal)} npm downloads, ${n(repos.updated12m)} repositories updated in 12 months, ${n(audit.passed)} automated checks passed.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>
<style>${FONTS}${MOTION}</style>
<rect width="${W}" height="${H}" rx="24" fill="${p.bg}"/>
${out.join("\n")}
</svg>
`;
}

for (const mode of ["night", "day"]) writeFileSync(`${root}assets/profile-${mode}.svg`, render(mode));
console.log("Card rendered.");
