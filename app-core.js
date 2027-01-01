/* Bookshelf — shared state and helpers (app-core.js). The app is split across app-core, app-home, app-discover, app-pages and app.js, loaded in that order.
    Everything a reader enters stays in this browser (localStorage).
   Nothing is sent anywhere except book searches to Open Library when the reader asks. */
"use strict";
const $ = (s, el=document) => el.querySelector(s);
const $$ = (s, el=document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = n => Math.round(n).toLocaleString("en-US");
const fmt1 = n => (Math.round(n*10)/10).toFixed(1);
// Scores are out of 100. Internally they're kept in "star units" (score / 20), so 80 is stored as 4.0;
// that keeps old backups, Goodreads imports and friends' links working unchanged.
const pt = r => Math.round(r*20);
const starTxt = r => r ? String(pt(r)) : "–";
const rCls = r => !r ? "r0" : r>=4.5 ? "r5" : r>=4 ? "r4" : r>=3 ? "r3" : "r2";
const TALK = ["","Light","Moderate","Heavy"], PACE = ["","Slow burn","Steady","Fast"];
// The reader's own calendar day, not UTC: a book finished on the evening of Dec 31 in the US belongs to the old year.
const dayStr = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const today = () => dayStr(new Date());
const dateTxt = d => d ? new Date(d+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}) : "";
const meter = v => `<span class="meter" aria-hidden="true">${[1,2,3].map(i=>`<i class="${i<=v?"on":""}"></i>`).join("")}</span>`;
const LENF = {any:["Any length",0,1e9], flight:["Under 300",0,300], short:["Under 350",0,350], medium:["350–499",350,500], long:["500–699",500,700], epic:["700+",700,1e9], "long+":["500+",500,1e9]};
const inLen = (p, k) => { const r = LENF[k]||LENF.any; return !p ? k==="any" : (p>=r[1] && p<r[2]); };
const normT = t => String(t||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/\(.*?\)/g,"").split(":")[0].replace(/^(the|a|an)\s+/,"").replace(/[^a-z0-9]+/g,"");
const lastName = a => String(a||"").split(/,| & | and /)[0].trim().split(/\s+/).pop().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z]/g,"");
const slug = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60);

/* ---------- catalog ---------- */
const BL = (typeof BLURBS==="object" && BLURBS) || {};
// Optional per-book fields kept in their own file (catalog-fields.js): sub-genre family, tone, audience,
// plus any extra theme labels. Anything missing or malformed is ignored.
const BF = (typeof BOOK_FIELDS==="object" && BOOK_FIELDS) || {};
if(typeof EXTRA_TAGS==="object" && EXTRA_TAGS) for(const [k,v] of Object.entries(EXTRA_TAGS)) if(/^[a-z][a-z0-9]{0,23}$/.test(k) && typeof v==="string" && !TAGS[k]) TAGS[k] = v.slice(0,40);
const bookFields = id => { const f = BF[id]; if(!f || typeof f!=="object") return {};
  const o = {}; if(typeof f.fam==="string" && /^[a-z0-9-]{2,40}$/.test(f.fam)) o.fam = f.fam;
  if(TONES.includes(f.tone)) o.tone = f.tone; if(AUDIENCES[f.aud]) o.aud = f.aud; if([1,2,3].includes(f.heat)) o.heat = f.heat; return o; };
const CAT = CATALOG_ROWS.map(([id,t,a,lane,sub,p,y,pov,era,talk,pace,series,tags,hook,set,aw,desc])=>({id,t,a,lane,sub,p,y,pov,era,talk,pace,series,tags:tags.split(" ").filter(Boolean),hook,set,aw,desc:desc||BL[id]||"",cat:true,...bookFields(id)}));
const CATMAP = Object.fromEntries(CAT.map(b=>[b.id,b]));
setTagWeights(CAT);
const CATIDX = {}; CAT.forEach(b=>{ CATIDX[normT(b.t)+"|"+lastName(b.a)] = b; (CATIDX[normT(b.t)] ||= b); });

/* ---------- reader state (this browser only) ---------- */
const KEY = "bookshelf-v1";
const blank = () => ({v:1, profile:{name:"", lanes:[], hooks:[], favorites:[], length:null, series:"mix", onboarded:false, created:today()}, shelf:{}, custom:{}, next:null, lastBackup:null, friends:{}, hints:{}, tuned:null, rateSkip:[], log:{}, suggest:{}, queue:[], cmp:[], calib:null});
const STATUSES = ["read","reading","want","passed","dnf"];
const FORMATS = {print:"Print", ebook:"Ebook", audio:"Audiobook"};
let S = (()=>{ try{ const s = JSON.parse(localStorage.getItem(KEY)); if(s && s.v===1) return Object.assign(blank(), s); }catch(e){} return blank(); })();
if(!Array.isArray(S.queue)) S.queue = [];
if(!Array.isArray(S.cmp)) S.cmp = [];
if(S.next){ if(!S.queue.includes(S.next) && (S.shelf[S.next]||{}).st==="want") S.queue.unshift(S.next); S.next = null; }

/* Anything that arrives from a file or a link is cleaned before use, so a bad or hostile file can't break the page. */
const isDate = d => typeof d==="string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
const numIn = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n>=lo && n<=hi ? n : null; };
const str = (v, max=500) => v==null ? "" : String(v).slice(0, max);
function cleanBook(b, id){
  return {id, t:str(b.t,300)||"Untitled", a:str(b.a,200)||"Unknown", lane:LANES.includes(b.lane)?b.lane:null, sub:str(b.sub,80),
    p:numIn(b.p,1,20000), y:numIn(b.y,-3000,2100), pov:POVS[b.pov]?b.pov:null, era:ERAS[b.era]?b.era:null,
    talk:numIn(b.talk,1,3), pace:numIn(b.pace,1,3), series:str(b.series,120), tags:(Array.isArray(b.tags)?b.tags:[]).filter(t=>TAGS[t]).slice(0,8),
    hook:str(b.hook), set:str(b.set,200), aw:str(b.aw,120), cat:false, src:b.src==="goodreads"?"goodreads":"openlibrary", gr:numIn(b.gr,0,5)};
}
function cleanEntry(e){
  const out = {st:STATUSES.includes(e.st)?e.st:null, at:isDate(e.at)||today()};
  const r = numIn(e.r,0.05,5), dr = numIn(e.dr,0.05,5), pct = numIn(e.pct,0,100);
  if(r) out.r = Math.round(r*20)/20; if(dr) out.dr = Math.round(dr*20)/20; if(pct!==null) out.pct = Math.round(pct);
  const pr = numIn(e.pr,1,100); if(pr) out.pr = Math.round(pr);
  if(typeof e.why==="string" && /^[a-z]+(:\d)?$/.test(e.why)) out.why = e.why;
  const sk = numIn(e.skip,1,99); if(sk) out.skip = Math.round(sk);
  ["start","fin","stop"].forEach(k=>{ const d=isDate(e[k]); if(d) out[k]=d; });
  if(e.note) out.note = str(e.note, 4000);
  if(FORMATS[e.fmt]) out.fmt = e.fmt;
  if(isDate(e.gra)) out.gra = e.gra;
  const pg = numIn(e.page,0,20000); if(pg!==null) out.page = Math.round(pg);
  const rc = numIn(e.reads,1,99); if(rc) out.reads = Math.round(rc);
  return out.st ? out : null;
}
function cleanState(j){
  if(!j || j.v!==1 || typeof j.shelf!=="object" || !j.shelf) return null;
  const s = blank(), P = j.profile||{};
  s.profile = {name:str(P.name,60), lanes:(Array.isArray(P.lanes)?P.lanes:[]).filter(l=>LANES.includes(l)), hooks:(Array.isArray(P.hooks)?P.hooks:[]).filter(h=>TAGS[h]).slice(0,4),
    favorites:(Array.isArray(P.favorites)?P.favorites:[]).map(String).slice(0,50), length:["short","medium","long"].includes(P.length)?P.length:null,
    series:["mix","standalone","series"].includes(P.series)?P.series:"mix", onboarded:!!P.onboarded, created:isDate(P.created)||today(), goals:{}, covers:P.covers==="off"?"off":"on", theme:["light","dark"].includes(P.theme)?P.theme:"auto"};
  for(const [y,n] of Object.entries(P.goals||{})){ const g = numIn(n,1,500); if(/^\d{4}$/.test(y) && g) s.profile.goals[y] = Math.round(g); }
  for(const [k,v] of Object.entries(j.hints||{})){ if(/^[a-z0-9]{1,20}$/.test(k) && isDate(v)) s.hints[k] = v; }
  for(const [id,b] of Object.entries(j.custom||{})) if(b && typeof b==="object" && /^(gr|ol)-[a-z0-9-]+$/.test(id)) s.custom[id] = cleanBook(b, id);
  for(const [id,e] of Object.entries(j.shelf)){ if(!e || typeof e!=="object" || !(CATMAP[id] || s.custom[id])) continue; const c = cleanEntry(e); if(c) s.shelf[id] = c; }
  s.queue = (Array.isArray(j.queue)?j.queue:[]).filter(id=>typeof id==="string" && s.shelf[id] && s.shelf[id].st==="want").slice(0,200);
  if(typeof j.next==="string" && s.shelf[j.next] && s.shelf[j.next].st==="want" && !s.queue.includes(j.next)) s.queue.unshift(j.next);
  s.cmp = (Array.isArray(j.cmp)?j.cmp:[]).filter(k=>typeof k==="string" && k.length<200).slice(-400);
  if(j.tuned && typeof j.tuned==="object"){ const w = j.tuned.weights; const ok = w && typeof w==="object" && Object.keys(MODEL.weights).every(k=>numIn(w[k],0,50)!==null);
    s.tuned = {n:numIn(j.tuned.n,0,1e5)||0, at:isDate(j.tuned.at)||today(), before:numIn(j.tuned.before,0,5)||0, after:numIn(j.tuned.after,0,5)||0, weights: ok ? Object.fromEntries(Object.keys(MODEL.weights).map(k=>[k,+w[k]])) : null}; }
  for(const [d,n] of Object.entries(j.log||{}).slice(-1500)){ const v = numIn(n,0,5000); if(isDate(d) && v) s.log[d] = Math.round(v); }
  for(const [cid,tid] of Object.entries(j.suggest||{})){ if(s.custom[cid] && CATMAP[tid]) s.suggest[cid] = tid; }
  s.lastBackup = isDate(j.lastBackup);
  s.rateSkip = (Array.isArray(j.rateSkip)?j.rateSkip:[]).filter(id=>CATMAP[id]).slice(0,500);
  for(const [k,f] of Object.entries(j.friends||{})) if(f && typeof f.code==="string" && f.code.length<200000) s.friends[str(k,80)] = {name:str(f.name,60), at:isDate(f.at)||today(), code:f.code};
  return s;
}
let storageOK = true;
function applyTheme(){ const t = S.profile.theme; if(t==="light"||t==="dark") document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const m = document.querySelector('meta[name="theme-color"]'); if(m){ const dark = t==="dark" || (t!=="light" && matchMedia("(prefers-color-scheme: dark)").matches); m.content = dark ? "#121512" : "#ECEAE4"; } }
applyTheme();
function save(){ try{ localStorage.setItem(KEY, JSON.stringify(S)); storageOK = true; }catch(e){ storageOK = false; toast("Couldn't save in this browser. Download a backup from Profile so you don't lose changes."); } }
const book = id => CATMAP[id] || S.custom[id];
const entry = id => S.shelf[id];
const status = id => (S.shelf[id]||{}).st || null;
function setEntry(id, patch){
  const cur = S.shelf[id] || {at:today()};
  const next = {...cur, ...patch};
  if(next.st===null){ delete S.shelf[id]; } else S.shelf[id] = next;
  if(next.st!=="want" && (S.queue||[]).includes(id)) S.queue = S.queue.filter(x=>x!==id);
  save(); changed(); if(PERSIST!==true) protect();
}

/* ---------- derived ---------- */
let RATED = [], TP = null, FIT = {}, PREFS = null, NEG = [];
function readBooks(){ return Object.entries(S.shelf).filter(([,e])=>e.st==="read").map(([id,e])=>({...book(id), ...e, id})).filter(b=>b.t); }
// How much a rating counts by its age. hl = half-life in years (null = every rating counts the same).
// Learned from your own history once you have enough dated ratings; 4 years until then.
const ageYears = b => { const d = b.fin||b.at; return d ? Math.max(0, (Date.now() - new Date(d+"T12:00:00").getTime())/31557600000) : 2; };
const ageWeight = (age, hl) => hl ? Math.max(0.25, Math.pow(0.5, age/hl)) : 1;
const halfLife = () => S.calib && "hl" in S.calib ? S.calib.hl : 4;
function softEvidence(){
  // Books you didn't finish or passed on, plus reasons you confirmed for a big miss, feed the dislike learner.
  const out = [];
  Object.entries(S.shelf).forEach(([id,e])=>{ const b = book(id); if(!b) return;
    if(e.st==="dnf") out.push({f:feats(b), dev:(e.dr||MODEL.negRating.dnf) - (TP0mean()), w:(e.pct||0)<25 ? 0.8 : 0.5});
    if(e.st==="passed") out.push({f:feats(b), dev:MODEL.negRating.passed - TP0mean(), w:0.3});
    if(e.st==="read" && e.r && e.pr && e.why && e.why!=="other") out.push({f:[e.why], dev:(pt(e.r)-e.pr)/20, w:1, c:true}); });
  return out;
}
let _m0 = null; const TP0mean = () => _m0 ?? 3.9;
function recompute(){ clearSimCache();
  const hl = halfLife();
  RATED = readBooks().filter(b=>b.r>0).map(b=>({...b, rw: ageWeight(ageYears(b), hl)}));
  _m0 = tasteProfile(RATED).mean;
  TP = tasteProfile(RATED, softEvidence());
  PREFS = {lanes:S.profile.lanes||[], hooks:S.profile.hooks||[], favorites:S.profile.favorites||[], length:S.profile.length, series:S.profile.series};
  // Want-to-read books nudge recommendations toward books like them, except ones that have sat untouched
  // for 6 months or that you've skipped twice in Up Next: those become a mild "maybe not".
  const q = new Set(S.queue||[]);
  NEG = Object.entries(S.shelf).filter(([,e])=>e.st==="dnf"||e.st==="passed"||e.st==="want").map(([id,e])=>{ const b = book(id); if(!b) return null;
    if(e.st==="want"){ const stale = (e.skip||0)>=2 || (!q.has(id) && daysSince(e.at)>180); return stale ? {...b, id, st:"stale", r:MODEL.negRating.passed, w:0.12} : {...b, id, st:"want"}; }
    return {...b, id, st:e.st, r:e.st==="dnf"&&e.dr ? e.dr : MODEL.negRating[e.st], w:e.st==="dnf" && (e.pct||0)<25 ? 0.75 : MODEL.negWeight[e.st]}; }).filter(Boolean);
  FIT = {}; SN = null; RANKC = null;
  MODEL.active = S.tuned && S.tuned.weights ? S.tuned.weights : null;
  MODEL.noDislikes = !(S.calib && S.calib.dis);
  scheduleTuning();
}
// Retune when someone has 15+ ratings and their count has moved by 5 since the last tune.
// Calibration (accuracy report, bias correction, how fast old ratings fade) re-checks every 3 new ratings from 8 on.
let tuneT = null;
function scheduleTuning(){
  const n = RATED.length; clearTimeout(tuneT);
  if(n<15 && S.tuned){ S.tuned = null; MODEL.active = null; }
  if(n<8){ if(S.calib){ S.calib = null; FIT = {}; } return; }
  const sig = hashN(RATED.map(b=>b.id+":"+pt(b.r)).sort().join("|")) + ":" + n;
  const needTune = n>=15 && (!S.tuned || Math.abs(S.tuned.n - n) >= 5);
  const needCal = !S.calib || S.calib.v!==3 || S.calib.sig!==sig;
  if(!needTune && !needCal) return;
  tuneT = setTimeout(()=>{
    if(needTune){ const t = tuneWeights(RATED, PREFS, 80); S.tuned = {n: RATED.length, at: today(), before: t.before, after: t.after, weights: t.weights}; MODEL.active = t.weights; }
    S.calib = calibrate(); S.calib.sig = sig;
    save(); recomputeLight();
    VIEWS.forEach(v=>dirty.add(v));
    if(current && VIEWS.includes(current) && !(document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName))) renderView(current);
  }, 1500);
}
function recomputeLight(){ const hl = halfLife(); RATED = RATED.map(b=>({...b, rw: ageWeight(ageYears(b), hl)})); FIT = {}; SN = null; RANKC = null; }
// Hide each rating in turn, predict it from the rest, and see how far off the model is.
function looPreds(rated, extras){ return rated.map(r=>{ const o = rated.filter(x=>x!==r); return {r, p: fitFor(r, o, tasteProfile(o, extras), PREFS, NEG.filter(x=>x.id!==r.id)).pred}; }); }
function calibrate(){
  const base = readBooks().filter(b=>b.r>0).sort((a,b)=>String(b.fin||b.at||"").localeCompare(String(a.fin||a.at||""))).slice(0,120);
  const extras = softEvidence(), mae = L => L.reduce((a,x)=>a+Math.abs(x.p-x.r.r),0)/L.length;
  // 1. Taste drift: which half-life predicts your recent ratings best? Needs dated ratings to mean anything.
  const dated = base.filter(b=>b.fin).length;
  const saved = MODEL.noDislikes; MODEL.noDislikes = true;
  const run = h => { const L = looPreds(base.map(b=>({...b, rw:ageWeight(ageYears(b), h)})), extras); return {h, L, e:mae(L)}; };
  let best = run(4);
  if(dated>=12) [null, 8, 2, 1].forEach(h=>{ const x = run(h); if(x.e < best.e - 0.02) best = x; });
  // Learned dislikes stay off unless they make your own predictions better.
  MODEL.noDislikes = false;
  const withDis = {h:best.h, L:looPreds(base.map(b=>({...b, rw:ageWeight(ageYears(b), best.h)})), extras)}; withDis.e = mae(withDis.L);
  const useDis = withDis.e < best.e - 0.01; if(useDis) best = withDis;
  MODEL.noDislikes = !useDis;
  let hl = best.h, preds = best.L, err = best.e;
  // 2. Consistent misses: fit actual = mean + shift + slope*(pred - mean), shrunk toward "no change" with few ratings.
  const n = preds.length, mp = preds.reduce((a,x)=>a+x.p,0)/n, ma = preds.reduce((a,x)=>a+x.r.r,0)/n;
  let sxy=0, sxx=0; preds.forEach(x=>{ sxy += (x.p-mp)*(x.r.r-ma); sxx += (x.p-mp)**2; });
  const w = n/(n+15), slopeRaw = sxx>1e-6 ? sxy/sxx : 1;
  let cal = {mp, shift: w*(ma-mp), slope: Math.max(0.7, Math.min(1.3, 1 + w*(slopeRaw-1)))};
  const apply = (p, c) => c ? c.mp + c.shift + c.slope*(p - c.mp) : p;
  const errCal = preds.reduce((a,x)=>a+Math.abs(apply(x.p,cal)-x.r.r),0)/n;
  if(!(errCal < err - 0.005)) cal = null;
  const P = preds.map(x=>({id:x.r.id, p:pt(Math.max(0.5,Math.min(4.95,apply(x.p,cal)))), r:pt(x.r.r)}));
  const bands = [[90,101,"90 and up"],[80,90,"80–89"],[70,80,"70–79"],[0,70,"Under 70"]].map(([lo,hi,label])=>{ const g = P.filter(x=>x.p>=lo && x.p<hi); return {label, n:g.length, pred: g.length ? g.reduce((a,x)=>a+x.p,0)/g.length : null, act: g.length ? g.reduce((a,x)=>a+x.r,0)/g.length : null}; }).filter(b=>b.n);
  const misses = [...P].sort((a,b)=>Math.abs(b.p-b.r)-Math.abs(a.p-a.r)).filter(x=>Math.abs(x.p-x.r)>=12).slice(0,6);
  return {v:3, n: RATED.length, at: today(), hl, cal, dis: useDis, mae: P.reduce((a,x)=>a+Math.abs(x.p-x.r),0)/n, maeRaw: err*20, bands, misses, within10: P.filter(x=>Math.abs(x.p-x.r)<=10).length/n};
}
const applyCal = p => { const c = S.calib && S.calib.cal; return c ? Math.max(0.5, Math.min(4.95, c.mp + c.shift + c.slope*(p - c.mp))) : p; };
function fit(id){ if(!FIT[id]){ const b = book(id); const f = fitFor(b, RATED, TP, PREFS, NEG);
    if(S.calib && S.calib.cal){ const c = S.calib.cal; f.rawPred = f.pred; f.pred = applyCal(f.pred); f.score = c.mp + c.shift + c.slope*(f.score - c.mp); f.fit = fitFromStars(f.score); }
    FIT[id] = f; } return FIT[id]; }
// Ranking scores are kept between visits (this browser only), so opening the app doesn't rescore every book
// against every rating when nothing has changed. Anything that changes a prediction changes the signature.
const RANK_KEY = "bookshelf-rank", RANK_V = "2026-12-12a";
let RANKC = null, rankSaveT = null;
function rankSig(){
  const rw = new Map(RATED.map(b=>[b.id, Math.round((b.rw||1)*100)]));   // age weights drift daily; two decimals is plenty
  const sh = Object.entries(S.shelf).map(([id,e])=>[id,e.st,e.r,e.dr,e.pr,e.why,e.pct,e.skip,e.at,rw.get(id)].join(":")).sort().join("|");
  return RANK_V + ":" + CAT.length + ":" + hashN([sh, (S.queue||[]).join(","), JSON.stringify(PREFS), JSON.stringify(S.calib ? [S.calib.cal, S.calib.dis, S.calib.hl] : null),
    JSON.stringify(MODEL.active), Object.keys(S.custom).length, Object.keys(TAGS).length].join("#"));
}
function loadRank(){
  const sig = rankSig();
  try{ const c = JSON.parse(localStorage.getItem(RANK_KEY)); if(c && c.sig===sig && c.s && typeof c.s==="object"){ RANKC = {sig, s:c.s}; return; } }catch(e){}
  RANKC = {sig, s:{}};
}
function rank(id){
  if(FIT[id]) return FIT[id].score;
  if(!RANKC) loadRank();
  const v = RANKC.s[id]; if(typeof v==="number") return v;
  const sc = fit(id).score; RANKC.s[id] = Math.round(sc*1e4)/1e4;
  clearTimeout(rankSaveT); rankSaveT = setTimeout(()=>{ try{ localStorage.setItem(RANK_KEY, JSON.stringify(RANKC)); }catch(e){} }, 800);
  return sc;
}
// Where a predicted score would land among everything you've scored: "about your top 15%".
function percentile(pred){ if(RATED.length<8) return null; const p = pt(pred); const above = RATED.filter(b=>pt(b.r)>p).length; return Math.max(1, Math.round((above + 0.5)/RATED.length*100)); }
function pagesPerDay(){
  const done = readBooks().filter(b=>b.start && b.fin && b.p);
  const spans = done.map(b=>({p:b.p, d:Math.max(1,(new Date(b.fin)-new Date(b.start))/864e5)})).filter(x=>x.d<400);
  if(!spans.length) return {ppd:30, basis:"a typical reading pace"};
  const p = spans.reduce((a,x)=>a+x.p,0), d = spans.reduce((a,x)=>a+x.d,0);
  return {ppd:Math.max(5, Math.round(p/d)), basis:`your pace across ${spans.length} dated book${spans.length>1?"s":""}`};
}
const daysFor = p => p ? Math.max(1, Math.round(p/pagesPerDay().ppd)) : null;
const dd = n => `${n} day${n===1?"":"s"}`;

/* ---------- series ---------- */
// Catalog series look like "Slough House #3, ongoing" or "Karla Trilogy #1 of 3".
const parseSeries = s => { const m = /^(.*?)\s+#(\d+)\b/.exec(s||""); return m ? {name:m[1].trim(), k:+m[2]} : null; };
const SERIES = {}; CAT.forEach(b=>{ const p = parseSeries(b.series); if(p) (SERIES[p.name] ||= []).push({k:p.k, b}); });
Object.values(SERIES).forEach(l=>l.sort((x,y)=>x.k-y.k));
// For each series you've finished at least one book of (and didn't dislike), the lowest-numbered entry after the furthest one you've read.
let SN = null;
function seriesNext(){
  if(SN) return SN;
  const out = [];
  for(const [name, list] of Object.entries(SERIES)){
    const done = list.filter(x=>status(x.b.id)==="read");
    if(!done.length) continue;
    const rated = done.filter(x=>entry(x.b.id).r), avg = rated.length ? rated.reduce((a,x)=>a+entry(x.b.id).r,0)/rated.length : null;
    if(avg!==null && avg<3) continue;
    const maxK = Math.max(...done.map(x=>x.k));
    const nx = list.find(x=>x.k>maxK && (!status(x.b.id) || status(x.b.id)==="want"));
    if(nx) out.push({name, b:nx.b, k:nx.k, after:done.find(x=>x.k===maxK).b, avg, gap:nx.k>maxK+1, count:done.length});
  }
  return SN = out;
}
const nextInSeriesFor = id => seriesNext().find(x=>x.b.id===id);
// A later book in a series you haven't started shouldn't be recommended ahead of book 1.
function seriesBlocked(b){
  const p = parseSeries(b.series); if(!p || p.k<=1 || /stands alone/.test(b.series||"")) return false;
  const earlier = (SERIES[p.name]||[]).filter(x=>x.k<p.k);
  return earlier.some(x=>!["read","reading","dnf","passed"].includes(status(x.b.id)));
}
// Keep lists varied: the first time an author or series shows up it stays in place; repeats move down the list.
// famCap: in recommendation lists, no more than this many books from one sub-genre family before the repeats,
// so a rom-com reader's top ten isn't all rom-coms. Left off for "most like this" lists, where sameness is the point.
function diversify(items, get=x=>x, famCap=0){
  const seenA = new Set(), seenS = new Set(), famN = {}, first = [], later = [];
  items.forEach(it=>{ const b = get(it), sk = (parseSeries(b.series)||{}).name || null, fm = famCap ? subFamily(b) : null;
    if(seenA.has(b.a) || (sk && seenS.has(sk)) || (fm && (famN[fm]||0)>=famCap)) later.push(it);
    else { first.push(it); seenA.add(b.a); if(sk) seenS.add(sk); if(fm) famN[fm] = (famN[fm]||0)+1; } });
  return first.concat(later);
}
const FAM_CAP = 3;
// Before you've scored a few books every pick ties, so take turns across genres rather than showing
// whichever genre happens to come first in the catalog file.
function spreadLanes(items, get=x=>x){
  const by = new Map(); items.forEach(it=>{ const l = get(it).lane||""; if(!by.has(l)) by.set(l, []); by.get(l).push(it); });
  const out = [], qs = [...by.values()]; let i = 0;
  while(out.length<items.length){ const q = qs[i%qs.length]; if(q.length) out.push(q.shift()); i++; }
  return out;
}
const fewRatings = () => RATED.length<3;
const seriesNextAfter = id => { const p = parseSeries((CATMAP[id]||{}).series); return p ? seriesNext().find(x=>x.name===p.name) : null; };
const hrs = p => p*1.5/60;
const isSparse = b => !b.cat && (!b.lane || !b.pace || !b.talk || !b.pov || b.tags.length<2);
// Well-known books (the quick-rate list) break ties while nothing's been scored, so a new reader sees familiar titles first.
const knownRank = id => { const i = QUICK.indexOf(id); return i<0 ? 0 : 1; };
const byScore = (a,c) => rank(c.id)-rank(a.id) || (fewRatings() ? knownRank(c.id)-knownRank(a.id) : 0);
function candidates(){ return CAT.filter(b=>{ const s = status(b.id); return !s || s==="want"; }).concat(Object.values(S.custom).filter(b=>status(b.id)==="want")); }
/* ---------- Up Next queue: your own ordered list of what to read next ---------- */
const queue = () => (S.queue||[]).filter(id=>status(id)==="want" && book(id));
const queueIdx = id => queue().indexOf(id);
function qAdd(id, front){ const q = queue().filter(x=>x!==id); front ? q.unshift(id) : q.push(id); S.queue = q; }
function qRemove(id){ S.queue = queue().filter(x=>x!==id); }
function qMove(id, d){ const q = queue(), i = q.indexOf(id), j = i+d; if(i<0 || j<0 || j>=q.length) return; [q[i],q[j]] = [q[j],q[i]]; S.queue = q; }
// Skipping sends a book to the back. Skip the same book twice and it starts counting as a mild "maybe not".
function qSkip(id){ const q = queue().filter(x=>x!==id); q.push(id); S.queue = q; const e = S.shelf[id]; if(e) e.skip = Math.min(99, (e.skip||0)+1); }
function upNext(){
  const q = queue(); if(q.length) return {b:book(q[0]), auto:false};
  const pool = candidates().filter(b=>(!PREFS.lanes.length || PREFS.lanes.includes(b.lane)) && (status(b.id)==="want" || !seriesBlocked(b)));
  const want = pool.filter(b=>status(b.id)==="want").sort(byScore);
  if(want.length) return {b:want[0], auto:true, fromList:true};
  pool.sort(byScore);
  return pool[0] ? {b:pool[0], auto:true} : null;
}

/* ---------- reading log: pages per day, for progress and the calendar ---------- */
function logPages(n, day=today()){ if(!(n>0)) return; S.log[day] = Math.min(5000, (S.log[day]||0) + Math.round(n)); }
function setPage(id, page){
  const b = book(id), e = S.shelf[id]||{}; if(!b || !b.p) return;
  page = Math.max(0, Math.min(b.p, Math.round(page)||0));
  const prev = e.page ?? Math.round((e.pct||0)*b.p/100);
  logPages(page - prev);
  setEntry(id, {page, pct: Math.round(page/b.p*100)});
}

/* ---------- small UI helpers ---------- */
// A short message at the bottom of the screen. With an action ({label, fn}) it shows a button, such as Undo, and stays a little longer.
let toastT, toastFn = null;
function toast(msg, act){
  const t=$("#toast"); toastFn = act ? act.fn : null;
  t.innerHTML = esc(msg) + (act ? ` <button class="toastbtn" data-act="toastact">${esc(act.label)}</button>` : "");
  t.hidden=false; clearTimeout(toastT); toastT=setTimeout(()=>{ t.hidden=true; toastFn=null; }, act ? (act.ms||7000) : 3200);
}
// Undo: copy the whole shelf before a change you might regret, and offer it back for a few seconds.
const snap = () => JSON.stringify(S);
function undoToast(msg, before, ms){
  toast(msg, {label:"Undo", ms:ms||8000, fn:()=>{ try{ S = cleanState(JSON.parse(before)) || S; }catch(e){ return; }
    if(S.profile.onboarded){ save(); recompute(); dirty.clear(); VIEWS.forEach(v=>dirty.add(v)); const h = location.hash.slice(1); show(h && h!=="onboard" ? h : "home"); } else { save(); recompute(); show(""); }
    toast("Undone."); }});
}
const OPEN = new Set();
document.addEventListener("toggle", e=>{ const d=e.target; if(d.classList && d.classList.contains("bk")) d.open ? OPEN.add(d.dataset.key) : OPEN.delete(d.dataset.key); if(d.id==="f-more"){ UI.filtersOpen = d.open; saveUI(); } }, true);

function whyLines(b){
  const f = fit(b.id), out = [], sn = nextInSeriesFor(b.id);
  if(sn) out.push(sn.gap ? `Continues the ${sn.name} series: you've read up to ${sn.after.t}, and this is #${sn.k}.` : `Next in the ${sn.name} series, after ${sn.after.t}${entry(sn.after.id).r?` (${starTxt(entry(sn.after.id).r)})`:""}.`);
  if(RATED.length>=8 && (!status(b.id) || status(b.id)==="want")){ const pc = percentile(f.pred); if(pc!==null) out.push(pc<=50 ? `Predicted ${pt(f.pred)}, which would put it in about your top ${pc}% of books you've scored.` : `Predicted ${pt(f.pred)}, around the middle or lower half of what you've scored.`); }
  if(f.hooks.length) out.push(`Has ${f.hooks.length===1?"one":f.hooks.length} of the things you said hook you: ${f.hooks.map(h=>TAGS[h].toLowerCase()).join(", ")}.`);
  const good = f.near.filter(x=>x.score>0.55 && x.r.r>=Math.max(4,(TP.raw||4))).slice(0,2);
  if(good.length) out.push(`Most like ${good.map(x=>`${x.r.t} (${starTxt(x.r.r)})`).join(" and ")}.`);
  if(f.author) out.push(`You've rated ${f.author.n} books by ${b.a}, averaging ${pt(f.author.avg)}${f.author.adj>=0.05?", so this one gets a boost":f.author.adj<=-0.05?", so this one is marked down a little":""}.`);
  if(f.acclaim>=0.05 && b.aw) out.push(`Award winner (${b.aw}).`);
  if(f.strong.length){ const t=f.strong[0]; out.push(`Books you've rated with “${TAGS[t]}” average ${pt(TP.aff[t].avg)}.`); }
  const top = f.near[0];
  if(top && top.score>0.45 && top.r.r < (TP.raw||4)-0.4) out.push(`Heads up: it's closest to ${top.r.t}, which you rated ${starTxt(top.r.r)}.`);
  if(f.warn) out.push(`Heads up: it's a lot like ${f.warn.r.t}, which you ${f.warn.r.st==="dnf"?"didn't finish":"passed on"}. That lowers its score a little.`);
  if(f.dislikes && f.dislikes.length){ const [k] = f.dislikes[0], dx = TP.dis[k]; out.push(`Marked down: you tend to score books with ${featName(k).toLowerCase()} lower than your usual${dx && dx.avg?` (they average ${pt(dx.avg)} for you)`:""}.`); }
  if(f.offLane) out.push(`It's outside the genres you picked (${b.lane}).`);
  if(f.conf==="low" && RATED.length>=5) out.push("This one's a best guess: none of the books you've rated are very much like it.");
  if(b.p) out.push(`About ${dd(daysFor(b.p))} at ${pagesPerDay().basis} (${pagesPerDay().ppd} pages a day).`);
  if(!RATED.length) out.unshift("Rate a few books you've read and these reasons get specific.");
  return out;
}
function statsGrid(b, e){
  const avgP = (()=>{ const r = readBooks().filter(x=>x.p); return r.length ? r.reduce((a,x)=>a+x.p,0)/r.length : null; })();
  const rows = [];
  if(b.p) rows.push(["Pages", fmt(b.p)], ["Reading time", `~${fmt(hrs(b.p))} hrs · ~${dd(daysFor(b.p))}`]);
  if(b.p && avgP) rows.push(["Vs. your average", `${b.p-avgP>=0?"+":"−"}${fmt(Math.abs(b.p-avgP))} pages`]);
  if(b.y) rows.push(["First published", b.y<0?`${-b.y} BC`:b.y]);
  if(b.lane) rows.push(["Genre", b.sub ? `${b.lane} · ${b.sub}` : b.lane]);
  if(b.cat) rows.push(["Series", b.series || "Standalone"]);
  if(b.pov) rows.push(["Narration", POVS[b.pov]]);
  if(b.set) rows.push(["Setting", b.set]);
  if(b.era) rows.push(["Era", ERAS[b.era]]);
  if(b.talk) rows.push(["Dialogue", `${meter(b.talk)}${TALK[b.talk]}`, true]);
  if(b.pace) rows.push(["Pace", `${meter(b.pace)}${PACE[b.pace]}`, true]);
  if(b.aw) rows.push(["Awards", b.aw]);
  if(b.gr) rows.push(["Goodreads average", `${b.gr.toFixed(2)} of 5 (about ${pt(b.gr)})`]);
  if(e && e.fmt) rows.push(["Format", FORMATS[e.fmt]]);
  if(e && e.start) rows.push(["Started", dateTxt(e.start)]);
  if(e && e.st==="dnf"){ rows.push(["Stopped at", `${e.pct||0}%${b.p?` · about page ${fmt(b.p*(e.pct||0)/100)}`:""}`]); if(e.stop) rows.push(["Stopped", dateTxt(e.stop)]); if(e.dr) rows.push(["Rating so far", starTxt(e.dr)]); }
  if(e && e.fin && e.st==="read") rows.push(["Finished", dateTxt(e.fin)]);
  if(e && e.st==="read" && e.start && e.fin){ const d=Math.max(1,Math.round((new Date(e.fin)-new Date(e.start))/864e5)); rows.push(["Took", `${dd(d)}${b.p?` · ${Math.round(b.p/d)} pages a day`:""}`]); }
  return `<dl class="stats">${rows.map(([k,v,raw])=>`<div><dt>${k}</dt><dd>${raw?v:esc(v)}</dd></div>`).join("")}</dl>`;
}
const tagList = b => b.tags.length ? `<div>${b.tags.map(t=>TAGS[t]?`<span class="tag${PREFS.hooks.includes(t)?" hook":""}">${esc(TAGS[t])}</span>`:"").join("")}</div>` : "";
function pills(b){
  const s = status(b.id), nx = upNext(), out = [];
  if(nx && nx.b && nx.b.id===b.id && s!=="read" && s!=="reading") out.push(`<span class="pill next">Up next</span>`);
  if(s==="read") out.push(`<span class="pill read">Read</span>`);
  if(s==="reading") out.push(`<span class="pill reading">Reading</span>`);
  if(s==="want") out.push(`<span class="pill want">On your list</span>`);
  if(s==="passed") out.push(`<span class="pill pass">Passed</span>`);
  if(s==="dnf") out.push(`<span class="pill dnf">Didn't finish · ${(entry(b.id).pct||0)}%</span>`);
  if((!s || s==="want") && nextInSeriesFor(b.id)) out.push(`<span class="pill series">Next in series</span>`);
  if(isSparse(b)) out.push(`<span class="pill sparse">Needs details</span>`);
  return out.join("");
}
// Predictions sit close together, so lead with a plain word: where the guess would land among the books you've scored
// (or, with fewer than 8 scores, how high the guess is). The number stays as the detail.
function band(f){
  const p = percentile(f.pred), v = pt(f.pred);
  const w = p!==null ? (p<=20 ? "great fit" : p<=45 ? "good bet" : p<=70 ? "maybe" : "unlikely") : (v>=85 ? "great fit" : v>=75 ? "good bet" : v>=65 ? "maybe" : "unlikely");
  return w + (f.conf==="low" && RATED.length>=5 ? "?" : "");
}
function scoreBadge(b){
  const e = entry(b.id);
  if(e && e.st==="read") return `<span class="score mine ${rCls(e.r)}" title="Your score out of 100"><span><b>${e.r ? pt(e.r) : "–"}</b><small>${e.r?"yours":"unrated"}</small></span></span>`;
  if(e && e.st==="dnf") return `<span class="score fit dnf" style="--v:${e.pct||0}" title="Where you stopped"><span><b>${e.pct||0}%</b><small>stopped</small></span></span>`;
  if(e && e.st==="reading") return `<span class="score fit" style="--v:${e.pct||0}" title="Progress"><span><b>${e.pct||0}%</b><small>read</small></span></span>`;
  const f = fit(b.id);
  return `<span class="score fit${f.conf==="low"&&RATED.length>=5?" guess":""}" style="--v:${f.fit}" title="Predicted score for you, out of 100${f.conf==="low"?" (best guess)":""}"><span><b>${RATED.length?pt(f.pred):"–"}</b><small>${RATED.length?band(f):"predicted"}</small></span></span>`;
}
// Scores out of 100: drag the slider or type a number. Nothing is saved until you let go or leave the box.
function ratingSelect(id, r, attr="data-rate", label="Your score"){
  const kind = attr==="data-drate" ? "dr" : "r", v = r ? pt(r) : "";
  return `<div class="ctrl"><span class="lbl">${label} <span class="muted">out of 100</span></span><div class="rate100">
    <input type="range" min="1" max="100" step="1" value="${v||70}" class="${v?"":"unset"}" data-r100="${esc(id)}" data-skind="${kind}" aria-label="${label}, out of 100">
    <input type="number" min="1" max="100" step="1" inputmode="numeric" value="${v}" placeholder="–" data-r100n="${esc(id)}" data-skind="${kind}" aria-label="${label}, type a number">
    ${v?`<button type="button" class="btn quiet sclear" data-rclear="${esc(id)}" data-skind="${kind}">Clear</button>`:""}</div></div>`;
}
// Save a score. The first time a finished book gets one, keep what Bookshelf predicted so it can show the miss.
function setScore(id, kind, points){
  const e = S.shelf[id] || {}, v = points ? Math.max(1, Math.min(100, Math.round(points))) : null;
  const patch = {[kind]: v ? v/20 : null};
  if(kind==="r" && v && !e.r && !e.pr && e.st==="read" && RATED.length>=5 && book(id)){ const f = fit(id); patch.pr = pt(f.pred); }
  if(kind==="r" && !v){ patch.pr = null; patch.why = null; }
  setEntry(id, patch);
}
function trackBox(b){
  const e = entry(b.id) || {}, s = e.st;
  const btn = (st,label) => `<button class="btn ghost" data-st="${st}" data-id="${b.id}" aria-pressed="${s===st}">${label}</button>`;
  let html = `<div class="actions">${btn("want","Want to read")}${btn("reading","Reading")}${btn("read","Read it")}${btn("dnf","Didn't finish")}${btn("passed","Not for me")}${s?`<button class="btn quiet" data-st="" data-id="${b.id}">Remove</button>`:""}</div>`;
  if(s==="want"){ const qi = queueIdx(b.id); html += `<div class="actions">${qi>=0?`<span class="pill next">Up next #${qi+1}</span>${qi>0?`<button class="btn ghost" data-act="qtop" data-id="${b.id}">Move to the top</button>`:""}<button class="btn quiet" data-act="qremove" data-id="${b.id}">Take out of Up Next</button>`:`<button class="btn ghost" data-act="qadd" data-id="${b.id}">Add to Up Next</button><button class="btn ghost" data-act="qtop" data-id="${b.id}">Read it next</button>`}</div>`; }
  if(s==="reading" && b.p) html += `<div class="track-row"><label class="ctrl"><span class="lbl">On page</span><input type="number" min="0" max="${b.p}" value="${e.page ?? Math.round((e.pct||0)*b.p/100)}" data-page="${b.id}" inputmode="numeric" aria-label="Page you're on"></label><div class="ctrl"><span class="lbl">Quick add</span><div class="actions">${[10,25,50].map(n=>`<button class="btn ghost" data-addp="${n}" data-id="${b.id}">+${n}</button>`).join("")}</div></div></div>`;
  if(s==="reading") html += `<div class="track-row"><label class="ctrl"><span class="lbl">Progress: <span id="pv-${b.id}">${e.pct||0}</span>%</span><input type="range" min="0" max="100" step="1" value="${e.pct||0}" data-pct="${b.id}" aria-label="Progress percent"></label><label class="ctrl"><span class="lbl">Started</span><input type="date" value="${e.start||""}" data-date="start" data-id="${b.id}"></label></div>`;
  if(s==="dnf") html += `<div class="track-row"><label class="ctrl"><span class="lbl">Stopped at: <span id="pv-${b.id}">${e.pct||0}</span>%</span><input type="range" min="0" max="100" step="1" value="${e.pct||0}" data-pct="${b.id}" aria-label="Where you stopped, percent"></label>${ratingSelect(b.id, e.dr, "data-drate", "Rating so far (optional)")}<label class="ctrl"><span class="lbl">Started</span><input type="date" value="${e.start||""}" data-date="start" data-id="${b.id}"></label><label class="ctrl"><span class="lbl">Stopped</span><input type="date" value="${e.stop||""}" data-date="stop" data-id="${b.id}"></label></div>
    <p class="muted small">Books you didn't finish stay off your recommendations and don't count toward your average or your taste charts. If you pick it back up, tap <b>Reading</b> and your place is kept.</p>`;
  if(s==="read") html += `<div class="track-row">${ratingSelect(b.id, e.r)}<label class="ctrl"><span class="lbl">Started</span><input type="date" value="${e.start||""}" data-date="start" data-id="${b.id}"></label><label class="ctrl"><span class="lbl">Finished</span><input type="date" value="${e.fin||""}" data-date="fin" data-id="${b.id}"></label></div>
    <label class="check"><input type="checkbox" data-fav="${b.id}"${PREFS.favorites.includes(b.id)?" checked":""}> One of my all-time favorites (counts extra in recommendations)</label>`;
  if(s==="read"||s==="reading"||s==="dnf") html += `<div class="ctrl"><span class="lbl">Format</span><div class="chips">${Object.entries(FORMATS).map(([k,l])=>`<button class="chip" data-fmt="${k}" data-id="${b.id}" aria-pressed="${e.fmt===k}">${l}</button>`).join("")}</div></div>`;
  if(s) html += `<label class="ctrl"><span class="lbl">Notes</span><textarea data-note="${b.id}" placeholder="What you thought">${esc(e.note||"")}</textarea></label>`;
  return `<div class="track-box">${html}</div>`;
}
function quickDetails(b){
  if(!isSparse(b)) return "";
  const pick = (k, label, opts) => `<div class="ctrl"><span class="lbl">${label}</span><div class="chips">${opts.map(([v,l])=>`<button class="chip" data-qd="${k}" data-v="${v}" data-id="${b.id}" aria-pressed="${String(b[k])===String(v)}">${l}</button>`).join("")}</div></div>`;
  return `<div class="quick"><div><b>Quick details</b> <span class="muted small">A few taps. They make this book count fully toward your recommendations.</span></div>
    ${b.lane?"":pick("lane","Genre",LANES.map(l=>[l,l]))}
    ${pick("pace","Pace",[[3,"Fast"],[2,"Steady"],[1,"Slow burn"]])}
    ${pick("talk","Dialogue",[[1,"Light"],[2,"Moderate"],[3,"Heavy"]])}
    ${pick("pov","Narrator",[["f","First person"],["t","Third person"],["o","Mixed or unusual"],["m","Memoir"],["r","Reported nonfiction"]])}
    <div class="ctrl"><span class="lbl">Themes (pick up to 5)</span><div class="chips">${Object.keys(TAGS).map(t=>`<button class="chip" data-qtag="${t}" data-id="${b.id}" aria-pressed="${b.tags.includes(t)}">${esc(TAGS[t])}</button>`).join("")}</div></div></div>`;
}
/* Covers: real ones from Open Library when this reader allows it, otherwise (and while loading) a generated title card. */
const LANE_HUE = {Thriller:200, Mystery:265, "Sci-fi":185, Fantasy:290, Literary:30, Historical:40, Horror:355, Romance:335, "Young adult":15, Nonfiction:150};
const hashN = t => { let h=0; for(const c of String(t)) h = (h*31 + c.charCodeAt(0))|0; return Math.abs(h); };
let COV = (()=>{ try{ return JSON.parse(localStorage.getItem("bookshelf-covers"))||{}; }catch(e){ return {}; } })();
const coversOn = () => S.profile.covers!=="off";
function coverEl(b){
  const hue = (LANE_HUE[b.lane] ?? 160) + (hashN(b.t)%24) - 12, light = 28 + hashN(b.a)%12;
  const n = COV[b.id], img = coversOn() && n>0 ? `<img src="https://covers.openlibrary.org/b/id/${n}-M.jpg" alt="" loading="lazy" onerror="this.remove()">` : "";
  return `<span class="cover" data-cid="${esc(b.id)}" style="--h:${hue};--l:${light}%" aria-hidden="true"><span class="ct">${esc(String(b.t).replace(/^(The|A|An) /,"").slice(0,1))}</span>${img}</span>`;
}
const COVQ = []; let covBusy = 0, covSaveT;
const covIO = "IntersectionObserver" in window ? new IntersectionObserver(es=>es.forEach(en=>{ if(en.isIntersecting){ covIO.unobserve(en.target); queueCover(en.target.dataset.cid); } }), {rootMargin:"200px"}) : null;
function queueCover(id){ if(!coversOn() || id in COV || COVQ.includes(id)) return; COVQ.push(id); pumpCovers(); }
async function pumpCovers(){
  while(covBusy<2 && COVQ.length){
    const id = COVQ.shift(), b = book(id); if(!b || id in COV) continue; covBusy++;
    (async()=>{
      try{
        const r = await fetch(`https://openlibrary.org/search.json?title=${encodeURIComponent(b.t)}&author=${encodeURIComponent(String(b.a).split(/ & | and |,/)[0])}&fields=cover_i&limit=5`);
        if(r.ok){ const j = await r.json(); const d = (j.docs||[]).find(x=>x.cover_i); COV[id] = d ? d.cover_i : 0; clearTimeout(covSaveT); covSaveT = setTimeout(()=>{ try{ localStorage.setItem("bookshelf-covers", JSON.stringify(COV)); }catch(e){} }, 800);
          if(d) $$(`.cover[data-cid="${CSS.escape(id)}"]`).forEach(el=>{ if(!el.querySelector("img")) el.insertAdjacentHTML("beforeend", `<img src="https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg" alt="" loading="lazy" onerror="this.remove()">`); }); }
      }catch(e){}
      covBusy--; setTimeout(pumpCovers, 250);
    })();
  }
}
function scanCovers(){
  if(!coversOn()) return;
  $$(".cover[data-cid]:not([data-seen])").forEach(el=>{ el.dataset.seen="1"; if(el.dataset.cid in COV) return; covIO ? covIO.observe(el) : queueCover(el.dataset.cid); });
}
let scanT; new MutationObserver(()=>{ clearTimeout(scanT); scanT = setTimeout(scanCovers, 60); }).observe(document.querySelector("main"), {childList:true, subtree:true});

function bookCard(b, opt={}){
  const key = (opt.ctx||"x")+":"+b.id, s = status(b.id);
  const meta = [esc(b.a), b.p?`${fmt(b.p)} pages`:"", b.lane?esc(b.lane):"", opt.note?`<b>${esc(opt.note)}</b>`:""].filter(Boolean).join(" · ");
  let body = (b.desc||b.hook) ? `<p class="desc">${esc(b.desc||b.hook)}</p>` : `<p class="muted">From ${b.src==="goodreads"?"your Goodreads import":"Open Library"}. Not in the Bookshelf catalog yet.</p>`;
  body += trackBox(b);
  if(!s || s==="want" || s==="passed"){
    const f = fit(b.id);
    if(opt.learning) body += `<p class="notice small"><b>Learning pick.</b> None of the books you've scored are much like this one, so Bookshelf can only guess. It's here on purpose: score it either way and future picks get sharper.</p>`;
    body += `<div><div class="eyebrow" style="margin-bottom:.35rem">Why it could work</div><ul class="why">${whyLines(b).map(l=>`<li>${esc(l)}</li>`).join("")}</ul></div>`;
    if(RATED.length) body += `<div class="near"><div class="eyebrow">Closest books you've read</div>${f.near.map(x=>`<div class="nearrow"><span>${esc(x.r.t)} <span class="muted">${starTxt(x.r.r)}</span></span><span class="bar"><i style="width:${Math.round(x.score*100)}%"></i></span><span class="muted small">${Math.round(x.score*100)}%</span></div>`).join("")}</div>`;
  }
  body += quickDetails(b) + statsGrid(b, entry(b.id)) + tagList(b);
  body += `<div class="actions"><a class="btn ghost" href="#book=${encodeURIComponent(b.id)}">Full page</a></div>`;
  if(s==="read"){ const sn = seriesNextAfter(b.id); body += `<div class="actions"><button class="btn ghost" data-act="like" data-id="${b.id}">Find books like this</button>${sn?`<button class="btn ghost" data-act="open" data-id="${sn.b.id}">Next in series: ${esc(sn.b.t)}</button>`:""}</div>`; }
  return `<li><details class="bk" data-key="${key}"${OPEN.has(key)?" open":""}><summary>${opt.badge || scoreBadge(b)}${coverEl(b)}<span style="min-width:0">${opt.rank?`<span class="rank">#${opt.rank} </span>`:""}<span class="bt">${esc(b.t)}</span><div class="bm">${meta}</div></span><span class="side">${pills(b)}<span class="chev" aria-hidden="true">›</span></span></summary><div class="body">${body}</div></details></li>`;
}
function dotPlot(rows, ref){
  const min=1, max=5, x = v => ((v-min)/(max-min)*100).toFixed(2);
  return `<div class="chart">${rows.map(r=>`<div class="dotrow"><span class="lab" title="${esc(r.label)}">${r.bold?`<b>${esc(r.label)}</b>`:esc(r.label)}</span><span class="dottrack"><span class="ref" style="left:${x(ref)}%"></span><span class="dot" style="left:${x(r.v)}%"></span></span><span class="val">${pt(r.v)} · ${r.n}</span></div>`).join("")}
  <div class="axis" aria-hidden="true"><span></span><div>${[1,2,3,4,5].map(v=>`<span>${v*20}</span>`).join("")}</div><span>avg · books</span></div></div>`;
}
function hbars(rows, unit=""){
  const max = Math.max(...rows.map(r=>r.v), 1);
  return `<div class="chart">${rows.map(r=>`<div class="hbar"><span class="lab" title="${esc(r.label)}">${esc(r.label)}</span><span class="track"><i style="width:${(r.v/max*100).toFixed(1)}%"></i></span><span class="val">${fmt(r.v)}${r.v===1 && unit===" books" ? " book" : unit}</span></div>`).join("")}</div>`;
}
function groupAvg(books, keyFn, order){
  const g={}; books.forEach(b=>{ const k=keyFn(b); if(k==null) return; (g[k] ||= []).push(b.r); });
  let keys = Object.keys(g); if(order) keys = order.filter(k=>g[k]);
  return keys.map(k=>({label:k, n:g[k].length, v:g[k].reduce((a,c)=>a+c,0)/g[k].length}));
}

