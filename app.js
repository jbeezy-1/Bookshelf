/* Bookshelf — app logic. Everything a reader enters stays in this browser (localStorage).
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
const today = () => new Date().toISOString().slice(0,10);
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
  return `<div class="chart">${rows.map(r=>`<div class="hbar"><span class="lab" title="${esc(r.label)}">${esc(r.label)}</span><span class="track"><i style="width:${(r.v/max*100).toFixed(1)}%"></i></span><span class="val">${fmt(r.v)}${unit}</span></div>`).join("")}</div>`;
}
function groupAvg(books, keyFn, order){
  const g={}; books.forEach(b=>{ const k=keyFn(b); if(k==null) return; (g[k] ||= []).push(b.r); });
  let keys = Object.keys(g); if(order) keys = order.filter(k=>g[k]);
  return keys.map(k=>({label:k, n:g[k].length, v:g[k].reduce((a,c)=>a+c,0)/g[k].length}));
}

/* ---------- onboarding ---------- */
let OB = {step:0, q:""};
let GRMSG = "";
function renderOnboard(){
  const P = S.profile, steps = 5;
  const bar = `<div class="steps" aria-hidden="true">${Array.from({length:steps},(_,i)=>`<i class="${i<=OB.step?"on":""}"></i>`).join("")}</div>`;
  let h = "";
  if(OB.step===0) h = `
    <div class="block"><div class="eyebrow">Welcome</div><h1>Your own bookshelf.</h1>
    <p class="lede">Track what you read, rate it, and get recommendations from about ${fmt(Math.floor(CAT.length/50)*50)} hand-described books, tuned to your taste. Everything you enter stays on this device.</p></div>
    <label class="ctrl"><span class="lbl">What should we call you? (optional)</span><input type="text" id="ob-name" value="${esc(P.name)}" placeholder="Your first name" autocomplete="given-name"></label>
    <div class="actions"><button class="btn big" data-ob="next">Get started</button><button class="btn ghost" data-ob="restore">Restore a backup</button></div>
    <p class="muted small">Use Goodreads? You can import your whole library in the next steps or any time from Profile.</p>`;
  if(OB.step===1) h = `
    <div class="block"><div class="eyebrow">Step 1 of 4</div><h2>Which genres do you enjoy?</h2><p class="lede">Pick as many as you like. Recommendations lean toward these, but nothing's off-limits.</p></div>
    <div class="chips">${LANES.map(l=>`<button class="chip" data-oblane="${l}" aria-pressed="${P.lanes.includes(l)}">${l}</button>`).join("")}</div>
    <div class="actions"><button class="btn big" data-ob="next">Next</button><button class="btn quiet" data-ob="back">Back</button></div>`;
  if(OB.step===2){
    const favs = P.favorites.map(book).filter(Boolean);
    h = `<div class="block"><div class="eyebrow">Step 2 of 4</div><h2>Pick a few books you loved.</h2><p class="lede">Three to five is ideal. They're saved with a score of 100 and anchor your recommendations. Or import your Goodreads library instead.</p></div>
    <input type="search" id="ob-q" placeholder="Search by title or author" value="${esc(OB.q)}" aria-label="Search books">
    <ul class="results" id="ob-results"></ul>
    ${favs.length?`<div class="block"><h3>Your picks</h3><div class="chips">${favs.map(b=>`<button class="chip" aria-pressed="true" data-obfav="${b.id}" title="Remove">${esc(b.t)} ✕</button>`).join("")}</div></div>`:""}
    <div class="panel block"><h3>Or import from Goodreads</h3><p class="small">On goodreads.com, go to <b>My Books → Import and export → Export library</b>, then choose the file here.</p><input type="file" accept=".csv,text/csv" data-grfile="1" aria-label="Goodreads export"><p class="muted small" data-grmsg="1">${esc(GRMSG)}</p></div>
    <div class="actions"><button class="btn big" data-ob="next">${favs.length||Object.keys(S.shelf).length?"Next":"Skip for now"}</button><button class="btn quiet" data-ob="back">Back</button></div>`;
  }
  if(OB.step===3) h = `
    <div class="block"><div class="eyebrow">Step 3 of 4</div><h2>What hooks you in a book?</h2><p class="lede">Pick up to four. Books with these get a boost.</p></div>
    <div class="chips">${HOOK_CHOICES.map(t=>`<button class="chip" data-obhook="${t}" aria-pressed="${P.hooks.includes(t)}">${esc(TAGS[t])}</button>`).join("")}</div>
    <p class="muted small" id="ob-hookmsg">${P.hooks.length}/4 picked</p>
    <div class="actions"><button class="btn big" data-ob="next">Next</button><button class="btn quiet" data-ob="back">Back</button></div>`;
  if(OB.step===4) h = `
    <div class="block"><div class="eyebrow">Step 4 of 4</div><h2>Last two quick ones.</h2></div>
    <div class="ctrl"><span class="lbl">Book length</span><div class="chips">${[[null,"No preference"],["short","Shorter, under 400"],["medium","Middle, 350–500"],["long","Long, 500+"]].map(([v,l])=>`<button class="chip" data-oblen="${v}" aria-pressed="${P.length===v}">${l}</button>`).join("")}</div></div>
    <div class="ctrl"><span class="lbl">Standalones or series?</span><div class="chips">${[["mix","Either"],["standalone","Standalones"],["series","I like a series"]].map(([v,l])=>`<button class="chip" data-obser="${v}" aria-pressed="${P.series===v}">${l}</button>`).join("")}</div></div>
    <div class="actions"><button class="btn big" data-ob="done">See my recommendations</button><button class="btn quiet" data-ob="back">Back</button></div>`;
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
    ${q.slice(0,3).map((id,i)=>{ const b = book(id); return `<div class="qrow">${coverEl(b)}<span class="qt"><b>${i+1}. ${esc(b.t)}</b><br><span class="muted small">${esc(b.a)}${b.p?` · ${fmt(b.p)} pages`:""}${RATED.length?` · predicted ${pt(fit(id).pred)}`:""}</span></span>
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
  <div class="block"><div class="eyebrow">${P.name?esc(P.name)+"'s bookshelf":"Your bookshelf"}</div>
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
function insights(){
  const out=[], avg=a=>a.reduce((s,b)=>s+b.r,0)/a.length;
  const withP = RATED.filter(b=>b.p);
  const hi = withP.filter(b=>b.r>=4.5), lo = withP.filter(b=>b.r<4.5);
  if(hi.length && lo.length) out.push(`Your favorite books (90 and up) average <b>${fmt(hi.reduce((a,b)=>a+b.p,0)/hi.length)} pages</b>. The rest average ${fmt(lo.reduce((a,b)=>a+b.p,0)/lo.length)}.`);
  const lanes = groupAvg(RATED,b=>b.lane).filter(x=>x.n>=2).sort((a,b)=>b.v-a.v);
  if(lanes.length>=2) out.push(`Highest-rated genre: <b>${esc(lanes[0].label)}</b> at ${pt(lanes[0].v)} (${lanes[0].n} books). Lowest: ${esc(lanes[lanes.length-1].label)} at ${pt(lanes[lanes.length-1].v)}.`);
  const fp = RATED.filter(b=>povClass(b)==="first"), tp = RATED.filter(b=>povClass(b)==="third");
  if(fp.length>=2 && tp.length>=2) out.push(`First-person books average <b>${pt(avg(fp))}</b> vs ${pt(avg(tp))} for third person.`);
  const fast = RATED.filter(b=>b.pace===3), slow = RATED.filter(b=>b.pace&&b.pace<3);
  if(fast.length>=2 && slow.length>=2) out.push(`Fast-paced books average <b>${pt(avg(fast))}</b> vs ${pt(avg(slow))} for steadier ones.`);
  const tags = Object.entries(TP.aff).filter(([,v])=>v.n>=2).sort((a,b)=>b[1].avg-a[1].avg||b[1].n-a[1].n);
  if(tags.length) out.push(`Best-rated theme: <b>${esc(TAGS[tags[0][0]])}</b>, ${pt(tags[0][1].avg)} across ${tags[0][1].n} books.`);
  const auth={}; readBooks().forEach(b=>auth[b.a]=(auth[b.a]||0)+1); const rep=Object.entries(auth).filter(([,n])=>n>1).sort((a,b)=>b[1]-a[1]).slice(0,3);
  if(rep.length) out.push(`Most-read author${rep.length>1?"s":""}: ${rep.map(([a,n])=>`${esc(a)} (${n})`).join(", ")}.`);
  return out;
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
let GOALEDIT = false;
function goalPanel(){
  const y = new Date().getFullYear(), g = goalFor(y), n = finishedIn(y).length;
  if(GOALEDIT || !g){
    if(!GOALEDIT && S.hints && S.hints["goal"+y]) return `<p class="muted small"><a href="#year" >Your ${y} in books</a> · <a href="#home" data-act="goaledit">Set a ${y} reading goal</a></p>`;
    return `<div class="panel resultbar"><span><b>${g?"Change your":"Set a"} ${y} reading goal</b> <span class="muted small">How many books do you want to finish this year?</span></span>
      <span class="actions"><input type="number" id="goal-n" min="1" max="500" value="${g||Math.max(12, n+4)}" style="width:6rem" aria-label="Books this year"><button class="btn" data-act="goalsave">Save</button>${g?`<button class="btn quiet" data-act="goaloff">Remove goal</button>`:`<button class="btn quiet" data-act="hint" data-k="goal${y}">No thanks</button>`}</span></div>`;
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
  const books = finishedIn(y), prev = finishedIn(y-1), g = goalFor(y);
  const undated = all.filter(b=>!b.fin).length;
  const chips = years.length>1 ? `<div class="chips">${years.map(v=>`<button class="chip" data-year="${v}" aria-pressed="${v===y}">${v}</button>`).join("")}</div>` : "";
  const head = `<div class="block"><div class="eyebrow">Year in review</div><h1>Your ${y} in books</h1>${chips}${finishedIn(y).length?`<div class="actions"><button class="btn big wplay" data-act="wplay" data-y="${y}">▶ Play your ${y} Wrapped</button></div>`:""}</div>`;
  if(!books.length){ $("#v-year").innerHTML = head + `<p class="empty">No finished books dated ${y} yet. Books count here once they have a finish date${undated?`. ${undated} of your read books ${undated===1?"doesn't":"don't"} have one: open them in My books to add it`:""}.</p>`; return; }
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
  shift.forEach(x=>facts.push(`${x.d>0?"More":"Less"} <b>${esc(x.l)}</b> than ${y-1} (${x.d>0?"+":""}${x.d}).`));
  const shelf = [...books].sort((a,b)=>String(a.fin).localeCompare(String(b.fin)));
  $("#v-year").innerHTML = head + `
  <div class="kpis">
    <div class="kpi"><b>${books.length}</b><span>books finished${g?` of ${g}`:""}</span></div>
    <div class="kpi"><b>${fmt(pages)}</b><span>pages</span></div>
    <div class="kpi"><b>${avg?pt(avg):"–"}</b><span>average rating</span></div>
    <div class="kpi"><b>${fmt(pages/ (y===thisY ? Math.max(1,(Date.now()-new Date(y,0,1))/864e5) : 365))}</b><span>pages a day</span></div>
    <div class="kpi"><b>${prev.length?(books.length-prev.length>=0?"+":"")+(books.length-prev.length):"–"}</b><span>vs. ${y-1}</span></div>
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
  const prev = finishedIn(y-1), pages = books.reduce((a,b)=>a+(b.p||0),0);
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
    <p class="ws">${st.goal ? (n>=st.goal ? `Your goal was ${st.goal}. You beat it${n>st.goal?` by ${n-st.goal}`:""}.` : `${Math.round(n/st.goal*100)}% of your goal of ${st.goal}.`) : ""} ${st.prev.length ? (n>st.prev.length ? `That's ${n-st.prev.length} more than ${y-1}.` : n<st.prev.length ? `${st.prev.length} in ${y-1}, so a quieter year.` : `Same as ${y-1}. Consistent.`) : ""}</p>`});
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

/* ---------- Discover ---------- */
const FS = Object.assign({mode:"fit", like:null, len:"any", lanes:null, series:"any", pace:"any", must:[], any:[], not:[], hooksMin:0, award:false, all:false, preset:"best", moods:[], conf:"any"}, (()=>{ try{ return JSON.parse(localStorage.getItem("bookshelf-find"))||{}; }catch(e){ return {}; } })());
if(!Array.isArray(FS.moods)) FS.moods = [];
if(String(FS.preset||"").startsWith("m-")){ FS.moods = [FS.preset]; Object.assign(FS, {preset:"", len:"any", pace:"any", must:[], any:[], not:[]}); }
function presets(){
  const favs = PREFS.favorites.map(book).filter(Boolean).slice(0,3);
  return [
    ["best","Best for you",{}],
    ...favs.map(b=>["like:"+b.id,`More like ${b.t.length>28?b.t.slice(0,26)+"…":b.t}`,{mode:"like",like:b.id,lanes:"all"}]),
    ["hooks","Lots of what hooks you",{hooksMin:2,lanes:"all"}],
    ["quick","Quick and gripping",{len:"short",pace:"3"}],
    ["big","Big and immersive",{len:"long+"}],
    ["awards","Award winners",{award:true,lanes:"all"}],
    ["different","Something different",{lanes:"off"}]
  ];
}
// Moods: quick ways in, regardless of the genres you picked.
const MOODS = [
  ["m-cantput","Can't put it down",{pace:"3", any:["twists","catmouse","mystery","survival"]}],
  ["m-flight","Short enough for a flight",{len:"flight"}],
  ["m-cozy","Cozy and comforting",{tone:["cozy","warm"], not:["dark"]}],
  ["m-dark","Dark and twisty",{must:["dark"], any:["twists","catmouse","mystery"]}],
  ["m-epic","Big summer epic",{len:"long+", any:["epic","worldbuild","family"]}],
  ["m-ideas","Big ideas",{must:["ideas"]}],
  ["m-true","True stories",{must:["truestory"]}],
  ["m-love","A love story",{must:["romance"]}],
  ["m-laugh","Make me laugh",{must:["funny"], not:["dark"]}],
  ["m-tears","Make me cry",{must:["emotional"]}]
];
// Moods stack: pick two or more and a book has to fit all of them.
const moodOK = b => FS.moods.every(k=>{ const m = (MOODS.find(x=>x[0]===k)||[])[2]; if(!m) return true;
  return inLen(b.p, m.len||"any") && (!m.tone || m.tone.includes(b.tone)) && (!m.pace || String(b.pace)===m.pace) && (m.must||[]).every(t=>b.tags.includes(t)) && (!(m.any||[]).length || m.any.some(t=>b.tags.includes(t))) && !(m.not||[]).some(t=>b.tags.includes(t)); });
function toggleMood(k){
  const had = FS.moods.length; toggleIn(FS.moods, k);
  if(!had && FS.moods.length) FS.lanes = [...LANES];          // moods look across every genre
  if(had && !FS.moods.length && FS.preset==="best") FS.lanes = null;
}
function applyPreset(key){
  const p = presets().find(x=>x[0]===key); if(!p) return; const v = p[2], mood = false;
  if(key==="best") FS.moods = [];
  Object.assign(FS, {preset:key, mode:v.mode||"fit", like:v.like||FS.like, len:v.len||"any", pace:v.pace||"any", must:[...(v.must||[])], any:[...(v.any||[])], not:[...(v.not||[])], hooksMin:v.hooksMin||0, series:"any", award:!!v.award, all:false});
  FS.lanes = FS.moods.length || v.lanes==="all" ? [...LANES] : v.lanes==="off" ? LANES.filter(l=>PREFS.lanes.length && !PREFS.lanes.includes(l)) : null;
}
// Confidence: "sure" keeps picks with lots of close matches among your scores; "long" keeps the best guesses.
const confOK = b => { if(FS.conf==="any" || RATED.length<5) return true; const c = fit(b.id).conf; return FS.conf==="sure" ? c!=="low" : c==="low"; };
const fLanes = () => FS.lanes || (PREFS.lanes.length ? PREFS.lanes : [...LANES]);
function findResults(){
  const like = FS.mode==="like" && FS.like ? book(FS.like) : null, lanes = fLanes();
  let list = candidates().filter(b=>
    (!b.lane || lanes.includes(b.lane)) && inLen(b.p, FS.len) && (FS.pace==="any" || String(b.pace)===FS.pace) &&
    (FS.series==="any" || (FS.series==="standalone" ? (!b.series || /stands alone/.test(b.series)) : (b.series && !/stands alone/.test(b.series)))) &&
    FS.must.every(t=>b.tags.includes(t)) && (!FS.any.length || FS.any.some(t=>b.tags.includes(t))) && !FS.not.some(t=>b.tags.includes(t)) &&
    (!FS.hooksMin || fit(b.id).hooks.length>=FS.hooksMin) && (!FS.award || b.aw) && (status(b.id)==="want" || !seriesBlocked(b)) &&
    moodOK(b) && confOK(b));
  list = list.map(b=>{ const sc = rank(b.id), sim = like ? similarity(b, like) : 0; return {b, key: like ? sim*0.7+(fitFromStars(sc)/100)*0.3 : sc, sim}; });
  list.sort((a,c)=>c.key-a.key || (fewRatings() ? knownRank(c.b.id)-knownRank(a.b.id) : 0));
  list = diversify(list, x=>x.b, like ? 0 : FAM_CAP);
  if(!like && fewRatings()) list = spreadLanes(list.slice(0,60), x=>x.b).concat(list.slice(60));
  // A learning pick: about one in ten, a deliberate long shot the model knows little about, still predicted to be decent.
  if(FS.mode==="fit" && FS.conf!=="sure" && RATED.length>=8 && list.length>14){
    const lp = list.slice(12).find(x=>fit(x.b.id).conf==="low" && fit(x.b.id).pred >= (TP.raw||4) - 0.15 && status(x.b.id)!=="want");
    if(lp){ list = list.filter(x=>x!==lp); list.splice(9, 0, {...lp, learning:true}); }
  }
  return list;
}
/* ---------- Describe it: type a premise, get books that fit ----------
   Runs entirely in the browser: the premise is matched against every book's description, hook, setting,
   subgenre and themes (with a small dictionary of related words), then blended with your predicted score. */
const STOP = new Set("a an the and or but of to in on at for with by from about into over after before under between through during without within is are was were be been being it its this that these those i me my we our you your he she they them his her their who whom which what where when why how there here some any all more most very just like want looking look across around set place book books novel story stories read something someone kind type set sort one ones lot really bit not no nor so than then also can could would should will do does did has have had".split(" "));
const stemW = w => w.length>5 && w.endsWith("ies") ? w.slice(0,-3)+"y" : w.length>5 && w.endsWith("ing") ? w.slice(0,-3) : w.length>4 && w.endsWith("ed") ? w.slice(0,-2) : w.length>4 && w.endsWith("es") ? w.slice(0,-2) : w.length>3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0,-1) : w;
const toks = t => String(t||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g," ").split(" ").filter(w=>w.length>1 && !STOP.has(w)).map(stemW);
// Related words: a premise that says "spy" should also find "espionage", "MI6", "agent"...
const SYN = {spy:"espionage agent intelligence cia mi5 mi6 kgb defector mole spie", heist:"con thief thieve robbery steal job crew caper", detective:"investigator inspector sleuth murder case cop police", murder:"kill killer killing death body",
  space:"ship starship planet galaxy astronaut station orbit mar moon alien", alien:"first contact extraterrestrial invasion", ai:"artificial intelligence robot android machine computer", robot:"android ai machine",
  magic:"wizard sorcer spell mage witch magician", dragon:"wyrm", war:"soldier battle army front military", wwii:"world war ii nazi 1940 1944 blitz", ww2:"world war ii nazi", ww1:"world war trench 1914 1918",
  time:"travel loop past future", survival:"stranded survive wilderness castaway", ocean:"sea ship sailor whal island", sea:"ocean ship sailor island", arctic:"ice polar antarctic expedition snow",
  baseball:"pitcher team league diamond", sport:"team game athlete coach season", football:"nfl team coach", school:"academy student college university boarding", college:"university student campus",
  funny:"comic humor witty hilariou", scary:"horror terrifying haunted dread", ghost:"haunt haunted spirit", haunted:"ghost house haunt", cult:"sect commune", serial:"killer murder",
  courtroom:"lawyer trial legal attorney judge", lawyer:"legal trial courtroom attorney firm", legal:"lawyer trial courtroom", mafia:"mob gangster crime boss", mob:"mafia gangster", western:"cowboy frontier ranger cattle outlaw",
  dystopia:"regime totalitarian future collapse", apocalypse:"collapse pandemic survivor end world", pandemic:"plague virus flu outbreak", plague:"pandemic virus outbreak", romance:"love affair marriage", love:"romance affair",
  revenge:"vengeance avenge betray", conspiracy:"cover secret plot", kingdom:"king queen throne court prince", royal:"king queen prince princess throne court", pirate:"ship sea caribbean", hacker:"computer cyber hack",
  family:"saga generation mother father sister brother daughter son", friendship:"friend", mountain:"climb climber everest", climbing:"everest mountain", true:"real", memoir:"life story", grief:"loss death mourn",
  small:"town village", town:"village small", heist2:"", victorian:"1880s 1890s 19th century london gaslit", india:"indian kerala bombay mumbai delhi calcutta punjab raj", china:"chinese beijing shanghai", japan:"japanese tokyo kyoto", africa:"african nigeria kenya congo ghana", france:"french paris", paris:"france french", russia:"russian moscow soviet", ireland:"irish dublin", italy:"italian rome venice florence naples", frozen:"ice snow arctic winter cold", planet:"world alien colony", medieval:"knight castle king", rome:"roman empire", roman:"rome empire", greek:"myth god ancient", myth:"god legend mythology",
  vampire:"blood undead", zombie:"undead plague", whodunit:"mystery murder detective", mystery:"puzzle secret detective", twist:"twisty surprise", underdog:"orphan outcast", orphan:"underdog", assassin:"killer hitman", hitman:"assassin killer"};
const SYNMAP = {}; Object.entries(SYN).forEach(([k,v])=>{ const ks = stemW(k); SYNMAP[ks] = toks(v).filter(x=>x!==ks); });
// Words that switch on a theme, a length or a pace directly.
const TAGWORD = {spy:"spy",espionage:"spy",heist:"heist",con:"heist",twist:"twists",twisty:"twists",narrator:"narrator",revenge:"revenge",survival:"survival",survive:"survival",funny:"funny",dark:"dark",war:"war",
  western:"western",space:"space",time:"time",sport:"sports",baseball:"sports",football:"sports",golf:"sports",romance:"romance",love:"romance",family:"family",nature:"nature",wilderness:"nature",gothic:"gothic",
  conspiracy:"conspiracy",mystery:"mystery",whodunit:"mystery",detective:"mystery",academy:"academy",school:"academy",science:"science",crime:"crime",mafia:"crime",mob:"crime",politic:"politics",epic:"epic",
  true:"truestory",memoir:"truestory",underdog:"underdog",coming:"coming",heartbreaking:"emotional",emotional:"emotional",cat:"catmouse",chase:"catmouse",hunt:"catmouse",manhunt:"catmouse"};
let PIDX = null;
function premiseIndex(){
  if(PIDX) return PIDX;
  const docs = CAT.map(b=>{ const f = {}; const add = (txt, w) => toks(txt).forEach(t=>f[t] = (f[t]||0) + w);
    add(b.desc||"", 1); add(b.hook, 1.5); add(b.set, 2); add(b.sub, 2); add(b.lane, 1.5); add(ERAS[b.era]||"", 1); add(b.tags.map(t=>TAGS[t]).join(" "), 2); add(b.t, 1);
    return {b, f, len:Object.values(f).reduce((a,x)=>a+x,0)}; });
  const df = {}; docs.forEach(d=>Object.keys(d.f).forEach(t=>df[t]=(df[t]||0)+1));
  const avg = docs.reduce((a,d)=>a+d.len,0)/docs.length;
  return PIDX = {docs, df, avg, N:docs.length};
}
function premiseSearch(q, includeRead){
  const I = premiseIndex(), raw = toks(q); if(!raw.length) return {list:[], terms:[]};
  const lower = q.toLowerCase();
  // Query terms with weights: what you typed counts fully, related words count less.
  const W = {}; raw.forEach(t=>{ W[t] = Math.max(W[t]||0, 1); (SYNMAP[t]||[]).forEach(s=>{ W[s] = Math.max(W[s]||0, 0.45); }); });
  const tagHits = new Set(raw.map(t=>TAGWORD[t]).filter(Boolean));
  if(/cat and mouse|cat-and-mouse/.test(lower)) tagHits.add("catmouse");
  if(/true story|based on a true|real life|nonfiction|non-fiction/.test(lower)) tagHits.add("truestory");
  if(/time travel|time loop|parallel world|multiverse/.test(lower)) tagHits.add("time");
  const len = /\b(short|quick|novella|weekend|flight)\b/.test(lower) ? "short" : /\b(long|doorstop|epic|immersive|sprawling)\b/.test(lower) ? "long+" : null;
  const pace = /fast|page.?turner|gripping|can'?t put|propulsive|thrill ride/.test(lower) ? 3 : /slow burn|slow-burn|quiet|meditative|leisurely/.test(lower) ? 1 : null;
  const lane = LANES.find(l=>lower.includes(l.toLowerCase())) || (/\bsci.?fi|science fiction\b/.test(lower) ? "Sci-fi" : /\bya\b|teen/.test(lower) ? "Young adult" : null);
  const k1 = 1.2, bb = 0.6;
  let out = I.docs.map(d=>{ let s = 0; const hit = [];
    for(const [t,w] of Object.entries(W)){ const tf = d.f[t]; if(!tf) continue; const idfv = Math.log(1 + (I.N - I.df[t] + 0.5)/(I.df[t] + 0.5));
      s += w * idfv * (tf*(k1+1))/(tf + k1*(1 - bb + bb*d.len/I.avg)); if(w===1) hit.push(t); }
    const tags = [...tagHits].filter(t=>d.b.tags.includes(t)); s += tags.length*1.2;
    // Books that cover more of what you described beat books that match one word many times.
    const cover = raw.length ? new Set(hit).size / new Set(raw).size : 0; s *= 0.55 + 0.45*cover;
    if(len && inLen(d.b.p, len)) s += 0.8; if(pace && d.b.pace===pace) s += 0.8; if(lane && d.b.lane===lane) s += 1.5;
    return {b:d.b, rel:s, hit, tags}; }).filter(x=>x.rel>0);
  if(!includeRead) out = out.filter(x=>!["read","dnf","passed"].includes(status(x.b.id)));
  const max = Math.max(...out.map(x=>x.rel), 1e-9);
  out = out.filter(x=>x.rel >= max*0.3).map(x=>({...x, key: x.rel/max*0.75 + (RATED.length ? fitFromStars(rank(x.b.id))/100*0.25 : 0)}));
  out.sort((a,c)=>c.key-a.key);
  // Words from the premise each book matched, in your own spelling.
  const orig = {}; String(q).toLowerCase().replace(/[^a-z0-9]+/g," ").split(" ").forEach(w=>{ if(w) orig[stemW(w)] ||= w; });
  out.forEach(x=>{ x.words = [...new Set(x.hit.map(t=>orig[t]||t))].slice(0,5); });
  return {list: diversify(out, x=>x.b), terms: raw};
}
/* ---------- Mood search: "cozy and short", "dark and fast", "funny YA, not too long" ----------
   Reads mood words out of what you typed (tone, length, pace, audience, genre, heat, themes) using the
   catalog-fields.js fields, and ranks what fits by the score you'd likely give it. Anything left over that
   isn't a mood word ("a heist in Venice") still goes through the premise matcher above. All offline. */
const MOOD_TONES = [   // [pattern, tones that fit (first is the closest), label, scary: horror, gothic or dark books only]
  [/\b(cozy|cosy|comforting|comfort read|gentle|soothing|wholesome|feel[- ]?good|low[- ]stakes|snug)\b/, ["cozy","warm"], "Cozy"],
  [/\b(warm|heart[- ]?warming|uplifting|hopeful|joyful|charming|upbeat|happy|light[- ]?hearted|light|easy|sweet)\b/, ["warm","cozy"], "Warm"],
  [/\b(bittersweet|melancholy|melancholic|wistful|poignant|sad|tear[- ]?jerker|moving|heartbreaking|tender)\b/, ["bittersweet"], "Bittersweet"],
  [/\b(scary|creepy|spooky|eerie|unsettling|terrifying|chilling)\b/, ["bleak","tense"], "Scary", true],
  [/\b(tense|suspenseful|nail[- ]?biting|edge of (my|your) seat|thrilling|intense|gripping)\b/, ["tense"], "Tense"],
  [/\b(dark|bleak|grim|gritty|brutal|disturbing|harrowing|twisted|depressing|heavy)\b/, ["bleak","tense"], "Dark"]
];
const MOOD_LEN = [     // [pattern, min pages, max pages, label]
  [/\bunder (\d{2,4}) pages\b/, 0, null, null],
  [/\b(one sitting|flight|plane|afternoon|tiny|very short)\b/, 0, 300, "Under 300 pages"],
  [/\b(short|quick|novella|slim|brief|weekend|bite[- ]?sized)\b/, 0, 350, "Under 350 pages"],
  [/\b(medium|mid[- ]length)\b/, 300, 500, "300–500 pages"],
  [/\b(long|big|chunky|doorstop(per)?|immersive|sprawling|meaty|epic)\b/, 500, 1e9, "500+ pages"]
];
const MOOD_PACE = [
  [/\b(fast|fast[- ]paced|page[- ]?turner|propulsive|pacy|action[- ]packed|bingeable|can'?t put (it )?down|unputdownable)\b/, 3, "Fast"],
  [/\b(slow|slow[- ]paced|leisurely|meditative|quiet|unhurried|languid|literary pace)\b/, 1, "Slow"]
];
const MOOD_AUD = [
  [/\b(ya|teen|teens|teenage|young adult)\b/, "ya", "Young adult"],
  [/\b(middle[- ]grade|kids?|children'?s?|for (my )?(son|daughter|kid))\b/, "mg", "Middle grade"],
  [/\b(adult|grown[- ]?up)\b/, "adult", "Adult"]
];
const MOOD_HEAT = [
  [/\b(sweet romance|clean romance|clean|closed[- ]door|no spice|not spicy|chaste)\b/, [1], "Sweet (no spice)"],
  [/\b(steamy|smutty|smut|explicit|very spicy)\b/, [3], "Steamy"],
  [/\b(spicy|spice|sexy)\b/, [2,3], "Spicy"]
];
const MOOD_LANE = [
  [/\b(thrillers?)\b/, "Thriller"], [/\b(myster(y|ies)|whodunnits?|whodunits?|detective)\b/, "Mystery"], [/\b(sci[- ]?fi|science fiction|scifi)\b/, "Sci-fi"],
  [/\b(fantasy|fantasies)\b/, "Fantasy"], [/\b(literary|literary fiction)\b/, "Literary"], [/\b(historical|historical fiction)\b/, "Historical"],
  [/\b(horror)\b/, "Horror"], [/\b(romances?|love stor(y|ies))\b/, "Romance"], [/\b(non[- ]?fiction|true stor(y|ies)|memoirs?)\b/, "Nonfiction"]
];
// Sub-genre families people name in words; anything else matches a family's own name ("space opera", "true crime").
const FAM_ALIAS = {"rom com":"romcom","romcom":"romcom","romantic comedy":"romcom","cozy mystery":"cozy-mystery","cosy mystery":"cozy-mystery","cozy mysteries":"cozy-mystery",
  "spy novel":"spy-thriller|classic-spy","spy thriller":"spy-thriller|classic-spy","spy":"spy-thriller|classic-spy","psychological thriller":"psych-suspense","domestic thriller":"psych-suspense",
  "noir":"crime-noir","hard sci fi":"hard-sf","hard sf":"hard-sf","ghost story":"ghost-haunted","haunted house":"ghost-haunted","courtroom":"legal","legal thriller":"legal",
  "fairy tale":"myth-fairytale","retelling":"myth-fairytale","small town romance":"small-town-romance","sports romance":"sports-romance"};
// Theme words: every theme's own label ("found family", "enemies to lovers") plus a few everyday ones.
const MOOD_TAGWORDS = {funny:"funny",hilarious:"funny",humor:"funny",humour:"funny",witty:"funny","laugh out loud":"funny",laugh:"funny",twisty:"twists",twists:"twists","plot twist":"twists",
  romantic:"romance",magical:"magic","slow burn":"slowburn",heist:"heist",revenge:"revenge",survival:"survival",gothic:"gothic",epic:"epic","true story":"truestory","dark academia":"academy"};
const MOOD_NEG = /\b(?:not|no|nothing|never|without|avoid|skip|less|but not|isn'?t|not too|not very|not overly|not that)\s+(?:too |very |overly |that |much |a |any )?([a-z'-]+)/g;
const MOOD_FILLER = new Set("and or but with plus also please give me i want need something anything book books read reads novel novels story stories kind sort of really very bit little pretty quite that feels feel vibe vibes mood one ones".split(" "));
const moodClean = q => " "+String(q||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[’‘]/g,"'").replace(/[^a-z0-9' -]+/g," ").replace(/\s+/g," ")+" ";
function famPhrases(){
  if(famPhrases.c) return famPhrases.c;
  const fams = new Set(CAT.map(b=>b.fam).filter(Boolean)), out = [];
  Object.entries(FAM_ALIAS).forEach(([p,f])=>{ const fs = f.split("|").filter(x=>fams.has(x)); if(fs.length) out.push([p, fs]); });
  fams.forEach(f=>{ const p = f.replace(/-/g," "); if(p.includes(" ") && !FAM_ALIAS[p]) out.push([p,[f]]); });
  return famPhrases.c = out.sort((a,b)=>b[0].length-a[0].length);
}
function tagPhrases(){
  if(tagPhrases.c) return tagPhrases.c;
  const out = Object.entries(MOOD_TAGWORDS).filter(([,t])=>TAGS[t]);
  Object.entries(TAGS).forEach(([k,l])=>{ const p = moodClean(l).trim();   // "Dark" is a tone here, not a theme
    if(p.length>3 && !MOOD_TAGWORDS[p] && !MOOD_TONES.some(([re])=>re.test(" "+p+" "))) out.push([p,k]); });
  return tagPhrases.c = out.sort((a,b)=>b[0].length-a[0].length);
}
// "found family" also matches "found-family"; words are escaped so labels like "Cat-and-mouse" are safe.
const phraseRe = (p, tail="") => new RegExp("\\b"+p.split(/[- ]+/).map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("[- ]?")+tail+"\\b");
// Turn a query into mood facets. Each facet keeps the words it came from, so it can be shown and removed.
function parseMood(q){
  let s = moodClean(q); const F = [];
  const take = (re, fn) => { re.lastIndex = 0; let m; const g = new RegExp(re.source, "g");
    while((m = g.exec(s))){ const r = fn(m); if(r === false) continue; F.push({...r, src:m[0].trim()}); s = s.slice(0,m.index)+" ".repeat(m[0].length)+s.slice(m.index+m[0].length); g.lastIndex = m.index+m[0].length; } };
  // "not too dark", "nothing sad", "no romance": the word after a negation is something to avoid.
  take(MOOD_NEG, m=>{ const w = " "+m[1]+" ";
    const t = MOOD_TONES.find(([re])=>re.test(w)); if(t) return {k:"notone", tones:t[1][0]==="cozy"||t[1][0]==="warm" ? t[1] : [t[1][0]], label:"Not "+t[2].toLowerCase()};
    if(/\b(long|big|chunky|doorstop)\b/.test(w)) return {k:"len", min:0, max:500, label:"Not too long"};
    if(/\b(short)\b/.test(w)) return {k:"len", min:300, max:1e9, label:"Not too short"};
    if(/\b(slow)\b/.test(w)) return {k:"pace", pace:[2,3], label:"Not slow"};
    if(/\b(romance|romantic|love)\b/.test(w)) return {k:"notag", tags:["romance"], lanes:["Romance"], label:"No romance"};
    if(/\b(spice|spicy|smut|sex)\b/.test(w)) return {k:"heat", heat:[1], allowNone:true, label:"No spice"};
    const ln = MOOD_LANE.find(([re])=>re.test(w)); if(ln) return {k:"notag", tags:[], lanes:[ln[1]], label:"No "+ln[1].toLowerCase()};
    const tg = tagPhrases().find(([p])=>w.includes(" "+p+" ")); if(tg) return {k:"notag", tags:[tg[1]], label:"No "+TAGS[tg[1]].toLowerCase()};
    return false; });
  // Heat and named sub-genres first, since they contain mood words ("sweet romance", "cozy mystery").
  MOOD_HEAT.forEach(([re,h,l])=>take(re, ()=>({k:"heat", heat:h, label:l})));
  famPhrases().forEach(([p,fs])=>take(phraseRe(p, "s?"), ()=>({k:"fam", fams:fs, label:p.replace(/^./,c=>c.toUpperCase())})));
  MOOD_LEN.forEach(([re,min,max,l])=>take(re, m=>max===null ? {k:"len", min:0, max:+m[1], label:`Under ${m[1]} pages`} : {k:"len", min, max, label:l}));
  MOOD_PACE.forEach(([re,p,l])=>take(re, ()=>({k:"pace", pace:[p], label:l})));
  MOOD_AUD.forEach(([re,a,l])=>take(re, ()=>({k:"aud", aud:a, label:l})));
  tagPhrases().forEach(([p,t])=>take(phraseRe(p), ()=>({k:"tag", tags:[t], label: MOOD_TAGWORDS[p] ? p.replace(/^./,c=>c.toUpperCase()) : TAGS[t]})));
  MOOD_TONES.forEach(([re,t,l,scary])=>take(re, ()=>({k:"tone", tones:t, label:l, scary:!!scary})));
  MOOD_LANE.forEach(([re,l])=>take(re, ()=>({k:"lane", lane:l, label:l})));
  const rest = s.split(" ").filter(w=>w && !MOOD_FILLER.has(w) && !STOP.has(w) && !/^\d+$/.test(w)).join(" ");
  return {facets:F, rest};
}
// Does a book fit one facet? Facets of the same kind combine with "or" ("cozy or warm"), different kinds with "and".
function moodFits(b, f){
  switch(f.k){
    case "tone": return f.tones.includes(b.tone) && (!f.scary || b.lane==="Horror" || b.tags.includes("gothic"));
    case "notone": return !b.tone || !f.tones.includes(b.tone);
    case "len": return !!b.p && b.p>=f.min && b.p<f.max;
    case "pace": return f.pace.includes(b.pace);
    case "aud": return (b.aud || (b.lane==="Young adult" ? "ya" : "adult"))===f.aud;
    case "heat": return f.heat.includes(b.heat) || (f.allowNone && !b.heat);
    case "fam": return f.fams.includes(b.fam || subFamily(b));
    case "lane": return b.lane===f.lane || (f.lane==="Romance" && !!b.heat);
    case "tag": return f.tags.some(t=>b.tags.includes(t));
    case "notag": return !f.tags.some(t=>b.tags.includes(t)) && !(f.lanes||[]).includes(b.lane);
  }
  return true;
}
function moodOkAll(b, facets){
  const by = {}; facets.forEach(f=>(by[f.k] ||= []).push(f));
  return Object.entries(by).every(([k,fs])=> k==="notone"||k==="notag" ? fs.every(f=>moodFits(b,f)) : fs.some(f=>moodFits(b,f)));
}
// When too few books fit everything, let go of the least central parts first.
const MOOD_LOOSEN = ["pace","tag","heat","len"];
const MOOD_NAMES = {pace:"pace", tag:"theme", heat:"heat", len:"length"};
function moodSearch(q, includeRead){
  const {facets, rest} = parseMood(q);
  if(!facets.length) return {...premiseSearch(q, includeRead), facets, rest, loosened:[]};
  let pool;
  if(rest){ const p = premiseSearch(rest, includeRead); pool = p.list.map(x=>({...x})); }
  else pool = (includeRead ? CAT.concat(Object.values(S.custom)) : candidates()).filter(b=>status(b.id)==="want" || !seriesBlocked(b)).map(b=>({b, hit:[], tags:[], words:[]}));
  let use = facets, loosened = [];
  const fitsN = fs => pool.filter(x=>moodOkAll(x.b, fs));
  let out = fitsN(use);
  for(const k of MOOD_LOOSEN){ if(out.length>=8) break; if(!use.some(f=>f.k===k)) continue;
    const next = use.filter(f=>f.k!==k), o2 = fitsN(next); if(o2.length>out.length){ use = next; out = o2; loosened.push(MOOD_NAMES[k]); } }
  // Closest tone first ("cozy" before "warm" when you asked for cozy), then the score you'd likely give it.
  const tf = facets.filter(f=>f.k==="tone"), lanes = facets.filter(f=>f.k==="lane"), tagF = facets.filter(f=>f.k==="tag");
  out = out.map(x=>{ const b = x.b, sc = RATED.length ? fitFromStars(rank(b.id))/100 : 0.5;
    const near = tf.length ? tf.some(f=>f.tones[0]===b.tone) ? 0.03 : 0 : 0;
    const tagHit = tagF.filter(f=>moodFits(b,f)).length*0.03, partial = facets.filter(f=>!use.includes(f) && moodFits(b,f)).length*0.04;
    const key = (rest ? x.key*0.6 + sc*0.4 : sc) + near + tagHit + partial;
    return {...x, key, why: moodWhy(b, facets)}; });
  out.sort((a,c)=>c.key-a.key || (fewRatings() ? knownRank(c.b.id)-knownRank(a.b.id) : 0));
  const famAsked = facets.some(f=>f.k==="fam");
  let list = diversify(out, x=>x.b, famAsked ? 0 : FAM_CAP);
  if(!rest && fewRatings() && !lanes.length && !famAsked) list = spreadLanes(list.slice(0,60), x=>x.b).concat(list.slice(60));
  return {list, facets, rest, loosened};
}
const TONE_WORD = {cozy:"Cozy", warm:"Warm", bittersweet:"Bittersweet", tense:"Tense", bleak:"Dark"};
function moodWhy(b, facets){
  const ks = new Set(facets.map(f=>f.k)), out = [];
  if((ks.has("tone")||ks.has("notone")) && b.tone) out.push(TONE_WORD[b.tone]);
  if(ks.has("pace") && b.pace) out.push(["","Slow","Steady","Fast"][b.pace]+" pace");
  if(ks.has("heat") && b.heat) out.push(["","Sweet","Some spice","Steamy"][b.heat]);
  facets.filter(f=>f.k==="tag" && moodFits(b,f)).forEach(f=>out.push(TAGS[f.tags[0]]));
  return out.join(" · ");
}
// Take one facet's words out of the query (the × on a "Reading this as" chip).
const dropMoodWords = (q, src) => String(q).replace(new RegExp(src.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"), "i"), " ")
  .replace(/\s*,\s*(,\s*)+/g,", ").replace(/\b(and|or|but)\s+(and|or|but)\b/gi,"$1").replace(/^[\s,]*((and|or|but)\s+)?|[\s,]*(\s(and|or|but))?[\s,]*$/gi,"").replace(/\s{2,}/g," ").trim();
const PQ = (()=>{ try{ return JSON.parse(localStorage.getItem("bookshelf-premise"))||{q:"", read:false, all:false}; }catch(e){ return {q:"", read:false, all:false}; } })();
const PREMISE_EX = ["Funny YA, not too long","Spicy rom-com","A spy thriller in Cold War Berlin","A heist crew in a fantasy city","Survival in the Arctic","A haunted house in the countryside"];
function renderPremise(){
  const el = $("#p-results"); if(!el) return;
  try{ localStorage.setItem("bookshelf-premise", JSON.stringify(PQ)); }catch(e){}
  if(!PQ.q.trim()){ el.innerHTML = `<div class="chips">${PREMISE_EX.map(x=>`<button class="chip" data-pex="${esc(x)}">${esc(x)}</button>`).join("")}</div>`; return; }
  const {list, facets, rest, loosened} = moodSearch(PQ.q, PQ.read), show = PQ.all ? list.slice(0,40) : list.slice(0,10);
  const mood = facets.length>0;
  const readAs = mood ? `<div class="moodread"><span class="muted small">Reading this as</span> ${facets.map((f,i)=>`<button class="chip" data-mdrop="${i}" aria-label="Remove ${esc(f.label)}">${esc(f.label)} <span aria-hidden="true">×</span></button>`).join(" ")}${rest?` <span class="muted small">+ “${esc(rest.slice(0,40))}”</span>`:""}</div>` : "";
  const lede = !mood ? "Best matches first, nudged toward books you'd likely score high. Open one to see why it fits you."
    : (rest ? "Books that fit the mood and match your other words, nudged toward ones you'd likely score high." : RATED.length ? "Everything that fits the mood, ranked by the score you'd likely give it." : "Everything that fits the mood. Score a few books you've read and these get ranked for you.")
      + (loosened.length ? ` Only a few books fit all of it, so some of these miss on ${loosened.join(" or ")}.` : "");
  el.innerHTML = `${readAs}<div class="resultbar"><h3>${list.length?`${list.length} book${list.length===1?"":"s"} fit “${esc(PQ.q.trim().slice(0,60))}”`:"No close matches"}</h3><span class="actions"><label class="check"><input type="checkbox" id="p-read"${PQ.read?" checked":""}> Include books I've read</label><button class="btn quiet" data-act="pclear">Clear</button></span></div>
    ${list.length?`<p class="muted small">${lede}</p><ul class="books">${show.map((x,i)=>bookCard(x.b,{ctx:"prem", rank:i+1, note: x.why ? x.why : x.words.length ? "Matches: "+x.words.join(", ") : x.tags.length ? "Matches: "+x.tags.map(t=>TAGS[t].toLowerCase()).join(", ") : ""})).join("")}</ul>${list.length>10?`<button class="btn ghost" data-act="pall">${PQ.all?"Show top 10":"Show more"}</button>`:""}`
      :`<p class="empty">Nothing in the catalog matches that. Try a mood (“cozy and short”, “dark and fast”), a setting (“Montana”, “1920s Paris”) or a situation (“trapped”, “heist”).</p>`}`;
}
function renderDiscoverControls(){
  const tagOpts = ["narrator","catmouse","twists","underdog","mystery","spy","time","heist","war","academy","worldbuild","science","funny","emotional","epic","truestory","sports","space"];
  const readOpts = readBooks().sort((a,b)=>(b.r||0)-(a.r||0));
  $("#v-discover").innerHTML = `
  <div class="block"><div class="eyebrow">Discover</div><h2>What are you in the mood for?</h2>
    <p class="lede">Describe it, pick a mood, or just scroll: everything is ranked by the score you'd likely give it. ${RATED.length<5?"Rate more of what you've read and this gets sharper.":""}</p></div>
  <div class="panel block" id="premise"><h3>Describe what you want</h3>
    <p class="muted small">A mood (“dark and fast”), a setting or a situation, in your own words.</p>
    <form class="premform" data-premise="1"><input type="search" id="p-q" value="${esc(PQ.q)}" placeholder="e.g. cozy and short, or a con artist in 1920s New York" aria-label="Describe the book you want" enterkeyhint="search"><button class="btn" type="submit">Find books</button></form>
    <div id="p-results"></div></div>
  <div class="panel controls">
    <div class="ctrl"><span class="lbl">Or pick a mood <span class="muted">· combine a few if you like</span></span><div class="chips">${MOODS.map(([k,l])=>`<button class="chip" data-mood="${k}" aria-pressed="${FS.moods.includes(k)}">${esc(l)}</button>`).join("")}${FS.moods.length?`<button class="chip quietchip" data-mood="__clear">Clear moods</button>`:""}</div></div>
    <details class="morefilters" id="f-more"${UI.filtersOpen?" open":""}><summary class="btn ghost" id="f-more-sum">${filterLabel()}</summary>
    <div class="ctrl"><span class="lbl">Start from</span><div class="chips">${presets().map(([k,l])=>`<button class="chip" data-preset="${k}" aria-pressed="${FS.preset===k}">${esc(l)}</button>`).join("")}</div></div>
    ${readOpts.length?`<div class="ctrl"><span class="lbl">Rank by</span><div class="chips"><button class="chip" data-fmode="fit" aria-pressed="${FS.mode==="fit"}">Best fit for you</button><button class="chip" data-fmode="like" aria-pressed="${FS.mode==="like"}">Most like a book you've read</button>
      <select id="f-like" aria-label="Book to compare against" style="width:auto;min-width:12rem"${FS.mode==="like"?"":" hidden"}>${readOpts.map(b=>`<option value="${b.id}"${FS.like===b.id?" selected":""}>${esc(b.t)}${b.r?` (${starTxt(b.r)})`:""}</option>`).join("")}</select></div></div>`:""}
    <div class="ctrl"><span class="lbl">Genres</span><div class="chips">${LANES.map(l=>`<button class="chip" data-flane="${l}" aria-pressed="${fLanes().includes(l)}">${l}</button>`).join("")}</div></div>
    <div class="selects">
      <label class="ctrl"><span class="lbl">Length</span><select id="f-len">${Object.entries(LENF).map(([k,v])=>`<option value="${k}"${FS.len===k?" selected":""}>${v[0]}</option>`).join("")}</select></label>
      <label class="ctrl"><span class="lbl">Pace</span><select id="f-pace"><option value="any">Any pace</option><option value="3"${FS.pace==="3"?" selected":""}>Fast</option><option value="2"${FS.pace==="2"?" selected":""}>Steady</option><option value="1"${FS.pace==="1"?" selected":""}>Slow burn</option></select></label>
      <label class="ctrl"><span class="lbl">Series</span><select id="f-series"><option value="any">Either</option><option value="standalone"${FS.series==="standalone"?" selected":""}>Standalone</option><option value="series"${FS.series==="series"?" selected":""}>Start a series</option></select></label>
      <label class="ctrl"><span class="lbl">Confidence</span><select id="f-conf"><option value="any">All picks</option><option value="sure"${FS.conf==="sure"?" selected":""}>Confident picks only</option><option value="long"${FS.conf==="long"?" selected":""}>Long shots only</option></select></label>
      <label class="ctrl"><span class="lbl">Your hooks</span><select id="f-hooks"><option value="0">Any</option><option value="1"${FS.hooksMin===1?" selected":""}>At least 1</option><option value="2"${FS.hooksMin===2?" selected":""}>At least 2</option><option value="3"${FS.hooksMin===3?" selected":""}>At least 3</option></select></label>
    </div>
    <div class="ctrl"><span class="lbl">Must include</span><div class="chips">${tagOpts.map(t=>`<button class="chip" data-fmust="${t}" aria-pressed="${FS.must.includes(t)}">${esc(TAGS[t])}</button>`).join("")}</div></div>
    <label class="check"><input type="checkbox" id="f-award"${FS.award?" checked":""}> Major award winners only</label>
    </details>
  </div>
  <div id="f-results" class="block"></div>`;
  renderPremise();
}
// How many of the tucked-away filters are on, so the "Filters" button says so even when it's closed.
function filterCount(){ return (FS.preset && FS.preset!=="best" ? 1 : 0) + (FS.mode==="like" ? 1 : 0) + (FS.lanes ? 1 : 0) + (FS.len!=="any") + (FS.pace!=="any") + (FS.series!=="any") + (FS.conf!=="any") + (FS.hooksMin ? 1 : 0) + FS.must.length + (FS.award ? 1 : 0); }
const filterLabel = () => { const n = filterCount(); return `Filters${n?` (${n} on)`:""}`; };
function renderDiscoverResults(){
  try{ localStorage.setItem("bookshelf-find", JSON.stringify(FS)); }catch(e){}
  const fsum = $("#f-more-sum"); if(fsum) fsum.textContent = filterLabel();
  const list = findResults(), like = FS.mode==="like" && FS.like ? book(FS.like) : null, show = FS.all ? list : list.slice(0,12);
  const el = $("#f-results"); if(!el) return;
  el.innerHTML = `<div class="resultbar"><h3>${list.length} match${list.length===1?"":"es"}${like?` · ranked by similarity to ${esc(like.t)}`:""}</h3><button class="btn ghost" data-act="surprise"${list.length?"":" disabled"}>Surprise me</button></div>
    ${FS.conf!=="any" && RATED.length>=5?`<p class="muted small">${FS.conf==="sure"?"Showing picks with several close matches among books you've scored, so the prediction is well grounded.":"Showing long shots: books unlike anything you've scored. The prediction is a best guess, so these are where surprises live."}</p>`:""}
    ${list.length?`<ul class="books">${show.map((x,i)=>bookCard(x.b,{ctx:"disc",rank:i+1, note:x.learning?"Learning pick":"", learning:x.learning})).join("")}</ul>`:`<p class="empty">Nothing matches every filter${FS.moods.length>1?", and these moods together may not overlap":""}. Try removing a mood or a “Must include” theme, or widening the length.</p>`}
    ${list.length>12?`<button class="btn ghost" data-act="findall">${FS.all?"Show top 12":"Show all "+list.length}</button>`:""}`;
}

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
    ${queue().map((id,i,q)=>{ const b = book(id); return `<div class="qrow">${coverEl(b)}<span class="qt"><b>${i+1}. <a href="#book=${encodeURIComponent(id)}">${esc(b.t)}</a></b><br><span class="muted small">${esc(b.a)}${b.p?` · ${fmt(b.p)} pages`:""}${RATED.length?` · predicted ${pt(fit(id).pred)}`:""}</span></span><span class="qacts">${i>0?`<button class="btn quiet" data-act="qup" data-id="${id}" aria-label="Move up">↑</button>`:""}${i<q.length-1?`<button class="btn quiet" data-act="qdown" data-id="${id}" aria-label="Move down">↓</button>`:""}<button class="btn quiet" data-act="qremove" data-id="${id}" aria-label="Take out of Up Next">✕</button></span></div>`; }).join("")}</div>`:""}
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
  const months = []; const now = new Date(); for(let i=11;i>=0;i--){ const d=new Date(now.getFullYear(), now.getMonth()-i, 1); months.push([d.toISOString().slice(0,7), d.toLocaleDateString("en-US",{month:"short",year:"2-digit"})]); }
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
    <div class="panel block"><h3>When they were published</h3>${hbars(Object.keys(dec).sort().map(d=>({label:d,v:dec[d]}))," books")}</div>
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
  for(let d = new Date(start); d <= end; d.setDate(d.getDate()+1)){
    const k = d.toISOString().slice(0,10), n = S.log[k]||0, f = fins[k];
    const lvl = n>=60?4:n>=30?3:n>=10?2:(n>0||f)?1:0;
    if(lvl){ active++; run++; best = Math.max(best, run); } else run = 0;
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
      <p class="muted small">Running this site? <a href="editor.html">Open the catalog editor</a> to add books.</p>
    </div>
  </div>
  <div class="panel block"><h3>About Bookshelf</h3>
    <div class="ctrl"><span class="lbl">Book covers</span><div class="chips"><button class="chip" data-covers="on" aria-pressed="${coversOn()}">Real covers from Open Library</button><button class="chip" data-covers="off" aria-pressed="${!coversOn()}">Generated covers only</button></div>
      <p class="muted small">Real covers are looked up on Open Library (openlibrary.org) the first time a book appears, then remembered on this device. Only the book's title and author are sent, never anything about you or your shelf.</p></div>
    <p class="small">Recommendations come from a catalog of ${fmt(CAT.length)} books, each described by hand with its themes, pace, dialogue level, narration, setting and era. Books you add that aren't in the catalog get basic details from Open Library, which you can complete with a few quick taps. Nothing you enter leaves this device. The only outside requests go to Open Library: cover images (unless you turn them off above) and searches when you look up a book that isn't in the catalog. Page counts are approximate and vary by edition.</p>
    <div class="actions"><button class="btn quiet" data-act="redo">Redo the setup questions</button><button class="btn quiet" data-act="reset" id="reset-btn">Erase everything on this device</button></div>
  </div>`;
}

/* ---------- Search anywhere ---------- */
const SR = {q:"", sel:0, items:[]};
function openSearch(){ $("#search").hidden=false; document.body.style.overflow="hidden"; renderSearch(); setTimeout(()=>{ const i=$("#s-q"); if(i){ i.focus(); i.select(); } }, 30); }
function closeSearch(){ $("#search").hidden=true; document.body.style.overflow=""; }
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
function openSheet(q){ SH.q = q||""; SH.ol=null; SH.olErr=""; $("#sheet").hidden=false; document.body.style.overflow="hidden"; renderSheet(); setTimeout(()=>{ const i=$("#sh-q"); if(i) i.focus(); }, 30); }
function closeSheet(){ $("#sheet").hidden=true; document.body.style.overflow=""; }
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
  if(d.obhook){ toggleIn(S.profile.hooks, d.obhook, 4); $$("[data-obhook]").forEach(x=>x.setAttribute("aria-pressed", S.profile.hooks.includes(x.dataset.obhook))); $("#ob-hookmsg").textContent=`${S.profile.hooks.length}/4 picked`; save(); return; }
  if(d.oblen!==undefined){ S.profile.length = d.oblen==="null"?null:d.oblen; $$("[data-oblen]").forEach(x=>x.setAttribute("aria-pressed", x.dataset.oblen===d.oblen)); save(); return; }
  if(d.obser){ S.profile.series = d.obser; $$("[data-obser]").forEach(x=>x.setAttribute("aria-pressed", x.dataset.obser===d.obser)); save(); return; }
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
