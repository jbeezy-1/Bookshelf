/* Bookshelf — shared vocabulary and the fit model.
   Predicted rating = how this reader rated the books most like a candidate
   (weighted toward the closest), blended with how they rate each theme,
   plus boosts for what they said hooks them. */

const TAGS = {
  narrator:"Memorable narrator", catmouse:"Cat-and-mouse", twists:"Big twists",
  underdog:"Gifted underdog", worldbuild:"Deep world-building", academy:"School or training",
  war:"War and battles", spy:"Espionage", conspiracy:"Conspiracy", mystery:"Mystery to solve",
  heist:"Heist or con", time:"Time or reality-bending", survival:"Survival",
  science:"Science and problem-solving", revenge:"Revenge", coming:"Coming of age",
  family:"Family saga", books:"Love of books", truestory:"True story", western:"Western",
  globe:"Globe-trotting", funny:"Funny", emotional:"Emotional punch", dark:"Dark",
  epic:"Epic scope", sports:"Sports", crime:"Crime world", ideas:"Big ideas",
  gothic:"Gothic atmosphere", space:"Space", nature:"Nature and wilderness", politics:"Politics and power",
  romance:"Love story"
};
const LANES = ["Thriller","Mystery","Sci-fi","Fantasy","Literary","Historical","Horror","Romance","Young adult","Nonfiction"];
const ERAS = {B:"Before 1900", E:"1900–1945", M:"1945–1999", N:"2000–today", F:"Future", I:"Invented world"};
const POVS = {f:"First person", t:"Third person", o:"Multiple or unusual voices", m:"Memoir", r:"Reported nonfiction"};
const HOOK_CHOICES = ["narrator","catmouse","twists","underdog","worldbuild","epic","emotional","funny","ideas","mystery","war","survival","science","dark","truestory","heist","time","coming","romance","sports"];

const LEN_BUCKETS = [["Under 300",0,300],["300–399",300,400],["400–499",400,500],["500–699",500,700],["700+",700,1e9]];
const lenIdx = p => p ? LEN_BUCKETS.findIndex(([,lo,hi])=>p>=lo&&p<hi) : -1;
const povClass = b => !b.pov ? null : (b.pov==="f"||b.pov==="m") ? "first" : (b.pov==="t"||b.pov==="r") ? "third" : "other";

const MODEL = {
  weights: {lane:1, tags:4, pov:0.75, pace:1, talk:0.5, length:0.75, era:0.25},
  neighborPower: 3,
  shrink: 0.35,
  blend: {neighbors:0.6, tags:0.4},
  priorMean: 3.9,       // a new reader's ratings are pulled toward this until they've rated more
  priorWeight: 5,
  hookBoost: 0.15,
  favoriteWeight: 1.5,  // books picked as favorites count extra as comparisons
  offLanePenalty: 0.15,
  lengthBoost: 0.1,
  seriesBoost: 0.08,
  maxPred: 4.95,
  // Books you didn't finish or passed on act as mild "less like this" examples.
  negWeight: {dnf:0.6, passed:0.3},
  negRating: {dnf:2, passed:2.5},  // used when there's no "rating so far"
  // Authors you've rated at least twice: their other books move toward how you rate them.
  authorMin: 2, authorPull: 0.4, authorCap: 0.3,
  // Award winners get a small lift, larger while you've rated only a few books.
  acclaim: {base:0.03, early:0.1},
  // Books on your want-to-read list hint at what interests you: books like them get a nudge.
  wantLift: 0.3, wantWeight: 0.15,
  // Traits you consistently score low: at least `min` scored books, averaging `dev` below your mean.
  dislike: {min:4, dev:-0.2, mult:0.4, cap:0.3, total:0.45},
  noDislikes: true,   // switched on per reader once it's shown to help (see calibrate in app.js)
  active: null  // per-reader weights from tuneWeights(), when they beat the defaults
};

// Rare themes say more than common ones: sharing "heist" means more than sharing "dark".
let TAG_IDF = {};
function setTagWeights(books){
  const df = {}; books.forEach(b=>b.tags.forEach(t=>df[t]=(df[t]||0)+1));
  const N = books.length; TAG_IDF = {}; for(const t in df) TAG_IDF[t] = Math.log((N+1)/(df[t]+1)) + 0.5;
}
const idf = t => TAG_IDF[t] || 2;

// Similarity over the details both books have. Missing details are skipped, not guessed.
function similarity(c, r, skip){
  const W = MODEL.active || MODEL.weights; let s=0, tot=0;
  const add = (k, v) => { if(skip===k || v===null || v===undefined || Number.isNaN(v)) return; s += W[k]*v; tot += W[k]; };
  if(c.lane && r.lane) add("lane", c.lane===r.lane ? 1 : 0);
  if(c.tags.length && r.tags.length){
    const a = new Set(c.tags), b = new Set(r.tags); let inter=0, uni=0;
    a.forEach(x=>{ const w = idf(x); uni += w; if(b.has(x)) inter += w; }); b.forEach(x=>{ if(!a.has(x)) uni += idf(x); });
    add("tags", uni ? inter/uni : 0);
  }
  const pc = povClass(c), pr = povClass(r); if(pc && pr) add("pov", pc===pr ? 1 : 0);
  if(c.pace && r.pace) add("pace", 1-Math.abs(c.pace-r.pace)/2);
  if(c.talk && r.talk) add("talk", 1-Math.abs(c.talk-r.talk)/2);
  const lc = lenIdx(c.p), lr = lenIdx(r.p); if(lc>=0 && lr>=0) add("length", 1-Math.abs(lc-lr)/4);
  if(c.era && r.era) add("era", c.era===r.era ? 1 : 0);
  // Sparse comparisons are less trustworthy: scale by how much of the full picture we had.
  const full = Object.values(W).reduce((a,b)=>a+b,0);
  return tot ? (s/tot) * (0.5 + 0.5*tot/full) : 0;
}

// Traits the dislike learner looks at: themes, a length band and pace. Dialogue level is deliberately left out,
// so a few talky books you scored low never count against every talky book.
const feats = b => [...(b.tags||[]), b.p ? "len:"+lenIdx(b.p) : null, b.pace ? "pace:"+b.pace : null].filter(x=>x!==null && x!=="len:-1");
const featName = f => f.startsWith("len:") ? `${LEN_BUCKETS[+f.slice(4)][0]} pages` : f.startsWith("pace:") ? ({1:"Slow-burn pace",2:"Steady pace",3:"Fast pace"})[f.slice(5)] : (TAGS[f]||f);

// extras: soft evidence that isn't a finished rating, as {f:[features], dev, w}. Books you didn't finish or passed on,
// and reasons you confirmed for a big miss.
function tasteProfile(rated, extras=[]){
  const n = rated.length, sum = rated.reduce((a,b)=>a+b.r,0);
  const mean = (sum + MODEL.priorMean*MODEL.priorWeight) / (n + MODEL.priorWeight);
  const raw = n ? sum/n : null;
  // Your personal curve: how spread out your scores are. Someone who scores everything 70 to 90 gets
  // boosts and penalties scaled down to match; a wide scorer gets them scaled up.
  const ss = rated.reduce((a,b)=>a+(b.r-(raw||mean))**2,0);
  const sd = Math.sqrt((ss + 0.75*0.75*MODEL.priorWeight) / (n + MODEL.priorWeight));
  const k = Math.max(0.6, Math.min(1.5, sd/0.75));
  const acc = {};
  rated.forEach(r=>r.tags.forEach(t=>{ (acc[t] ||= {n:0,dev:0,sum:0}); acc[t].n++; acc[t].dev += r.r-mean; acc[t].sum += r.r; }));
  const aff = {}; for(const t in acc) aff[t] = {n:acc[t].n, avg:acc[t].sum/acc[t].n, dev:acc[t].dev/(acc[t].n+1)};
  // Dislike learner: traits you consistently score below your own average become real penalties.
  const F = {};
  const addF = (fs, dev, w, low) => fs.forEach(f=>{ const x = (F[f] ||= {n:0, dev:0, low:0, rn:0, rsum:0}); x.n += w; x.dev += dev*w; if(low) x.low += w; });
  rated.forEach(r=>{ addF(feats(r), r.r-mean, 1, r.r < mean-0.1); feats(r).forEach(f=>{ F[f].rn++; F[f].rsum += r.r; }); });
  // Reasons you confirmed for a big miss always count, in whichever direction the miss went.
  const likes = {}, confNeg = {};
  extras.forEach(x=>{ if(x.c){ x.f.forEach(f=>{ if(x.dev<0) confNeg[f] = Math.min(2, (confNeg[f]||0)+1); else likes[f] = Math.min(0.2, (likes[f]||0) + 0.1); }); }
    else if(x.dev<0) addF(x.f, x.dev, x.w, true); });
  const D = MODEL.dislike, dis = {};
  for(const f in F){ const x = F[f]; if(x.rn < D.min) continue; const avgDev = x.dev/x.n;
    if(avgDev <= D.dev && x.low/x.n >= 0.6) dis[f] = {pen: Math.max(-D.cap, avgDev*D.mult*x.n/(x.n+2)), n:x.rn, avg: x.rn ? x.rsum/x.rn : null}; }
  return {mean, raw, n, aff, sd, k, dis, likes, confNeg};
}

function fitFor(c, rated, TP, prefs, neg=[]){
  const mean = TP.mean;
  const sims = rated.map(r=>({r, score:similarity(c,r)})).sort((x,y)=>y.score-x.score);
  let num=0, den=0;
  // Recent ratings count more than old ones (rw, set by the app), since taste drifts.
  sims.forEach(s=>{ const w = Math.pow(s.score, MODEL.neighborPower) * (prefs.favorites.includes(s.r.id) ? MODEL.favoriteWeight : 1) * (s.r.rw||1); num += w*(s.r.r-mean); den += w; });
  // Soft examples: books you didn't finish or passed on (less like this) and your want-to-read list (a little more like this).
  // Dialogue level is left out for the "less like this" ones: stopping one talky book shouldn't count against every talky book.
  const soft = neg.filter(n=>n.id!==c.id);
  const negSims = soft.filter(n=>n.st!=="want").map(n=>({r:n, score:similarity(c,n,"talk")})).sort((x,y)=>y.score-x.score);
  negSims.forEach(s=>{ const w = Math.pow(s.score, MODEL.neighborPower) * s.r.w; num += w*(Math.min(s.r.r, mean)-mean); den += w; });
  soft.filter(n=>n.st==="want").forEach(n=>{ const w = Math.pow(similarity(c,n), MODEL.neighborPower) * MODEL.wantWeight; num += w*MODEL.wantLift; den += w; });
  const knn = num/(den+MODEL.shrink);
  const known = c.tags.filter(t=>TP.aff[t]);
  const tagDev = known.length ? known.reduce((a,t)=>a+TP.aff[t].dev,0)/known.length : 0;
  let pred = mean + MODEL.blend.neighbors*knn + MODEL.blend.tags*tagDev;
  const K = MODEL.noCurve ? 1 : (TP.k || 1);
  // Traits you consistently score low, and reasons you confirmed for past misses.
  const fs = feats(c);
  // Learned dislikes only count for readers where they've been shown to improve predictions (the app checks);
  // reasons you confirmed yourself always count.
  const dislikes = fs.map(f=>{ const learned = !MODEL.noDislikes && TP.dis && TP.dis[f] ? TP.dis[f].pen : 0, conf = (TP.confNeg||{})[f] ? -0.12*TP.confNeg[f] : 0;
    const pen = Math.min(learned, conf, 0) + (learned && conf ? conf*0.5 : 0); return [f, pen]; }).filter(x=>x[1]<0).sort((a,b)=>a[1]-b[1]);
  const disPen = Math.max(-MODEL.dislike.total, dislikes.reduce((a,x)=>a+x[1],0));
  const likeLift = Math.min(0.25, fs.reduce((a,f)=>a+((TP.likes||{})[f]||0),0));
  pred += disPen + likeLift;
  // Author track record
  let author = null;
  const byAuthor = rated.filter(r=>r.a && r.a===c.a && r.id!==c.id);
  if(byAuthor.length>=MODEL.authorMin){
    const avg = byAuthor.reduce((a,r)=>a+r.r,0)/byAuthor.length;
    const adj = Math.max(-MODEL.authorCap, Math.min(MODEL.authorCap, (avg-mean)*MODEL.authorPull));
    pred += adj; author = {n:byAuthor.length, avg, adj};
  }
  // Acclaim
  const acclaim = c.aw ? (MODEL.acclaim.base + MODEL.acclaim.early*MODEL.priorWeight/(rated.length+MODEL.priorWeight))*K : 0;
  pred += acclaim;
  const hooks = prefs.hooks.filter(h=>c.tags.includes(h));
  pred += hooks.length*MODEL.hookBoost*K;
  const offLane = prefs.lanes.length && c.lane && !prefs.lanes.includes(c.lane);
  if(offLane) pred -= MODEL.offLanePenalty*K;
  const L = lenIdx(c.p);
  if(prefs.length==="short" && L>=0 && L<=1) pred += MODEL.lengthBoost*K;
  if(prefs.length==="medium" && (L===1||L===2)) pred += MODEL.lengthBoost*K;
  if(prefs.length==="long" && L>=3) pred += MODEL.lengthBoost*K;
  if(prefs.series==="standalone" && !c.series) pred += MODEL.seriesBoost*K;
  if(prefs.series==="series" && c.series && !/stands alone/.test(c.series)) pred += MODEL.seriesBoost*K;
  const score = pred;                       // uncapped, used for ranking
  pred = Math.max(0.5, Math.min(MODEL.maxPred, pred));
  // Ratings are stored in star units (score/20): an 80 is 4.0. Fit stretches the prediction for ranking and rings.
  const fit = fitFromStars(score);
  const strong = known.filter(t=>TP.aff[t].n>=2 && TP.aff[t].avg>=Math.max(4.3, (TP.raw||4)+0.2)).sort((a,b)=>TP.aff[b].avg-TP.aff[a].avg);
  const warn = negSims.find(s=>s.score>0.55) || null;
  // How much to trust the number: lots of close matches among your ratings, or a best guess?
  const close = sims.filter(s=>s.score>0.45).length, top = sims[0] ? sims[0].score : 0;
  const conf = rated.length<5 ? "low" : (close>=3 && top>0.5) ? "high" : top>=0.35 ? "medium" : "low";
  return {pred, score, fit, hooks, offLane, strong, near: sims.slice(0,3), warn, author, acclaim, conf, dislikes, top};
}

// Per-reader weights: try scaling each detail up or down and keep what predicts this reader's own
// ratings best (each rating hidden in turn). Only used if it clearly beats the defaults.
function looError(rated, prefs, W){
  const saved = MODEL.active; MODEL.active = W;
  let e = 0; rated.forEach(r=>{ const o = rated.filter(x=>x!==r); e += Math.abs(fitFor(r, o, tasteProfile(o), prefs).pred - r.r); });
  MODEL.active = saved; return e/rated.length;
}
function tuneWeights(rated, prefs, maxBooks=120){
  const sample = rated.length>maxBooks ? [...rated].sort((a,b)=>String(b.fin||"").localeCompare(String(a.fin||""))).slice(0,maxBooks) : rated;
  const base = {...MODEL.weights}, before = looError(sample, prefs, base);
  let best = {...base}, bestErr = before;
  // Themes and genre can be dialed up or down but never switched off; the minor details can be ignored.
  // Each change must earn its keep, more so with fewer ratings, so a handful of books can't swing things.
  const OPTS = {tags:[0.5,2], lane:[0.5,2], pov:[0,0.5,2], pace:[0,0.5,2], talk:[0,0.5,2], length:[0,0.5,2], era:[0,2]};
  const need = 0.003 + 0.06/sample.length;
  for(let pass=0; pass<2; pass++){
    for(const k of Object.keys(base)){
      let bk = null;
      for(const m of OPTS[k]||[0.5,2]){
        const W = {...best, [k]: base[k]*m};
        const e = looError(sample, prefs, W);
        if(e < bestErr - need && (!bk || e < bk.e)) bk = {W, e};
      }
      if(bk){ best = bk.W; bestErr = bk.e; }
    }
  }
  const useful = bestErr < before*0.975;
  return {weights: useful ? best : null, before, after: useful ? bestErr : before, n: sample.length};
}
const fitFromStars = s => Math.round(Math.max(0, Math.min(99, (s-2.5)/2.5*100)));

// Rough details for a book found on Open Library, from its subject labels.
function detailsFromSubjects(subjects){
  const s = (subjects||[]).join(" | ").toLowerCase();
  const has = (...w) => w.some(x=>s.includes(x));
  let lane = null;
  const fiction = has("fiction","novel","stories");
  if(has("science fiction")) lane = "Sci-fi";
  else if(has("fantasy","magic","wizards","dragons")) lane = "Fantasy";
  else if(has("horror","ghost stories","supernatural")) lane = "Horror";
  else if(has("young adult fiction","juvenile fiction","teen fiction")) lane = "Young adult";
  else if(has("love stories","romance","romantic")) lane = "Romance";
  else if(has("detective and mystery","mystery","whodunit","private investigators")) lane = "Mystery";
  else if(has("thriller","suspense","spy stories","espionage")) lane = "Thriller";
  else if(has("historical fiction")) lane = "Historical";
  else if(!fiction && has("biography","autobiography","memoir","history","nonfiction","true crime","essays","science","politics")) lane = "Nonfiction";
  else if(fiction) lane = "Literary";
  const map = [["spy","spies","espionage","intelligence service"],["time","time travel"],["mystery","detective","mystery"],["war","war,","world war","military","battles"],
    ["crime","murder","crime","criminals","gangsters","mafia"],["space","space","interplanetary","astronaut"],["worldbuild","imaginary places","magic"],["funny","humor","humorous","comic"],
    ["coming","coming of age","bildungsroman","teenagers"],["family","family"],["survival","survival"],["revenge","revenge"],["heist","robbery","thieves","heist"],["conspiracy","conspiracies"],
    ["truestory","biography","autobiography","memoir","true crime"],["western","western stories","cowboys","frontier"],["gothic","ghost","haunted","gothic"],["sports","baseball","football","basketball","sports","hockey","golf"],
    ["politics","politics","political"],["nature","nature","wilderness","animals"],["ideas","philosophy","artificial intelligence"],["science","science","scientists"],["dark","psychological"],["emotional","grief","loss"],["romance","love stories","romance","romantic"]];
  const tags = []; map.forEach(([tag,...words])=>{ if(words.some(w=>s.includes(w)) && !tags.includes(tag)) tags.push(tag); });
  return {lane, tags: tags.slice(0,6)};
}
