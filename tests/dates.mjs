// Date test: evenings, time zones and the turn of the year. Run it like smoke.mjs, with the site served on :8765.
import { chromium } from "playwright";
import { seedShelf } from "./seed.mjs";
const BASE = process.env.BASE || "http://localhost:8765/index.html";
let bad = 0;
const is = (what, got, want) => { const ok = want instanceof RegExp ? want.test(got) : got === want; if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `: got ${JSON.stringify(got)}, wanted ${want}`}`); };
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : {});
async function open(timezoneId, when) {
  const ctx = await browser.newContext({ timezoneId, viewport: { width: 390, height: 844 }, isMobile: true, serviceWorkers: "block" });
  const p = await ctx.newPage();
  p.on("pageerror", e => is("no JavaScript errors", e.message, "none"));
  await p.route(/openlibrary\.org/, r => r.abort());
  await p.clock.setFixedTime(new Date(when));
  await p.goto(BASE); await p.evaluate(seedShelf); await p.reload(); await p.waitForSelector("#v-home h1");
  return { ctx, p };
}
const text = async (p, v) => { await p.evaluate(v => show(v), v); return (await p.textContent("#v-" + v)).replace(/\s+/g, " "); };

{ // 9:30 PM on New Year's Eve in Chicago, already January 1 in UTC
  const { ctx, p } = await open("America/Chicago", "2027-01-01T03:30:00Z");
  is("Chicago evening is still Dec 31", await p.evaluate(() => today()), "2026-12-31");
  const before = await p.evaluate(() => finishedIn(2026).length);
  const id = await p.evaluate(() => Object.keys(S.shelf).find(k => S.shelf[k].st === "reading"));
  await p.evaluate(id => { location.hash = "book=" + id; }, id);
  await p.locator(`#v-book [data-st="read"][data-id="${id}"]`).first().click();
  is("a book finished that evening gets that date", await p.evaluate(id => S.shelf[id].fin, id), "2026-12-31");
  is("and counts for 2026", await p.evaluate(() => finishedIn(2026).length), before + 1);

  // The app is left open and comes back the next morning
  await p.evaluate(() => show("home"));
  await p.clock.setFixedTime(new Date("2027-01-01T16:00:00Z"));
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const home = (await p.textContent("#v-home")).replace(/\s+/g, " ");
  is("home moves to 2027 by itself", home, /finished in 2027/);
  is("the goal prompt recalls last year", home, new RegExp(`You finished ${before + 1} books in 2026, \\w+ your goal of 45`));
  is("and suggests last year's count", await p.inputValue("#goal-n"), String(before + 1));
  is("an empty new year points back to 2026", await text(p, "year"), /2027 is a fresh shelf/);
  await p.click('#v-year .resultbar [data-year="2026"]');
  is("and opens it", await p.textContent("#v-year h1"), "Your 2026 in books");
  is("2026 is compared with all of 2025", await p.textContent("#v-year"), /vs\. 2025/);

  // First book of the year
  await p.evaluate(() => { YEAR = null; S.profile.goals[2027] = 40; const k = Object.keys(S.shelf).find(k => S.shelf[k].st === "want"); setEntry(k, { st: "read", fin: today(), r: 4 }); });
  const year = await text(p, "year"), sameDay = await p.evaluate(() => yearBefore(2027).length);
  is("2027 is compared with the same date in 2026", year, sameDay ? /vs\. this time in 2026/ : /–vs\. this time in 2026/);
  is("no yearly projection in the first weeks", await text(p, "taste"), /Too early in the year to project/);
  await ctx.close(); }

{ // Morning in Auckland, still the day before in UTC
  const { ctx, p } = await open("Pacific/Auckland", "2026-12-31T20:00:00Z");
  is("Auckland morning is already Jan 1", await p.evaluate(() => today()), "2027-01-01");
  await p.evaluate(() => { S.log = { "2026-12-30": 20, "2026-12-31": 20 }; for (const k in S.shelf) delete S.shelf[k].fin; changed(); });
  is("a streak survives until the day is over", await text(p, "taste"), /Current streak: 2 days/);
  await ctx.close(); }
await browser.close();
console.log(bad ? `\n${bad} problem(s)` : "\nAll clear");
process.exit(bad ? 1 : 0);
