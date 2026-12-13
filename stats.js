/* Bookshelf — extra charts and findings for the My taste page. Reads only this browser's data.
   Loaded after app.js; every function here is pure apart from drawing into hosts it's given. */
"use strict";
const ST_TONE = {cozy:"Cozy", warm:"Warm", bittersweet:"Bittersweet", tense:"Tense", bleak:"Bleak"};
const ST_TONE_MIX = {cozy:22, warm:40, bittersweet:58, tense:78, bleak:100};
const famPl = f => famName(f)+(/s$|nonfiction|fiction|horror|noir|romance|opera|sf$|suspense|history|memoir|western/i.test(famName(f))?"":"s");
const famName = f => { if(!f) return ""; const w = f.split("-").map(x=>x==="ya"?"YA":x==="sf"?"SF":x==="nf"?"nonfiction":x==="psych"?"psychological":x);
  const s = w.join(" ").replace(/\|/g," · "); return s.charAt(0).toUpperCase()+s.slice(1); };
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a))/864e5);
const median = a => { if(!a.length) return null; const s = [...a].sort((x,y)=>x-y), m = s.length>>1; return s.length%2 ? s[m] : (s[m-1]+s[m])/2; };
const pct = (n, d) => d ? Math.round(n/d*100) : 0;
const plural = (n, w, ws) => `${fmt(n)} ${n===1?w:(ws||w+"s")}`;
const stHost = (id) => { const h = document.getElementById(id); return h ? {h, W: Math.max(280, h.clientWidth||600)} : null; };

/* ---------- Findings: the strongest patterns, in plain sentences ---------- */
function stFindings(){
  const R = RATED, ref = TP.raw, n0 = R.length; if(n0<6) return [];
  const sd = Math.sqrt(R.reduce((a,b)=>a+(b.r-ref)**2,0)/n0) || 0.5;
  const dims = [
    [b=>b.lane, l=>(l==="Young adult"?"young adult":l.toLowerCase())+(l==="Nonfiction"?"":" books"), 0],
    [b=>subFamily(b), f=>famPl(f).toLowerCase(), 0],
    [b=>b.tone, t=>t+" books"],
    [b=>b.pace?PACE[b.pace]:null, k=>k==="Slow burn"?"slow burns":k.toLowerCase()+"-paced books"],
    [b=>b.p?(b.p>=550?"long":b.p<300?"short":null):null, k=>k==="long"?"books over 550 pages":"books under 300 pages"],
    [b=>b.aw?"aw":null, ()=>"award winners"],
    [b=>parseSeries(b.series)?"ser":"solo", k=>k==="ser"?"books in a series":"standalones"],
    [b=>b.fmt==="audio"?"audio":null, ()=>"audiobooks"],
    [b=>b.aud==="ya"?"ya":null, ()=>"young adult books"],
    [b=>b.era?ERAS[b.era]:null, k=>`books set ${k==="Future"?"in the future":k==="Invented world"?"in invented worlds":k==="2000–today"?"in the present day":k==="Before 1900"?"before 1900":"in "+k}`],
  ];
  const out = [], seen = new Set();
  dims.forEach(([key, say, grp], i)=>{ const di = grp ?? i;
    const g = {}; R.forEach(b=>{ const k = key(b); if(k!=null) (g[k] ||= []).push(b.r); });
    Object.entries(g).forEach(([k, rs])=>{
      if(rs.length<3 || rs.length>n0-3) return;
      const avg = rs.reduce((a,c)=>a+c,0)/rs.length, d = (avg-ref)*20, z = (avg-ref)/(sd/Math.sqrt(rs.length));
      const label = say(k); if(Math.abs(d)<5 || Math.abs(z)<1.6 || seen.has(label)) return; seen.add(label);
      out.push({s:Math.abs(z), di, html:`You score <b>${esc(label)}</b> ${Math.round(Math.abs(d))} points ${d>0?"above":"below"} your average <span class="muted">(${pt(avg)} across ${rs.length})</span>.`});
    });
  });
  out.sort((a,b)=>b.s-a.s);
  const used = new Set(), gaps = out.filter(f=>!used.has(f.di) && used.add(f.di)).slice(0,4), more = [];
  // authors
  const au = {}; R.forEach(b=>(au[b.a] ||= []).push(b.r));
  const best = Object.entries(au).filter(([,r])=>r.length>=3).map(([a,r])=>[a, r.reduce((x,y)=>x+y,0)/r.length, r.length]).sort((a,b)=>b[1]-a[1])[0];
  if(best && (best[1]-ref)*20>=4) more.push({html:`<b>${esc(best[0])}</b> is your most reliable author: ${pt(best[1])} on average across ${best[2]} books.`});
  // drift over time
  const dated = R.filter(b=>b.fin).map(b=>({t:new Date(b.fin)/(365.25*864e5), r:b.r}));
  if(dated.length>=15){ const mt = dated.reduce((a,x)=>a+x.t,0)/dated.length, mr = dated.reduce((a,x)=>a+x.r,0)/dated.length;
    const sxx = dated.reduce((a,x)=>a+(x.t-mt)**2,0), span = Math.max(...dated.map(x=>x.t))-Math.min(...dated.map(x=>x.t));
    const slope = sxx ? dated.reduce((a,x)=>a+(x.t-mt)*(x.r-mr),0)/sxx*20 : 0;
    if(span>=1 && Math.abs(slope)>=2.5) more.push({html:`Your scores have drifted <b>${slope<0?"down":"up"} about ${Math.round(Math.abs(slope))} points a year</b>. ${slope<0?"You're getting harder to please, or picking riskier books.":"Either you're choosing better, or going easier on them."}`}); }
  // speed by genre
  const sp = stSpeed(); if(sp.lanes.length>=2){ const f = sp.lanes[sp.lanes.length-1], s = sp.lanes[0];
    if(s.v/f.v>=1.5) more.push({html:`A typical <b>${esc(f.label.toLowerCase())}</b> takes you ${plural(Math.round(f.v),"day")}; a typical <b>${esc(s.label.toLowerCase())}</b> book takes ${plural(Math.round(s.v),"day")}.`}); }
  // seasons
  const rh = stRhythm(); if(rh.years>=1 && rh.winter && rh.summer){ const r = rh.winter/rh.summer;
    if(r>=1.25 || r<=0.8) more.push({html:`You finish <b>${Math.round(Math.abs(r-1)*100)}% more books in ${r>1?"winter":"summer"}</b> (${r>1?"Nov–Feb":"May–Aug"}) than in ${r>1?"summer":"winter"}.`}); }
  // catalog lift
  const lift = stLift().find(x=>x.you>=4 && x.lift>=3);
  if(lift) more.push({html:`<b>${esc(famPl(lift.fam))}</b> ${/s$/.test(famPl(lift.fam))?"make":"makes"} up ${lift.ys}% of what you read but only ${lift.cs<1?"under 1":Math.round(lift.cs)}% of the catalog: ${Math.round(lift.lift)}× their share.`});
  // to-read pile
  const pl = stPile(); if(pl.n>=5 && pl.perMonth>0) more.push({html:`At your pace of ${fmt1(pl.perMonth)} books a month, your to-read list of ${pl.n} would take <b>${pl.months>=24?fmt1(pl.months/12)+" years":Math.round(pl.months)+" months"}</b> to clear${pl.old?`. ${pl.old} ${pl.old===1?"has":"have"} waited over a year`:""}.`});
  const pickN = Math.max(3, 7-gaps.length);
  return gaps.concat(more.slice(0,pickN)).slice(0,7);
}
function stFindingsPanel(){
  const F = stFindings(); if(!F.length) return "";
  return `<div class="panel block stfind"><h3>What stands out</h3><p class="muted small">The strongest patterns in your reading. Small groups only show up when the gap is too big to be chance.</p>
    <ol class="stlist">${F.map(f=>`<li>${f.html}</li>`).join("")}</ol></div>`;
}

/* ---------- Scores over time ---------- */
function stTimelineDraw(){
  const H0 = stHost("st-time"); if(!H0) return; const {h, W} = H0;
  const pts = RATED.filter(b=>b.fin).sort((a,b)=>a.fin.localeCompare(b.fin));
  if(pts.length<5){ h.innerHTML = `<p class="muted small">Add finish dates to at least five scored books to see this.</p>`; return; }
  const H = 220, m = {l:34,r:12,t:12,b:26}, t0 = +new Date(pts[0].fin), t1 = Math.max(+new Date(), t0+864e5*30);
  const lo = Math.max(0, Math.floor(Math.min(...pts.map(b=>pt(b.r)))/10)*10);
  const x = t => m.l + (t-t0)/(t1-t0)*(W-m.l-m.r), y = v => m.t + (100-v)/(100-lo)*(H-m.t-m.b);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Your scores over time, with a running average">`;
  for(let v=lo; v<=100; v+=lo<=40?20:10) s += `<line x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rule)" stroke-width="1"/><text x="${m.l-6}" y="${y(v)+4}" text-anchor="end" font-size="11">${v}</text>`;
  const y0 = new Date(t0).getFullYear(), y1 = new Date(t1).getFullYear(), step = y1-y0>6?2:1;
  for(let yr=y0; yr<=y1; yr+=step){ const t = +new Date(yr,0,1); const xx = x(Math.max(t,t0)); if(t>=t0-864e5*40) s += `<text x="${xx}" y="${H-6}" text-anchor="${t<t0?"start":"middle"}" font-size="11">${yr}</text>`; }
  s += `<line x1="${m.l}" x2="${W-m.r}" y1="${y(pt(TP.raw))}" y2="${y(pt(TP.raw))}" stroke="var(--muted)" stroke-dasharray="4 4"/>`;
  pts.forEach(b=>{ s += `<circle cx="${x(+new Date(b.fin)).toFixed(1)}" cy="${y(pt(b.r)).toFixed(1)}" r="4" class="stdot" data-tip="${esc(b.t)} · ${starTxt(b.r)} · ${dateTxt(b.fin)}" tabindex="0"/>`; });
  const k = Math.min(10, Math.max(3, Math.round(pts.length/6))), line = [];
  for(let i=k-1;i<pts.length;i++){ const w = pts.slice(i-k+1,i+1); line.push([x(+new Date(pts[i].fin)), y(pt(w.reduce((a,b)=>a+b.r,0)/k))]); }
  s += `<path d="M${line.map(p=>p.map(v=>v.toFixed(1)).join(",")).join("L")}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>`;
  h.innerHTML = s + `</svg><div class="legend"><span><i class="stsw-line"></i>Average of your last ${k}</span><span><i class="stsw-dot"></i>Each book</span><span><i class="stsw-ref"></i>All-time average ${pt(TP.raw)}</span></div>`;
}

/* ---------- This year vs last year ---------- */
function stRaceDraw(){
  const H0 = stHost("st-race"); if(!H0) return; const {h, W} = H0;
  const Y = new Date().getFullYear(), read = readBooks().filter(b=>b.fin), g = goalFor(Y);
  const doy = d => Math.round((new Date(d+"T12:00:00") - new Date(+d.slice(0,4),0,1,12))/864e5);
  const series = [Y, Y-1].map(yr=>{ const ds = read.filter(b=>b.fin.startsWith(yr)).map(b=>doy(b.fin)).sort((a,b)=>a-b); return {yr, ds}; });
  if(!series[0].ds.length && !series[1].ds.length){ h.innerHTML = `<p class="muted small">Finish a book with a date to start the race.</p>`; return; }
  const todayD = doy(today()), maxN = Math.max(series[1].ds.length, series[0].ds.length, g||0, 4);
  const H = 220, m = {l:30,r:70,t:12,b:26}, x = d => m.l + d/365*(W-m.l-m.r), y = n => m.t + (1-n/maxN)*(H-m.t-m.b);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Books finished so far this year compared with last year">`;
  const stepN = maxN>40?10:maxN>16?5:2;
  for(let v=0; v<=maxN; v+=stepN) s += `<line x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rule)"/><text x="${m.l-6}" y="${y(v)+4}" text-anchor="end" font-size="11">${v}</text>`;
  ["Jan","Apr","Jul","Oct"].forEach((mn,i)=>{ s += `<text x="${x([0,90,181,273][i])}" y="${H-6}" font-size="11">${mn}</text>`; });
  if(g) s += `<line x1="${x(0)}" y1="${y(0)}" x2="${x(365)}" y2="${y(g)}" stroke="var(--muted)" stroke-dasharray="2 4"/><text x="${x(365)+6}" y="${y(g)+4}" font-size="11">goal ${g}</text>`;
  const path = (ds, upto) => { let d = `M${x(0)},${y(0)}`, n = 0; ds.forEach(v=>{ if(v>upto) return; d += `H${x(v).toFixed(1)}V${y(++n).toFixed(1)}`; }); return d + `H${x(upto).toFixed(1)}`; };
  const last = series[1], cur = series[0];
  s += `<path d="${path(last.ds, 365)}" fill="none" stroke="var(--muted)" stroke-width="2"/>`;
  s += `<path d="${path(cur.ds, todayD)}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>`;
  const curN = cur.ds.length, lastAt = last.ds.filter(d=>d<=todayD).length;
  let ly = y(last.ds.length), cy = y(curN);
  if(Math.abs(ly-cy)<14){ const mid = (ly+cy)/2, up = cy<=ly; cy = mid + (up?-7:7); ly = mid + (up?7:-7); }
  if(last.ds.length) s += `<text x="${x(365)+6}" y="${ly+4}" font-size="11">${Y-1} · ${last.ds.length}</text>`;
  s += `<circle cx="${x(todayD)}" cy="${y(curN)}" r="4" fill="var(--accent)" stroke="var(--paper)" stroke-width="2"/><text x="${x(365)+6}" y="${cy+4}" font-size="11" class="sthi">${Y} · ${curN}</text>`;
  const d = curN - lastAt;
  h.innerHTML = s + `</svg><p class="small">${last.ds.length?(d>0?`<b>${d} ahead</b> of where you were on this date last year (${lastAt}).`:d<0?`<b>${-d} behind</b> where you were on this date last year (${lastAt}).`:`Exactly level with this date last year.`):""}${g?` ${curN>=g?"Goal reached.":`On pace for about ${Math.round(curN/Math.max(1,todayD)*365)} of ${g}.`}`:""}</p>`;
}

/* ---------- You vs. the catalog ---------- */
function stLift(){
  const read = readBooks(), n = read.length; if(n<8) return [];
  const cat = {}; CAT.forEach(b=>{ const f = subFamily(b); if(f) cat[f]=(cat[f]||0)+1; });
  const you = {}; read.forEach(b=>{ const f = subFamily(b); if(f && cat[f]) you[f]=(you[f]||0)+1; });
  return Object.entries(you).map(([fam,c])=>({fam, you:c, ys:Math.round(c/n*100), cs:cat[fam]/CAT.length*100, lift:(c/n)/(cat[fam]/CAT.length)})).sort((a,b)=>b.you-a.you || b.lift-a.lift);
}
function stLiftPanel(){
  const L = stLift().slice(0,8); if(L.length<3) return "";
  const max = Math.max(...L.map(r=>Math.max(r.ys, r.cs)))*1.1, x = v => (v/max*100).toFixed(1);
  return `<div class="panel block"><h3>You vs. the catalog</h3><p class="muted small">Your most-read kinds of book, as a share of what you've read, against their share of all ${fmt(CAT.length)} books in the catalog.</p>
    <div class="chart">${L.map(r=>`<div class="dotrow" data-tip="${esc(famName(r.fam))}: ${r.you} books, ${r.ys}% of yours, ${fmt1(r.cs)}% of the catalog"><span class="lab">${esc(famName(r.fam))}</span><span class="dottrack"><span class="stbar" style="left:${x(Math.min(r.ys,r.cs))}%;width:${(Math.abs(r.ys-r.cs)/max*100).toFixed(1)}%"></span><span class="string" style="left:${x(r.cs)}%"></span><span class="dot" style="left:${x(r.ys)}%"></span></span><span class="val">${r.lift>=1.5?Math.round(r.lift*10)/10+"×":r.ys+"%"}</span></div>`).join("")}</div>
    <div class="legend"><span><i class="stsw-dot sq"></i>Your share</span><span><i class="stsw-ring"></i>Catalog share</span><span>× = how many times the catalog's share</span></div></div>`;
}

/* ---------- Tone ---------- */
function stTonePanel(){
  const read = readBooks().filter(b=>b.tone); if(read.length<5) return "";
  const c = {}; read.forEach(b=>c[b.tone]=(c[b.tone]||0)+1);
  const T = TONES.filter(t=>c[t]);
  const bar = `<div class="sttone" role="img" aria-label="Tone of the books you've read">${T.map(t=>`<i style="flex:${c[t]} 1 0;background:color-mix(in srgb,var(--accent) ${ST_TONE_MIX[t]}%,var(--paper))" data-tip="${ST_TONE[t]}: ${c[t]} books, ${pct(c[t],read.length)}%"></i>`).join("")}</div>
    <div class="legend">${T.map(t=>`<span><i style="background:color-mix(in srgb,var(--accent) ${ST_TONE_MIX[t]}%,var(--paper))"></i>${ST_TONE[t]} ${pct(c[t],read.length)}%</span>`).join("")}</div>`;
  const rows = groupAvg(RATED, b=>b.tone?ST_TONE[b.tone]:null, TONES.map(t=>ST_TONE[t]));
  return `<div class="panel block"><h3>Cozy to bleak</h3><p class="muted small">The mood of what you read, from cozy to bleak, and how you score each.</p>${bar}${rows.length>=2?`<div style="margin-top:1rem">${dotPlot(rows, TP.raw)}</div>`:""}</div>`;
}

/* ---------- Rhythm: weekday and month ---------- */
function stRhythm(){
  const fins = readBooks().filter(b=>b.fin), wd = Array(7).fill(0), mo = Array(12).fill(0);
  fins.forEach(b=>{ const d = new Date(b.fin+"T12:00:00"); wd[(d.getDay()+6)%7]++; mo[d.getMonth()]++; });
  const yrs = new Set(fins.map(b=>b.fin.slice(0,4))).size;
  return {wd, mo, n:fins.length, years:yrs, winter:mo[10]+mo[11]+mo[0]+mo[1], summer:mo[4]+mo[5]+mo[6]+mo[7]};
}
function stCols(vals, labels, unit, show){
  const max = Math.max(...vals, 1), top = vals.indexOf(Math.max(...vals));
  return `<div class="stcols" style="grid-template-columns:repeat(${vals.length},minmax(0,1fr))">${vals.map((v,i)=>`<div class="stcol" data-tip="${labels[i]}: ${plural(v,unit)}"><span class="stv">${i===top?v:""}</span><i class="${i===top?"stpk":""}" style="height:${Math.max(v?3:0, v/max*100).toFixed(1)}%"></i><span class="stl">${show?show[i]:labels[i]}</span></div>`).join("")}</div>`;
}
function stRhythmPanel(){
  const r = stRhythm(); if(r.n<6) return "";
  const W = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], M = "JFMAMJJASOND".split("");
  const tw = r.wd.indexOf(Math.max(...r.wd));
  return `<div class="panel block"><h3>When you finish books</h3><p class="muted small">All ${r.n} dated finishes${r.years>1?`, over ${r.years} years`:""}.</p>
    <div class="eyebrow" style="margin-top:.6rem">by day of the week</div>${stCols(r.wd, W, "book")}
    <div class="eyebrow" style="margin-top:1rem">by month</div>${stCols(r.mo, M, "book")}
    <p class="small" style="margin-top:.6rem">${["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"][tw]} is your big finishing day.</p></div>`;
}

/* ---------- Speed ---------- */
function stSpeed(){
  const timed = readBooks().filter(b=>b.start && b.fin && b.p).map(b=>({b, d:Math.max(1, daysBetween(b.start, b.fin))})).filter(x=>x.d<365);
  const g = {}; timed.forEach(x=>{ if(x.b.lane) (g[x.b.lane] ||= []).push(x.d); });
  const lanes = Object.entries(g).filter(([,v])=>v.length>=3).map(([l,v])=>({label:l, v:median(v), n:v.length})).sort((a,b)=>b.v-a.v);
  return {timed, lanes, med:median(timed.map(x=>x.d)), ppd:median(timed.map(x=>x.b.p/x.d))};
}
function stSpeedPanel(){
  const s = stSpeed(); if(s.timed.length<4) return "";
  const fast = [...s.timed].sort((a,b)=>b.b.p/b.d - a.b.p/a.d)[0];
  return `<div class="panel block"><h3>How long books take you</h3>
    <div class="kpis stkpis"><div class="kpi"><b>${Math.round(s.med)}</b><span>days per book, typically</span></div><div class="kpi"><b>${Math.round(s.ppd)}</b><span>pages a day</span></div></div>
    ${s.lanes.length>=2?`<p class="muted small" style="margin:.8rem 0 .4rem">Typical days to finish, by genre</p>${hbars(s.lanes.map(l=>({label:l.label, v:Math.round(l.v)}))," days")}`:""}
    ${fast?`<p class="small" style="margin-top:.6rem">Fastest: <b>${esc(fast.b.t)}</b>, ${fmt(fast.b.p)} pages in ${plural(fast.d,"day")}.</p>`:""}</div>`;
}

/* ---------- To-read pile ---------- */
function stPile(){
  const want = Object.entries(S.shelf).filter(([,e])=>e.st==="want").map(([id,e])=>({b:book(id), at:e.at})).filter(x=>x.b);
  const now = new Date(), yAgo = new Date(now.getFullYear()-1, now.getMonth(), now.getDate()).toISOString().slice(0,10);
  const last12 = readBooks().filter(b=>b.fin && b.fin>=yAgo).length, perMonth = last12/12;
  const ages = want.map(x=>daysBetween(x.at, today()));
  const oldest = [...want].sort((a,b)=>String(a.at).localeCompare(String(b.at)))[0];
  return {n:want.length, perMonth, months: perMonth ? want.length/perMonth : null, ages, old: ages.filter(a=>a>365).length, oldest, med:median(ages)};
}
function stPilePanel(){
  const p = stPile(); if(p.n<3) return "";
  const B = [["Under 3 months",0,91],["3–6 months",91,183],["6–12 months",183,366],["1–2 years",366,731],["2+ years",731,1e9]];
  return `<div class="panel block"><h3>Your to-read pile</h3>
    <div class="kpis stkpis"><div class="kpi"><b>${p.n}</b><span>books waiting</span></div><div class="kpi"><b>${p.months==null?"–":p.months>=24?fmt1(p.months/12)+" yrs":Math.round(p.months)+" mo"}</b><span>to clear at your pace</span></div></div>
    <p class="muted small" style="margin:.8rem 0 .4rem">Number of books, by how long they've been waiting</p>${hbars(B.map(([l,lo,hi])=>({label:l, v:p.ages.filter(a=>a>=lo && a<hi).length})),"")}
    ${p.oldest?`<p class="small" style="margin-top:.6rem">Waiting longest: <a href="#book=${encodeURIComponent(p.oldest.b.id)}">${esc(p.oldest.b.t)}</a>, added ${dateTxt(p.oldest.at)}.</p>`:""}</div>`;
}

/* ---------- Authors ---------- */
function stAuthorsPanel(){
  const read = readBooks(), au = {}; read.forEach(b=>(au[b.a] ||= []).push(b));
  const multi = Object.entries(au).filter(([,v])=>v.length>=2);
  if(!multi.length) return "";
  const rows = multi.map(([a,v])=>{ const r = v.filter(b=>b.r); return {label:a, n:v.length, v: r.length ? r.reduce((x,b)=>x+b.r,0)/r.length : null, rn:r.length}; })
    .filter(r=>r.v).sort((a,b)=>b.n-a.n || b.v-a.v).slice(0,8).map(r=>({label:r.label, v:r.v, n:r.n}));
  const once = Object.values(au).filter(v=>v.length===1).length, tot = Object.keys(au).length;
  return `<div class="panel block"><h3>Authors you come back to</h3><p class="muted small">Authors you've read at least twice, with your average score and number of books.</p>${dotPlot(rows, TP.raw)}
    <p class="small" style="margin-top:.6rem">${pct(once,tot)}% of the ${tot} authors you've read, you've read only once.</p></div>`;
}

/* ---------- Score histogram ---------- */
function stHistPanel(){
  const bins = []; for(let v=0; v<100; v+=5) bins.push(v);
  const c = bins.map(lo=>RATED.filter(b=>{ const p = pt(b.r); return p>=lo && (lo===95 ? p<=100 : p<lo+5); }).length);
  const first = Math.max(0, c.findIndex(v=>v>0) - 1);
  const vals = c.slice(first), labels = bins.slice(first).map(v=>String(v));
  const sc = RATED.map(b=>pt(b.r)), med = median(sc);
  const sd = Math.sqrt(sc.reduce((a,v)=>a+(v-pt(TP.raw))**2,0)/sc.length);
  return `<div class="panel block"><h3>How you score</h3><p class="muted small">Every score you've given, in 5-point bands.</p>${stCols(vals, labels.map(l=>l+"–"+(+l+4)), "book", labels.map((l,i)=>i%2?"":l))}
    <p class="small" style="margin-top:.6rem">Middle score <b>${Math.round(med)}</b>. ${sd<8?"You keep scores in a tight band, so small differences mean a lot.":sd>16?"You use the whole scale.":"Most scores sit within "+Math.round(sd)+" points of your average."}</p></div>`;
}

/* ======================= round 2 ======================= */

/* ---------- Genre mix over time ---------- */
function stShiftPanel(){
  const read = readBooks().filter(b=>b.fin && b.lane);
  const byY = {}; read.forEach(b=>{ const y = b.fin.slice(0,4); (byY[y] ||= []).push(b); });
  let periods = Object.keys(byY).sort().filter(y=>byY[y].length>=4).slice(-5);
  if(periods.length<2) return "";
  const tot = {}; read.forEach(b=>tot[b.lane]=(tot[b.lane]||0)+1);
  const lanes = Object.keys(tot).sort((a,b)=>tot[b]-tot[a]).slice(0,6);
  const share = (y, l) => byY[y].filter(b=>b.lane===l).length / byY[y].length * 100;
  const max = Math.max(...lanes.flatMap(l=>periods.map(y=>share(y,l))), 1);
  let big = null; lanes.forEach(l=>{ const a = share(periods[0],l), z = share(periods[periods.length-1],l); if(!big || Math.abs(z-a)>Math.abs(big.d)) big = {l, a, z, d:z-a}; });
  const cell = v => `<span class="stcell" style="background:color-mix(in srgb,var(--accent) ${Math.round(8+v/max*92)}%,var(--paper));color:${v/max>0.55?"var(--accent-ink)":"var(--ink)"}">${Math.round(v)}%</span>`;
  return `<div class="panel block"><h3>Your genre mix over time</h3><p class="muted small">Each genre's share of the books you finished each year. The darker the cell, the bigger the share.</p>
    <div class="stheat" style="grid-template-columns:minmax(5.5rem,9rem) repeat(${periods.length},minmax(0,1fr))"><span></span>${periods.map(y=>`<span class="sthd">${y}</span>`).join("")}
    ${lanes.map(l=>`<span class="stlab">${esc(l)}</span>${periods.map(y=>`<span data-tip="${esc(l)}, ${y}: ${byY[y].filter(b=>b.lane===l).length} of ${byY[y].length} books">${cell(share(y,l))}</span>`).join("")}`).join("")}</div>
    ${big && Math.abs(big.d)>=5?`<p class="small" style="margin-top:.6rem"><b>${esc(big.l)}</b> went from ${Math.round(big.a)}% of your reading in ${periods[0]} to ${Math.round(big.z)}% in ${periods[periods.length-1]}.</p>`:""}</div>`;
}

/* ---------- All-time records ---------- */
function stRecordsPanel(){
  const read = readBooks(); if(read.length<5) return "";
  const rec = [], withP = read.filter(b=>b.p);
  const L = [...withP].sort((a,b)=>b.p-a.p)[0], Sh = [...withP].sort((a,b)=>a.p-b.p)[0];
  if(L) rec.push([`${fmt(L.p)} pages`, "Longest book", L]);
  const sp = stSpeed().timed.sort((a,b)=>b.b.p/b.d - a.b.p/a.d)[0];
  if(sp) rec.push([`${fmt(sp.b.p/sp.d)} a day`, `Fastest read, ${plural(sp.d,"day")}`, sp.b]);
  const mo = {}; read.filter(b=>b.fin).forEach(b=>{ const k = b.fin.slice(0,7); mo[k]=(mo[k]||0)+1; });
  const bm = Object.entries(mo).sort((a,b)=>b[1]-a[1])[0];
  if(bm && bm[1]>1) rec.push([plural(bm[1],"book"), "Biggest month", null, new Date(bm[0]+"-15").toLocaleDateString("en-US",{month:"long",year:"numeric"})]);
  const days = new Set([...Object.keys(S.log), ...read.filter(b=>b.fin).map(b=>b.fin)]); let best = 0, run = 0, prev = null;
  [...days].sort().forEach(d=>{ run = prev && daysBetween(prev, d)===1 ? run+1 : 1; best = Math.max(best, run); prev = d; });
  if(best>1) rec.push([plural(best,"day"), "Longest reading streak"]);
  const pd = Object.entries(S.log).sort((a,b)=>b[1]-a[1])[0];
  if(pd) rec.push([`${fmt(pd[1])} pages`, "Most in one day", null, dateTxt(pd[0])]);
  const au = {}; read.filter(b=>b.r).forEach(b=>(au[b.a] ||= []).push(b.r));
  const ba = Object.entries(au).filter(([,r])=>r.length>=2).map(([a,r])=>[a, r.reduce((x,y)=>x+y,0)/r.length, r.length]).sort((a,b)=>b[1]-a[1] || b[2]-a[2])[0];
  if(ba) rec.push([String(pt(ba[1])), "Highest-scored author", null, `${ba[0]}, ${ba[2]} books`]);
  const pubs = read.filter(b=>b.y), old = [...pubs].sort((a,b)=>a.y-b.y)[0];
  if(old) rec.push([old.y<0?`${-old.y} BC`:String(old.y), "Oldest book", old]);
  if(Sh && Sh!==L) rec.push([`${fmt(Sh.p)} pages`, "Shortest book", Sh]);
  return `<div class="panel block"><h3>All-time records</h3><div class="strec">${rec.map(([v,l,b,sub])=>`<div class="kpi"><b>${esc(v)}</b><span>${esc(l)}</span>${b?`<a class="small" href="#book=${encodeURIComponent(b.id)}">${esc(b.t)}</a>`:sub?`<span class="small sts">${esc(sub)}</span>`:""}</div>`).join("")}</div></div>`;
}

/* ---------- Best bets in the to-read pile ---------- */
function stBetsPanel(){
  if(RATED.length<5) return "";
  const want = Object.entries(S.shelf).filter(([,e])=>e.st==="want").map(([id,e])=>({b:book(id), at:e.at})).filter(x=>x.b);
  if(want.length<3) return "";
  const rows = want.map(x=>({...x, p:pt(fit(x.b.id).pred), age:daysBetween(x.at, today())})).sort((a,b)=>b.p-a.p);
  const top = rows.slice(0,5), buried = rows.filter(x=>x.age>180 && x.p>=pt(TP.raw)+5).slice(0,1)[0];
  const ago = d => d>=730?`${Math.floor(d/365)} years`:d>=365?"a year":d>=60?`${Math.round(d/30)} months`:`${plural(d,"day")}`;
  return `<div class="panel block"><h3>Best bets on your list</h3><p class="muted small">The books on your to-read list that Bookshelf predicts you'll score highest.</p>
    <ol class="stbets">${top.map(x=>`<li><span class="score ${rCls(x.p/20)}"><span><b>${x.p}</b></span></span><span><a href="#book=${encodeURIComponent(x.b.id)}">${esc(x.b.t)}</a><span class="muted small"> ${esc(x.b.a)} · waiting ${ago(x.age)}</span></span></li>`).join("")}</ol>
    ${buried && !top.slice(0,2).includes(buried)?`<p class="small" style="margin-top:.6rem">Buried treasure: <b>${esc(buried.b.t)}</b> has waited ${ago(buried.age)}, and you'd likely score it ${buried.p}.</p>`:""}
    <div class="actions"><button class="btn ghost" data-act="qall">Open your list</button></div></div>`;
}

/* ---------- Where you give up ---------- */
function stQuitPanel(){
  const dnf = Object.entries(S.shelf).filter(([,e])=>e.st==="dnf").map(([id,e])=>({b:book(id), e})).filter(x=>x.b);
  if(dnf.length<2) return "";
  const read = readBooks(), all = dnf.length + read.length;
  const B = [["First 10%",0,10],["10–25%",10,25],["25–50%",25,50],["Past halfway",50,101]];
  const withPct = dnf.filter(x=>x.e.pct!=null);
  const lane = {}, laneAll = {}; dnf.forEach(x=>{ if(x.b.lane) lane[x.b.lane]=(lane[x.b.lane]||0)+1; }); [...read.map(b=>b.lane), ...dnf.map(x=>x.b.lane)].forEach(l=>{ if(l) laneAll[l]=(laneAll[l]||0)+1; });
  const worst = Object.entries(lane).filter(([l,n])=>n>=2).map(([l,n])=>[l, n/laneAll[l]]).sort((a,b)=>b[1]-a[1])[0];
  const why = {}; dnf.forEach(x=>{ if(x.e.why) { const k = x.e.why.split(":")[0]; why[k]=(why[k]||0)+1; } });
  return `<div class="panel block"><h3>Where you give up</h3><p class="muted small">${plural(dnf.length,"book")} you didn't finish, ${pct(dnf.length,all)}% of everything you've started.</p>
    ${withPct.length>=2?`<p class="muted small" style="margin:.6rem 0 .4rem">How far in you stopped</p>${hbars(B.map(([l,lo,hi])=>({label:l, v:withPct.filter(x=>x.e.pct>=lo && x.e.pct<hi).length})),"")}`:""}
    <ul class="insights" style="margin-top:.8rem">${withPct.length?`<li>You usually stop about <b>${Math.round(median(withPct.map(x=>x.e.pct)))}%</b> of the way in.</li>`:""}
    ${worst?`<li>You drop <b>${esc(worst[0]==="Young adult"?"young adult":worst[0].toLowerCase())}</b> books most often: ${Math.round(worst[1]*100)}% of the ones you start.</li>`:""}</ul></div>`;
}

/* ---------- Series follow-through ---------- */
function stSeriesPanel(){
  const read = readBooks(), ser = {};
  read.forEach(b=>{ const s = parseSeries(b.series); if(s) (ser[s.name] ||= []).push({k:s.k, r:b.r}); });
  const started = Object.entries(ser).filter(([,v])=>v.some(x=>x.k===1));
  if(started.length<2) return "";
  const cont = started.filter(([,v])=>v.some(x=>x.k>=2));
  const firsts = [], laters = []; Object.values(ser).forEach(v=>v.forEach(x=>{ if(x.r) (x.k===1?firsts:laters).push(x.r); }));
  const avg = a => a.reduce((x,y)=>x+y,0)/a.length;
  const deep = Object.entries(ser).map(([n,v])=>[n, Math.max(...v.map(x=>x.k)), v.length]).sort((a,b)=>b[2]-a[2])[0];
  const pos = [1,2,3,4].map(k=>{ const r = []; Object.values(ser).forEach(v=>v.forEach(x=>{ if(x.r && (k<4 ? x.k===k : x.k>=4)) r.push(x.r); })); return {label:k<4?`Book ${k}`:"Book 4 on", v:r.length?avg(r):null, n:r.length}; }).filter(x=>x.n);
  return `<div class="panel block"><h3>Series follow-through</h3>
    <div class="kpis stkpis"><div class="kpi"><b>${pct(cont.length, started.length)}%</b><span>of series you started, you kept going</span></div><div class="kpi"><b>${deep?deep[2]:0}</b><span>books in your deepest run</span>${deep?`<span class="small sts">${esc(deep[0])}</span>`:""}</div></div>
    ${pos.length>=2?`<p class="muted small" style="margin:.8rem 0 .4rem">Your average score by place in the series</p>${dotPlot(pos, TP.raw)}`:""}
    ${firsts.length>=3 && laters.length>=3?`<p class="small" style="margin-top:.6rem">${Math.abs(avg(laters)-avg(firsts))*20<3?"You score sequels about the same as first books.":avg(laters)>avg(firsts)?`Sequels score <b>${Math.round((avg(laters)-avg(firsts))*20)} points higher</b> than first books for you: the series you stick with pay off.`:`Sequels score <b>${Math.round((avg(firsts)-avg(laters))*20)} points lower</b> than first books for you.`}</p>`:""}
    <div class="actions"><a class="btn ghost" href="#series">Open the series tracker</a></div></div>`;
}

/* ---------- Old vs. new ---------- */
function stAgePanel(){
  const dec = b => !b.y ? null : b.y<1900 ? "Before 1900" : b.y<1950 ? "1900–49" : b.y<1980 ? "1950–79" : b.y<2000 ? "1980–99" : b.y<2010 ? "2000s" : b.y<2020 ? "2010s" : "2020s";
  const rows = groupAvg(RATED, dec, ["Before 1900","1900–49","1950–79","1980–99","2000s","2010s","2020s"]);
  if(rows.length<2) return "";
  const fresh = RATED.filter(b=>b.y && b.fin && +b.fin.slice(0,4)-b.y<=1).length, gap = median(RATED.filter(b=>b.y && b.fin).map(b=>+b.fin.slice(0,4)-b.y));
  return `<div class="panel block"><h3>Old vs. new books</h3><p class="muted small">Your average score by when the book came out.</p>${dotPlot(rows, TP.raw)}
    ${gap!=null?`<p class="small" style="margin-top:.6rem">The typical book you read was <b>${plural(Math.round(gap),"year")} old</b> when you read it${fresh?`, and ${fresh} ${fresh===1?"was":"were"} brand new (out that year or the year before)`:""}.</p>`:""}</div>`;
}

/* ---------- Where your books take you ---------- */
const ST_US = "United States|America\\b|U\\.S\\.|USA|New York|Brooklyn|Manhattan|Harlem|Long Island|Washington|D\\.C\\.|Los Angeles|Hollywood|California|Silicon Valley|San Francisco|Berkeley|Chicago|Boston|Texas|Houston|Austin|Maine|Virginia|Massachusetts|New Jersey|Florida|Miami|Montana|North Carolina|South Carolina|Charleston|Vermont|Colorado|Seattle|Ohio|Connecticut|Georgia|Atlanta|Savannah|Alabama|Pennsylvania|Philadelphia|Pittsburgh|Mississippi|Wyoming|New Orleans|Louisiana|Idaho|Illinois|Baltimore|Maryland|Kentucky|Las Vegas|Nevada|Minnesota|Michigan|Detroit|Wisconsin|Milwaukee|Oklahoma|Utah|New Hampshire|Kansas|Arizona|Phoenix|Oregon|Portland|Nebraska|Omaha|Alaska|Hawaii|Tennessee|Memphis|Nashville|Indiana|Missouri|St\\. Louis|Iowa|Arkansas|New Mexico|Los Alamos|Rhode Island|Dakota|Appalachia|Midwest|New England|Navajo|Wall Street|American West|Castle Rock|Richmond|Indianapolis";
const ST_PLACES = [["United States",ST_US],["United Kingdom","England|English|London|Britain|British|Scotland|Scottish|Wales|Welsh|Oxford|Cambridge|Yorkshire|Cornwall|Kent\\b|Edinburgh|Glasgow|Shetland|Devon|Sussex|Surrey|Essex|Norfolk|Hampshire|Bath\\b|Liverpool|Birmingham|Manchester|Cotswolds|Highlands|Northern Ireland|Belfast"],
  ["Ireland","Ireland|Irish|Dublin|Enniscorthy|Cork\\b|Galway"],["France","France|French|Paris|Normandy|Provence|Marseille|Lyon"],["Italy","Italy|Italian|Rome|Roman|Sicily|Venice|Florence|Naples|Milan|Tuscany"],["Germany","Germany|German|Berlin|Munich|Hamburg|Bavaria"],
  ["Russia","Russia|Moscow|St\\. Petersburg|Soviet|Siberia|Leningrad"],["Spain","Spain|Spanish|Madrid|Barcelona|Seville|Andalusia"],["Sweden","Sweden|Swedish|Stockholm|Ystad"],["Norway","Norway|Oslo|Bergen"],["Denmark","Denmark|Copenhagen"],["Finland","Finland|Helsinki"],["Iceland","Iceland|Reykjavik"],
  ["Netherlands","Netherlands|Amsterdam|Holland"],["Switzerland","Switzerland|Swiss|Geneva|Zurich"],["Austria","Austria|Vienna"],["Czechia","Prague|Czech|Bohemia"],["Poland","Poland|Warsaw|Krakow"],["Hungary","Hungary|Budapest"],["Greece","Greece|Greek|Athens|Crete|Troy"],
  ["Turkey","Turkey|Istanbul|Constantinople"],["Israel","Israel|Jerusalem|Tel Aviv"],["Lebanon","Lebanon|Beirut"],["Egypt","Egypt|Cairo"],["Iran","Iran|Persia|Tehran"],["Iraq","Iraq|Baghdad"],["Afghanistan","Afghanistan|Kabul"],["Saudi Arabia","Saudi"],
  ["India","India|Mumbai|Bombay|Delhi|Calcutta|Kolkata"],["China","China|Chinese|Beijing|Shanghai"],["Hong Kong","Hong Kong"],["Japan","Japan|Tokyo|Kyoto|Osaka"],["Korea","Korea|Seoul"],["Vietnam","Vietnam|Saigon|Hanoi"],["Thailand","Thailand|Bangkok"],
  ["Australia","Australia|Sydney|Melbourne|New South Wales|Queensland"],["New Zealand","New Zealand"],["Canada","Canada|Quebec|Montreal|Toronto|Ontario|Vancouver|Alberta|Nova Scotia|Prince Edward Island|Three Pines"],["Mexico","Mexico\\b|Mexican"],["Cuba","Cuba|Havana"],
  ["Colombia","Colombia|Bogot"],["Brazil","Brazil|Rio de|São Paulo"],["Argentina","Argentina|Buenos Aires"],["Chile","Chile\\b"],["Peru","Peru\\b|Lima\\b"],["Nigeria","Nigeria|Lagos"],["South Africa","South Africa|Johannesburg|Cape Town"],["Botswana","Botswana|Gaborone"],
  ["Congo","Congo"],["Kenya","Kenya|Nairobi"],["Antarctica","Antarctica"]].map(([c,re])=>[c, new RegExp("\\b(?:"+re+")","i")]);
function stCountries(b){
  const s = String(b.set||""), noNM = s.replace(/New Mexico/g,""), noNSW = s.replace(/New South Wales/g,"");
  return ST_PLACES.filter(([c,re])=>re.test(c==="Mexico" ? noNM : c==="United Kingdom" ? noNSW : s)).map(([c])=>c);
}
function stPlacesPanel(){
  const read = readBooks(); if(read.length<5) return "";
  const c = {}, other = read.filter(b=>{ const cs = stCountries(b); cs.forEach(x=>c[x]=(c[x]||0)+1); return !cs.length && ["I","F"].includes(b.era); }).length;
  const rows = Object.entries(c).sort((a,b)=>b[1]-a[1]); if(rows.length<2) return "";
  const Y = String(new Date().getFullYear()), thisY = new Set(read.filter(b=>b.fin && b.fin.startsWith(Y)).flatMap(stCountries));
  return `<div class="panel block"><h3>Where your books take you</h3><p class="muted small">Countries your books are set in, from each book's setting. A book can visit more than one.</p>
    <div class="kpis stkpis"><div class="kpi"><b>${rows.length}</b><span>countries visited</span></div><div class="kpi"><b>${thisY.size}</b><span>so far in ${Y}</span></div></div>
    <div style="margin-top:.9rem">${hbars(rows.slice(0,8).map(([l,v])=>({label:l, v}))," books")}</div>
    ${rows.length>8?`<p class="small muted" style="margin-top:.6rem">Also: ${rows.slice(8).map(([l])=>esc(l)).join(", ")}.</p>`:""}
    ${other?`<p class="small" style="margin-top:.4rem">Plus ${plural(other,"trip")} to invented worlds and the future.</p>`:""}</div>`;
}

/* ---------- Award checklists ---------- */
const ST_AWARDS = [["Pulitzer Prize",/Pulitzer/],["Booker Prize",/Booker/],["Hugo Award",/Hugo/],["Nebula Award",/Nebula/],["National Book Award",/National Book Award/],["Edgar Award",/Edgar/],["Bram Stoker Award",/Stoker/],["Locus Award",/Locus/],["Newbery Medal",/Newbery/],["World Fantasy Award",/World Fantasy/],["Dagger awards",/Dagger/],["Arthur C. Clarke Award",/Clarke Award|Clarke and|and Arthur C\. Clarke/],["Women's Prize",/Women's Prize|Orange Prize/]];
function stAwardsPanel(){
  const done = id => ["read"].includes(status(id));
  const rows = ST_AWARDS.map(([n,re])=>{ const all = CAT.filter(b=>re.test(b.aw||"")); const r = all.filter(b=>done(b.id)).length;
    const next = RATED.length>=3 ? all.filter(b=>!status(b.id)).sort((a,b)=>fit(b.id).pred-fit(a.id).pred)[0] : null; return {n, all:all.length, r, next}; }).filter(x=>x.all>=5);
  const any = rows.filter(x=>x.r); if(!any.length) return "";
  rows.sort((a,b)=>(b.r/b.all)-(a.r/a.all) || b.all-a.all);
  return `<div class="panel block"><h3>Award checklists</h3><p class="muted small">Award winners in the catalog you've read, with the next one Bookshelf thinks you'd like most.</p>
    <div class="chart">${rows.slice(0,7).map(x=>`<div class="hbar" data-tip="${esc(x.n)}: ${x.r} of ${x.all}"><span class="lab">${esc(x.n)}</span><span class="track"><i style="width:${(x.r/x.all*100).toFixed(1)}%"></i></span><span class="val">${x.r}/${x.all}</span></div>${x.next?`<div class="stnext small muted">next: <a href="#book=${encodeURIComponent(x.next.id)}">${esc(x.next.t)}</a> · ${pt(fit(x.next.id).pred)}</div>`:""}`).join("")}</div></div>`;
}

/* ---------- Taste match with friends ---------- */
const ST_FR = {};
function stFriendsPanel(){ return Object.keys(S.friends||{}).length && RATED.length>=3 ? `<div class="panel block"><h3>Taste match with friends</h3><div id="st-friends"><p class="muted small">Comparing…</p></div></div>` : ""; }
async function stFriendsDraw(){
  const h = document.getElementById("st-friends"); if(!h) return;
  const rows = [];
  for(const [k,f] of Object.entries(S.friends)){
    try{ if(!ST_FR[f.code]) ST_FR[f.code] = cleanFriend(await unpack(f.code)); const F = ST_FR[f.code]; if(!F) continue;
      const m = tasteMatch(F); if(!m) continue;
      const loved = m.both.filter(x=>x.r>=4.25 && entry(x.id).r>=4.25).sort((a,b)=>(b.r+entry(b.id).r)-(a.r+entry(a.id).r))[0];
      const split = m.both.filter(x=>Math.abs(x.r-entry(x.id).r)>=1.25).sort((a,b)=>Math.abs(b.r-entry(b.id).r)-Math.abs(a.r-entry(a.id).r))[0];
      rows.push({name:f.name||F.name, code:f.code, m, loved, split});
    }catch(e){}
  }
  if(!document.body.contains(h)) return;
  if(!rows.length){ h.innerHTML = `<p class="muted small">Your saved friends haven't rated enough of the same books yet.</p>`; return; }
  rows.sort((a,b)=>b.m.score-a.m.score);
  h.innerHTML = `<p class="muted small">From the books you've both rated, for each friend shelf saved on this device.</p><div class="chart">${rows.map(r=>`<div class="hbar"><span class="lab"><a href="#friend=${r.code}">${esc(r.name)}</a></span><span class="track"><i style="width:${r.m.score}%"></i></span><span class="val">${r.m.score}</span></div>
    <div class="stnext small muted">${esc(r.m.label)} · ${plural(r.m.both.length,"book")} in common${r.loved?` · you both loved <b>${esc(r.loved.b.t)}</b>`:""}${r.split?` · split on <b>${esc(r.split.b.t)}</b> (you ${pt(entry(r.split.id).r)}, them ${pt(r.split.r)})`:""}</div>`).join("")}</div>`;
}
