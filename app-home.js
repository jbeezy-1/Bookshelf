/* Bookshelf: onboarding, Home, the bookcase, reading goal, Year in review and Wrapped. Loaded after app-core.js. */
"use strict";
/* ---------- onboarding ---------- */
let OB = {step:0, q:""};
let GRMSG = "";
function renderOnboard(){
  const P = S.profile, steps = 3;
  const bar = `<div class="steps" aria-hidden="true">${Array.from({length:steps},(_,i)=>`<i class="${i<=OB.step?"on":""}"></i>`).join("")}</div>`;
  let h = "";
  if(OB.step===0) h = `
    <div class="block"><div class="eyebrow">Welcome</div><h1>Your own bookshelf.</h1>
    <p class="lede">Track what you read, rate it, and get recommendations from about ${fmt(Math.round(CAT.length/500)*500)} hand-described books, tuned to your taste. Everything you enter stays on this device.</p></div>
    <label class="ctrl"><span class="lbl">What should we call you? (optional)</span><input type="text" id="ob-name" value="${esc(P.name)}" placeholder="Your first name" autocomplete="given-name"></label>
    <div class="actions"><button class="btn big" data-ob="next">Get started</button><button class="btn ghost" data-ob="restore">Restore a backup</button></div>
    <p class="muted small">Use Goodreads? You can import your whole library in the next steps or any time from Profile.</p>`;
  if(OB.step===1) h = `
    <div class="block"><div class="eyebrow">Step 1 of 2</div><h2>Which genres do you enjoy?</h2><p class="lede">Pick as many as you like. Recommendations lean toward these, but nothing's off-limits.</p></div>
    <div class="chips">${LANES.map(l=>`<button class="chip" data-oblane="${l}" aria-pressed="${P.lanes.includes(l)}">${l}</button>`).join("")}</div>
    <div class="actions"><button class="btn big" data-ob="next">Next</button><button class="btn quiet" data-ob="back">Back</button></div>`;
  if(OB.step===2){
    const favs = P.favorites.map(book).filter(Boolean);
    h = `<div class="block"><div class="eyebrow">Step 2 of 2</div><h2>Pick a few books you loved.</h2><p class="lede">Three to five is ideal. They're saved with a score of 100 and anchor your recommendations. Or import your Goodreads library instead.</p></div>
    <input type="search" id="ob-q" placeholder="Search by title or author" value="${esc(OB.q)}" aria-label="Search books">
    <ul class="results" id="ob-results"></ul>
    ${favs.length?`<div class="block"><h3>Your picks</h3><div class="chips">${favs.map(b=>`<button class="chip" aria-pressed="true" data-obfav="${b.id}" title="Remove">${esc(b.t)} ✕</button>`).join("")}</div></div>`:""}
    <div class="panel block"><h3>Or import from Goodreads</h3><p class="small">On goodreads.com, go to <b>My Books → Import and export → Export library</b>, then choose the file here.</p><input type="file" accept=".csv,text/csv" data-grfile="1" aria-label="Goodreads export"><p class="muted small" data-grmsg="1">${esc(GRMSG)}</p></div>
    <div class="actions"><button class="btn big" data-ob="done">${favs.length||Object.keys(S.shelf).length?"See my recommendations":"Skip for now"}</button><button class="btn quiet" data-ob="back">Back</button></div>
    <p class="muted small">What hooks you, book length and series can be set any time in Profile.</p>`;
  }
  $("#v-onboard").innerHTML = `<div class="onb">${bar}${h}</div>`;
  if(OB.step===2) renderObResults();
}
function searchCatalog(q, limit=12){
  const n = q.trim().toLowerCase(); if(n.length<2) return [];
  const words = n.split(/\s+/);
  return CAT.map(b=>{ const t=b.t.toLowerCase(), a=b.a.toLowerCase(); let s=0;
      if(t.startsWith(n)) s+=5; else if(t.includes(n)) s+=3;
      if(a.includes(n)) s+=3;
      if(words.every(w=>t.includes(w)||a.includes(w))) s+=2;
      return {b,s}; }).filter(x=>x.s>0).sort((x,y)=>y.s-x.s || (x.b.a===y.b.a ? ((parseSeries(x.b.series)||{}).k||99)-((parseSeries(y.b.series)||{}).k||99) || (x.b.y||0)-(y.b.y||0) : 0) || x.b.t.localeCompare(y.b.t)).slice(0,limit).map(x=>x.b);
}
function renderObResults(){
  const el = $("#ob-results"); if(!el) return;
  const res = searchCatalog(OB.q, 8);
  el.innerHTML = res.map(b=>`<li><span><b>${esc(b.t)}</b><br><span class="muted small">${esc(b.a)} · ${b.y<0?-b.y+" BC":b.y}</span></span><span class="acts"><button class="btn ${S.profile.favorites.includes(b.id)?"":"ghost"}" data-obfav="${b.id}">${S.profile.favorites.includes(b.id)?"Picked ✓":"Pick"}</button></span></li>`).join("")
    || (OB.q.trim().length>=2?`<li><span class="muted">No matches in the catalog. You can add it later with “Add a book”, which also searches Open Library.</span></li>`:"");
}

/* ---------- Home ---------- */
function queuePanel(nx){
  const q = queue();
  if(!q.length){
    if(!nx) return `<div class="eyebrow">Up next</div><p class="muted small">Add some books to get a pick.</p>`;
    return `<div class="eyebrow">Up next · ${nx.fromList?"best fit on your list":"top recommendation"}</div>
      <div style="display:flex;gap:.8rem;align-items:flex-start">${coverEl(nx.b).replace('class="cover"','class="cover big"')}<div style="min-width:0"><div class="t">${esc(nx.b.t)}</div><div class="muted small">${esc(nx.b.a)}${nx.b.p?` · ${fmt(nx.b.p)} pages · ~${dd(daysFor(nx.b.p))}`:""}</div></div></div>
      <div class="muted small">${RATED.length?`Predicted ${pt(fit(nx.b.id).pred)}. `:""}${esc(whyLines(nx.b)[0])}</div>
      <div class="actions"><button class="btn" data-act="${status(nx.b.id)==="want"?"qadd":"qwantadd"}" data-id="${nx.b.id}">Add to Up Next</button><button class="btn quiet" data-act="open" data-id="${nx.b.id}">Details</button></div>
      <p class="muted small">Up Next is your own ordered reading queue. Add books from any book's page.</p>`;
  }
  return `<div class="resultbar"><div class="eyebrow">Up next · ${q.length} in your queue</div><a class="small" href="#mybooks" data-act="qall">See all</a></div>
    ${q.slice(0,3).map((id,i)=>{ const b = book(id); return `<div class="qrow">${coverEl(b)}<span class="qt"><b>${i+1}. ${esc(b.t)}</b><br><span class="muted small">${esc(b.a)}${b.p?` · ${fmt(b.p)} pages`:""}${RATED.length?` · ${band(fit(id))} · ${pt(fit(id).pred)}`:""}</span></span>
      <span class="qacts">${i>0?`<button class="btn quiet" data-act="qup" data-id="${id}" aria-label="Move up">↑</button>`:""}${i<q.length-1?`<button class="btn quiet" data-act="qdown" data-id="${id}" aria-label="Move down">↓</button>`:""}<button class="btn quiet" data-act="qskip" data-id="${id}" title="Send to the back">Skip</button></span></div>`; }).join("")}
    <div class="actions"><button class="btn ghost" data-st="reading" data-id="${q[0]}">Start ${esc(book(q[0]).t.length>22?book(q[0]).t.slice(0,20)+"…":book(q[0]).t)}</button></div>`;
}
/* ---------- bookcase ---------- */
// Books keep a fixed size (width from page count) and wrap onto as many shelves as they need, so the case grows as you read.
const spineW = p => Math.max(14, Math.min(40, Math.round(13 + (p||300)/42)));
function bookcase(books, o={}){
  const sp = books.map((b,i)=>`<button class="spine ${rCls(b.r)}" style="width:${spineW(b.p)}px;height:${112+((i*37)%29)}px;margin-top:${150-(112+((i*37)%29))}px" data-act="open" data-id="${b.id}" title="${esc(b.t)}${b.r?", "+starTxt(b.r):""}"><span>${esc(b.t)}</span></button>`).join("");
  return `<div class="case${o.home?" capped":""}" data-case="1"><div class="shelf">${sp}</div></div>${o.home?`<button class="btn quiet casemore" data-act="casemore" hidden>Show the whole bookcase (${books.length} books)</button>`:""}`;
}
// On Home the case shows three shelves; a button opens the rest when there are more.
function fitCases(){ $$(".case.capped").forEach(c=>{ const more = c.nextElementSibling; if(more && more.classList.contains("casemore")) more.hidden = c.scrollHeight <= c.clientHeight + 4; }); }

function renderHome(){
  const P = S.profile, read = readBooks(), pages = read.reduce((a,b)=>a+(b.p||0),0);
  const year = new Date().getFullYear(), thisYear = read.filter(b=>b.fin && b.fin.startsWith(String(year))).length;
  const reading = Object.entries(S.shelf).filter(([,e])=>e.st==="reading").map(([id])=>book(id)).filter(Boolean);
  const want = Object.entries(S.shelf).filter(([,e])=>e.st==="want").length;
  const nx = upNext();
  const top = homeTop();
  const rows = becauseRows(new Set(top.map(b=>b.id)));
  const sparse = Object.values(S.custom).filter(b=>status(b.id)==="read" && isSparse(b)).length;
  const shelf = [...read].sort((a,b)=>String(a.fin||"0").localeCompare(String(b.fin||"0")));
  const series = seriesNext().sort((a,c)=>(status(c.b.id)==="want")-(status(a.b.id)==="want") || (c.avg||0)-(a.avg||0) || fit(c.b.id).score-fit(a.b.id).score).slice(0,4);
  $("#v-home").innerHTML = `
  <div class="block"><div class="eyebrow">${P.name?`<span class="nm">${esc(P.name)}</span>'s bookshelf`:"Your bookshelf"}</div>
    <h1>${read.length ? `${fmt(pages)} pages. ${read.length} book${read.length===1?"":"s"}.` : "Let's find your next book."}</h1></div>
  ${!storageOK?`<p class="notice">This browser isn't letting Bookshelf save. Download a backup from Profile before closing the page.</p>`:""}
  ${safetyNotices()}
  ${(()=>{ const I = cleanupIssues(), n = I.sugg.length + I.nodate.length + I.norate.length + I.sparse.length; return n>=3 && !hintOff("cleanup") ? `<p class="notice">${n} small things on your shelf could use a look (missing dates, ratings or details). <a href="#cleanup">Clean up</a> · <a href="#home" data-act="hint" data-k="cleanup">Later</a></p>` : ""; })()}
  <div class="kpis">
    ${read.length?"":`<div class="kpi"><b>${read.length}</b><span>books read</span></div>`}
    <div class="kpi"><b>${RATED.length?pt(TP.raw):"–"}</b><span>average rating</span></div>
    <div class="kpi"><b>${thisYear}</b><span>finished in ${year}</span></div>
    <div class="kpi"><b>${pagesPerDay().ppd}</b><span>pages a day${pagesPerDay().basis.startsWith("your")?"":" (estimate)"}</span></div>
    <div class="kpi"><b>${want}</b><span>on your list</span></div>
  </div>
  <div class="${read.length<10?"grid3":"grid2"}">
    <div class="panel feature"><div class="eyebrow">Reading now</div>
      ${reading.length?reading.map(b=>{ const e=entry(b.id); return `<div class="t">${esc(b.t)}</div><div class="muted small">${esc(b.a)}${b.p?` · ${fmt(Math.round(b.p*(e.pct||0)/100))} of ${fmt(b.p)} pages`:""}</div><div class="progress"><i style="width:${e.pct||0}%"></i></div><div class="actions">${b.p?[10,25,50].map(n=>`<button class="btn ghost" data-addp="${n}" data-id="${b.id}">+${n} pages</button>`).join(""):""}<button class="btn quiet" data-act="open" data-id="${b.id}">More</button></div>`; }).join("<hr style='border:0;border-top:1px solid var(--rule);width:100%'>"):`<p class="muted small">Nothing yet. Open any book and tap <b>Reading</b>.</p>`}
    </div>
    <div class="panel feature">${queuePanel(nx)}</div>
    ${read.length<10?`<div class="panel feature"><div class="eyebrow">Add to your shelf</div>
      <p class="small">Log what you've read, what you're reading and what you want to read. Rating books you've finished is what makes recommendations good.</p>
      <div class="actions"><button class="btn" data-act="addbook">Add a book</button><a class="btn ghost" href="#profile">Import Goodreads</a></div>
      ${read.length?`<p class="small"><a href="#profile" data-act="gofriend">Share your shelf with a friend</a> to compare tastes.</p>`:""}
    </div>`:""}
  </div>
  ${RATED.length<8?`<div class="panel resultbar"><span><b>Make your recommendations personal</b> <span class="muted small">Rate a few well-known books you've read. It takes about a minute.</span></span><a class="btn" href="#rate">Quick-rate books</a></div>`:""}
  ${(()=>{ const now=new Date(), wy = now.getMonth()>=10 ? now.getFullYear() : now.getMonth()===0 ? now.getFullYear()-1 : null; return wy && finishedIn(wy).length>=3 ? `<div class="panel resultbar wbanner"><span><b>Your ${wy} Wrapped is ready</b> <span class="small">Your year in books, story-style.</span></span><button class="btn big wplay" data-act="wplay" data-y="${wy}">▶ Play</button></div>` : ""; })()}
  ${goalPanel()}
  <div class="block"><h2>Top picks for you</h2><p class="muted small">${PREFS.lanes.length?`In your genres: ${PREFS.lanes.join(", ")}.`:"Across every genre."} Open one to see why. ${RATED.length>=3?`Patterns in your scores are on <a href="#taste">My taste</a>.`:""}</p>
    <ul class="books">${top.map((b,i)=>bookCard(b,{ctx:"home",rank:i+1})).join("")}</ul></div>
  ${rows.slice(0,2).map(r=>`<div class="block"><h2>${esc(r.title)}</h2><div class="strip">${r.books.map(b=>tile(b)).join("")}</div></div>`).join("")}
  <p><a class="btn ghost" href="#discover">More picks on Discover</a></p>
  ${series.length?`<div class="block"><h2>Next in your series</h2><p class="muted small">You've started these. Here's the next one in each that you haven't read.</p>
    <ul class="books">${series.map(x=>bookCard(x.b,{ctx:"ser", note:x.gap?`${x.name} #${x.k}`:`${x.name} #${x.k}, after ${x.after.t}`})).join("")}</ul></div>`:""}
  ${read.length?`<div class="block"><h2>Your bookcase</h2><p class="muted small">Every book you've read, in the order you finished them. Spine width is book length; the bolder the color, the higher your rating. A new shelf starts when one fills up.</p>
    ${bookcase(shelf,{home:true})}
    <div class="legend"><span><i class="r5"></i>90 and up</span><span><i class="r4"></i>80–89</span><span><i class="r3"></i>60–79</span><span><i class="r2"></i>Under 60</span><span><i class="r0"></i>Not rated</span></div></div>`:""}
  `;
}
// Top picks on Home: your genres, varied by author, series and sub-genre. With genres picked and enough scores,
// the last slot goes to the best book from outside them when it's predicted at least your average.
function homeTop(){
  const pool = candidates().filter(b=>status(b.id)!=="want" && !seriesBlocked(b)).sort(byScore);
  const inLane = b => !PREFS.lanes.length || PREFS.lanes.includes(b.lane);
  let list = diversify(pool.filter(inLane).slice(0,60), x=>x, FAM_CAP);
  if(fewRatings()) list = spreadLanes(list);
  list = list.slice(0,5);
  if(PREFS.lanes.length && RATED.length>=5 && list.length===5){
    const out = pool.find(b=>!inLane(b) && !list.some(x=>x.a===b.a));
    if(out && fit(out.id).pred >= (TP.raw||4)) list[4] = out;
  }
  return list;
}
/* ---------- "Because you loved…" rows ---------- */
function tile(b, note){ const f = fit(b.id); return `<button class="tile" data-act="open" data-id="${b.id}" title="${esc(b.t)}">${coverEl(b).replace('class="cover"','class="cover tcv"')}<span class="tt">${esc(b.t)}</span><span class="ta">${esc(b.a)}</span><span class="tf">${(()=>{ const e = entry(b.id)||{}; return e.st==="read" ? (e.r?starTxt(e.r):"Read") : e.st==="reading" ? `${e.pct||0}% read` : e.st==="dnf" ? "Didn't finish" : `${e.st==="want"?(queueIdx(b.id)>=0?`Up next #${queueIdx(b.id)+1} · `:"On your list · "):""}${RATED.length?`${band(f)} · ${pt(f.pred)}`:""}`; })()}</span></button>`; }
function becauseRows(exclude){
  if(RATED.length<3) return [];
  const used = new Set(exclude), rows = [];
  const pool = candidates().filter(b=>!seriesBlocked(b));
  // "Loved" is relative to how you score: your top fifth, at least a little above your average, and never more than 90 required.
  const rs = RATED.map(b=>b.r).sort((a,b)=>b-a), q80 = rs[Math.floor(rs.length*0.2)] ?? 4.5;
  const lovedCut = Math.min(4.5, Math.max(q80, (TP.raw||4)+0.2));
  const seeds = [...RATED].sort((a,b)=>(PREFS.favorites.includes(b.id)?1:0)-(PREFS.favorites.includes(a.id)?1:0) || b.r-a.r || (b.rw||1)-(a.rw||1)).filter(b=>b.r>=lovedCut || PREFS.favorites.includes(b.id));
  const seenSeedAuthors = new Set();
  for(const sd of seeds){
    if(rows.length>=3) break; if(seenSeedAuthors.has(sd.a)) continue;
    const picks = diversify(pool.filter(b=>!used.has(b.id) && b.a!==sd.a).map(b=>({b, k: similarity(b, sd)*0.7 + fitFromStars(rank(b.id))/100*0.3})).sort((x,y)=>y.k-x.k).slice(0,40), x=>x.b).slice(0,8);
    if(picks.length<4) continue;
    picks.forEach(x=>used.add(x.b.id)); seenSeedAuthors.add(sd.a);
    rows.push({title:`Because you loved ${sd.t}`, books:picks.map(x=>x.b)});
  }
  const auth = {}; RATED.forEach(b=>{ (auth[b.a] ||= []).push(b.r); });
  const loved = Object.entries(auth).filter(([,r])=>r.length>=2 && r.reduce((a,c)=>a+c,0)/r.length>=Math.min(4.2, (TP.raw||4)+0.25)).map(([a])=>a);
  if(loved.length){
    const books = diversify(pool.filter(b=>loved.includes(b.a) && !used.has(b.id)).sort(byScore)).slice(0,8);
    if(books.length>=2) rows.push({title:"More from authors you rate highly", books});
  }
  return rows;
}

/* ---------- reading goal ---------- */
const goalFor = y => (S.profile.goals||{})[y] || null;
const finishedIn = y => readBooks().filter(b=>b.fin && b.fin.startsWith(String(y)));
// What to compare a year against: all of the year before, or for the year in progress, only up to today's date in it.
const yearBefore = y => { const all = finishedIn(y-1); return y===new Date().getFullYear() ? all.filter(b=>b.fin.slice(5)<=today().slice(5)) : all; };
const vsYear = y => y===new Date().getFullYear() ? `this time in ${y-1}` : String(y-1);
let GOALEDIT = false;
function goalPanel(){
  const y = new Date().getFullYear(), g = goalFor(y), n = finishedIn(y).length;
  if(GOALEDIT || !g){
    if(!GOALEDIT && S.hints && S.hints["goal"+y]) return `<p class="muted small"><a href="#year" >Your ${y} in books</a> · <a href="#home" data-act="goaledit">Set a ${y} reading goal</a></p>`;
    const last = finishedIn(y-1).length, lg = goalFor(y-1);
    const ask = last ? `You finished ${last} book${last===1?"":"s"} in ${y-1}${lg?`, ${last>=lg?"reaching":"against"} your goal of ${lg}`:""}. How many this year?` : "How many books do you want to finish this year?";
    return `<div class="panel resultbar"><span><b>${g?"Change your":"Set a"} ${y} reading goal</b> <span class="muted small">${ask}</span></span>
      <span class="actions"><input type="number" id="goal-n" min="1" max="500" value="${g||Math.min(500, Math.max(last||12, n+4))}" style="width:6rem" aria-label="Books this year"><button class="btn" data-act="goalsave">Save</button>${g?`<button class="btn quiet" data-act="goaloff">Remove goal</button>`:`<button class="btn quiet" data-act="hint" data-k="goal${y}">No thanks</button>`}</span></div>`;
  }
  const start = new Date(y,0,1), end = new Date(y+1,0,1), frac = (Date.now()-start)/(end-start);
  const due = g*frac, diff = Math.round(n-due), pct = Math.min(100, Math.round(n/g*100));
  const pace = n>=g ? `Goal reached${n>g?`, ${n-g} over`:""}. Nice.` : diff>=1 ? `${diff} book${diff===1?"":"s"} ahead of pace.` : diff<=-1 ? `${-diff} book${diff===-1?"":"s"} behind pace. ${Math.ceil((g-n)/Math.max(1,(end-Date.now())/(7*864e5)))} a week gets you there.` : "Right on pace.";
  return `<div class="panel block"><div class="resultbar"><span><span class="eyebrow">${y} goal</span><div class="t" style="font-family:var(--display);font-size:1.25rem">${n} of ${g} books</div></span><span class="actions"><a class="btn ghost" href="#year">Your ${y} in books</a><button class="btn quiet" data-act="goaledit">Edit</button></span></div>
    <div class="progress" title="${pct}%"><i style="width:${pct}%"></i></div><p class="muted small">${pace}</p></div>`;
}

/* ---------- Year in review ---------- */
let YEAR = null;
function renderYear(){
  const all = readBooks(), years = [...new Set(all.filter(b=>b.fin).map(b=>+b.fin.slice(0,4)))].sort((a,b)=>b-a);
  const thisY = new Date().getFullYear(); if(!years.includes(thisY)) years.unshift(thisY);
  const y = YEAR && years.includes(YEAR) ? YEAR : years[0];
  const books = finishedIn(y), prev = yearBefore(y), g = goalFor(y);
  const undated = all.filter(b=>!b.fin).length;
  const chips = years.length>1 ? `<div class="chips">${years.map(v=>`<button class="chip" data-year="${v}" aria-pressed="${v===y}">${v}</button>`).join("")}</div>` : "";
  const head = `<div class="block"><div class="eyebrow">Year in review</div><h1>Your ${y} in books</h1>${chips}${finishedIn(y).length?`<div class="actions"><button class="btn big wplay" data-act="wplay" data-y="${y}">▶ Play your ${y} Wrapped</button></div>`:""}</div>`;
  if(!books.length){
    const last = finishedIn(y-1).length, back = y===thisY && last ? `<div class="panel resultbar"><span><b>${y} is a fresh shelf</b> <span class="muted small">You finished ${last} book${last===1?"":"s"} in ${y-1}.</span></span><span class="actions"><button class="btn" data-year="${y-1}">Look back at ${y-1}</button></span></div>` : "";
    $("#v-year").innerHTML = head + back + `<p class="empty">No finished books dated ${y} yet. Books count here once they have a finish date${undated?`. ${undated} of your read books ${undated===1?"doesn't":"don't"} have one: open them in My books to add it`:""}.</p>`; return; }
  const pages = books.reduce((a,b)=>a+(b.p||0),0), rated = books.filter(b=>b.r), avg = rated.length ? rated.reduce((a,b)=>a+b.r,0)/rated.length : null;
  const top = [...rated].sort((a,b)=>b.r-a.r || (b.p||0)-(a.p||0));
  const best = top.filter(b=>b.r===top[0].r).slice(0,5);
  const withP = books.filter(b=>b.p), longest = [...withP].sort((a,b)=>b.p-a.p)[0], shortest = [...withP].sort((a,b)=>a.p-b.p)[0];
  const timed = books.filter(b=>b.start && b.fin && b.p).map(b=>({b, d:Math.max(1,Math.round((new Date(b.fin)-new Date(b.start))/864e5))})).filter(x=>x.d<400);
  const fastest = [...timed].sort((a,c)=>c.b.p/c.d - a.b.p/a.d)[0];
  const months = Array.from({length:12},(_,i)=>{ const k = `${y}-${String(i+1).padStart(2,"0")}`; return {label:new Date(y,i,1).toLocaleDateString("en-US",{month:"short"}), v:books.filter(b=>b.fin.startsWith(k)).length}; });
  const busiest = [...months].sort((a,b)=>b.v-a.v)[0];
  const lanes = LANES.map(l=>({label:l, v:books.filter(b=>b.lane===l).length})).filter(x=>x.v).sort((a,b)=>b.v-a.v);
  const prevL = {}; prev.forEach(b=>{ if(b.lane) prevL[b.lane]=(prevL[b.lane]||0)+1; });
  const shift = prev.length>=3 ? lanes.map(x=>({l:x.label, d:x.v-(prevL[x.label]||0)})).concat(Object.keys(prevL).filter(l=>!lanes.some(x=>x.label===l)).map(l=>({l, d:-prevL[l]}))).filter(x=>Math.abs(x.d)>=2).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d)).slice(0,3) : [];
  const auth = {}; books.forEach(b=>auth[b.a]=(auth[b.a]||0)+1); const topAuth = Object.entries(auth).filter(([,n])=>n>1).sort((a,b)=>b[1]-a[1]).slice(0,3);
  const pubs = books.filter(b=>b.y), oldest = [...pubs].sort((a,b)=>a.y-b.y)[0], newest = [...pubs].sort((a,b)=>b.y-a.y)[0];
  const dnf = Object.entries(S.shelf).filter(([,e])=>e.st==="dnf" && e.stop && e.stop.startsWith(String(y))).length;
  const seriesDone = books.filter(b=>parseSeries(b.series)).length;
  const facts = [];
  if(longest) facts.push(`Longest: <b>${esc(longest.t)}</b>, ${fmt(longest.p)} pages.`);
  if(shortest && shortest!==longest) facts.push(`Shortest: <b>${esc(shortest.t)}</b>, ${fmt(shortest.p)} pages.`);
  if(fastest) facts.push(`Fastest read: <b>${esc(fastest.b.t)}</b>, ${fmt(fastest.b.p/fastest.d)} pages a day over ${fastest.d} day${fastest.d===1?"":"s"}.`);
  if(busiest.v>1) facts.push(`Busiest month: <b>${busiest.label}</b>, ${busiest.v} books.`);
  if(topAuth.length) facts.push(`Most-read author${topAuth.length>1?"s":""}: ${topAuth.map(([a,n])=>`<b>${esc(a)}</b> (${n})`).join(", ")}.`);
  if(oldest && newest && oldest!==newest) facts.push(`Oldest book: <b>${esc(oldest.t)}</b> (${oldest.y<0?-oldest.y+" BC":oldest.y}). Newest: <b>${esc(newest.t)}</b> (${newest.y}).`);
  const fm = {}; books.forEach(b=>{ if(b.fmt) fm[b.fmt]=(fm[b.fmt]||0)+1; });
  if(Object.keys(fm).length) facts.push(`Formats: ${Object.entries(fm).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<b>${n}</b> ${k==="audio"?(n===1?"audiobook":"audiobooks"):k==="ebook"?(n===1?"ebook":"ebooks"):"in print"}`).join(", ")}.`);
  if(seriesDone) facts.push(`${seriesDone} of your books were part of a series.`);
  if(dnf) facts.push(`You set aside ${dnf} book${dnf===1?"":"s"} without finishing. Life's short.`);
  shift.forEach(x=>facts.push(`${x.d>0?"More":"Less"} <b>${esc(x.l)}</b> than ${vsYear(y)} (${x.d>0?"+":""}${x.d}).`));
  const shelf = [...books].sort((a,b)=>String(a.fin).localeCompare(String(b.fin)));
  $("#v-year").innerHTML = head + `
  <div class="kpis">
    <div class="kpi"><b>${books.length}</b><span>books finished${g?` of ${g}`:""}</span></div>
    <div class="kpi"><b>${fmt(pages)}</b><span>pages</span></div>
    <div class="kpi"><b>${avg?pt(avg):"–"}</b><span>average rating</span></div>
    <div class="kpi"><b>${fmt(pages/ (y===thisY ? Math.max(1,(Date.now()-new Date(y,0,1))/864e5) : 365))}</b><span>pages a day</span></div>
    <div class="kpi"><b>${prev.length?(books.length-prev.length>=0?"+":"")+(books.length-prev.length):"–"}</b><span>vs. ${vsYear(y)}</span></div>
    <div class="kpi"><b>${lanes[0]?esc(lanes[0].label):"–"}</b><span>top genre</span></div>
  </div>
  ${g?`<div class="block"><div class="progress"><i style="width:${Math.min(100,Math.round(books.length/g*100))}%"></i></div><p class="muted small">${books.length>=g?`Goal of ${g} reached.`:`${g-books.length} to go to reach your goal of ${g}.`}</p></div>`:""}
  <div class="block"><h2>Your ${y} shelf</h2><p class="muted small">In the order you finished them. The bolder the color, the higher your rating.</p>
    ${bookcase(shelf)}</div>
  <div class="grid2">
    <div class="panel block"><h3>Your best of ${y}</h3>${best.length?`<ul class="insights">${best.map(b=>`<li><b>${esc(b.t)}</b> <span class="muted">${esc(b.a)} · ${starTxt(b.r)}</span></li>`).join("")}</ul>`:`<p class="muted small">Rate the books you finished to see your favorites.</p>`}</div>
    <div class="panel block"><h3>The year in numbers</h3><ul class="insights">${facts.map(f=>`<li>${f}</li>`).join("")}</ul></div>
    <div class="panel block"><h3>Books by month</h3>${hbars(months,"")}</div>
    <div class="panel block"><h3>By genre</h3>${hbars(lanes," books")}</div>
  </div>
  ${undated?`<p class="muted small">${undated} read book${undated===1?" has":"s have"} no finish date, so ${undated===1?"it isn't":"they aren't"} counted here. <a href="#cleanup">Add dates on the Clean up page</a>.</p>`:""}`;
}


/* ---------- Wrapped: the year as a tap-through story ---------- */
const PERSONAS = {
  spy:["The Handler","You live for dead drops, double agents and quiet men in grey coats."],
  catmouse:["The Hunter","You read for the chase, and you can't stop until someone gets caught."],
  twists:["The Skeptic","You never take a narrator at their word, and you love being wrong."],
  mystery:["The Detective","Give you a body in the library and you're up past midnight."],
  crime:["The Insider","You know your way around the underworld, at least on the page."],
  war:["The Veteran","Big battles, hard choices, and the people who live through them."],
  worldbuild:["The Worldwalker","Maps in the front of the book are a promise you always keep."],
  epic:["The Long-Hauler","You don't flinch at 800 pages. You get comfortable."],
  space:["The Navigator","Your reading happens mostly light-years from Earth."],
  science:["The Problem-Solver","Nothing beats watching someone science their way out of trouble."],
  ideas:["The Thinker","You read to have your mind rearranged a little."],
  survival:["The Survivor","Shipwrecks, blizzards, collapse. You'd make it. Probably."],
  emotional:["The Big Heart","You pick books that are allowed to wreck you."],
  funny:["The Wit","Life's too short for books that don't make you laugh."],
  dark:["The Night Owl","You go where the light doesn't, and you like it there."],
  truestory:["The Realist","Truth is stranger than fiction, and you've got the receipts."],
  family:["The Saga-Keeper","Generations, secrets, and kitchen tables are your thing."],
  heist:["The Mastermind","You appreciate a good plan, and a better double-cross."],
  narrator:["The Listener","A great voice in your ear is all you need."],
  sports:["The Fan","Box scores, comebacks and the long season."],
  western:["The Drifter","Wide skies, long rides, hard men."],
  coming:["The Grower","Stories about becoming someone hit you hardest."],
  politics:["The Strategist","Thrones, cabinets, coups: you follow the power."],
  gothic:["The Haunted","Creaky houses and old secrets feel like home."],
  underdog:["The Believer","You're always rooting for the long shot."],
};
const WR = {i:0, slides:[], timer:null, paused:false, y:null, stats:null};
const pick = (o) => Object.entries(o).sort((a,b)=>b[1]-a[1]);
function yearStats(y){
  const books = finishedIn(y).sort((a,b)=>String(a.fin).localeCompare(String(b.fin)));
  if(!books.length) return null;
  const prev = yearBefore(y), pages = books.reduce((a,b)=>a+(b.p||0),0);
  const rated = books.filter(b=>b.r), avg = rated.length ? rated.reduce((a,b)=>a+b.r,0)/rated.length : null;
  const top = [...rated].sort((a,b)=>b.r-a.r || (PREFS.favorites.includes(b.id)?1:0)-(PREFS.favorites.includes(a.id)?1:0) || (b.p||0)-(a.p||0));
  const lanes = {}, tags = {}, auth = {}, months = Array(12).fill(0);
  books.forEach(b=>{ if(b.lane) lanes[b.lane]=(lanes[b.lane]||0)+1; (b.tags||[]).forEach(t=>tags[t]=(tags[t]||0)+1); auth[b.a]=(auth[b.a]||0)+1; months[+b.fin.slice(5,7)-1]++; });
  // persona: theme that's most over-represented compared with the catalog
  const catShare = {}; CAT.forEach(b=>b.tags.forEach(t=>catShare[t]=(catShare[t]||0)+1));
  const lift = Object.entries(tags).filter(([t,n])=>PERSONAS[t] && n>=Math.max(2, books.length*0.2)).map(([t,n])=>[t, (n/books.length)/((catShare[t]||1)/CAT.length)]).sort((a,b)=>b[1]-a[1]);
  const persona = lift.length ? lift[0][0] : (pick(tags)[0]||[])[0];
  const timed = books.filter(b=>b.start && b.fin && b.p).map(b=>({b, d:Math.max(1,Math.round((new Date(b.fin)-new Date(b.start))/864e5))})).filter(x=>x.d<400);
  const fastest = [...timed].sort((a,c)=>c.b.p/c.d - a.b.p/a.d)[0] || null;
  const longest = [...books].filter(b=>b.p).sort((a,b)=>b.p-a.p)[0] || null;
  const bm = months.indexOf(Math.max(...months));
  const low = [...rated].sort((a,b)=>a.r-b.r)[0];
  const dnf = Object.entries(S.shelf).filter(([,e])=>e.st==="dnf" && e.stop && e.stop.startsWith(String(y))).length;
  const fmts = {}; books.forEach(b=>{ if(b.fmt) fmts[b.fmt]=(fmts[b.fmt]||0)+1; });
  return {y, books, prev, pages, avg, top, lanes:pick(lanes), tags:pick(tags), auth:pick(auth).filter(([,n])=>n>1), months, bm, persona, fastest, longest, low: low && low.r<=2.5 && rated.length>=5 ? low : null, dnf, fmts, goal:goalFor(y)};
}
function wrappedSlides(st){
  const S2 = [], y = st.y, n = st.books.length, hrs = Math.round(st.pages*1.5/60);
  const nm = S.profile.name ? esc(S.profile.name) : "";
  S2.push({bg:"g1", html:`<p class="wk">${nm?nm+", ":""}your</p><h1 class="wbig">${y}<br>in books</h1><p class="ws">Let's look back at what you read.</p><p class="wtap">Tap to continue</p>`});
  S2.push({bg:"g2", html:`<p class="wk">This year you finished</p><div class="wnum" data-count="${n}">${n}</div><p class="wh">book${n===1?"":"s"}</p>
    <p class="ws">${st.goal ? (n>=st.goal ? `Your goal was ${st.goal}. You ${n>st.goal?`beat it by ${n-st.goal}`:"hit it exactly"}.` : `${Math.round(n/st.goal*100)}% of your goal of ${st.goal}.`) : ""} ${st.prev.length ? (n>st.prev.length ? `That's ${n-st.prev.length} more than ${vsYear(y)}.` : n<st.prev.length ? `${y===new Date().getFullYear() ? `You were at ${st.prev.length} by ${vsYear(y)}.` : `${st.prev.length} in ${y-1}, so a quieter year.`}` : `Same as ${vsYear(y)}. Consistent.`) : ""}</p>`});
  if(st.pages) S2.push({bg:"g3", html:`<p class="wk">That's</p><div class="wnum" data-count="${st.pages}">${fmt(st.pages)}</div><p class="wh">pages</p>
    <p class="ws">About ${fmt(hrs)} hours of reading${hrs>=24?`, or ${fmt1(hrs/24)} full days`:""}. Stacked up, roughly ${st.pages*0.1>=100 ? fmt1(st.pages*0.1/100)+" meters" : Math.round(st.pages*0.1)+" centimeters"} of paper.</p>
    <p class="ws">Or War and Peace ${fmt1(st.pages/1225)} times over.</p>`});
  if(st.lanes.length) S2.push({bg:"g4", html:`<p class="wk">Your top genre</p><h1 class="wbig">${esc(st.lanes[0][0])}</h1><p class="ws">${Math.round(st.lanes[0][1]/n*100)}% of everything you finished.</p>
    <ol class="wlist">${st.lanes.slice(0,5).map(([l,c])=>`<li><span>${esc(l)}</span><b>${c}</b></li>`).join("")}</ol>`});
  if(st.persona && PERSONAS[st.persona]) S2.push({bg:"g5", html:`<p class="wk">Your reading personality</p><h1 class="wbig">${PERSONAS[st.persona][0]}</h1><p class="ws">${PERSONAS[st.persona][1]}</p>
    <p class="wk" style="margin-top:1.4rem">Your top themes</p><div class="wchips">${st.tags.slice(0,5).map(([t])=>`<span>${esc(TAGS[t]||t)}</span>`).join("")}</div>`});
  if(st.auth.length) S2.push({bg:"g6", html:`<p class="wk">You couldn't get enough of</p><h1 class="wbig">${esc(st.auth[0][0])}</h1><p class="ws">${st.auth[0][1]} books this year.${st.auth[1]?` Runner-up: ${esc(st.auth[1][0])} (${st.auth[1][1]}).`:""}</p>`});
  if(st.top.length) { const b = st.top[0]; S2.push({bg:"g7", html:`<p class="wk">Your book of the year</p>${coverEl(b).replace('class="cover"','class="cover wcover"')}<h1 class="wmid">${esc(b.t)}</h1><p class="ws">${esc(b.a)} · ${starTxt(b.r)}</p>`}); }
  if(st.top.length>=3) S2.push({bg:"g8", html:`<p class="wk">Your top ${Math.min(5,st.top.length)}</p><ol class="wlist big">${st.top.slice(0,5).map((b,i)=>`<li><span><i>${i+1}</i>${esc(b.t)}</span><b>${starTxt(b.r)}</b></li>`).join("")}</ol>`});
  const mname = new Date(y, st.bm, 1).toLocaleDateString("en-US",{month:"long"});
  if(st.months[st.bm]>1 || st.fastest || st.longest) S2.push({bg:"g2", html:`<p class="wk">Records</p>
    ${st.months[st.bm]>1?`<div class="wrec"><b>${mname}</b><span>Your biggest month: ${st.months[st.bm]} books</span></div>`:""}
    ${st.longest?`<div class="wrec"><b>${fmt(st.longest.p)} pages</b><span>Longest: ${esc(st.longest.t)}</span></div>`:""}
    ${st.fastest?`<div class="wrec"><b>${fmt(st.fastest.b.p/st.fastest.d)} a day</b><span>Fastest: ${esc(st.fastest.b.t)}, done in ${st.fastest.d} day${st.fastest.d===1?"":"s"}</span></div>`:""}
    ${st.avg?`<div class="wrec"><b>${pt(st.avg)}</b><span>Your average rating</span></div>`:""}`});
  if(st.low || st.dnf) S2.push({bg:"g3", html:`<p class="wk">Not every book was a winner</p>${st.low?`<h1 class="wmid">${esc(st.low.t)}</h1><p class="ws">${starTxt(st.low.r)}. We don't have to talk about it.</p>`:""}${st.dnf?`<p class="ws">And you set aside ${st.dnf} book${st.dnf===1?"":"s"} without finishing. Life's short.</p>`:""}`});
  S2.push({bg:"g9", summary:true, html:summaryCard(st)});
  return S2;
}
function summaryCard(st){
  const n = st.books.length;
  return `<div class="wsum"><div class="wsum-h"><span>${esc(S.profile.name||"My")} ${S.profile.name?"·":""} ${st.y} in books</span></div>
    <div class="wsum-g"><div><b>${n}</b><span>books</span></div><div><b>${fmt(st.pages)}</b><span>pages</span></div><div><b>${st.avg?pt(st.avg):"–"}</b><span>avg rating</span></div><div><b>${st.lanes[0]?esc(st.lanes[0][0]):"–"}</b><span>top genre</span></div></div>
    ${st.persona&&PERSONAS[st.persona]?`<p class="wsum-p">${PERSONAS[st.persona][0]}</p>`:""}
    ${st.top.length?`<ol class="wlist">${st.top.slice(0,5).map((b,i)=>`<li><span><i>${i+1}</i>${esc(b.t)}</span><b>${starTxt(b.r)}</b></li>`).join("")}</ol>`:""}
    </div><div class="actions wact"><button class="btn" data-act="wsave">Save as image</button>${navigator.share?`<button class="btn ghost wghost" data-act="wshare">Share</button>`:""}<button class="btn ghost wghost" data-act="wreplay">Replay</button><button class="btn ghost wghost" data-act="wclose">Close</button></div>`;
}
function openWrapped(y){
  const st = yearStats(y); if(!st){ toast(`No finished books with dates in ${y} yet.`); return; }
  WR.y = y; WR.stats = st; WR.slides = wrappedSlides(st); WR.i = 0;
  $("#wrapped").hidden = false; document.body.style.overflow = "hidden"; showSlide();
}
function closeWrapped(){ clearTimeout(WR.timer); $("#wrapped").hidden = true; document.body.style.overflow = ""; }
function showSlide(){
  clearTimeout(WR.timer);
  const s = WR.slides[WR.i], el = $("#wrapped");
  el.className = "wrapped " + s.bg;
  el.innerHTML = `<div class="wbars">${WR.slides.map((_,i)=>`<i class="${i<WR.i?"done":i===WR.i?"on":""}"><b style="animation-duration:${s.summary?0:7}s"></b></i>`).join("")}</div>
    <button class="wx" data-act="wclose" aria-label="Close">✕</button>
    <div class="wslide" role="group" aria-roledescription="slide" aria-label="${WR.i+1} of ${WR.slides.length}">${s.html}</div>
    ${s.summary?"":`<button class="wnav wprev" data-act="wprev" aria-label="Previous"></button><button class="wnav wnext" data-act="wnext" aria-label="Next"></button>`}`;
  $$(".wnum[data-count]", el).forEach(numEl=>{ const to = +numEl.dataset.count, t0 = performance.now(), dur = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1100;
    const step = t => { const k = dur ? Math.min(1,(t-t0)/dur) : 1; numEl.textContent = fmt(to*(1-Math.pow(1-k,3))); if(k<1) requestAnimationFrame(step); }; requestAnimationFrame(step); });
  if(!s.summary) WR.timer = setTimeout(()=>{ if(!WR.paused) nextSlide(); }, 7000);
}
const nextSlide = () => { if(WR.i < WR.slides.length-1){ WR.i++; showSlide(); } };
const prevSlide = () => { if(WR.i>0){ WR.i--; showSlide(); } };
document.addEventListener("keydown", e=>{ if($("#wrapped").hidden) return; if(e.key==="ArrowRight"||e.key===" ") { e.preventDefault(); nextSlide(); } if(e.key==="ArrowLeft") prevSlide(); if(e.key==="Escape") closeWrapped(); });

// Draw the summary as a 1080x1920 image for saving or sharing.
async function wrappedImage(){
  const st = WR.stats, c = document.createElement("canvas"); c.width = 1080; c.height = 1920; const x = c.getContext("2d");
  try{ await document.fonts.ready; }catch(e){}
  const g = x.createLinearGradient(0,0,1080,1920); g.addColorStop(0,"#121512"); g.addColorStop(1,"#121512"); x.fillStyle = g; x.fillRect(0,0,1080,1920);
  const serif = 'Literata, Georgia, serif', sans = '"JetBrains Mono", ui-monospace, monospace';
  x.fillStyle = "#F2EBDA"; x.font = `600 44px ${sans}`; x.fillText(`${S.profile.name?S.profile.name+"'s":"My"} ${st.y} in books`.toUpperCase(), 90, 170);
  x.font = `140px ${serif}`; x.fillText(`${st.books.length} books`, 90, 360);
  x.font = `600 54px ${sans}`; x.fillStyle = "#D9D3C3"; x.fillText(`${fmt(st.pages)} pages${st.avg?`  ·  ${pt(st.avg)} average`:""}`, 90, 450);
  let yy = 600;
  if(st.persona && PERSONAS[st.persona]){ x.fillStyle = "#FFB23E"; x.font = `600 40px ${sans}`; x.fillText("READING PERSONALITY", 90, yy); x.fillStyle = "#F2EBDA"; x.font = `84px ${serif}`; x.fillText(PERSONAS[st.persona][0], 90, yy+100); yy += 220; }
  if(st.lanes[0]){ x.fillStyle = "#FFB23E"; x.font = `600 40px ${sans}`; x.fillText("TOP GENRE", 90, yy); x.fillStyle = "#F2EBDA"; x.font = `84px ${serif}`; x.fillText(st.lanes[0][0], 90, yy+100); yy += 220; }
  if(st.top.length){ x.fillStyle = "#FFB23E"; x.font = `600 40px ${sans}`; x.fillText(`TOP ${Math.min(5,st.top.length)}`, 90, yy); yy += 40;
    st.top.slice(0,5).forEach((b,i)=>{ yy += 110; x.fillStyle = "#F2EBDA"; x.font = `64px ${serif}`; x.fillText(String(i+1), 90, yy);
      let t = b.t; x.font = `600 50px ${sans}`; while(x.measureText(t).width > 700 && t.length>3) t = t.slice(0,-2); if(t!==b.t) t = t.trim()+"…"; x.fillText(t, 180, yy); x.fillStyle = "#D9D3C3"; x.fillText(starTxt(b.r), 900, yy); }); }
  x.fillStyle = "#8B9384"; x.font = `500 36px ${sans}`; x.fillText("Made with Bookshelf", 90, 1830);
  return new Promise(res=>c.toBlob(res, "image/png"));
}
async function saveWrapped(share){
  const blob = await wrappedImage(); if(!blob){ toast("Couldn't make the image in this browser."); return; }
  const file = new File([blob], `bookshelf-${WR.y}-wrapped.png`, {type:"image/png"});
  if(share && navigator.canShare && navigator.canShare({files:[file]})){ navigator.share({files:[file], title:`My ${WR.y} in books`}).catch(()=>{}); return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 500); toast("Image saved.");
}

