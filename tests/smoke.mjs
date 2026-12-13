// Smoke test: opens every view on a phone and a desktop, for a new reader and one with ~100 rated books.
// Fails on JavaScript errors, pages wider than the screen, and serious accessibility problems (axe-core, WCAG 2 A/AA).
// Run: python3 -m http.server 8765 & node tests/smoke.mjs   (needs: npm i playwright axe-core; npx playwright install chromium)
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { seedShelf } from "./seed.mjs";
const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE || "http://localhost:8765/index.html";
const VIEWS = ["home", "discover", "mybooks", "browse", "taste", "profile", "year", "rate", "series", "cleanup", "scores"];
const SIZES = [{ name: "phone", width: 390, height: 844, isMobile: true, hasTouch: true }, { name: "desktop", width: 1366, height: 900 }];
const fails = [];
const fail = (where, msg) => { fails.push(`${where}: ${msg}`); console.log(`  FAIL ${where}: ${msg}`); };
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : {});

async function page(size, scheme) {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, isMobile: !!size.isMobile, hasTouch: !!size.hasTouch, colorScheme: scheme });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  p.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.route(/openlibrary\.org/, r => r.abort());   // covers and lookups: not needed, keep the test offline
  return { ctx, p, errs };
}
async function check(p, errs, where, width) {
  if (errs.length) fail(where, "JS error: " + errs.splice(0).join(" | "));
  const sw = await p.evaluate(() => document.documentElement.scrollWidth);
  if (sw > width + 1) fail(where, `page is ${sw}px wide on a ${width}px screen`);
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa"] })).violations
    .filter(x => x.impact === "serious" || x.impact === "critical").map(x => `${x.id} (${x.nodes.length}): ${x.nodes[0].target.join(" ")}`));
  v.forEach(x => fail(where, "a11y " + x));
}

for (const size of SIZES) for (const scheme of ["light", "dark"]) {
  console.log(`${size.name} ${scheme}`);
  // New reader: setup, then Quick-rate
  { const { ctx, p, errs } = await page(size, scheme);
    await p.goto(BASE); await p.waitForSelector("[data-ob=next]");
    await check(p, errs, `${size.name}/${scheme}/welcome`, size.width);
    await p.click("[data-ob=next]"); await p.click('[data-oblane="Thriller"]');
    await p.click("[data-ob=next]"); await p.fill("#ob-q", "hail mary"); await p.waitForTimeout(300);
    await p.click("#ob-results button"); await p.click("[data-ob=done]"); await p.waitForTimeout(800);
    if (!(await p.evaluate(() => location.hash)).includes("rate")) fail(`${size.name}/${scheme}/setup`, "didn't land on Quick-rate");
    await check(p, errs, `${size.name}/${scheme}/quick-rate`, size.width);
    // the rating buttons must not cover the title
    const overlap = await p.evaluate(() => { const li = document.querySelector(".qrlist li"); if (!li) return false; const t = li.querySelector("b").getBoundingClientRect(), a = li.querySelector(".acts").getBoundingClientRect(); return !(t.right <= a.left || a.bottom <= t.top || t.bottom <= a.top); });
    if (overlap) fail(`${size.name}/${scheme}/quick-rate`, "rating buttons overlap the title");
    await ctx.close(); }
  // Seasoned reader: every view
  { const { ctx, p, errs } = await page(size, scheme);
    await p.goto(BASE); await p.evaluate(seedShelf); await p.reload(); await p.waitForTimeout(1500);
    for (const v of VIEWS) { await p.goto(BASE + "#" + v); await p.waitForTimeout(700); await check(p, errs, `${size.name}/${scheme}/${v}`, size.width); }
    const id = await p.evaluate(() => CAT.find(b => b.t === "I Am Pilgrim").id);
    await p.goto(BASE + "#book=" + id); await p.waitForTimeout(700); await check(p, errs, `${size.name}/${scheme}/book`, size.width);
    // Undo after removing a book from the shelf
    if (size.name === "desktop" && scheme === "light") {
      const rid = await p.evaluate(() => Object.keys(S.shelf).find(k => S.shelf[k].st === "read" && S.shelf[k].r));
      await p.goto(BASE + "#book=" + rid); await p.waitForTimeout(500);
      const before = await p.evaluate(rid => JSON.stringify([S.shelf[rid].st, S.shelf[rid].r, S.shelf[rid].fin]), rid);
      await p.evaluate(rid => { const b = document.querySelector(`[data-st=""][data-id="${rid}"]`); if (b) b.click(); else { setEntry(rid, { st: null }); } }, rid);
      const btn = await p.$("#toast [data-act=toastact]");
      if (btn) { await btn.click(); await p.waitForTimeout(300); const after = await p.evaluate(rid => S.shelf[rid] ? JSON.stringify([S.shelf[rid].st, S.shelf[rid].r, S.shelf[rid].fin]) : "gone", rid); if (after !== before) fail("undo", "removing then Undo didn't bring the book back"); }
      else fail("undo", "no Undo button after removing a book");
    }
    await ctx.close(); }
}
await browser.close();
console.log(fails.length ? `\n${fails.length} problem(s)` : "\nAll clear");
process.exit(fails.length ? 1 : 0);
