/* Bookshelf: search, add-a-book, Goodreads import, routing, taps and keys, share and device links, and start-up.
   Loaded last; the app-*.js files and stats.js come first (see index.html). */
"use strict";
/* ---------- Search anywhere ---------- */
const SR = {q:"", sel:0, items:[]};
// Dialogs keep keyboard focus inside while open and hand it back to whatever opened them when they close.
let lastFocus = null;
const remember = () => { lastFocus = document.activeElement; };
const giveBack = () => { const f = lastFocus; lastFocus = null; if(f && f.isConnected && f.focus) f.focus(); };
document.addEventListener("keydown", e=>{
  if(e.key!=="Tab") return;
  const box = ["#search","#sheet"].map(s=>$(s)).find(x=>x && !x.hidden); if(!box) return;
  const els = [...box.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')].filter(x=>x.offsetParent!==null);
  if(!els.length) return; const first = els[0], last = els[els.length-1];
  if(!box.contains(document.activeElement)){ e.preventDefault(); first.focus(); return; }
  if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
  else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); }
});
function openSearch(){ remember(); $("#search").hidden=false; document.body.style.overflow="hidden"; renderSearch(); setTimeout(()=>{ const i=$("#s-q"); if(i){ i.focus(); i.select(); } }, 30); }
function closeSearch(){ $("#search").hidden=true; document.body.style.overflow=""; giveBack(); }
function renderSearch(){
  $("#search-inner").innerHTML = `<div class="resultbar"><h2>Search</h2><button class="btn quiet" data-act="closesearch">Close</button></div>
    <input type="search" id="s-q" placeholder="Title, author, series or theme" value="${esc(SR.q)}" aria-label="Search books, authors and series" autocomplete="off"><div id="s-res" class="sres"></div>`;
  renderSearchResults();
}
function renderSearchResults(){
  const el = $("#s-res"); if(!el) return;
  const q = SR.q.trim().toLowerCase(); SR.items = [];
  if(q.length<2){ el.innerHTML = `<p class="muted small">Search ${fmt(CAT.length)} catalog books and your own shelf. Press Enter to open the top result.</p>`; return; }
  const mine = Object.values(S.custom).filter(b=>status(b.id) && (b.t+" "+b.a).toLowerCase().includes(q));
  const books = mine.concat(searchCatalog(q, 10)).slice(0,10);
  const authors = {}; CAT.forEach(b=>{ if(b.a.toLowerCase().includes(q)) authors[b.a]=(authors[b.a]||0)+1; });
  const series = Object.keys(SERIES).filter(n=>n.toLowerCase().includes(q)).slice(0,5);
  const themes = Object.entries(TAGS).filter(([,l])=>l.toLowerCase().includes(q)).slice(0,4);
  let h = "";
  if(books.length){ h += `<h3>Books</h3>` + books.map(b=>{ SR.items.push({act:"open", id:b.id}); const s=status(b.id); return `<button data-act="open" data-id="${b.id}">${coverEl(b)}<span><b>${esc(b.t)}</b><br><span class="muted small">${esc(b.a)}${b.y?` · ${b.y<0?-b.y+" BC":b.y}`:""}${s?` · ${{read:"Read",reading:"Reading",want:"On your list",dnf:"Didn't finish",passed:"Not for me"}[s]}`:""}</span></span></button>`; }).join(""); }
  const al = Object.entries(authors).sort((a,b)=>b[1]-a[1]).slice(0,5);
  if(al.length){ h += `<h3>Authors</h3>` + al.map(([a,n])=>{ SR.items.push({act:"author", a}); return `<button data-act="author" data-a="${esc(a)}"><span><b>${esc(a)}</b> <span class="muted small">${n} book${n>1?"s":""}</span></span></button>`; }).join(""); }
  if(series.length){ h += `<h3>Series</h3>` + series.map(n=>{ SR.items.push({act:"seriespage", n}); return `<button data-act="seriespage" data-n="${esc(n)}"><span><b>${esc(n)}</b> <span class="muted small">${SERIES[n].length} in the catalog</span></span></button>`; }).join(""); }
  if(themes.length){ h += `<h3>Themes</h3>` + themes.map(([t,l])=>{ SR.items.push({act:"theme", t}); return `<button data-act="theme" data-t="${t}"><span><b>${esc(l)}</b> <span class="muted small">browse books with this theme</span></span></button>`; }).join(""); }
  el.innerHTML = h || `<p class="muted small">Nothing matches. Try “Add a book” to search Open Library.</p>`;
}
function openMore(){
  $("#search").hidden=false; document.body.style.overflow="hidden";
  const y = new Date().getFullYear(), th = S.profile.theme||"auto";
  $("#search-inner").innerHTML = `<div class="resultbar"><h2>More</h2><button class="btn quiet" data-act="closesearch">Close</button></div>
    <nav class="menu">
      <a href="#taste" data-act="closesearch">My taste <span class="muted">›</span></a>
      <a href="#year" data-act="closesearch">Your ${y} in books <span class="muted">›</span></a>
      <a href="#series" data-act="closesearch">Series tracker <span class="muted">›</span></a>
      <a href="#cleanup" data-act="closesearch">Clean up my data <span class="muted">›</span></a>
      <a href="#scores" data-act="closesearch">Edit your scores <span class="muted">›</span></a>
      <a href="#compare" data-act="closesearch">Which did you like more? <span class="muted">›</span></a>
      <a href="#rate" data-act="closesearch">Quick-rate books <span class="muted">›</span></a>
      <a href="#profile" data-act="closesearch">Profile, backup and friends <span class="muted">›</span></a>
      <button data-act="search">Search <span class="muted">›</span></button>
    </nav>
    <div class="ctrl"><span class="lbl">Appearance</span><div class="chips">${[["auto","Match my device"],["light","Light"],["dark","Dark"]].map(([v,l])=>`<button class="chip" data-theme="${v}" aria-pressed="${th===v}">${l}</button>`).join("")}</div></div>`;
}

/* ---------- Add-a-book sheet ---------- */
const SH = {q:"", ol:null, olq:"", olBusy:false, olErr:""};
function openSheet(q){ if($("#sheet").hidden) remember(); SH.q = q||""; SH.ol=null; SH.olErr=""; $("#sheet").hidden=false; document.body.style.overflow="hidden"; renderSheet(); setTimeout(()=>{ const i=$("#sh-q"); if(i) i.focus(); }, 30); }
function closeSheet(){ $("#sheet").hidden=true; document.body.style.overflow=""; giveBack(); }
function renderSheet(){
  $("#sheet-inner").innerHTML = `<div class="resultbar"><h2>Add a book</h2><button class="btn quiet" data-act="closesheet" aria-label="Close">Close</button></div>
    <input type="search" id="sh-q" placeholder="Title or author" value="${esc(SH.q)}" aria-label="Search for a book">
    <ul class="results" id="sh-results"></ul><div id="sh-ol"></div>`;
  renderSheetResults();
}
function shelfButtons(id){
  const s = status(id), b = (st,l) => `<button class="btn ${s===st?"":"ghost"}" data-st="${st}" data-id="${id}" data-sheet="1">${s===st?l+" ✓":l}</button>`;
  return b("want","Want")+b("reading","Reading")+b("read","Read");
}
function renderSheetResults(){
  const el = $("#sh-results"); if(!el) return;
  const res = searchCatalog(SH.q, 10);
  el.innerHTML = res.map(b=>`<li><span><b>${esc(b.t)}</b><br><span class="muted small">${esc(b.a)} · ${b.y<0?-b.y+" BC":b.y} · ${esc(b.lane)}</span></span><span class="acts">${shelfButtons(b.id)}</span></li>`).join("");
  const ol = $("#sh-ol");
  if(SH.q.trim().length<2){ ol.innerHTML = `<p class="muted small">Search ${fmt(CAT.length)} catalog books. If yours isn't here, you can search Open Library.</p>`; return; }
  let h = `<div class="resultbar" style="margin-top:.6rem"><span class="muted small">${res.length?"Not the one?":"Not in the catalog."}</span><button class="btn ghost" data-act="olsearch"${SH.olBusy?" disabled":""}>${SH.olBusy?"Searching…":"Search Open Library"}</button></div>`;
  if(SH.olErr) h += `<p class="notice">${esc(SH.olErr)}</p>`;
  if(SH.ol && SH.olq===SH.q) h += SH.ol.length ? `<ul class="results">${SH.ol.map((d,i)=>`<li><span><b>${esc(d.title)}</b><br><span class="muted small">${esc((d.author_name||["Unknown"])[0])}${d.first_publish_year?` · ${d.first_publish_year}`:""}${d.number_of_pages_median?` · ${d.number_of_pages_median} pages`:""}</span></span><span class="acts">${["want","reading","read"].map(st=>`<button class="btn ghost" data-olst="${st}" data-oli="${i}">${{want:"Want",reading:"Reading",read:"Read"}[st]}</button>`).join("")}</span></li>`).join("")}</ul>` : `<p class="muted small">Open Library found nothing for that search.</p>`;
  ol.innerHTML = h;
}
async function olSearch(){
  const q = SH.q.trim(); if(q.length<2) return;
  SH.olBusy = true; SH.olErr = ""; renderSheetResults();
  try{
    const r = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=key,title,author_name,first_publish_year,number_of_pages_median,subject&limit=8`);
    if(!r.ok) throw new Error("status "+r.status);
    const j = await r.json(); SH.ol = j.docs||[]; SH.olq = q;
  }catch(e){ SH.olErr = "Couldn't reach Open Library. Check your connection and try again."; SH.ol = null; }
  SH.olBusy = false; renderSheetResults();
}
function addFromOL(d, st){
  const dup = CATIDX[normT(d.title)+"|"+lastName((d.author_name||[""])[0])];
  if(dup){ addToShelf(dup.id, st); return; }
  const id = "ol-"+slug(d.title)+"--"+slug(lastName((d.author_name||[""])[0])||"x");
  if(!S.custom[id]){ const det = detailsFromSubjects(d.subject); S.custom[id] = {id, t:d.title, a:(d.author_name||["Unknown"])[0], lane:det.lane, sub:"", p:d.number_of_pages_median||null, y:d.first_publish_year||null, pov:null, era:null, talk:null, pace:null, series:"", tags:det.tags, hook:"", set:"", aw:"", cat:false, src:"openlibrary"}; }
  addToShelf(id, st);
}
function addToShelf(id, st){
  const e = S.shelf[id] || {};
  const patch = {st};
  if(st==="read" && !e.fin) patch.fin = today();
  if(st==="reading" && !e.start) patch.start = today();
  setEntry(id, patch);
  const b = book(id);
  toast(st==="read" ? `Added ${b.t}. Open it in My books to rate it.` : `Added ${b.t} to ${st==="want"?"your list":"Reading"}.`);
  if(!$("#sheet").hidden) renderSheetResults();
}

/* ---------- Goodreads import ---------- */
function parseCSV(text){
  const rows=[]; let row=[], f="", q=false;
  for(let i=0;i<text.length;i++){ const c=text[i];
    if(q){ if(c==='"'){ if(text[i+1]==='"'){ f+='"'; i++; } else q=false; } else f+=c; }
    else if(c==='"') q=true; else if(c===","){ row.push(f); f=""; }
    else if(c==="\n"||c==="\r"){ if(c==="\r"&&text[i+1]==="\n") i++; row.push(f); rows.push(row); row=[]; f=""; }
    else f+=c; }
  if(f||row.length){ row.push(f); rows.push(row); }
  return rows.filter(r=>r.length>1);
}
// Near-miss matching: same author, title off by a subtitle, an "&", an edition note or a typo or two.
function lev(a, b){ if(a===b) return 0; const m = a.length, n = b.length; if(!m||!n) return m||n; let prev = Array.from({length:n+1},(_,j)=>j);
  for(let i=1;i<=m;i++){ const cur=[i]; for(let j=1;j<=n;j++) cur[j] = Math.min(prev[j]+1, cur[j-1]+1, prev[j-1]+(a[i-1]===b[j-1]?0:1)); prev = cur; } return prev[n]; }
const BY_LAST = {}; CAT.forEach(b=>{ (BY_LAST[lastName(b.a)] ||= []).push(b); });
function fuzzyMatch(t, a){
  const T = normT(String(t).replace(/&/g," and ").replace(/\b(a novel|novel|unabridged|anniversary edition|deluxe edition)\b/gi,""));
  const pool = BY_LAST[lastName(a)] || []; let best = null;
  for(const c of pool){ const C = normT(c.t.replace(/&/g," and "));
    const d = lev(T, C), ok = d <= Math.max(2, Math.floor(Math.min(T.length, C.length)*0.15)) || (Math.min(T.length,C.length)>=6 && (T.startsWith(C) || C.startsWith(T)));
    if(ok && (!best || d < best.d)) best = {b:c, d}; }
  return best && best.b;
}
function importGoodreads(text){
  const rows = parseCSV(text); if(!rows.length) return null;
  const h = rows[0].map(x=>x.trim()), col = n => h.indexOf(n);
  if(["Title","Author","My Rating","Exclusive Shelf"].some(n=>col(n)<0)) return null;
  const num = v => { const x=parseFloat(v); return isFinite(x)?x:null; };
  let matched=0, added=0, n=0, kept=0;
  rows.slice(1).forEach(r=>{
    const t = r[col("Title")], a = r[col("Author")]; if(!t) return; n++;
    const shelf = r[col("Exclusive Shelf")], st = shelf==="read"?"read":shelf==="currently-reading"?"reading":shelf==="to-read"?"want":/^(dnf|did-not-finish|abandoned|didnt-finish|did-not-finish-dnf)$/i.test(shelf||"")?"dnf":null; if(!st) return;
    let b = CATIDX[normT(t)+"|"+lastName(a)] || null, guess = null;
    if(b) matched++;
    else {
      guess = fuzzyMatch(t, a);
      const id = "gr-"+slug(t)+"--"+slug(lastName(a)||"x");
      if(!S.custom[id]){ S.custom[id] = {id, t:t.replace(/\s*\(.*?#\d+.*?\)\s*$/,""), a, lane:null, sub:"", p:num(r[col("Number of Pages")]), y:num(r[col("Original Publication Year")])||num(r[col("Year Published")]), pov:null, era:null, talk:null, pace:null, series:"", tags:[], hook:"", set:"", aw:"", cat:false, src:"goodreads"}; added++; }
      b = S.custom[id];
      if(guess && !S.shelf[guess.id]) S.suggest[id] = guess.id;
    }
    const my = num(r[col("My Rating")]), dr = (r[col("Date Read")]||"").replace(/\//g,"-"), avg = num(r[col("Average Rating")]);
    if(avg && !b.cat) b.gr = avg;
    // Only fills gaps. A book already on this shelf keeps its status, rating, dates and notes; blanks get filled.
    const had = S.shelf[b.id], e = had ? {...had} : {at:today(), st};
    if(had) kept++;
    if(e.st==="read"){ if(my && !e.r) e.r = my; if(/^\d{4}-\d{2}-\d{2}$/.test(dr) && !e.fin) e.fin = dr; }
    if(e.st==="dnf" && my && !e.dr) e.dr = my;
    const bind = (r[col("Binding")]||"").toLowerCase();
    if(e.st!=="want" && !e.fmt && bind) e.fmt = /audio|audible|mp3|cd/.test(bind) ? "audio" : /kindle|ebook|e-book|nook|epub|digital/.test(bind) ? "ebook" : /hardcover|paperback|mass market|board|library binding|leather/.test(bind) ? "print" : undefined;
    if(!e.fmt) delete e.fmt;
    const reads = num(r[col("Read Count")]); if(reads>1 && !e.reads) e.reads = Math.min(99, reads);
    const dAdded = (r[col("Date Added")]||"").replace(/\//g,"-"); if(/^\d{4}-\d{2}-\d{2}$/.test(dAdded)){ if(!had) e.at = dAdded; if(!e.gra) e.gra = dAdded; }
    const rev = (r[col("My Review")]||"").replace(/<br\s*\/?>/gi,"\n").replace(/<[^>]+>/g,"").trim(); if(rev && !e.note) e.note = rev.slice(0,4000);
    const shelves = (r[col("Bookshelves")]||"").toLowerCase();
    if(!had && st==="read" && /(^|,\s*)(favou?rites?|all-time-favou?rites?|favou?rite-books|best-books)(\s*,|$)/.test(shelves) && !S.profile.favorites.includes(b.id)) S.profile.favorites.push(b.id);
    S.shelf[b.id] = e;
  });
  adoptCatalogBooks(); save(); changed();
  return {n, matched, added, kept, suggested:Object.keys(S.suggest).length};
}
async function olFill(){
  const todo = Object.values(S.custom).filter(b=>!b.lane).slice(0,150);
  const msg = $("#olfill-msg"); let done=0, filled=0;
  for(const b of todo){
    if(msg) msg.textContent = `Looking up ${done+1} of ${todo.length}…`;
    try{
      const r = await fetch(`https://openlibrary.org/search.json?title=${encodeURIComponent(b.t)}&author=${encodeURIComponent(b.a)}&fields=subject,number_of_pages_median,first_publish_year&limit=1`);
      const j = await r.json(); const d = (j.docs||[])[0];
      if(d){ const det = detailsFromSubjects(d.subject); if(det.lane){ b.lane = det.lane; filled++; } if(det.tags.length && !b.tags.length) b.tags = det.tags; if(!b.p && d.number_of_pages_median) b.p = d.number_of_pages_median; if(!b.y && d.first_publish_year) b.y = d.first_publish_year; }
    }catch(e){ if(msg) msg.textContent = "Open Library stopped responding. Try again later; what was found so far is saved."; break; }
    done++; if(done%10===0) save();
    await new Promise(res=>setTimeout(res, 350));
  }
  save(); changed(); toast(`Found genres for ${filled} of ${todo.length} books.`);
}

/* ---------- routing ---------- */
const VIEWS = ["home","discover","mybooks","browse","taste","profile","year","rate","series","cleanup","compare","scores"];
const dirty = new Set(VIEWS); let current = null;
const ALLVIEWS = ["onboard","home","discover","mybooks","browse","taste","profile","year","rate","series","cleanup","compare","scores","book","friend","incoming"];
function showOnly(v){ ALLVIEWS.forEach(k=>$("#v-"+k).hidden = k!==v); }
function show(v){
  v = v || "";
  if(v.startsWith("transfer=")){ current="incoming"; $("#topbar").hidden=true; $("#bottomnav").hidden=true; showOnly("incoming"); renderIncoming(v.slice(9)); window.scrollTo(0,0); return; }
  if(v.startsWith("friend=")){ current="friend"; $("#topbar").hidden=!S.profile.onboarded; $("#bottomnav").hidden=!S.profile.onboarded; showOnly("friend"); $$(".tabs a").forEach(a=>a.setAttribute("aria-current","false")); renderFriend(v.slice(7)); window.scrollTo(0,0); return; }
  if(v.startsWith("book=") && S.profile.onboarded){ current="book"; $("#topbar").hidden=false; $("#bottomnav").hidden=false; showOnly("book"); $$(".tabs a, .bottomnav [data-tab]").forEach(a=>a.setAttribute("aria-current","false")); renderBook(decodeURIComponent(v.slice(5))); window.scrollTo(0,0); return; }
  if(!S.profile.onboarded){ current="onboard"; $("#topbar").hidden=true; $("#bottomnav").hidden=true; showOnly("onboard"); renderOnboard(); return; }
  $("#topbar").hidden=false; $("#bottomnav").hidden=false;
  if(!VIEWS.includes(v)) v="home"; current=v;
  showOnly(v);
  const tabOf = {taste:"more", profile:"more", year:"more", series:"more", cleanup:"more", rate:"more", compare:"more", scores:"more"}[v] || v;
  if(v==="scores" && dirty.has(v)) SC.order = null;
  if(v==="compare") CMP = CMP && CMP.a ? CMP : null;
  $$(".tabs a").forEach(a=>a.setAttribute("aria-current", a.dataset.tab===v?"page":"false"));
  $$(".bottomnav [data-tab]").forEach(a=>a.setAttribute("aria-current", a.dataset.tab===tabOf?"page":"false"));
  if(dirty.has(v)) renderView(v);
  window.scrollTo(0,0);
}
function renderView(v){
  dirty.delete(v);
  if(v==="home"){ renderHome(); fitCases(); }
  if(v==="discover"){ if(!$("#f-results")) renderDiscoverControls(); else renderPremise(); renderDiscoverResults(); }
  if(v==="mybooks") renderMyBooks();
  if(v==="browse"){ if(!$("#b-results")) renderBrowseControls(); renderBrowseResults(); }
  if(v==="taste") renderTaste();
  if(v==="profile") renderProfile();
  if(v==="year") renderYear();
  if(v==="rate") renderRate();
  if(v==="series") renderSeries();
  if(v==="cleanup") renderCleanup();
  if(v==="compare") renderCompare();
  if(v==="scores") renderScores();
}
function changed(){
  recompute(); VIEWS.forEach(v=>dirty.add(v));
  if(current==="scores"){ dirty.delete("scores"); return; }   // keep the list steady while you edit
  const a = document.activeElement; if(a && (a.tagName==="TEXTAREA" || a.type==="range")) { dirty.delete(current); return; }
  if(current==="friend"){ renderFriend(location.hash.slice(8)); return; }
  if(current==="book"){ const y = window.scrollY; renderBook(decodeURIComponent(location.hash.slice(6))).then(()=>window.scrollTo(0,y)); return; }
  if(current && VIEWS.includes(current)) renderView(current);
}
window.addEventListener("hashchange", ()=>show(location.hash.slice(1)));
function openBook(id){
  const b = book(id); if(!b) return;
  location.hash = "book=" + encodeURIComponent(id); return;
  if(!b.cat || status(id)){ MB.tab = status(id)||"read"; MB.onlySparse=false; OPEN.add("mb:"+id); dirty.add("mybooks"); if(location.hash!=="#mybooks") location.hash="mybooks"; else renderView("mybooks"); }
  else { BS.q = b.t; Object.assign(BS,{lanes:[],len:"any",pace:"any",talk:"any",pov:"any",era:"any",series:"any",award:false,tags:[],hideShelf:false}); OPEN.add("br:"+id); $("#v-browse").innerHTML=""; dirty.add("browse"); if(location.hash!=="#browse") location.hash="browse"; else renderView("browse"); }
  setTimeout(()=>{ const d=document.querySelector(`[data-key$=":${CSS.escape(id)}"]`); if(d) d.scrollIntoView({block:"start"}); }, 40);
}

/* ---------- events ---------- */
const toggleIn = (arr, v, max) => { const i = arr.indexOf(v); if(i>=0) arr.splice(i,1); else if(!max || arr.length<max) arr.push(v); return arr; };
document.addEventListener("click", e=>{
  const t = e.target.closest("button,[data-act],a[data-act]"); if(!t) return;
  const d = t.dataset;
  // onboarding
  if(d.ob){
    if(d.ob==="next"){ if(OB.step===0){ const n=$("#ob-name"); if(n) S.profile.name = n.value.trim(); } OB.step++; save(); renderOnboard(); window.scrollTo(0,0); }
    if(d.ob==="back"){ OB.step=Math.max(0,OB.step-1); renderOnboard(); }
    if(d.ob==="done"){ S.profile.onboarded = true; save(); changed(); const back = OB.returnTo; OB.returnTo = null; if(back){ location.hash = back; } else if(RATED.length<5){ location.hash="rate"; } else { location.hash="home"; show("home"); } }
    if(d.ob==="restore"){ const i=document.createElement("input"); i.type="file"; i.accept=".json,application/json"; i.onchange=()=>restoreFile(i.files[0]); i.click(); }
    return;
  }
  if(d.oblane){ toggleIn(S.profile.lanes, d.oblane); t.setAttribute("aria-pressed", S.profile.lanes.includes(d.oblane)); save(); return; }
  if(d.obfav){ const id=d.obfav, P=S.profile; if(P.favorites.includes(id)){ toggleIn(P.favorites,id); if(S.shelf[id]&&S.shelf[id].r===5) delete S.shelf[id]; } else { P.favorites.push(id); S.shelf[id] = {...(S.shelf[id]||{at:today()}), st:"read", r:5}; } save(); recompute(); renderOnboard(); return; }
  // shelf status
  if(d.st!==undefined && d.id){
    const id=d.id, st=d.st||null;
    if(d.sheet){ addToShelf(id, st); return; }
    if(st===status(id) && st) return;
    if(st===null){ const b0 = snap(); setEntry(id,{st:null}); undoToast("Removed from your shelf.", b0); return; }
    const patch = {st}; const e=S.shelf[id]||{};
    if(st==="read" && !e.fin) patch.fin = today(); if(st==="reading" && !e.start) patch.start = today(); if(st==="dnf" && !e.stop) patch.stop = today();
    if(st==="read" && e.st==="reading"){ const b = book(id); if(b && b.p){ const cur = e.page ?? Math.round((e.pct||0)*b.p/100); logPages(b.p - cur); patch.page = b.p; patch.pct = 100; } }
    OPEN.add(($(`[data-key$=":${CSS.escape(id)}"]`)||{dataset:{}}).dataset.key);
    setEntry(id, patch);
    if(st==="read"){ const sn = seriesNextAfter(id), s2 = sn && status(sn.b.id);
      if(sn && (!s2 || s2==="want") && queueIdx(sn.b.id)<0){ if(!s2) S.shelf[sn.b.id] = {st:"want", at:today()}; qAdd(sn.b.id, true); save(); changed(); toast(`${sn.b.t} is next in the series, so it's at the top of Up Next.`); } }
    return;
  }
  if(d.olst){ const doc = SH.ol && SH.ol[+d.oli]; if(doc) addFromOL(doc, d.olst); return; }
  if(d.rclear){ const b0 = snap(); setScore(d.rclear, d.skind, null); undoToast("Score cleared.", b0); return; }
  if(d.why!==undefined && d.id){ setEntry(d.id, {why: d.why||null}); if(!d.why) return; toast(d.why==="other" ? "Thanks. Noted." : "Got it. Bookshelf will take that into account."); return; }
  if(d.cmp){ cmpPick(d.cmp); return; }
  if(d.adj){ const inp = t.parentElement.querySelector("[data-r100n]"); const cur = +(inp.value||70), v = Math.max(1, Math.min(100, cur + (+d.v))); inp.value = v; clearTimeout(adjT); adjT = setTimeout(()=>setScore(d.adj, "r", v), 450); return; }
  if(d.fmt && d.id){ const cur = (S.shelf[d.id]||{}).fmt; setEntry(d.id, {fmt: cur===d.fmt ? null : d.fmt}); return; }
  if(d.addp && d.id){ const b = book(d.id), e = S.shelf[d.id]||{}; if(b && b.p){ const cur = e.page ?? Math.round((e.pct||0)*b.p/100); setPage(d.id, cur + (+d.addp)); toast(`On page ${Math.min(b.p, cur + (+d.addp))} of ${b.p}.`); } return; }
  if(d.qd){ const b=book(d.id); let v=d.v; if(d.qd==="pace"||d.qd==="talk") v=+v; b[d.qd]=v; save(); changed(); return; }
  if(d.qtag){ const b=book(d.id); toggleIn(b.tags, d.qtag, 5); save(); changed(); return; }
  // discover
  if(d.preset){ applyPreset(FS.preset===d.preset && d.preset!=="best" ? "best" : d.preset); renderDiscoverControls(); renderDiscoverResults(); return; }
  if(d.mdrop!==undefined){ const f = parseMood(PQ.q).facets[+d.mdrop]; if(f){ PQ.q = dropMoodWords(PQ.q, f.src); PQ.all = false; const i = $("#p-q"); if(i) i.value = PQ.q; renderPremise(); } return; }
  if(d.pex){ PQ.q = d.pex; PQ.all = false; const i = $("#p-q"); if(i) i.value = d.pex; renderPremise(); return; }
  if(d.mood){ if(d.mood==="__clear"){ FS.moods = []; if(FS.preset==="best") FS.lanes = null; } else toggleMood(d.mood); renderDiscoverControls(); renderDiscoverResults(); return; }
  if(d.fmode){ FS.mode=d.fmode; FS.preset=""; if(d.fmode==="like" && !FS.like){ const r=readBooks()[0]; if(r) FS.like=r.id; } renderDiscoverControls(); renderDiscoverResults(); return; }
  if(d.flane){ const s=fLanes().slice(); toggleIn(s,d.flane); FS.lanes=s; FS.preset=""; t.setAttribute("aria-pressed", s.includes(d.flane)); renderDiscoverResults(); return; }
  if(d.fmust){ toggleIn(FS.must,d.fmust); FS.preset=""; FS.any=[]; FS.not=[]; t.setAttribute("aria-pressed", FS.must.includes(d.fmust)); renderDiscoverResults(); return; }
  // my books
  if(d.qr && d.id){ if(d.qr==="skip"){ S.rateSkip.push(d.id); save(); renderRate(); } else { setEntry(d.id, {st:"read", r:+d.qr}); } return; }
  if(d.grid!==undefined){ UI.grid = d.grid==="1"; saveUI(); if(current==="mybooks") renderMyBooks(); if(current==="browse") renderBrowseResults(); return; }
  if(d.act==="sugyes" && d.c){ const tid = S.suggest[d.c]; if(tid){ const b0 = snap(); mergeInto(d.c, tid); save(); changed(); undoToast("Matched.", b0); } return; }
  if(d.act==="usegra"){ let n=0; Object.values(S.shelf).forEach(e=>{ if(e.st==="read" && !e.fin && e.gra){ e.fin = e.gra; n++; } }); save(); changed(); toast(`Added ${n} finish dates.`); return; }
  if(d.act==="sugno" && d.c){ delete S.suggest[d.c]; save(); renderCleanup(); return; }
  if(d.year){ YEAR = +d.year; renderYear(); return; }
  if(d.mbtab){ MB.tab=d.mbtab; MB.onlySparse=false; MB.limit=50; renderMyBooks(); return; }
  // browse
  if(d.blane){ toggleIn(BS.lanes,d.blane); t.setAttribute("aria-pressed",BS.lanes.includes(d.blane)); BS.limit=60; renderBrowseResults(); return; }
  if(d.btag){ toggleIn(BS.tags,d.btag); t.setAttribute("aria-pressed",BS.tags.includes(d.btag)); BS.limit=60; renderBrowseResults(); return; }
  // profile
  if(d.plane){ toggleIn(S.profile.lanes,d.plane); save(); changed(); return; }
  if(d.phook){ toggleIn(S.profile.hooks,d.phook,4); save(); changed(); return; }
  if(d.plen!==undefined){ S.profile.length = d.plen==="null"?null:d.plen; save(); changed(); return; }
  if(d.theme){ S.profile.theme = d.theme; save(); applyTheme(); $$("button[data-theme]").forEach(x=>x.setAttribute("aria-pressed", x.dataset.theme===d.theme)); return; }
  if(d.covers){ S.profile.covers = d.covers==="off" ? "off" : "on"; save(); VIEWS.forEach(v=>dirty.add(v)); renderProfile(); return; }
  if(d.pser){ S.profile.series=d.pser; save(); changed(); return; }
  const act = d.act; if(!act) return;
  if(t.tagName==="A") e.preventDefault();
  const id = d.id;
  if(act==="search"){ openSearch(); return; }
  if(act==="more"){ openMore(); return; }
  if(act==="closesearch"){ closeSearch(); if(t.tagName==="A") location.hash = t.getAttribute("href").slice(1); return; }
  if(act==="author"){ closeSearch(); Object.assign(BS,{q:d.a,lanes:[],len:"any",pace:"any",talk:"any",pov:"any",era:"any",series:"any",award:false,tags:[],hideShelf:false,sort:"yearA",limit:60}); $("#v-browse").innerHTML=""; dirty.add("browse"); if(location.hash!=="#browse") location.hash="browse"; else renderView("browse"); return; }
  if(act==="theme"){ closeSearch(); Object.assign(BS,{q:"",lanes:[],len:"any",pace:"any",talk:"any",pov:"any",era:"any",series:"any",award:false,tags:[d.t],hideShelf:false,sort:"fit",limit:60}); $("#v-browse").innerHTML=""; dirty.add("browse"); if(location.hash!=="#browse") location.hash="browse"; else renderView("browse"); return; }
  if(act==="seriespage"){ closeSearch(); SERP.focus = d.n; dirty.add("series"); if(location.hash!=="#series") location.hash="series"; else renderView("series"); return; }
  if(act==="back"){ if(history.length>1) history.back(); else location.hash="home"; return; }
  if(act==="sharebook"){ const url = `${location.origin}${location.pathname}#book=${encodeURIComponent(d.id)}`, b = book(d.id);
    if(navigator.share) navigator.share({title:b.t, text:`${b.t} by ${b.a}`, url}).catch(()=>{}); else (navigator.clipboard?navigator.clipboard.writeText(url):Promise.reject()).then(()=>toast("Link copied.")).catch(()=>toast(url));
    return; }
  if(act==="addbook") openSheet();
  if(act==="closesheet") closeSheet();
  if(act==="olsearch") olSearch();
  if(act==="open"){ if(!$("#search").hidden) closeSearch(); if(!$("#sheet").hidden) closeSheet(); openBook(id); }
  if(act==="qall"){ MB.tab="want"; dirty.add("mybooks"); if(current!=="mybooks") location.hash="mybooks"; else renderMyBooks(); return; }
  if(act==="qadd"){ qAdd(id); save(); changed(); toast(`Added to Up Next (#${queueIdx(id)+1}).`); }
  if(act==="qtop"){ qAdd(id, true); save(); changed(); toast("It's at the top of Up Next."); }
  if(act==="qremove"){ qRemove(id); save(); changed(); }
  if(act==="qup"){ qMove(id, -1); save(); changed(); }
  if(act==="qdown"){ qMove(id, 1); save(); changed(); }
  if(act==="qskip"){ qSkip(id); save(); changed(); toast("Moved to the back of Up Next."); }
  if(act==="qwantadd"){ if(!status(id)) setEntry(id, {st:"want"}); qAdd(id); save(); changed(); toast("Added to your list and Up Next."); }
  if(act==="like"){ FS.mode="like"; FS.like=id; FS.lanes=[...LANES]; FS.preset=""; FS.must=[]; FS.hooksMin=0; FS.len="any"; FS.pace="any"; FS.series="any"; FS.award=false; $("#v-discover").innerHTML=""; dirty.add("discover"); location.hash="discover"; if(current==="discover") renderView("discover"); }
  if(act==="surprise"){ const l=findResults().slice(0,10); if(l.length) openBook(l[Math.floor(Math.random()*l.length)].b.id); }
  if(act==="pclear"){ PQ.q = ""; PQ.all = false; const i = $("#p-q"); if(i){ i.value = ""; i.focus(); } renderPremise(); }
  if(act==="pall"){ PQ.all = !PQ.all; renderPremise(); }
  if(act==="findall"){ FS.all=!FS.all; renderDiscoverResults(); }
  if(act==="bclear"){ Object.assign(BS,{q:"",lanes:[],len:"any",pace:"any",talk:"any",pov:"any",era:"any",series:"any",award:false,tags:[],hideShelf:false,limit:60}); renderBrowseControls(); renderBrowseResults(); }
  if(act==="bmore"){ BS.limit+=60; renderBrowseResults(); }
  if(act==="mbmore"){ MB.limit+=50; renderMyBooks(); }
  if(act==="showsparse"){ MB.tab="read"; MB.onlySparse=true; dirty.add("mybooks"); location.hash="mybooks"; if(current==="mybooks") renderMyBooks(); }
  if(act==="allbooks"){ MB.onlySparse=false; renderMyBooks(); }
  if(act==="backup") downloadBackup();
  if(act==="toastact"){ const f = toastFn; toastFn = null; $("#toast").hidden = true; if(f) f(); return; }
  if(act==="wplay") openWrapped(+d.y);
  if(act==="casemore"){ const c = t.previousElementSibling; if(c) c.classList.add("open"); t.hidden = true; }
  if(act==="wnext") nextSlide();
  if(act==="wprev") prevSlide();
  if(act==="wclose") closeWrapped();
  if(act==="wreplay"){ WR.i = 0; showSlide(); }
  if(act==="wsave") saveWrapped(false);
  if(act==="wshare") saveWrapped(true);
  if(act==="goaledit"){ GOALEDIT = true; renderHome(); const i=$("#goal-n"); if(i) i.focus(); }
  if(act==="goalsave"){ const n = Math.round(+($("#goal-n")||{}).value); if(n>=1 && n<=500){ (S.profile.goals ||= {})[new Date().getFullYear()] = n; GOALEDIT = false; save(); changed(); toast(`Goal set: ${n} books.`); } else toast("Pick a number from 1 to 500."); }
  if(act==="goaloff"){ if(S.profile.goals) delete S.profile.goals[new Date().getFullYear()]; GOALEDIT = false; S.hints["goal"+new Date().getFullYear()] = today(); save(); changed(); }
  if(act==="mktransfer") makeLink("transfer");
  if(act==="mkfriend") makeLink("friend");
  if(act==="gotransfer" || act==="gofriend"){ const kind = act==="gotransfer"?"transfer":"friend"; dirty.add("profile"); if(current!=="profile") location.hash="profile"; makeLink(kind); }
  if(act==="copylink"){ const ta=$("#link-text"); (navigator.clipboard?navigator.clipboard.writeText(LINK.url):Promise.reject()).then(()=>toast("Link copied.")).catch(()=>{ ta.select(); toast("Selected. Copy it with your keyboard or long-press."); }); }
  if(act==="sharelink"){ navigator.share({title: LINK.kind==="friend" ? `${S.profile.name||"My"} Bookshelf` : "My Bookshelf", text: LINK.kind==="friend" ? "Here's what I've been reading. Open it to compare tastes:" : "My Bookshelf, for my other device:", url: LINK.url}).catch(()=>{}); }
  if(act==="hint"){ S.hints[d.k] = today(); save(); renderView(current); }
  if(act==="install" && INSTALL){ INSTALL.prompt(); INSTALL.userChoice.finally(()=>{ INSTALL=null; dirty.add("home"); dirty.add("profile"); renderView(current); }); }
  if(act==="incancel"){ IN = null; clearHash(); show("home"); }
  if(act==="inmerge" && IN){ const b0 = snap(); mergeIncoming(); save(); recompute(); VIEWS.forEach(v=>dirty.add(v)); IN = null; clearHash(); show("home"); undoToast("Merged. Your shelf now includes the other device's books.", b0); }
  if(act==="inreplace" && IN){
    if(!t.dataset.armed){ t.dataset.armed="1"; t.textContent="Tap again to replace this shelf"; t.classList.remove("ghost"); return; }
    const b0 = snap(); S = IN; S.profile.onboarded = true; save(); recompute(); VIEWS.forEach(v=>dirty.add(v)); IN = null; clearHash(); show("home"); undoToast("Your shelf is here now.", b0, 12000); protect();
  }
  if(act==="frall" && FR){ FR.all = !FR.all; renderFriend(FR.code); }
  if(act==="frsave" && FR){ const k = slug(FR.name||"friend")+"-"+FR.date; S.friends[k] = {name:FR.name, at:FR.date||today(), code:FR.code}; save(); dirty.add("profile"); renderFriend(FR.code); toast(`Saved. Find ${FR.name} under Profile → Friends.`); }
  if(act==="frstart"){ OB.returnTo = location.hash.slice(1); OB.step = 0; clearHash(""); show(""); }
  if(act==="fropen"){ const f = S.friends[d.k]; if(f) location.hash = "friend="+f.code; }
  if(act==="frdel"){ delete S.friends[d.k]; save(); renderProfile(); }
  if(act==="olfill") olFill();
  if(act==="copymissing"){ const ta=$("#missing-list"); const txt=ta.value; (navigator.clipboard?navigator.clipboard.writeText(txt):Promise.reject()).then(()=>toast("Copied.")).catch(()=>{ ta.select(); toast("Selected. Copy it with your keyboard or long-press."); }); }
  if(act==="redo"){ S.profile.onboarded=false; OB.step=1; save(); show("onboard"); }
  if(act==="reset"){ if(t.dataset.armed){ const b0 = snap(); localStorage.removeItem(KEY); S = blank(); OB={step:0,q:""}; recompute(); location.hash=""; show(""); undoToast("Erased everything on this device.", b0, 15000); } else { t.dataset.armed="1"; t.textContent="Tap again to erase everything"; t.classList.remove("quiet"); setTimeout(()=>{ if(t.isConnected){ delete t.dataset.armed; t.textContent="Erase everything on this device"; t.classList.add("quiet"); } }, 4000); } }
});
document.addEventListener("change", async e=>{
  const t = e.target, id = t.id;
  if(t.dataset.r100 || t.dataset.r100n){ const id = t.dataset.r100 || t.dataset.r100n, v = Math.round(+t.value);
    if(t.dataset.r100n && t.value==="") { setScore(id, t.dataset.skind, null); return; }
    if(v>=1 && v<=100){ setScore(id, t.dataset.skind, v); const msg = t.dataset.skind==="r" ? `Scored ${v}.` : `Score so far: ${v}.`; toast(msg); } else toast("Scores go from 1 to 100.");
    return; }
  if(t.dataset.date){ setEntry(t.dataset.id, {[t.dataset.date]: t.value||null}); return; }
  if(t.dataset.note!==undefined){ const v=t.value.trim(); if(v!==(S.shelf[t.dataset.note]||{}).note) setEntry(t.dataset.note, {note:v}); return; }
  if(t.dataset.pct){ const id = t.dataset.pct, b = book(id), pct = +t.value; if(b && b.p) setPage(id, Math.round(pct*b.p/100)); else setEntry(id, {pct}); return; }
  if(t.dataset.page){ setPage(t.dataset.page, +t.value); return; }
  if(t.dataset.fav){ toggleIn(S.profile.favorites, t.dataset.fav); save(); changed(); return; }
  if(t.dataset.grfile && t.files[0]){
    const msgs = $$("[data-grmsg]"); msgs.forEach(m=>m.textContent="Reading the file…");
    try{ const res = importGoodreads(await t.files[0].text());
      const txt = !res ? "That file doesn't look like a Goodreads export. It needs Title, Author, My Rating and Exclusive Shelf columns." : `Imported ${res.n} books: ${res.matched} matched the catalog and ${res.added} ${res.added===1?"was":"were"} added from Goodreads.${res.kept?` ${res.kept} ${res.kept===1?"was":"were"} already on your shelf: only blank details were filled in, nothing you'd set was changed.`:""} ${res.added?"Add quick details to the ones you've read, or look up their genres from Profile.":""}${res.suggested?` ${res.suggested} look like catalog books under a slightly different title: check them on the Clean up page (More → Clean up my data).`:""}`;
      GRMSG = txt; $$("[data-grmsg]").forEach(m=>m.textContent=txt); if(current==="onboard") renderOnboard();
    }catch(err){ $$("[data-grmsg]").forEach(m=>m.textContent="Couldn't read that file. Export it again from Goodreads and retry."); }
    return;
  }
  if(t.dataset.restore && t.files[0]){ restoreFile(t.files[0]); return; }
  if(id==="p-name"){ S.profile.name=t.value.trim(); save(); changed(); return; }
  const fmap = {"f-len":"len","f-pace":"pace","f-series":"series"};
  if(fmap[id]){ FS[fmap[id]]=t.value; FS.preset=""; renderDiscoverResults(); return; }
  if(id==="f-hooks"){ FS.hooksMin=+t.value; FS.preset=""; renderDiscoverResults(); return; }
  if(id==="f-like"){ FS.like=t.value; renderDiscoverResults(); return; }
  if(id==="f-award"){ FS.award=t.checked; renderDiscoverResults(); return; }
  if(id==="p-read"){ PQ.read = t.checked; renderPremise(); return; }
  if(id==="f-conf"){ FS.conf=t.value; renderDiscoverResults(); return; }
  if(id==="sc-sort"){ SC.sort=t.value; SC.order=null; renderScores(); return; }
  if(id==="mb-sort"){ MB.sort=t.value; MB.limit=50; renderMyBooks(); return; }
  if(id==="mb-fmt"){ MB.fmt=t.value; MB.limit=50; renderMyBooks(); return; }
  const bmap = {"b-sort":"sort","b-len":"len","b-pace":"pace","b-talk":"talk","b-pov":"pov","b-era":"era","b-series":"series"};
  if(bmap[id]){ BS[bmap[id]]=t.value; BS.limit=60; renderBrowseResults(); return; }
  if(id==="b-award"){ BS.award=t.checked; renderBrowseResults(); return; }
  if(id==="b-hide"){ BS.hideShelf=t.checked; renderBrowseResults(); return; }
});
let qT, adjT;
document.addEventListener("submit", e=>{ if(e.target.dataset && e.target.dataset.premise){ e.preventDefault(); const i = $("#p-q"); PQ.q = i ? i.value : ""; PQ.all = false; renderPremise(); if(i) i.blur(); const r = $("#p-results"); if(r && PQ.q.trim()) r.scrollIntoView({block:"start", behavior:"smooth"}); } });
document.addEventListener("input", e=>{
  const t=e.target;
  if(t.id==="b-q"){ BS.q=t.value; BS.limit=60; clearTimeout(qT); qT=setTimeout(renderBrowseResults,120); }
  if(t.id==="ob-q"){ OB.q=t.value; clearTimeout(qT); qT=setTimeout(renderObResults,100); }
  if(t.id==="s-q"){ SR.q=t.value; SR.sel=0; clearTimeout(qT); qT=setTimeout(renderSearchResults,80); }
  if(t.id==="sc-q"){ SC.q=t.value; clearTimeout(qT); qT=setTimeout(()=>{ renderScores(); const i=$("#sc-q"); if(i){ i.focus(); i.setSelectionRange(i.value.length,i.value.length); } },150); }
  if(t.id==="sh-q"){ SH.q=t.value; clearTimeout(qT); qT=setTimeout(renderSheetResults,100); }
  if(t.dataset.pct){ const s=$("#pv-"+CSS.escape(t.dataset.pct)); if(s) s.textContent=t.value; }
  if(t.dataset.r100){ t.classList.remove("unset"); const n = t.parentElement.querySelector("[data-r100n]"); if(n) n.value = t.value; }
});
document.addEventListener("keydown", e=>{
  if(e.key==="/" && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||"") && $("#search").hidden && S.profile.onboarded && $("#wrapped").hidden){ e.preventDefault(); openSearch(); return; }
  if(!$("#search").hidden){ if(e.key==="Escape"){ closeSearch(); return; } if(e.key==="Enter" && e.target.id==="s-q"){ const b = $("#s-res button"); if(b) b.click(); return; } }
  if(e.key==="Escape" && !$("#sheet").hidden) closeSheet(); if(e.key==="Enter" && e.target.id==="sh-q") olSearch(); });
$("#sheet").addEventListener("click", e=>{ if(e.target.id==="sheet") closeSheet(); });
$("#search").addEventListener("click", e=>{ if(e.target.id==="search") closeSearch(); });
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", applyTheme);

function downloadBackup(){
  const blob = new Blob([JSON.stringify(S,null,1)], {type:"application/json"});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `bookshelf-backup-${today()}.json`;
  document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 500);
  S.lastBackup = today(); save(); dirty.add("home"); dirty.add("profile");
  toast("Backup downloaded.");
}
async function restoreFile(f){
  try{ const j = cleanState(JSON.parse(await f.text())); if(!j) throw 0; const b0 = snap(), had = Object.keys(S.shelf).length; S = j; save(); recompute(); dirty.clear(); VIEWS.forEach(v=>dirty.add(v)); if(had) undoToast("Backup restored.", b0, 12000); else toast("Backup restored."); show(location.hash.slice(1)||"home"); }
  catch(e){ const m=$("#restore-msg"); if(m) m.textContent="That file isn't a Bookshelf backup."; toast("That file isn't a Bookshelf backup."); }
}

/* ---------- links: move devices, share with friends ----------
   The whole payload rides in the part of the link after #, which browsers never send to any server,
   so GitHub Pages never sees it. */
const b64u = bytes => { let s=""; for(let i=0;i<bytes.length;i+=0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i,i+0x8000)); return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,""); };
const unb64u = t => { const s = atob(t.replace(/-/g,"+").replace(/_/g,"/")); const b = new Uint8Array(s.length); for(let i=0;i<s.length;i++) b[i]=s.charCodeAt(i); return b; };
async function pipe(bytes, stream){ return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
async function packLink(kind, obj){
  let bytes = new TextEncoder().encode(JSON.stringify(obj)), tag = "j";
  if(typeof CompressionStream==="function"){ try{ bytes = await pipe(bytes, new CompressionStream("deflate-raw")); tag = "z"; }catch(e){} }
  return `${location.origin}${location.pathname}#${kind}=${tag}${b64u(bytes)}`;
}
async function unpack(code){
  const tag = code[0], bytes = unb64u(code.slice(1));
  if(tag==="z"){ if(typeof DecompressionStream!=="function") throw new Error("old"); return JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream("deflate-raw")))); }
  if(tag==="j") return JSON.parse(new TextDecoder().decode(bytes));
  throw new Error("bad");
}
const linkErr = e => e && e.message==="old" ? "This browser is too old to open Bookshelf links. Try the latest Safari or Chrome." : "That link looks incomplete or damaged. Ask for it to be sent again, and copy the whole thing.";
function clearHash(to="home"){ history.replaceState(null, "", location.pathname + (to?"#"+to:"")); }
const LINK = {kind:null, url:"", busy:false};
async function makeLink(kind){
  LINK.busy = true; LINK.kind = kind; LINK.url = ""; renderProfile();
  try{
    LINK.url = kind==="transfer" ? await packLink("transfer", S) : await packLink("friend", friendPayload());
    if(kind==="transfer"){ S.lastBackup = today(); save(); dirty.add("home"); }
  }catch(e){ LINK.url = ""; toast("Couldn't make the link in this browser."); }
  LINK.busy = false; renderProfile();
  const box = $("#link-box"); if(box) box.scrollIntoView({block:"center"});
}
function linkPanel(kind){
  if(LINK.kind!==kind) return "";
  if(LINK.busy) return `<p class="muted small" id="link-box">Making your link…</p>`;
  if(!LINK.url) return "";
  const kb = Math.ceil(LINK.url.length/1024);
  return `<div class="track-box" id="link-box"><textarea readonly rows="3" id="link-text" aria-label="Your link">${esc(LINK.url)}</textarea>
    <div class="actions"><button class="btn" data-act="copylink">Copy link</button>${navigator.share?`<button class="btn ghost" data-act="sharelink">Share…</button>`:""}<span class="muted small">${kb} KB${kb>60?" · long links can get cut off in some apps, so email works best":""}</span></div>
    <p class="muted small">${kind==="transfer"?"Open it on your other phone or computer. It holds your whole shelf, notes included, so send it only to yourself (email or AirDrop work well).":"Anyone with this link can see the books and ratings in it. It doesn't update itself: make a new one after you've read more."}</p></div>`;
}

/* Incoming: a whole shelf from another device */
let IN = null;
async function renderIncoming(code){
  const el = $("#v-incoming");
  try{ const j = cleanState(await unpack(code)); if(!j) throw new Error("bad"); IN = j; }
  catch(e){ IN = null; el.innerHTML = `<div class="onb"><div class="block"><div class="eyebrow">Move devices</div><h2>That link didn't work</h2><p class="lede">${esc(linkErr(e))}</p></div><div class="actions"><button class="btn" data-act="incancel">Go to my shelf</button></div></div>`; return; }
  const cnt = sh => { const c={}; Object.values(sh).forEach(e=>c[e.st]=(c[e.st]||0)+1); return c; };
  const ci = cnt(IN.shelf), mine = Object.keys(S.shelf).length, cm = cnt(S.shelf);
  const line = c => [["read","read"],["reading","reading"],["want","on the list"],["dnf","didn't finish"]].filter(([k])=>c[k]).map(([k,l])=>`${c[k]} ${l}`).join(", ") || "no books";
  el.innerHTML = `<div class="onb">
    <div class="block"><div class="eyebrow">Move devices</div><h2>${IN.profile.name?esc(IN.profile.name)+"'s shelf":"A shelf"} from another device</h2>
      <p class="lede">This link holds ${Object.keys(IN.shelf).length} books: ${line(ci)}.</p></div>
    ${mine?`<p class="notice">This device already has ${mine} books (${line(cm)}). <b>Merge</b> keeps both, using the link's version where a book is on both. <b>Replace</b> erases this device's shelf first.</p>`:""}
    <div class="actions">${mine?`<button class="btn big" data-act="inmerge">Merge into this shelf</button><button class="btn ghost" data-act="inreplace">Replace this shelf</button>`:`<button class="btn big" data-act="inreplace" data-armed="1">Use this shelf here</button>`}<button class="btn quiet" data-act="incancel">Cancel</button></div>
  </div>`;
}
function mergeIncoming(){
  for(const [id,b] of Object.entries(IN.custom)) if(!S.custom[id]) S.custom[id] = b;
  for(const [id,e] of Object.entries(IN.shelf)){ const cur = S.shelf[id]; S.shelf[id] = cur ? {...cur, ...e, r:e.r||cur.r, note:e.note||cur.note} : e; }
  IN.profile.favorites.forEach(f=>{ if(!S.profile.favorites.includes(f)) S.profile.favorites.push(f); });
  Object.assign(S.friends, IN.friends);
  if(!S.profile.onboarded) S.profile = IN.profile;
}

/* Friends: a read-only snapshot of someone's read books and ratings */
function friendPayload(){
  const b = Object.entries(S.shelf).filter(([,e])=>e.st==="read").map(([id,e])=>{ const bk = book(id); if(!bk) return null; const fav = S.profile.favorites.includes(id) ? 1 : 0; return CATMAP[id] ? [id, e.r||0, fav] : [null, e.r||0, fav, bk.t, bk.a]; }).filter(Boolean);
  return {k:"friend", v:1, n:S.profile.name||"", d:today(), b};
}
function cleanFriend(j){
  if(!j || j.k!=="friend" || !Array.isArray(j.b)) return null;
  const books = j.b.slice(0,3000).map(x=>{ if(!Array.isArray(x)) return null; const r = numIn(x[1],0.05,5);
    if(typeof x[0]==="string" && CATMAP[x[0]]) return {id:x[0], b:CATMAP[x[0]], r:r?Math.round(r*20)/20:null, fav:!!x[2]};
    if(x[0]===null && x[3]) return {id:null, t:str(x[3],300), a:str(x[4],200), r:r?Math.round(r*20)/20:null, fav:!!x[2]};
    return null; }).filter(Boolean);
  return {name:str(j.n,60)||"Your friend", date:isDate(j.d), books};
}
let FR = null;
// 0-100: how closely your ratings line up with theirs. Books you've both rated count fully;
// books only they've read count a little, using your predicted rating.
function tasteMatch(F){
  const theirs = F.books.filter(x=>x.b && x.r);
  const both = theirs.filter(x=>status(x.id)==="read" && entry(x.id).r);
  const predicted = RATED.length>=3 ? theirs.filter(x=>!status(x.id)) : [];
  if(!both.length && predicted.length<5) return null;
  let wsum=0, dsum=0;
  both.forEach(x=>{ wsum+=1; dsum+=Math.abs(entry(x.id).r - x.r); });
  predicted.forEach(x=>{ const w=0.3; wsum+=w; dsum+=w*Math.abs(fit(x.id).pred - x.r); });
  const score = Math.round(Math.max(5, Math.min(99, 100 - (dsum/wsum)*38)));
  const label = score>=82?"Very similar taste":score>=68?"Similar taste":score>=52?"Some overlap":"Different tastes";
  return {score, label, both, nPred:predicted.length};
}
async function renderFriend(code){
  const el = $("#v-friend");
  if(!FR || FR.code!==code){
    try{ const F = cleanFriend(await unpack(code)); if(!F) throw new Error("bad"); FR = {...F, code}; }
    catch(e){ FR = null; el.innerHTML = `<div class="block"><div class="eyebrow">A friend's shelf</div><h2>That link didn't work</h2><p class="lede">${esc(linkErr(e))}</p></div><div class="actions"><button class="btn" data-act="incancel">Go to my shelf</button></div>`; return; }
  }
  const F = FR, name = esc(F.name), rated = F.books.filter(x=>x.r);
  const avg = rated.length ? rated.reduce((a,x)=>a+x.r,0)/rated.length : null;
  const m = S.profile.onboarded ? tasteMatch(F) : null;
  const mineDone = id => ["read","dnf","passed"].includes(status(id));
  const loved = F.books.filter(x=>x.b && x.r>=4 && !mineDone(x.id)).sort((a,c)=>(c.r+(c.fav?0.5:0))-(a.r+(a.fav?0.5:0)) || fit(c.id).score-fit(a.id).score);
  const showN = FR.all ? loved.length : 10;
  const bothLoved = m ? m.both.filter(x=>x.r>=4.5 && entry(x.id).r>=4.5) : [];
  const split = m ? m.both.filter(x=>Math.abs(x.r-entry(x.id).r)>=1.5).sort((a,c)=>Math.abs(c.r-entry(c.id).r)-Math.abs(a.r-entry(a.id).r)) : [];
  const others = F.books.filter(x=>!x.b);
  const saved = Object.values(S.friends).some(f=>f.code===code);
  el.innerHTML = `
  <div class="block"><div class="eyebrow">A friend's shelf${F.date?` · shared ${dateTxt(F.date)}`:""}</div>
    <h1>${name}'s books</h1>
    <p class="lede">${F.books.length} book${F.books.length===1?"":"s"} read${avg?`, averaging ${pt(avg)}`:""}. This is a snapshot ${name} sent you. It's read-only and never changes your own recommendations.</p></div>
  ${!S.profile.onboarded?`<div class="panel block"><h3>Start your own shelf to compare</h3><p class="small">Set up your own Bookshelf in about a minute and you'll see how your taste matches ${name}'s. Your shelf stays on your device.</p><div class="actions"><button class="btn" data-act="frstart">Set up my shelf</button></div></div>`:""}
  ${m?`<div class="grid3">
    <div class="panel feature"><div class="eyebrow">Taste match</div><div class="kpi" style="border:0;padding:0"><b>${m.score}</b></div><div class="t">${m.label}</div>
      <p class="muted small">From ${m.both.length} book${m.both.length===1?"":"s"} you've both rated${m.nPred?`, plus how Bookshelf predicts you'd rate ${m.nPred} more of theirs`:""}.${m.both.length<5?" It firms up as you share more books.":""}</p></div>
    <div class="panel feature"><div class="eyebrow">You both loved</div>${bothLoved.length?bothLoved.slice(0,6).map(x=>`<div class="small"><b>${esc(x.b.t)}</b> <span class="muted">you ${starTxt(entry(x.id).r)}, ${name} ${starTxt(x.r)}</span></div>`).join(""):`<p class="muted small">No shared 90+ books yet.</p>`}</div>
    <div class="panel feature"><div class="eyebrow">Where you disagree</div>${split.length?split.slice(0,6).map(x=>`<div class="small"><b>${esc(x.b.t)}</b> <span class="muted">you ${starTxt(entry(x.id).r)}, ${name} ${starTxt(x.r)}</span></div>`).join(""):`<p class="muted small">${m.both.length?"No big disagreements.":"Rate more of the same books to see this."}</p>`}</div>
  </div>`:(S.profile.onboarded?`<p class="notice">Rate a few books you've read and you'll see how your taste matches ${name}'s.</p>`:"")}
  <div class="block"><h2>${name}'s favorites you haven't read</h2><p class="muted small">Books ${name} scored 80 or higher${S.profile.onboarded?", with your predicted score for each. Open one to add it to your list.":", best first."}</p>
    ${loved.length?`<ul class="books">${loved.slice(0,showN).map(x=>bookCard(x.b,{ctx:"fr", note:`${F.name} ${starTxt(x.r)}${x.fav?" · all-time favorite":""}`, badge: RATED.length ? null : `<span class="score ${rCls(x.r)}" title="${name}'s rating"><span><b>${pt(x.r)}</b><small>their score</small></span></span>`})).join("")}</ul>${loved.length>10?`<button class="btn ghost" data-act="frall">${FR.all?"Show top 10":"Show all "+loved.length}</button>`:""}`:`<p class="empty">${rated.length?`You've already read everything ${name} scored 80 or higher.`:`${name} hasn't rated any books yet.`}</p>`}</div>
  ${others.length?`<div class="block"><h3>Also on ${name}'s shelf</h3><p class="muted small">Not in the Bookshelf catalog, so there's no fit score.</p><p class="small">${others.slice(0,60).map(x=>`${esc(x.t)} <span class="muted">(${esc(x.a)}${x.r?`, ${starTxt(x.r)}`:""})</span>`).join(" · ")}</p></div>`:""}
  <div class="actions">${saved?`<span class="muted small">Saved on this device. Find it later under Profile → Friends.</span>`:`<button class="btn ghost" data-act="frsave">Save ${name}'s shelf on this device</button>`}${S.profile.onboarded?`<a class="btn quiet" href="#home">Back to my shelf</a>`:""}</div>`;
}

/* ---------- keeping the shelf safe ---------- */
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
const STANDALONE = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone===true;
let PERSIST = null, persistTried = false, INSTALL = null;
// Ask the browser to treat this site's storage as permanent, so it isn't cleared to save space.
function protect(){
  if(!navigator.storage || !navigator.storage.persisted) return;
  navigator.storage.persisted().then(p=>{ PERSIST = p;
    if(!p && !persistTried && Object.keys(S.shelf).length){ persistTried = true; return navigator.storage.persist().then(r=>{ PERSIST = r; if(current==="profile") renderProfile(); }); }
  }).catch(()=>{});
}
window.addEventListener("beforeinstallprompt", e=>{ e.preventDefault(); INSTALL = e; dirty.add("profile"); dirty.add("home"); if(current==="home") renderHome(); });
const daysSince = d => d ? Math.floor((Date.now() - new Date(d+"T12:00:00"))/864e5) : Infinity;
const hintOff = k => daysSince(S.hints && S.hints[k]) < (k==="ios"?21:14);
function safetyNotices(){
  const n = Object.keys(S.shelf).length, out = [];
  if(!n) return "";
  if(IOS && !STANDALONE && !hintOff("ios")) out.push(`<div class="notice"><b>Keep your shelf safe on iPhone.</b> Safari can erase a website's saved data if you don't visit for about a week. Add Bookshelf to your Home Screen to stop that: tap the Share button, then <b>Add to Home Screen</b>, and open it from there. <button class="btn quiet" data-act="hint" data-k="ios">Got it</button></div>`);
  else if(INSTALL && !STANDALONE && !hintOff("install")) out.push(`<div class="notice"><b>Install Bookshelf as an app</b> so it opens like one and your browser is less likely to clear it. <button class="btn" data-act="install">Install</button> <button class="btn quiet" data-act="hint" data-k="install">Not now</button></div>`);
  if(n>=5 && daysSince(S.lastBackup)>30 && !hintOff("backup")) out.push(`<div class="notice"><b>${S.lastBackup?`Your last backup was ${dateTxt(S.lastBackup)}.`:"You haven't backed up your shelf yet."}</b> It's saved only in this browser, so a backup is your safety net. <span class="actions" style="display:inline-flex;margin-top:.4rem"><button class="btn" data-act="backup">Download backup</button><button class="btn ghost" data-act="gotransfer">Send to another device</button><button class="btn quiet" data-act="hint" data-k="backup">Later</button></span></div>`);
  return out.join("");
}

const tip = $("#tip");
document.addEventListener("pointerover", e=>{ const c=e.target.closest&&e.target.closest("[data-tip]"); if(!c){ tip.hidden=true; return; } tip.textContent=c.dataset.tip; tip.hidden=false; });
document.addEventListener("pointermove", e=>{ if(!tip.hidden){ tip.style.left=Math.min(e.clientX+12, innerWidth-tip.offsetWidth-8)+"px"; tip.style.top=(e.clientY+14)+"px"; } });
// Another tab saved a change: take its copy, so this tab doesn't later save over it with an older shelf.
window.addEventListener("storage", e=>{
  if(e.key!==KEY || !e.newValue) return;
  try{ const j = cleanState(JSON.parse(e.newValue)); if(!j) return; S = j; }catch(err){ return; }
  recompute(); dirty.clear(); VIEWS.forEach(v=>dirty.add(v));
  const a = document.activeElement, typing = a && /INPUT|TEXTAREA|SELECT/.test(a.tagName);
  if(!typing && S.profile.onboarded && $("#sheet").hidden && $("#wrapped").hidden) renderView(current);
  toast("Updated with changes from another tab.");
});
// Left open overnight (usual for a phone app): when it comes back on a new day, redraw so dates, goals and the year are right.
let shownDay = today();
document.addEventListener("visibilitychange", ()=>{
  if(document.hidden || today()===shownDay) return;
  const a = document.activeElement; if(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
  shownDay = today(); VIEWS.forEach(v=>dirty.add(v));
  if(S.profile.onboarded && $("#sheet").hidden && $("#wrapped").hidden && VIEWS.includes(current)) renderView(current);
});
let rz; window.addEventListener("resize", ()=>{ clearTimeout(rz); rz=setTimeout(()=>{ if(current==="taste") scatter(); if(current==="home") fitCases(); },150); });

/* When the catalog gains a book someone had added by hand (or from Goodreads), move their entry onto
   the catalog version so it gets full details, a fit score and a cover. Ratings, dates and notes come along. */
function mergeInto(cid, tid){
  const e = S.shelf[cid]; if(e && !S.shelf[tid]) S.shelf[tid] = e;
  delete S.shelf[cid]; delete S.custom[cid]; delete S.suggest[cid];
  S.profile.favorites = S.profile.favorites.map(f=>f===cid?tid:f); S.queue = (S.queue||[]).map(x=>x===cid?tid:x);
}
function adoptCatalogBooks(){
  let moved = 0;
  for(const [cid, b] of Object.entries(S.custom)){
    const hit = CATIDX[normT(b.t)+"|"+lastName(b.a)]; if(!hit || hit.id===cid) continue;
    const e = S.shelf[cid];
    if(e && !S.shelf[hit.id]) S.shelf[hit.id] = e;
    delete S.shelf[cid]; delete S.custom[cid];
    S.profile.favorites = S.profile.favorites.map(f=>f===cid?hit.id:f);
    S.queue = (S.queue||[]).map(x=>x===cid?hit.id:x);
    moved++;
  }
  if(moved) save();
  return moved;
}
adoptCatalogBooks();
recompute();
protect();
show(location.hash.slice(1) || "home");
