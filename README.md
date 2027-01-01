# Bookshelf

A free reading tracker with personal book recommendations.

- Track what you've read, what you're reading, what you want to read and what you didn't finish (with where you stopped).
- Book covers from Open Library, with a generated cover when there isn't one. Covers can be turned off in Profile.
- A page for every book: cover, details, "most like this", the rest of its series, more by the author, what saved friends thought, and links to find it at a library (Libby, WorldCat) or buy it (Bookshop.org). Each book page has its own shareable link.
- Search from anywhere (press /), a bottom tab bar on phones, a cover-grid view, scores out of 100 (slider or typed; an "Edit your scores" page to adjust them all), light/dark/auto appearance.
- "Describe what you want" on Discover: type a premise in your own words (a setting, a situation, a feel) and get catalog books that fit, matched offline against every description and leaning toward books you'd score high.
- Mood search: type a mood like "cozy and short", "dark and fast" or "funny YA, not too long" in the same box. It reads tone, length, pace, audience, sub-genre, spice level and themes (and "not"/"no" to rule things out), shows how it read your words as removable chips, and ranks what fits by the score you'd likely give it.
- Discover moods that combine (pick "Dark and twisty" plus "Short enough for a flight"), a confidence filter (confident picks or long shots), "Because you loved…" rows on Home, and lists that skip repeats of the same author or series and start series at book 1.
- Log reading by page number with quick +10/+25/+50 buttons, a reading-days calendar with streaks, and a series tracker.
- Goodreads import also brings read counts, date added, reviews (as notes) and a favorites shelf; near-miss titles are offered as "Did you mean…?" on the Clean up page, which also catches missing dates, ratings and formats.
- Track the format you read in (print, ebook, audiobook); Goodreads imports bring it over.
- A yearly reading goal on Home, a "Your year in books" recap page, and a Wrapped-style story of your year with a shareable summary image.
- Quick-rate: new readers rate well-known books in a minute to get personal recommendations right away.
- "Next in your series" on Home picks up every series you've started.
- Up Next: your own ordered reading queue. Top three on Home, reorder or skip, and finishing a series book puts the next one at the top.
- Share your shelf with a friend by link: they see your favorites they haven't read and a taste match score.
- Move your shelf to another device with a link, no account needed.
- Every genre, including romance and young adult. Score books out of 100 and every other book shows the score you'd likely give it. Rare shared themes count more than common ones, authors you've rated pull their other books up or down, award winners get a small lift, and after 15 ratings the weights tune themselves to each reader in a hand-described catalog of about 3,000 titles.
- Self-calibrating from 8 scores: an accuracy report (how close predictions get, by band), automatic correction of any steady lean, a learned rate at which old scores fade, traits you consistently score low marked down (only when that's shown to help; dialogue never counts against a book), "Predicted 84, you gave 62" prompts that ask why, a "Which did you like more?" game that sharpens scores, stale want-to-read books that stop counting in a book's favor, and an occasional labeled learning pick. Old star ratings convert at ×20.
- Import your Goodreads library (My Books → Import and export → Export library).
- Charts of your reading taste: genres, pace, length, narration, themes and more.
- Add it to your phone's home screen to use it like an app.

## Privacy

Everything you enter is saved in your own browser on your own device. Nothing is sent to a server, and nobody else can see your shelf. The only outside requests go to Open Library (openlibrary.org): cover images, which send just a book's title and author and can be turned off in Profile, and searches when you look up a book that isn't in the catalog. Use **Profile → Send to another device** or **Download backup** to move your shelf. Share and device links carry their data after the `#` in the link, which browsers never send to a server.

## Files

- `index.html` — the page and its styles
- `app-core.js` — reader state, saving, predictions glue, series, Up Next, shared helpers
- `app-home.js` — onboarding, Home, the bookcase, goal, Year in review and Wrapped
- `app-discover.js` — Discover, describe-it search and mood search
- `app-pages.js` — My books, Browse, My taste, series tracker, clean up, book page, Quick-rate, Edit scores, Profile
- `stats.js` — the extra My taste charts and findings
- `app.js` — search, add-a-book, Goodreads import, routing, taps and keys, share and device links; starts the app
- `model.js` — themes, genres and the recommendation model
- `catalog.js` — the book catalog (generated; one row per book)
- `catalog-tags.js` — extra themes for books in `catalog.js` (every book now has at least four)
- `catalog-blurbs.js` — the longer, spoiler-free 2–3 sentence description for every catalog book, shown on its page and when you expand it in a list (the one-line hook stays in the catalog rows). Books added in the editor can carry their own description instead.
- `tests/` — browser checks that run on every pull request: `smoke.mjs` opens every view, `dates.mjs` covers evenings, time zones and New Year
- `editor.html` — catalog editor for the site owner: fill in a book, download the updated `catalog-new.js`, upload it
- `catalog-new.js` — books added by hand on top of the generated catalog (recent releases and missing series entries). The block between the EXPANSION markers is generated from batch files; add books outside it or via the editor.
- `catalog-fields.js` — extra fields for every book, keyed by id: sub-genre family, tone (cozy to bleak), audience (adult, YA, middle grade) and heat level for romance, plus extra theme words. Generated.
- `tests/` — smoke test run on every pull request (`.github/workflows/smoke.yml`)
- `sw.js`, `manifest.webmanifest`, `icon-*.png` — offline support and home-screen install
- `fonts/` — JetBrains Mono and Literata, served from this site so they work offline

## Updating

To add books or change anything, replace the files in this repository with new versions. There's no version number to bump: the app opens from its offline copy, checks every file in the background, and offers a reload when something changed. If you add a new file the app needs, add it to `FILES` in `sw.js`.
