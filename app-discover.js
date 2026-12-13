/* Bookshelf: Discover, describe-it search and mood search. Loaded after app-home.js. */
"use strict";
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

