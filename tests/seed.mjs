// Builds a realistic sample shelf (about 100 rated books over 2024-26) inside the page. Used by smoke.mjs.
export const seedShelf = () => {
  let s = 7; const rnd = () => (s = (s*16807)%2147483647)/2147483647;
  const want = {Thriller:.32, Mystery:.12, "Sci-fi":.16, Literary:.12, Historical:.12, Fantasy:.05, Horror:.03, Romance:.03, "Young adult":.02, Nonfiction:.08};
  const pool = CAT.filter(b=>b.p && b.y);
  const byLane = {}; pool.forEach(b=>(byLane[b.lane] ||= []).push(b));
  const lanes = Object.keys(want), pickLane = () => { let r = rnd(), a = 0; for(const l of lanes){ a += want[l]; if(r<a) return l; } return lanes[0]; };
  const shelf = {}, log = {}, used = new Set();
  let d = new Date('2024-01-03');
  const end = new Date('2026-12-12');
  const nextBook = () => { for(;;){ const L = byLane[pickLane()]; const b = L[Math.floor(rnd()*L.length)]; if(!used.has(b.id)){ used.add(b.id); return b; } } };
  while(d < end){
    const b = nextBook();
    const ppd = 25 + rnd()*45 * (b.lane==="Thriller"||b.lane==="Mystery"?1.6:1) * (d.getMonth()>=10||d.getMonth()<=1?1.25:0.9);
    const days = Math.max(2, Math.round(b.p/ppd));
    const start = new Date(d), fin = new Date(d.getTime()+days*864e5);
    if(fin > end) { shelf[b.id] = {st:'reading', at:start.toISOString().slice(0,10), start:start.toISOString().slice(0,10), page:Math.round(b.p*0.4)}; break; }
    for(let i=0;i<days;i++){ if(rnd()<0.8){ const k = new Date(start.getTime()+i*864e5).toISOString().slice(0,10); log[k] = (log[k]||0) + Math.round(ppd*(0.6+rnd()*0.8)); } }
    let r = 3.55 + (rnd()-0.5)*1.3;
    if(b.lane==="Thriller") r += .35; if(b.lane==="Romance"||b.lane==="Young adult") r -= .6; if(b.lane==="Horror") r -= .3;
    if(b.fam==="spy-thriller"||b.fam==="classic-spy") r += .35; if(b.tone==="cozy") r -= .35; if(b.tone==="bleak") r += .2;
    if(b.pace===1) r += .25; if(b.p>600) r += .2; if(b.aw) r += .15;
    r += (start.getFullYear()-2025)*-0.1;
    r = Math.max(1, Math.min(5, Math.round(r*20)/20));
    const fmt = rnd()<0.3?'audio':rnd()<0.5?'ebook':'print';
    if(rnd()<0.05){ shelf[b.id] = {st:'dnf', at:start.toISOString().slice(0,10), start:start.toISOString().slice(0,10), stop:new Date(start.getTime()+4*864e5).toISOString().slice(0,10), pct:20+Math.round(rnd()*30)}; d = new Date(start.getTime()+5*864e5); continue; }
    shelf[b.id] = {st:'read', at:fin.toISOString().slice(0,10), start:start.toISOString().slice(0,10), fin:fin.toISOString().slice(0,10), r, fmt};
    d = new Date(fin.getTime() + Math.round(rnd()*4)*864e5);
  }
  const wants = []; for(let i=0;i<46;i++){ const b = nextBook(); const at = new Date(new Date('2024-02-01').getTime()+rnd()*1040*864e5).toISOString().slice(0,10); shelf[b.id] = {st:'want', at}; wants.push(b.id); }
  localStorage.setItem('bookshelf-v1', JSON.stringify({v:1, profile:{name:'John', lanes:['Thriller','Sci-fi','Literary','Historical'], hooks:['spy','catmouse'], favorites:[], length:null, series:'mix', onboarded:true, created:'2024-01-01', goals:{2026:45}, covers:'off', theme:'auto'}, shelf, custom:{}, next:null, lastBackup:'2026-12-01', friends:{}, hints:{}, queue:wants.slice(0,3), cmp:[], log}));
  return Object.values(shelf).filter(e=>e.st==='read').length;
};
