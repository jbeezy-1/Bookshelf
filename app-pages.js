/* Bookshelf: My books, Browse, My taste, series tracker, clean up, book page, Quick-rate, scores and Profile. Loaded after app-discover.js. */
"use strict";
/* ---------- My books ---------- */
const UI = Object.assign({grid:false}, (()=>{ try{ return JSON.parse(localStorage.getItem("bookshelf-ui"))||{}; }catch(e){ return {}; } })());
const saveUI = () => { try{ localStorage.setItem("bookshelf-ui", JSON.stringify(UI)); }catch(e){} };
const viewToggle = () => `<div class="chips" role="group" aria-label="View"><button class="chip" data-grid="0" aria-pressed="${!UI.grid}">List</button><button class="chip" data-grid="1" aria-pressed="${UI.grid}">Covers</button></div>`;
const MB = {tab:"read", sort:"recent", onlySparse:false, fmt:"any", limit:50};
function renderMyBooks(){
  const groups = {read:[],reading:[],want:[],dnf:[],passed:[]};
  Object.entries(S.shelf).forEach(([id,e])=>{ const b=book(id); if(b && groups[e.st]) groups[e.st].push(b); });
  let list = groups[MB.tab] || [];
  if(MB.onlySparse) list = list.filter(isSparse);
  if(MB.fmt!=="any") list = list.filter(b=>(S.shelf[b.id]||{}).fmt===MB.fmt);
  const e = id => S.shelf[id] || {};
  const sorts = {recent:(a,b)=>String(e(b.id).fin||e(b.id).stop||e(b.id).at||"").localeCompare(String(e(a.id).fin||e(a.id).stop||e(a.id).at||"")), rating:(a,b)=>(e(b.id).r||0)-(e(a.id).r||0), fit:(a,b)=>fit(b.id).score-fit(a.id).score, title:(a,b)=>a.t.localeCompare(b.t), pages:(a,b)=>(a.p||0)-(b.p||0)};
  list.sort(sorts[MB.sort]||sorts.recent);
  const labels = {read:"Read",reading:"Reading",want:"Want to read",dnf:"Didn't finish",passed:"Not for me"};
  const sortOpts = MB.tab==="read" ? [["recent","Recently finished"],["rating","Your score"],["title","Title"],["pages","Shortest first"]] : [["recent","Recently added"],["fit","Best fit"],["title","Title"],["pages","Shortest first"]];
  if(!sortOpts.some(o=>o[0]===MB.sort)) MB.sort = sortOpts[0][0];
  $("#v-mybooks").innerHTML = `
  <div class="block"><div class="eyebrow">My books</div><h2>Your shelf</h2></div>
  <div class="resultbar"><div class="chips">${Object.keys(labels).map(k=>`<button class="chip" data-mbtab="${k}" aria-pressed="${MB.tab===k}">${labels[k]} (${groups[k].length})</button>`).join("")}</div>
    <div class="actions"><label class="ctrl" style="min-width:11rem"><span class="lbl">Sort</span><select id="mb-sort">${sortOpts.map(([v,l])=>`<option value="${v}"${MB.sort===v?" selected":""}>${l}</option>`).join("")}</select></label><label class="ctrl" style="min-width:9rem"><span class="lbl">Format</span><select id="mb-fmt"><option value="any">Any format</option>${Object.entries(FORMATS).map(([k,l])=>`<option value="${k}"${MB.fmt===k?" selected":""}>${l}</option>`).join("")}</select></label><button class="btn" data-act="addbook">Add a book</button></div></div>
  ${MB.tab==="want" && queue().length?`<div class="panel block" id="mb-queue"><div class="resultbar"><h3>Up Next</h3><span class="muted small">${queue().length} in order. Use the arrows to reorder; Skip sends one to the back.</span></div>
    ${queue().map((id,i,q)=>{ const b = book(id); return `<div class="qrow">${coverEl(b)}<span class="qt"><b>${i+1}. <a href="#book=${encodeURIComponent(id)}">${esc(b.t)}</a></b><br><span class="muted small">${esc(b.a)}${b.p?` · ${fmt(b.p)} pages`:""}${RATED.length?` · ${band(fit(id))} · ${pt(fit(id).pred)}`:""}</span></span><span class="qacts">${i>0?`<button class="btn quiet" data-act="qup" data-id="${id}" aria-label="Move up">↑</button>`:""}${i<q.length-1?`<button class="btn quiet" data-act="qdown" data-id="${id}" aria-label="Move down">↓</button>`:""}<button class="btn quiet" data-act="qremove" data-id="${id}" aria-label="Take out of Up Next">✕</button></span></div>`; }).join("")}</div>`:""}
  ${MB.onlySparse?`<p class="notice">Showing books that need quick details. <a href="#mybooks" data-act="allbooks">Show all</a></p>`:""}
  <div class="resultbar"><span class="muted small">${list.length} book${list.length===1?"":"s"}</span>${viewToggle()}</div>
  ${list.length?(UI.grid?`<div class="grid-covers">${list.slice(0,MB.limit).map(b=>tile(b)).join("")}</div>`:`<ul class="books">${list.slice(0,MB.limit).map(b=>bookCard(b,{ctx:"mb"})).join("")}</ul>`)+(list.length>MB.limit?`<button class="btn ghost" data-act="mbmore">Show more (${fmt(list.length-MB.limit)} left)</button>`:""):`<p class="empty">${MB.tab==="read"?"Books you finish go here. Tap “Add a book” to log ones you've already read.":MB.tab==="want"?"Your to-read list is empty. Add books from Discover or Browse.":MB.tab==="reading"?"Nothing in progress.":MB.tab==="dnf"?"Books you stop partway go here, with where you stopped. Open a book and tap “Didn't finish”.":"Books you pass on go here and stop showing up in recommendations."}</p>`}`;
}

/* ---------- Browse ---------- */
const BS = {q:"", lanes:[], len:"any", pace:"any", talk:"any", pov:"any", era:"any", series:"any", award:false, tags:[], sort:"fit", hideShelf:false, limit:60};
function browseMatches(b){
  const q = BS.q.trim().toLowerCase();
  if(q){ const hay = [b.t,b.a,b.sub,b.set,b.lane,ERAS[b.era]||"",b.hook,b.desc||"",b.series,...b.tags.map(t=>TAGS[t])].join(" ").toLowerCase(); if(!q.split(/\s+/).every(w=>hay.includes(w))) return false; }
  if(BS.lanes.length && !BS.lanes.includes(b.lane)) return false;
  if(!inLen(b.p, BS.len)) return false;
  if(BS.pace!=="any" && String(b.pace)!==BS.pace) return false;
  if(BS.talk!=="any" && String(b.talk)!==BS.talk) return false;
  if(BS.pov!=="any" && povClass(b)!==BS.pov) return false;
  if(BS.era!=="any" && b.era!==BS.era) return false;
  if(BS.series==="standalone" && b.series && !/stands alone/.test(b.series)) return false;
  if(BS.series==="series" && (!b.series || /stands alone/.test(b.series))) return false;
  if(BS.award && !b.aw) return false;
  if(BS.tags.length && !BS.tags.every(t=>b.tags.includes(t))) return false;
  if(BS.hideShelf && status(b.id)) return false;
  return true;
}
function browseSort(a,b){
  switch(BS.sort){
    case "pagesA": return (a.p||0)-(b.p||0); case "pagesD": return (b.p||0)-(a.p||0);
    case "yearD": return b.y-a.y; case "yearA": return a.y-b.y;
    case "title": return a.t.replace(/^(The|A|An) /,"").localeCompare(b.t.replace(/^(The|A|An) /,""));
    case "author": return lastName(a.a).localeCompare(lastName(b.a));
    default: return rank(b.id)-rank(a.id);
  }
}
function renderBrowseControls(){
  const sel = (id,label,opts,cur) => `<label class="ctrl"><span class="lbl">${label}</span><select id="${id}">${opts.map(([v,l])=>`<option value="${v}"${String(cur)===String(v)?" selected":""}>${l}</option>`).join("")}</select></label>`;
  const wide = window.matchMedia("(min-width: 760px)").matches;
  $("#v-browse").innerHTML = `
  <div class="block"><div class="eyebrow">Browse</div><h2>The whole catalog</h2><p class="lede">${fmt(CAT.length)} books, each described by hand: themes, pace, dialogue, narration, setting and more. Search by title, author, place or theme.</p></div>
  <input type="search" id="b-q" placeholder="Try “spy”, “Mars”, “Civil War”, “le Carré” or “twists”" value="${esc(BS.q)}" aria-label="Search the catalog">
  <details class="filterbox panel"${wide?" open":""}><summary>Filters and sorting <span class="muted small" id="b-active"></span></summary>
    <div class="controls">
      <div class="ctrl"><span class="lbl">Genres</span><div class="chips">${LANES.map(l=>`<button class="chip" data-blane="${l}" aria-pressed="${BS.lanes.includes(l)}">${l}</button>`).join("")}</div></div>
      <div class="selects">
        ${sel("b-sort","Sort by",[["fit","Best fit for you"],["pagesA","Shortest first"],["pagesD","Longest first"],["yearD","Newest first"],["yearA","Oldest first"],["title","Title A–Z"],["author","Author A–Z"]],BS.sort)}
        ${sel("b-len","Length",Object.entries(LENF).map(([k,v])=>[k,v[0]]),BS.len)}
        ${sel("b-pace","Pace",[["any","Any pace"],["3","Fast"],["2","Steady"],["1","Slow burn"]],BS.pace)}
        ${sel("b-talk","Dialogue",[["any","Any amount"],["1","Light"],["2","Moderate"],["3","Heavy"]],BS.talk)}
        ${sel("b-pov","Narration",[["any","Any"],["first","First person or memoir"],["third","Third person or reported"],["other","Other voices"]],BS.pov)}
        ${sel("b-era","Setting era",[["any","Any era"],...Object.entries(ERAS)],BS.era)}
        ${sel("b-series","Series",[["any","Either"],["standalone","Standalone"],["series","Series starter or entry"]],BS.series)}
      </div>
      <div class="ctrl"><span class="lbl">Themes (match all)</span><div class="chips">${Object.keys(TAGS).map(t=>`<button class="chip" data-btag="${t}" aria-pressed="${BS.tags.includes(t)}">${esc(TAGS[t])}</button>`).join("")}</div></div>
      <div class="resultbar"><span class="actions"><label class="check"><input type="checkbox" id="b-award"${BS.award?" checked":""}> Award winners only</label><label class="check"><input type="checkbox" id="b-hide"${BS.hideShelf?" checked":""}> Hide books already on my shelf</label></span><button class="btn ghost" data-act="bclear">Clear filters</button></div>
    </div>
  </details>
  <div id="b-results" class="block"></div>`;
}
function renderBrowseResults(){
  let list = CAT.filter(browseMatches).sort(browseSort);
  if(BS.sort==="fit" && !BS.q.trim()) list = diversify(list, x=>x, BS.tags.length ? 0 : FAM_CAP);
  const n = ["len","pace","talk","pov","era","series"].filter(k=>BS[k]!=="any").length + BS.lanes.length + BS.tags.length + (BS.award?1:0) + (BS.hideShelf?1:0);
  const a = $("#b-active"); if(a) a.textContent = n ? `· ${n} active` : "";
  const el = $("#b-results"); if(!el) return;
  el.innerHTML = `<div class="resultbar"><h3>${fmt(list.length)} book${list.length===1?"":"s"}</h3><span class="muted small">Each number is the score you'd likely give it, out of 100.</span></div>
    <div class="resultbar"><span></span>${viewToggle()}</div>
    ${list.length?(UI.grid?`<div class="grid-covers">${list.slice(0,BS.limit).map(b=>tile(b)).join("")}</div>`:`<ul class="books">${list.slice(0,BS.limit).map(b=>bookCard(b,{ctx:"br"})).join("")}</ul>`):`<p class="empty">No books match. <button class="btn ghost" data-act="bclear">Clear filters</button></p>`}
    ${list.length>BS.limit?`<button class="btn ghost" data-act="bmore">Show more (${fmt(list.length-BS.limit)} left)</button>`:""}`;
}

/* ---------- Taste ---------- */
function scatter(){
  const host = $("#t-scatter"); if(!host) return;
  const pts = RATED.filter(b=>b.p); if(!pts.length){ host.innerHTML = `<p class="muted small">No page counts yet.</p>`; return; }
  const W = Math.max(300, host.clientWidth||600), H = 260, m = {l:40,r:14,t:14,b:38};
  const maxP = Math.max(600, Math.ceil(Math.max(...pts.map(b=>b.p))/250)*250);
  const x = p => m.l + p/maxP*(W-m.l-m.r), y = r => m.t + (5.25-r)/(5.25-0.25)*(H-m.t-m.b);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Pages against your rating">`;
  [1,2,3,4,5].forEach(v=>{ s += `<line x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rule)"/><text x="${m.l-8}" y="${y(v)+4}" text-anchor="end" font-size="12">${v*20}</text>`; });
  for(let v=250; v<=maxP; v+=250) s += `<text x="${x(v)}" y="${H-m.b+18}" text-anchor="middle" font-size="12">${v}</text>`;
  s += `<text x="${(W+m.l)/2}" y="${H-4}" text-anchor="middle" font-size="12">pages</text>`;
  pts.forEach(b=>{ s += `<circle cx="${x(b.p)}" cy="${y(b.r)}" r="6.5" fill="var(--accent)" stroke="var(--card)" stroke-width="2" data-tip="${esc(b.t)} · ${b.p} pages · ${starTxt(b.r)}" tabindex="0"/>`; });
  host.innerHTML = s + "</svg>";
}
function renderTaste(){
  if(RATED.length<3){ $("#v-taste").innerHTML = `<div class="block"><div class="eyebrow">My taste</div><h2>Your patterns show up here</h2><p class="empty">Rate at least three books you've read. With ten or more, the charts get genuinely telling.</p><div class="actions"><button class="btn" data-act="addbook">Add a book you've read</button></div></div>`; return; }
  const ref = TP.raw;
  const tagRows = Object.entries(TP.aff).filter(([,v])=>v.n>=2).sort((a,b)=>b[1].avg-a[1].avg||b[1].n-a[1].n).map(([t,v])=>({label:TAGS[t]||t, v:v.avg, n:v.n, bold:PREFS.hooks.includes(t)}));
  const months = []; const now = new Date(); for(let i=11;i>=0;i--){ const d=new Date(now.getFullYear(), now.getMonth()-i, 1); months.push([dayStr(d).slice(0,7), d.toLocaleDateString("en-US",{month:"short"})+" '"+String(d.getFullYear()).slice(2)]); }
  const read = readBooks();
  const perMonth = months.map(([k,l])=>({label:l, v:read.filter(b=>b.fin&&b.fin.startsWith(k)).length}));
  const dec = {}; read.forEach(b=>{ if(b.y){ const d=b.y<1900?"Before 1900":Math.floor(b.y/10)*10+"s"; dec[d]=(dec[d]||0)+1; } });
  $("#v-taste").innerHTML = `
  <p><a class="btn ghost" href="#year">Your ${new Date().getFullYear()} in books</a></p>
  <div class="block"><div class="eyebrow">My taste</div><h2>What ${RATED.length} ratings say</h2>
    <p class="lede">Patterns in your reading, then charts that compare groups of books you've rated. In those, the dashed line is your average of ${pt(ref)}. The number of books sits beside every average, since small groups swing easily.</p></div>
  ${stFindingsPanel()}
  ${stRecordsPanel()}
  <div class="panel block"><h3>Your scores over time</h3><div id="st-time"></div></div>
  <div class="panel block"><h3>This year vs. last year</h3><div id="st-race"></div></div>
  <div class="grid2">
    ${stBetsPanel()}
    ${stLiftPanel()}
    ${stShiftPanel()}
    ${stTonePanel()}
    ${stRhythmPanel()}
    ${stSpeedPanel()}
    ${stPilePanel()}
    ${stQuitPanel()}
    ${stAuthorsPanel()}
    ${stSeriesPanel()}
    ${stHistPanel()}
    ${stAgePanel()}
    ${stPlacesPanel()}
    ${stAwardsPanel()}
    ${stFriendsPanel()}
    <div class="panel block"><h3>Length vs. rating</h3><div id="t-scatter"></div></div>
    <div class="panel block"><h3>Books finished, last 12 months</h3>${hbars(perMonth,"")}</div>
    <div class="panel block"><h3>By genre</h3>${dotPlot(groupAvg(RATED,b=>b.lane,LANES),ref)}</div>
    <div class="panel block"><h3>By narration</h3>${dotPlot(groupAvg(RATED,b=>povClass(b)==="first"?"First person or memoir":povClass(b)==="third"?"Third person or reported":povClass(b)?"Other voices":null),ref)}</div>
    <div class="panel block"><h3>By pace</h3>${dotPlot(groupAvg(RATED,b=>b.pace?PACE[b.pace]:null,["Fast","Steady","Slow burn"]),ref)}</div>
    <div class="panel block"><h3>By dialogue</h3>${dotPlot(groupAvg(RATED,b=>b.talk?TALK[b.talk]:null,["Light","Moderate","Heavy"]),ref)}</div>
    <div class="panel block"><h3>By length</h3>${dotPlot(groupAvg(RATED,b=>b.p?LEN_BUCKETS[lenIdx(b.p)][0]:null,LEN_BUCKETS.map(x=>x[0])),ref)}</div>
    <div class="panel block"><h3>By setting era</h3>${dotPlot(groupAvg(RATED,b=>b.era?ERAS[b.era]:null,Object.values(ERAS)),ref)}</div>
    ${RATED.filter(b=>b.fmt).length>=2?`<div class="panel block"><h3>By format</h3>${dotPlot(groupAvg(RATED,b=>b.fmt?FORMATS[b.fmt]:null,Object.values(FORMATS)),ref)}</div>`:""}
    <div class="panel block"><h3>When they were published</h3>${hbars(Object.keys(dec).sort((a,b)=>(a.startsWith("Before")?"0":a).localeCompare(b.startsWith("Before")?"0":b)).map(d=>({label:d,v:dec[d]}))," books")}</div>
  </div>
  ${tagRows.length?`<div class="panel block"><h3>By theme</h3><p class="muted small">Themes in at least two of your rated books. Bold rows are the ones you said hook you.</p>${dotPlot(tagRows,ref)}</div>`:""}
  ${accuracyPanel()}
  ${dislikePanel()}
  ${heatmap()}
  ${tunedPanel()}
  <div class="panel block"><h3>How fit scores work</h3>
    <p>For each book, Bookshelf finds the books you've rated that are most like it (genre, themes, narration, pace, dialogue, length and era), averages your ratings of those with the closest counting most, and blends in how you rate each theme. Themes count by how rare they are: sharing "Heist or con" says more than sharing "Dark". Authors you've rated twice or more pull their other books toward how you rated them. Award winners get a small lift, mostly while you've rated only a few books. Books with the things you said hook you get a boost, and genres you didn't pick get a small penalty. Your favorites count extra. Once you've rated 15 books, the weights adjust to whatever best predicts your own ratings. Books you didn't finish or passed on count a little against books very like them (but never for having lots of dialogue).</p>
    <p style="margin-top:.6rem">The number on each book is the score you'd likely give it, out of 100. Boosts and penalties are scaled to how spread out your own scores are. Traits you consistently score low (a theme, a length or a pace, never dialogue) count against similar books, and so do books you didn't finish or passed on. Books left on your list for six months, or skipped twice in Up Next, stop counting in a book's favor. From 8 scores on, Bookshelf checks itself against your real scores, corrects any steady lean, and learns how much more your recent scores should count than old ones.</p></div>`;
  scatter(); stTimelineDraw(); stRaceDraw(); stFriendsDraw();
}

function accuracyPanel(){
  if(RATED.length<8) return `<div class="panel block"><h3>How accurate are your predictions?</h3><p class="muted small">After 8 scores, Bookshelf tests itself against your real scores and shows how close it gets. ${8-RATED.length} to go.</p></div>`;
  const C = S.calib; if(!C) return `<div class="panel block"><h3>How accurate are your predictions?</h3><p class="muted small">Checking…</p></div>`;
  const maxV = 100, x = v => Math.max(0, Math.min(100, (v-40)/(maxV-40)*100)).toFixed(1);
  const hlTxt = C.hl===null ? "Your scores count the same no matter how old they are; your taste looks steady." : C.hl<=2 ? `Your recent scores matter a lot more: one from ${C.hl} year${C.hl===1?"":"s"} ago counts half as much. Your taste seems to be moving.` : `Older scores fade slowly: one from ${C.hl} years ago counts half as much.`;
  const c = C.cal, lean = c ? Math.round(c.shift*20) : 0;
  return `<div class="panel block"><h3>How accurate are your predictions?</h3>
    <p class="small">Usually within <b>${Math.round(C.mae)} points</b> of the score you actually gave${C.within10?`, and within 10 points ${Math.round(C.within10*100)}% of the time`:""}. Tested on your ${Math.min(C.n,120)} scores by hiding each one and predicting it from the rest.</p>
    ${C.bands.length>1?`<div class="chart">${C.bands.map(b=>`<div class="dotrow"><span class="lab">Predicted ${esc(b.label)}</span><span class="dottrack"><span class="ref" style="left:${x(b.pred)}%" title="Average prediction"></span><span class="dot" style="left:${x(b.act)}%" title="What you actually gave"></span></span><span class="val">you gave ${Math.round(b.act)} · ${b.n}</span></div>`).join("")}
      <div class="axis" aria-hidden="true"><span></span><div>${[40,55,70,85,100].map(v=>`<span>${v}</span>`).join("")}</div><span>avg · books</span></div></div>
      <p class="muted small">Dashed line: the average prediction in each band. Dot: what you actually gave those books. The closer they sit, the better calibrated.</p>`:""}
    <ul class="insights">
      ${c?`<li>Correction applied: ${Math.abs(lean)>=1?`predictions ran about ${Math.abs(lean)} point${Math.abs(lean)===1?"":"s"} ${lean>0?"low":"high"}, so they're nudged ${lean>0?"up":"down"}`:"no steady lean"}${Math.abs(c.slope-1)>=0.05?`, and ${c.slope<1?"strong predictions were too confident, so the top and bottom are pulled in":"the spread was too narrow, so it's widened"}`:""}. That cut the average miss from ${fmt1(C.maeRaw)} to ${fmt1(C.mae)} points.</li>`:`<li>No correction needed: predictions don't lean high or low for you.</li>`}
      <li>${hlTxt}</li></ul>
    ${C.misses.length?`<h3 style="margin-top:.8rem">Biggest misses</h3><p class="muted small">When the model is way off, it's often missing something about the book. Open one to tell Bookshelf why.</p>
      <ul class="insights">${C.misses.map(m=>{ const b = book(m.id); return b?`<li><a href="#book=${encodeURIComponent(m.id)}">${esc(b.t)}</a> <span class="muted">predicted ${m.p}, you gave ${m.r}</span></li>`:""; }).join("")}</ul>`:""}
    <div class="actions"><a class="btn ghost" href="#compare">Which did you like more?</a><a class="btn ghost" href="#scores">Edit your scores</a></div></div>`;
}
function dislikePanel(){
  const D = Object.entries(TP.dis||{}).filter(([,v])=>v.n>=2).sort((a,b)=>a[1].pen-b[1].pen).slice(0,6);
  if(!D.length) return "";
  return `<div class="panel block"><h3>What tends to miss for you</h3><p class="muted small">Traits you consistently score below your average. ${S.calib&&S.calib.dis?"Books with them are marked down a little, since that's shown to sharpen your predictions.":"For now they're only noted: testing on your scores, marking them down didn't make predictions more accurate yet. Bookshelf re-checks as you score more."} Dialogue level is never counted against a book.</p>
    <ul class="insights">${D.map(([k,v])=>`<li><b>${esc(featName(k))}</b> <span class="muted">${v.avg?`average ${pt(v.avg)} across ${v.n} books`:""}, about ${Math.max(1,Math.round(-v.pen*20))} point${Math.round(-v.pen*20)===1?"":"s"} off</span></li>`).join("")}</ul></div>`;
}
function tunedPanel(){
  if(RATED.length<15) return `<div class="panel block"><h3>Tuned to you</h3><p class="muted small">After 15 ratings, Bookshelf tests which details (themes, genre, pace, dialogue, length, narration, era) best predict your own ratings and reweights them for you. ${15-RATED.length} to go.</p></div>`;
  const T = S.tuned; if(!T) return `<div class="panel block"><h3>Tuned to you</h3><p class="muted small">Working it out…</p></div>`;
  const names = {tags:"Shared themes", lane:"Genre", pace:"Pace", talk:"Dialogue level", length:"Length", pov:"Narration", era:"Setting era"};
  if(!T.weights) return `<div class="panel block"><h3>Tuned to you</h3><p class="small">Tested on your ${T.n} ratings, the standard weights already predict you best, so nothing changed.</p></div>`;
  const rows = Object.keys(MODEL.weights).map(k=>{ const m = T.weights[k]/MODEL.weights[k]; return {k, m}; }).filter(x=>Math.abs(x.m-1)>0.01);
  const say = m => m===0 ? "ignored for you" : m<1 ? "counts half as much" : m>=3 ? "counts 3× as much" : "counts twice as much";
  return `<div class="panel block"><h3>Tuned to you</h3><p class="small">Tested on your ${T.n} ratings (hiding each one and predicting it from the rest), these changes made predictions more accurate: off by ${fmt1(T.after*20)} points on average instead of ${fmt1(T.before*20)}.</p>
    <ul class="insights">${rows.map(x=>`<li><b>${names[x.k]}</b> ${say(x.m)}.</li>`).join("")}</ul><p class="muted small">It re-checks every time you rate 5 more books.</p></div>`;
}

/* ---------- reading calendar ---------- */
function heatmap(){
  const days = 371, end = new Date(); end.setHours(12,0,0,0);
  const start = new Date(end); start.setDate(start.getDate() - days + 1); start.setDate(start.getDate() - start.getDay());
  const fins = {}; readBooks().forEach(b=>{ if(b.fin) fins[b.fin] = (fins[b.fin]||[]).concat(b.t); });
  const cells = []; let active = 0, streak = 0, best = 0, run = 0, pages = 0;
  const now = dayStr(end);
  for(let d = new Date(start); d <= end; d.setDate(d.getDate()+1)){
    const k = dayStr(d), n = S.log[k]||0, f = fins[k];
    const lvl = n>=60?4:n>=30?3:n>=10?2:(n>0||f)?1:0;
    if(lvl){ active++; run++; best = Math.max(best, run); } else if(k!==now) run = 0; // today isn't over, so an empty today doesn't end a streak
    pages += n;
    cells.push(`<i class="h${lvl}" title="${dateTxt(k)}${n?`: ${n} pages`:""}${f?` · finished ${esc(f.join(", "))}`:""}"></i>`);
  }
  streak = run;
  const hasData = Object.keys(S.log).length || Object.keys(fins).length;
  if(!hasData) return "";
  return `<div class="panel block"><h3>Your reading days</h3>
    <p class="muted small">Each square is a day: darker means more pages, logged when you update a book's page or progress. Days you finished a book count too.</p>
    <div class="heat" aria-label="Reading calendar, past year">${cells.join("")}</div>
    <div class="legend"><span>${active} reading day${active===1?"":"s"} in the past year</span><span>Current streak: ${streak} day${streak===1?"":"s"}</span><span>Longest streak: ${best}</span>${pages?`<span>${fmt(pages)} pages logged</span>`:""}</div></div>`;
}

/* ---------- Series tracker ---------- */
const SERP = {focus:null};
function renderSeries(){
  const stOf = id => status(id);
  let list = Object.entries(SERIES).map(([name, items])=>{
    const total = (()=>{ const m = /of (\d+)/.exec(items[0].b.series||""); return m ? +m[1] : null; })();
    const read = items.filter(x=>stOf(x.b.id)==="read").length, any = items.some(x=>stOf(x.b.id));
    const nx = seriesNext().find(x=>x.name===name);
    return {name, items, total, read, any, nx};
  }).filter(x=>x.any || x.name===SERP.focus);
  list.sort((a,b)=>(b.name===SERP.focus)-(a.name===SERP.focus) || ((b.read>0 && b.read<b.items.length)-(a.read>0 && a.read<a.items.length)) || b.read-a.read || a.name.localeCompare(b.name));
  const lbl = {read:"Read",reading:"Reading",want:"On your list",dnf:"Didn't finish",passed:"Not for me"};
  $("#v-series").innerHTML = `<div class="block"><div class="eyebrow">Series tracker</div><h2>Your series</h2>
    <p class="lede">Every series you've started or saved a book from. Numbers come from the catalog, which may not have every book in a long series.</p></div>
    ${list.length?list.map(x=>`<div class="panel block" id="ser-${esc(slug(x.name))}"><div class="resultbar"><h3>${esc(x.name)}</h3><span class="muted small">${x.read} read${x.total?` of ${x.total}`:` · ${x.items.length} in the catalog`}</span></div>
      <div class="progress"><i style="width:${Math.round(x.read/(x.total||x.items.length)*100)}%"></i></div>
      <div class="serlist">${x.items.map(it=>{ const s2 = stOf(it.b.id), e = entry(it.b.id)||{}; return `<button class="serit ${s2||"none"}" data-act="open" data-id="${it.b.id}"><b>#${it.k}</b> ${esc(it.b.t)} <span class="muted small">${s2?lbl[s2]+(s2==="read"&&e.r?` · ${starTxt(e.r)}`:""):""}</span></button>`; }).join("")}</div>
      ${x.nx?`<p class="small">Next up: <a href="#book=${encodeURIComponent(x.nx.b.id)}">${esc(x.nx.b.t)}</a>${x.nx.gap?` (#${x.nx.k})`:""}</p>`:x.read===x.items.length?`<p class="small muted">You've read every book from this series that's in the catalog.</p>`:""}</div>`).join(""):`<p class="empty">No series yet. Mark a book from a series as read or want-to-read and it shows up here.</p>`}`;
  if(SERP.focus){ const el = document.getElementById("ser-"+slug(SERP.focus)); SERP.focus = null; if(el) setTimeout(()=>el.scrollIntoView({block:"start"}), 30); }
}

/* ---------- Clean up ---------- */
function cleanupIssues(){
  const read = Object.entries(S.shelf).filter(([,e])=>e.st==="read").map(([id])=>book(id)).filter(Boolean);
  return {
    sugg: Object.entries(S.suggest).filter(([c,t])=>S.custom[c] && CATMAP[t]),
    nodate: read.filter(b=>!entry(b.id).fin),
    norate: read.filter(b=>!entry(b.id).r),
    nofmt: Object.entries(S.shelf).filter(([,e])=>["read","reading","dnf"].includes(e.st) && !e.fmt).map(([id])=>book(id)).filter(Boolean),
    // Books you scored furthest from your average teach the model the most, so they come first.
    sparse: Object.values(S.custom).filter(b=>status(b.id)==="read" && isSparse(b)).sort((a,c)=>Math.abs((entry(c.id).r||TP.raw||4)-(TP.raw||4))-Math.abs((entry(a.id).r||TP.raw||4)-(TP.raw||4)))
  };
}
function renderCleanup(){
  const I = cleanupIssues(), total = I.sugg.length + I.nodate.length + I.norate.length + I.nofmt.length + I.sparse.length;
  const row = (b, ctl) => `<div class="crow">${coverEl(b)}<span class="ct2"><b>${esc(b.t)}</b><br><span class="muted small">${esc(b.a)}</span></span><span class="cc">${ctl}</span></div>`;
  const sec = (title, why, items, f, max=25) => items.length ? `<div class="panel block"><div class="resultbar"><h3>${title}</h3><span class="muted small">${items.length}</span></div><p class="muted small">${why}</p>${items.slice(0,max).map(f).join("")}${items.length>max?`<p class="muted small">Showing ${max}. Fix these and the rest appear.</p>`:""}</div>` : "";
  $("#v-cleanup").innerHTML = `<div class="block"><div class="eyebrow">Clean up</div><h2>Tidy your shelf</h2><p class="lede">${total?`${total} thing${total===1?"":"s"} to look at. Each one makes your stats, year in review or recommendations more accurate.`:"Everything's in order. Nothing to fix."}</p></div>
  ${sec("Did you mean…?","These imported books look like catalog books under a slightly different title. Matching them gives you fit scores, covers and full details.", I.sugg, ([c,t])=>`<div class="crow">${coverEl(CATMAP[t])}<span class="ct2"><span class="muted small">You have</span> <b>${esc(S.custom[c].t)}</b> <span class="muted small">by ${esc(S.custom[c].a)}</span><br><span class="muted small">Catalog has</span> <b>${esc(CATMAP[t].t)}</b> <span class="muted small">by ${esc(CATMAP[t].a)}${CATMAP[t].y?`, ${CATMAP[t].y}`:""}</span></span><span class="cc"><button class="btn" data-act="sugyes" data-c="${esc(c)}">Same book</button><button class="btn quiet" data-act="sugno" data-c="${esc(c)}">Different</button></span></div>`)}
  ${(()=>{ const g = I.nodate.filter(b=>entry(b.id).gra); return g.length>=2 ? `<div class="notice">${g.length} of these have the date you added them on Goodreads. If that's roughly when you finished them, <button class="btn ghost" data-act="usegra">Use those dates</button> <span class="muted small">(you can still change any of them after)</span></div>` : ""; })()}
  ${sec("No finish date","Books only count toward your yearly goal, year in review and reading pace once they have a finish date. A rough guess is fine.", I.nodate, b=>row(b, `<input type="date" data-date="fin" data-id="${esc(b.id)}" aria-label="Finish date for ${esc(b.t)}"${entry(b.id).gra?` title="Added on Goodreads ${dateTxt(entry(b.id).gra)}"`:""}>${entry(b.id).gra?`<span class="muted small">Added on Goodreads ${dateTxt(entry(b.id).gra)}</span>`:""}`))}
  ${sec("Not rated","Scores are what recommendations learn from. Drag the slider or type a number out of 100.", I.norate, b=>row(b, ratingSelect(b.id, null, "data-rate", "Rating")))}
  ${sec("No format","Print, ebook or audiobook. Optional, but it feeds the format chart and your year in review.", I.nofmt, b=>row(b, `<div class="chips">${Object.entries(FORMATS).map(([k,l])=>`<button class="chip" data-fmt="${k}" data-id="${esc(b.id)}">${l}</button>`).join("")}</div>`))}
  ${I.sparse.length?`<div class="panel block"><div class="resultbar"><h3>Missing details</h3><span class="muted small">${I.sparse.length}</span></div><p class="muted small">Books from outside the catalog need a few quick details (genre, pace, themes) to count fully toward recommendations.</p><div class="actions"><button class="btn ghost" data-act="showsparse">Fill them in</button>${Object.values(S.custom).some(b=>!b.lane)?`<button class="btn ghost" data-act="olfill">Look up genres on Open Library</button>`:""}</div><p class="muted small" id="olfill-msg"></p></div>`:""}`;
}

/* ---------- Book page ---------- */
const libLinks = b => { const q = encodeURIComponent(`${b.t} ${String(b.a).split(/ & | and |,/)[0]}`);
  return [["Libby (library ebooks and audiobooks)",`https://libbyapp.com/search/query-${q}/page-1`],["WorldCat (find it at a library near you)",`https://search.worldcat.org/search?q=${q}`],["Bookshop.org (buy from indie bookstores)",`https://bookshop.org/search?keywords=${q}`],["Goodreads",`https://www.goodreads.com/search?q=${q}`]]; };
let FRIENDS_DATA = null;
async function loadFriends(){
  if(FRIENDS_DATA) return FRIENDS_DATA;
  const out = []; for(const f of Object.values(S.friends)){ try{ const F = cleanFriend(await unpack(f.code)); if(F) out.push(F); }catch(e){} }
  return FRIENDS_DATA = out;
}
// After you score a book Bookshelf predicted badly, show the miss and ask why. A confirmed reason feeds the model.
function missPanel(b, e){
  if(!(e && e.st==="read" && e.r && e.pr)) return "";
  const got = pt(e.r), diff = got - e.pr; if(Math.abs(diff) < 12) return "";
  const lower = diff < 0;
  const opts = feats(b).filter(k=>!(k.startsWith("len:") && !b.p)).slice(0,7);
  if(e.why) return `<div class="panel block miss"><h3>Predicted ${e.pr}, you gave ${got}</h3><p class="small">You said the reason was ${e.why==="other"?"something else":`<b>${esc(featName(e.why).toLowerCase())}</b>`}. ${e.why==="other"?"":`Books with it now count a little ${lower?"lower":"higher"} for you.`} <button class="btn quiet" data-why="" data-id="${esc(b.id)}">Change</button></p></div>`;
  const f = fit(b.id), near = (f.near||[]).find(x=>lower ? pt(x.r.r) > got+10 : pt(x.r.r) < got-10);
  const guess = lower ? opts.find(k=>TP.aff[k] && TP.aff[k].avg < (TP.raw||4)) : opts.find(k=>TP.aff[k] && TP.aff[k].avg > (TP.raw||4));
  return `<div class="panel block miss"><h3>Predicted ${e.pr}, you gave ${got}</h3>
    <p class="small">${lower?"Bookshelf expected you to like this more.":"You liked this more than Bookshelf expected."} ${near?`Its closest match among your books was <b>${esc(near.r.t)}</b>, which you scored ${pt(near.r.r)}. `:""}${guess?`Best guess at why: <b>${esc(featName(guess).toLowerCase())}</b>.`:""}</p>
    <p class="small">What made the difference? Tap one and Bookshelf will ${lower?"count it a little against":"give a little lift to"} books like it.</p>
    <div class="chips">${opts.map(k=>`<button class="chip${k===guess?" sugg":""}" data-why="${esc(k)}" data-id="${esc(b.id)}">${esc(featName(k))}</button>`).join("")}<button class="chip" data-why="other" data-id="${esc(b.id)}">Something else</button></div></div>`;
}
async function renderBook(id){
  const b = book(id), el = $("#v-book");
  if(!b){ el.innerHTML = `<div class="block"><h2>Book not found</h2><p class="lede">It may have been removed from the catalog.</p><p><a href="#home">Go home</a></p></div>`; return; }
  const s2 = status(id), e = entry(id)||{}, f = fit(id), sp = parseSeries(b.series);
  const like = diversify(CAT.filter(x=>x.id!==id && x.a!==b.a).map(x=>({x, k:similarity(x,b)})).sort((p,q)=>q.k-p.k).slice(0,40), y=>y.x).slice(0,10).map(y=>y.x);
  const byA = CAT.filter(x=>x.a===b.a && x.id!==id).sort((p,q)=>(p.y||0)-(q.y||0));
  const meta = [b.y?(b.y<0?-b.y+" BC":b.y):"", b.p?fmt(b.p)+" pages":"", b.lane?(b.sub?`${b.lane} · ${b.sub}`:b.lane):""].filter(Boolean).join(" · ");
  el.innerHTML = `<p><button class="btn quiet" data-act="back">← Back</button></p>
  <div class="bookhead">${coverEl(b).replace('class="cover"','class="cover xl"')}
    <div class="block" style="align-content:center">
      ${b.series?`<div class="eyebrow">${sp?`<a href="#series" data-act="seriespage" data-n="${esc(sp.name)}">${esc(b.series)}</a>`:esc(b.series)}</div>`:""}
      <h1>${esc(b.t)}</h1>
      <p class="lede" style="margin-top:0"><a href="#browse" data-act="author" data-a="${esc(b.a)}">${esc(b.a)}</a>${meta?` · ${esc(meta)}`:""}</p>
      ${(b.desc||b.hook)?`<p class="desc">${esc(b.desc||b.hook)}</p>`:""}
      <div class="actions">${scoreBadge(b)}<span class="small">${s2==="read"?(e.r?`You scored it ${starTxt(e.r)}.`:"You've read it. Score it below."):s2==="dnf"?`You stopped at ${e.pct||0}%.`:s2==="reading"?`You're ${e.pct||0}% through.`:RATED.length?`Predicted ${pt(f.pred)} for you${f.conf==="low"?" (best guess)":f.conf==="high"?" (confident)":""}.${percentile(f.pred)!==null&&percentile(f.pred)<=40?` About your top ${percentile(f.pred)}%.`:""}`:"Score a few books and you'll see a prediction here."}</span>
        <button class="btn ghost" data-act="sharebook" data-id="${esc(id)}">Share</button></div>
    </div></div>
  ${missPanel(b, e)}${trackBox(b)}${quickDetails(b)}
  ${(!s2||s2==="want"||s2==="passed")?`<div class="panel block"><h3>Why it could work</h3><ul class="why">${whyLines(b).map(l=>`<li>${esc(l)}</li>`).join("")}</ul>
    ${RATED.length?`<div class="near"><div class="eyebrow">Closest books you've read</div>${f.near.map(x=>`<div class="nearrow"><span>${esc(x.r.t)} <span class="muted">${starTxt(x.r.r)}</span></span><span class="bar"><i style="width:${Math.round(x.score*100)}%"></i></span><span class="muted small">${Math.round(x.score*100)}%</span></div>`).join("")}</div>`:""}</div>`:""}
  <div class="panel block"><h3>Details</h3>${statsGrid(b, e)}${b.tags.length?`<div>${b.tags.map(t=>TAGS[t]?`<button class="tag tagbtn${PREFS.hooks.includes(t)?" hook":""}" data-act="theme" data-t="${t}">${esc(TAGS[t])}</button>`:"").join("")}</div>`:""}</div>
  ${sp&&SERIES[sp.name]&&SERIES[sp.name].length>1?`<div class="block"><h2>${esc(sp.name)}</h2><div class="strip">${SERIES[sp.name].map(x=>tile(x.b)).join("")}</div></div>`:""}
  <div id="bk-friends"></div>
  ${like.length?`<div class="block"><h2>Most like this</h2><div class="strip">${like.map(x=>tile(x)).join("")}</div></div>`:""}
  ${byA.length?`<div class="block"><h2>More by ${esc(b.a)}</h2><div class="strip">${byA.map(x=>tile(x)).join("")}</div></div>`:""}
  <div class="panel block"><h3>Find it</h3><ul class="insights">${libLinks(b).map(([l,u])=>`<li><a href="${u}" target="_blank" rel="noopener noreferrer">${esc(l)}</a></li>`).join("")}</ul></div>`;
  if(Object.keys(S.friends).length){ const F = await loadFriends(); const hits = F.map(fr=>({fr, x:fr.books.find(y=>y.id===id)})).filter(h=>h.x); const box = $("#bk-friends");
    if(box && hits.length) box.innerHTML = `<div class="panel block"><h3>Your friends</h3><ul class="insights">${hits.map(h=>`<li><b>${esc(h.fr.name)}</b> ${h.x.r?`rated it ${starTxt(h.x.r)}`:"read it"}${h.x.fav?", one of their all-time favorites":""}.</li>`).join("")}</ul></div>`; }
}

/* ---------- Quick rate ---------- */
const QUICK = ["the-da-vinci-code--brown","gone-girl--flynn","the-girl-with-the-dragon-tattoo--larsson","the-silence-of-the-lambs--harris","jurassic-park--crichton","the-hunt-for-red-october--clancy","the-bourne-identity--ludlum","killing-floor--child","the-girl-on-the-train--hawkins","the-silent-patient--michaelides","the-firm--grisham","the-day-of-the-jackal--forsyth","the-spy-who-came-in-from-the-cold--carre","slow-horses--herron","i-am-pilgrim--hayes","and-then-there-were-none--christie","murder-on-the-orient-express--christie","the-thursday-murder-club--osman","the-martian--weir","project-hail-mary--weir","dune--herbert","ender-s-game--card","red-rising--brown","nineteen-eighty-four--orwell","the-hitchhiker-s-guide-to-the-galaxy--adams","ready-player-one--cline","dark-matter--crouch","the-three-body-problem--liu","the-handmaid-s-tale--atwood","fahrenheit-451--bradbury","the-hobbit--tolkien","the-fellowship-of-the-ring--tolkien","a-game-of-thrones--martin","the-name-of-the-wind--rothfuss","the-way-of-kings--sanderson","the-lies-of-locke-lamora--lynch","to-kill-a-mockingbird--lee","the-great-gatsby--fitzgerald","the-kite-runner--hosseini","where-the-crawdads-sing--owens","the-road--mccarthy","life-of-pi--martel","the-catcher-in-the-rye--salinger","the-midnight-library--haig","a-man-called-ove--backman","lessons-in-chemistry--garmus","all-the-light-we-cannot-see--doerr","the-nightingale--hannah","lonesome-dove--mcmurtry","the-help--stockett","shogun--clavell","the-shining--king","it--king","the-stand--king","sapiens--harari","unbroken--hillenbrand","into-thin-air--krakauer","educated--westover","the-boys-in-the-boat--brown","moneyball--lewis","born-a-crime--noah","the-devil-in-the-white-city--larson","in-cold-blood--capote","outliers--gladwell","atomic-habits--clear","killers-of-the-flower-moon--grann",
  "outlander--gabaldon","the-notebook--sparks","me-before-you--moyes","it-ends-with-us--hoover","beach-read--henry","the-hating-game--thorne","red-white-and-royal-blue--mcquiston","the-love-hypothesis--hazelwood","fourth-wing--yarros","a-court-of-thorns-and-roses--maas","the-duke-and-i--quinn","one-day--nicholls",
  "the-hunger-games--collins","harry-potter-and-the-sorcerer-s-stone--rowling","the-fault-in-our-stars--green","divergent--roth","the-giver--lowry","the-outsiders--hinton","six-of-crows--bardugo","the-lightning-thief--riordan","a-good-girl-s-guide-to-murder--jackson","one-of-us-is-lying--mcmanus","the-hate-u-give--thomas","twilight--meyer",
  "dracula--stoker","frankenstein--shelley","the-haunting-of-hill-house--jackson","mexican-gothic--moreno-garcia","pet-sematary--king","world-war-z--brooks","bird-box--malerman","the-exorcist--blatty",
  "the-hound-of-the-baskervilles--doyle","the-big-sleep--chandler","in-the-woods--french","still-life--penny","the-name-of-the-wind--rothfuss","good-omens--pratchett","circe--miller","the-night-circus--morgenstern"].filter(id=>CATMAP[id]);
function renderRate(){
  const lanes = S.profile.lanes||[];
  const avail = QUICK.filter(id=>!status(id) && !S.rateSkip.includes(id)).map(book);
  // Your genres first, then the rest; each part takes turns across genres so the first screen isn't all thrillers.
  const left = spreadLanes(avail.filter(b=>lanes.includes(b.lane))).concat(spreadLanes(avail.filter(b=>!lanes.includes(b.lane))));
  const done = QUICK.filter(id=>status(id)==="read" && entry(id).r).length;
  const btn = (id,v,l) => `<button class="btn ghost" data-qr="${v}" data-id="${id}">${l}</button>`;
  $("#v-rate").innerHTML = `<div class="block"><div class="eyebrow">Quick start</div><h2>Rate books you've already read</h2>
    <p class="lede">Well-known books${lanes.length?", your genres first":""}. Tap how you felt, or "Haven't read" to skip. You can fine-tune any score later (More → Edit your scores). About ten ratings is enough to make your recommendations personal. You have ${RATED.length} rating${RATED.length===1?"":"s"} so far.</p></div>
    ${RATED.length>=10?`<p class="notice">That's plenty to work with. <a href="#discover">See your recommendations</a>, or keep going.</p>`:""}
    ${left.length?`<ul class="results qrlist">${left.slice(0,15).map(b=>`<li><span style="display:flex;gap:.7rem;align-items:center;min-width:0">${coverEl(b)}<span><b>${esc(b.t)}</b><br><span class="muted small">${esc(b.a)} · ${esc(b.lane)}</span></span></span>
      <span class="acts">${btn(b.id,5,"Loved it · 100")}${btn(b.id,4,"Liked it · 80")}${btn(b.id,3,"It was OK · 60")}${btn(b.id,2,"Didn't like it · 40")}${btn(b.id,1,"Hated it · 20")}<button class="btn quiet" data-qr="skip" data-id="${b.id}">Haven't read</button></span></li>`).join("")}</ul>`:`<p class="empty">You've been through the whole quick list${done?` and rated ${done}`:""}. Add more with “Add a book”.</p>`}
    <div class="actions"><a class="btn" href="#home">Done</a></div>`;
}

/* ---------- Which did you like more? ---------- */
// Two books you scored close together. Pick the better one; if your scores disagree with your pick, both move a little.
let CMP = null;
const cmpKey = (a,b) => [a,b].sort().join("|");
function pickPair(){
  const R = RATED.filter(b=>book(b.id)), done = new Set(S.cmp), pairs = [];
  for(let i=0;i<R.length;i++) for(let j=i+1;j<R.length;j++){ const d = Math.abs(pt(R[i].r)-pt(R[j].r)); if(d<=8 && !done.has(cmpKey(R[i].id,R[j].id))) pairs.push({a:R[i], b:R[j], d}); }
  if(!pairs.length) return null;
  pairs.sort((x,y)=>x.d-y.d); const top = pairs.slice(0, Math.min(25, pairs.length)); const p = top[Math.floor(Math.random()*top.length)];
  return Math.random()<0.5 ? {a:p.a.id, b:p.b.id} : {a:p.b.id, b:p.a.id};
}
function cmpPick(side){
  if(!CMP || !CMP.a) return;
  const {a,b} = CMP; S.cmp.push(cmpKey(a,b)); S.cmp = S.cmp.slice(-400);
  let msg = "Skipped.";
  if(side==="a" || side==="b"){
    const w = side==="a"?a:b, l = side==="a"?b:a, pw = pt(S.shelf[w].r), pl = pt(S.shelf[l].r);
    if(pw<=pl){ const mv = Math.min(4, Math.ceil((pl-pw+2)/2)), nw = Math.min(100, pw+mv), nl = Math.max(1, pl-mv);
      S.shelf[w].r = nw/20; S.shelf[l].r = nl/20; msg = `Updated: ${book(w).t} ${pw} → ${nw}, ${book(l).t} ${pl} → ${nl}.`; }
    else msg = `That matches your scores (${pw} vs ${pl}). No change needed.`;
  }
  if(side==="tie") msg = "A tie. Scores left as they are.";
  CMP = {msg, n:(CMP.n||0)+1}; save(); changed();
}
function renderCompare(){
  const el = $("#v-compare");
  if(RATED.length<4){ el.innerHTML = `<div class="block"><div class="eyebrow">Sharpen your scores</div><h2>Which did you like more?</h2><p class="empty">Score at least four books first.</p></div>`; return; }
  if(!CMP || !CMP.a){ const p = pickPair(); CMP = p ? {...p, msg:CMP&&CMP.msg, n:CMP&&CMP.n||0} : {msg:CMP&&CMP.msg, none:true, n:CMP&&CMP.n||0}; }
  const card = (id, side) => { const b = book(id); return `<button class="cmpcard" data-cmp="${side}">${coverEl(b).replace('class="cover"','class="cover big"')}<span><b>${esc(b.t)}</b><br><span class="muted small">${esc(b.a)}</span></span><span class="muted small">You gave it ${pt(S.shelf[id].r)}</span></button>`; };
  el.innerHTML = `<div class="block"><div class="eyebrow">Sharpen your scores</div><h2>Which did you like more?</h2>
    <p class="lede">Two books you scored close together. Tap the one you enjoyed more. If your pick disagrees with your scores, both shift a few points. It's quick, and it makes your scores (and predictions) more precise.</p></div>
    ${CMP.msg?`<p class="notice small">${esc(CMP.msg)}</p>`:""}
    ${CMP.none?`<p class="empty">You've compared every close pair. Score more books, or come back after you've finished a few.</p>`:`<div class="cmpgrid">${card(CMP.a,"a")}<span class="vs">or</span>${card(CMP.b,"b")}</div>
    <div class="actions"><button class="btn ghost" data-cmp="tie">About the same</button><button class="btn quiet" data-cmp="skip">Skip this pair</button></div>`}
    <p class="muted small">${S.cmp.length} pair${S.cmp.length===1?"":"s"} compared so far. <a href="#scores">Edit your scores directly</a></p>`;
}

/* ---------- Edit your scores ---------- */
const SC = {q:"", sort:"score", order:null};
function renderScores(){
  const el = $("#v-scores");
  const read = readBooks();
  if(!SC.order){ const by = {score:(a,b)=>(b.r||0)-(a.r||0) || a.t.localeCompare(b.t), title:(a,b)=>a.t.replace(/^(The|A|An) /,"").localeCompare(b.t.replace(/^(The|A|An) /,"")), recent:(a,b)=>String(b.fin||b.at||"").localeCompare(String(a.fin||a.at||""))};
    SC.order = [...read].sort(by[SC.sort]||by.score).map(b=>b.id); }
  const q = SC.q.trim().toLowerCase();
  const rows = SC.order.map(id=>({...book(id), ...entry(id), id})).filter(b=>b.t && entry(b.id) && entry(b.id).st==="read" && (!q || (b.t+" "+b.a).toLowerCase().includes(q)));
  el.innerHTML = `<div class="block"><div class="eyebrow">Your scores</div><h2>Edit your scores</h2>
    <p class="lede">Every book you've finished, out of 100. Type a new number or use − and +. Changes save as you go and feed straight into your recommendations. Scores you brought over from stars were multiplied by 20 (4★ became 80).</p></div>
    <div class="resultbar"><input type="search" id="sc-q" placeholder="Find a book" value="${esc(SC.q)}" aria-label="Find a book" style="max-width:18rem">
      <label class="ctrl" style="min-width:11rem"><span class="lbl">Order</span><select id="sc-sort">${[["score","Highest score first"],["recent","Recently finished"],["title","Title"]].map(([v,l])=>`<option value="${v}"${SC.sort===v?" selected":""}>${l}</option>`).join("")}</select></label></div>
    <p class="muted small">${RATED.length} scored${read.length>RATED.length?` · ${read.length-RATED.length} without a score yet`:""}. <a href="#compare">Not sure? Try “Which did you like more?”</a></p>
    <div class="scorelist">${rows.map(b=>`<div class="scrow">${coverEl(b)}<span class="qt"><b><a href="#book=${encodeURIComponent(b.id)}">${esc(b.t)}</a></b><br><span class="muted small">${esc(b.a)}${b.fin?` · finished ${dateTxt(b.fin)}`:""}</span></span>
      <span class="scctl"><button class="btn quiet" data-adj="${esc(b.id)}" data-v="-1" aria-label="Lower by one">−</button><input type="number" min="1" max="100" step="1" inputmode="numeric" value="${b.r?pt(b.r):""}" placeholder="–" data-r100n="${esc(b.id)}" data-skind="r" aria-label="Score for ${esc(b.t)}"><button class="btn quiet" data-adj="${esc(b.id)}" data-v="1" aria-label="Raise by one">+</button></span></div>`).join("") || `<p class="empty">No books match.</p>`}</div>`;
}

/* ---------- Profile ---------- */
function renderProfile(){
  const P = S.profile;
  const customs = Object.values(S.custom);
  const missing = customs.filter(b=>["read","want","reading"].includes(status(b.id)));
  $("#v-profile").innerHTML = `
  <div class="block"><div class="eyebrow">Profile</div><h2>${P.name?esc(P.name):"Your settings"}</h2></div>
  <div class="grid2">
    <div class="panel block"><h3>Your preferences</h3>
      <label class="ctrl"><span class="lbl">Name</span><input type="text" id="p-name" value="${esc(P.name)}"></label>
      <div class="ctrl"><span class="lbl">Genres you enjoy</span><div class="chips">${LANES.map(l=>`<button class="chip" data-plane="${l}" aria-pressed="${P.lanes.includes(l)}">${l}</button>`).join("")}</div></div>
      <div class="ctrl"><span class="lbl">What hooks you (up to 4)</span><div class="chips">${HOOK_CHOICES.map(t=>`<button class="chip" data-phook="${t}" aria-pressed="${P.hooks.includes(t)}">${esc(TAGS[t])}</button>`).join("")}</div></div>
      <div class="ctrl"><span class="lbl">Book length</span><div class="chips">${[[null,"No preference"],["short","Shorter"],["medium","Middle"],["long","Long"]].map(([v,l])=>`<button class="chip" data-plen="${v}" aria-pressed="${P.length===v}">${l}</button>`).join("")}</div></div>
      <div class="ctrl"><span class="lbl">Series</span><div class="chips">${[["mix","Either"],["standalone","Standalones"],["series","Series"]].map(([v,l])=>`<button class="chip" data-pser="${v}" aria-pressed="${P.series===v}">${l}</button>`).join("")}</div></div>
      <p class="muted small">Favorites: ${P.favorites.map(book).filter(Boolean).map(b=>esc(b.t)).join(", ")||"none yet"}. Mark favorites from any book you've read.</p>
    </div>
    <div class="panel block"><h3>Import from Goodreads</h3>
      <p class="small">On goodreads.com (desktop), go to <b>My Books → Import and export → Export library</b>, download the CSV, then choose it here. Ratings, read dates, formats, reviews and shelves come across. Running it again is safe: books already on your shelf keep everything you've set, and only blank details get filled in.</p>
      <input type="file" accept=".csv,text/csv" data-grfile="1" aria-label="Goodreads export">
      <p class="muted small" data-grmsg="1">${esc(GRMSG)}</p>
      ${customs.some(b=>!b.lane)?`<button class="btn ghost" data-act="olfill">Look up genres on Open Library for ${customs.filter(b=>!b.lane).length} imported books</button><p class="muted small" id="olfill-msg"></p>`:""}
    </div>
    <div class="panel block" id="p-backup"><h3>Back up and move devices</h3>
      <p class="small">Your shelf is saved in this browser only. <b>Send to another device</b> makes a link that carries your whole shelf to your phone or another computer. A backup file does the same and is a good safety net.</p>
      <p class="muted small">${S.lastBackup?`Last backup or device link: ${dateTxt(S.lastBackup)}.`:"No backup yet."} ${PERSIST===true?"This browser has agreed to keep your shelf permanently.":PERSIST===false?"This browser may clear its saved data if space runs low or you stay away a long time, so keep a backup.":""}</p>
      ${IOS && !STANDALONE?`<p class="notice small">On iPhone, add Bookshelf to your Home Screen (Share → Add to Home Screen) so Safari doesn't erase it after a week away.</p>`:""}
      <div class="actions"><button class="btn" data-act="mktransfer">Send to another device</button><button class="btn ghost" data-act="backup">Download backup</button><label class="btn ghost" style="cursor:pointer">Restore backup<input type="file" accept=".json,application/json" data-restore="1" hidden></label>${INSTALL && !STANDALONE?`<button class="btn ghost" data-act="install">Install as an app</button>`:""}</div>
      ${linkPanel("transfer")}
      <p class="muted small" id="restore-msg"></p>
    </div>
    <div class="panel block" id="p-friends"><h3>Friends</h3>
      <p class="small">Make a link with the books you've read and your ratings, then text it to a friend. They'll see your favorites they haven't read and a taste match score. Your notes, dates and reading list aren't included, and nothing is uploaded anywhere.</p>
      <div class="actions"><button class="btn" data-act="mkfriend"${readBooks().length?"":" disabled"}>Make my share link</button>${readBooks().length?"":`<span class="muted small">Mark a few books as read first.</span>`}</div>
      ${linkPanel("friend")}
      ${Object.keys(S.friends).length?`<div class="block"><span class="lbl eyebrow">Saved on this device</span>${Object.entries(S.friends).map(([k,f])=>`<div class="resultbar"><span><b>${esc(f.name)}</b> <span class="muted small">shared ${dateTxt(f.at)}</span></span><span class="actions"><button class="btn ghost" data-act="fropen" data-k="${esc(k)}">Compare</button><button class="btn quiet" data-act="frdel" data-k="${esc(k)}">Remove</button></span></div>`).join("")}</div>`:`<p class="muted small">When a friend sends you their link, open it and you can save it here to compare again later.</p>`}
    </div>
    <div class="panel block"><h3>Books not in the catalog</h3>
      ${missing.length?`<p class="small">${missing.length} book${missing.length>1?"s on your shelf aren't":" on your shelf isn't"} in the Bookshelf catalog. Copy the list and send it to whoever runs this site so they can be added with full details.</p>
      <div class="actions"><button class="btn ghost" data-act="copymissing">Copy list</button></div>
      <textarea id="missing-list" readonly rows="4">${esc(missing.map(b=>`${b.t} — ${b.a}`).join("\n"))}</textarea>`:`<p class="muted small">Every book on your shelf is in the catalog.</p>`}
      ${(()=>{ try{ return localStorage.getItem("bookshelf-owner"); }catch(e){ return null; } })()?`<p class="muted small"><a href="editor.html">Open the catalog editor</a> to add books.</p>`:""}
    </div>
  </div>
  <div class="panel block"><h3>About Bookshelf</h3>
    <div class="ctrl"><span class="lbl">Book covers</span><div class="chips"><button class="chip" data-covers="on" aria-pressed="${coversOn()}">Real covers from Open Library</button><button class="chip" data-covers="off" aria-pressed="${!coversOn()}">Generated covers only</button></div>
      <p class="muted small">Real covers are looked up on Open Library (openlibrary.org) the first time a book appears, then remembered on this device. Only the book's title and author are sent, never anything about you or your shelf.</p></div>
    <p class="small">Recommendations come from a catalog of ${fmt(CAT.length)} books, each described by hand with its themes, pace, dialogue level, narration, setting and era. Books you add that aren't in the catalog get basic details from Open Library, which you can complete with a few quick taps. Nothing you enter leaves this device. The only outside requests go to Open Library: cover images (unless you turn them off above) and searches when you look up a book that isn't in the catalog. Page counts are approximate and vary by edition.</p>
    <div class="actions"><button class="btn quiet" data-act="redo">Redo the setup questions</button><button class="btn quiet" data-act="reset" id="reset-btn">Erase everything on this device</button></div>
  </div>`;
}

