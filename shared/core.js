/* What both versions share: saved data, the applications list, the job pages, the profile and events.
   Each version calls start() with its own search, fit, writing and answers. */
import{STATUS,GROUPS,SITES,ANY,F,KEYS}from'./data.js';
import{FILES,toDocx,csvText,mdText}from'./files.js';
import{readPosting}from'./jobs.js';

export const $=s=>document.querySelector(s);
const view=$('#view'),TOKEN=$('meta[name=token]').content;
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const link=u=>/^https:\/\/[^\s"<>]+$/i.test(u||'')?u:'';
export const host=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch{return''}};
const day=t=>t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
export const today=(d=0)=>{const t=new Date;t.setDate(t.getDate()+d);return day(t)};
export const site=u=>SITES.find(s=>s.h.test(host(u)))||ANY;
export const holes=t=>[...new Set((t||'').match(/\[[^\]\n]{2,90}\](?!\()/g)||[])];
export const words=t=>(t||'').replace(/[#*_\-•|]/g,' ').split(/\s+/).filter(Boolean).length;
export const same=j=>(j.company+'|'+j.title).toLowerCase().replace(/[^a-z0-9|]/g,'');
export const sent=j=>/^(Submitted|Interviewing|Offer|Not selected)/.test(j.status);
export const fail=t=>Object.assign(new Error(t),{plain:t});
const formUrl=j=>{const u=link(j.url),s=site(u);if(!u||!s.add)return u;try{const x=new URL(u);x.pathname=x.pathname.replace(/\/$/,'');if(!x.pathname.endsWith(s.add))x.pathname+=s.add;return x.href}catch{return u}};

export const S={profile:{},search:{},jobs:{},ready:false,step:{},filter:'All',sort:'new',q:'',draft:{},busy:{},err:{}};
let V,undo,deferred=false,down=false,shown='';
const closedDetails=new Set;

/* ---------- talking to the program on this computer ---------- */
export async function api(path,{headers,...o}={}){
  let r;
  try{r=await fetch('/api/'+path,{...o,headers:{'X-Token':TOKEN,...headers}})}
  catch(e){if(e.name==='AbortError')throw e;throw Object.assign(fail('The app has stopped. Start it again the way you did before, then reload this page.'),{gone:true})}
  if(!r.ok){const t=await r.text();let m='';try{m=JSON.parse(t).error}catch{}throw Object.assign(new Error(typeof m==='string'&&m||'Error '+r.status),{status:r.status,plain:typeof m==='string'?m:'',body:t})}
  return r;
}

/* ---------- saving ---------- */
/* One file per record in the JobSearchAgent folder, the same files the Claude version uses. The version of each file is sent back with a save, so a file changed by another program is never overwritten. */
const version={},pending=new Map,chain={},stuck=new Set;
const body=p=>p.startsWith('jobs/')?S.jobs[p.slice(5)]:S[p];
export function save(p,now){clearTimeout(pending.get(p));pending.set(p,setTimeout(()=>flush(p),now?0:700))}
function flush(p,last){
  const mark=pending.get(p);
  return chain[p]=(chain[p]||Promise.resolve()).then(async()=>{
    if(stuck.has(p))return;
    const data=body(p),v=version[p]||'new';
    if(!data&&v==='new'){if(pending.get(p)===mark)pending.delete(p);return}
    const text=JSON.stringify(data,null,1);
    const r=await(await api('file?name='+encodeURIComponent(p),{method:data?'PUT':'DELETE',body:data?text:undefined,headers:{'X-Version':v},keepalive:!!last&&(text||'').length<20000})).json();
    version[p]=r.version;if(pending.get(p)===mark)pending.delete(p);
  }).catch(e=>{
    if(e.status===409){stuck.add(p);note('This was changed somewhere else, such as the Claude version, so your last change was not saved. Copy anything you need, then reload to get the newer copy.','reload','Reload')}
    else note('Your last change was not saved. '+(e.plain||'')+(e.gone?'':' Edit it again.'));
  });
}
async function load(){
  const{files}=await(await api('files')).json();
  await Promise.all(files.map(async p=>{
    const r=await api('file?name='+encodeURIComponent(p));let v;
    try{v=JSON.parse((await r.text()).replace(/^\uFEFF/,''));if(!v||typeof v!=='object'||Array.isArray(v))throw 0}
    catch{throw fail(p+'.json in the JobSearchAgent folder couldn\'t be read, so nothing was opened or changed. Fix or move that file, then reload.')}
    version[p]=r.headers.get('X-Version');if(p.startsWith('jobs/'))S.jobs[p.slice(5)]=v;else Object.assign(S[p],v);
  }));
}
export const touch=id=>{if(!S.jobs[id])return;S.jobs[id].updated=Date.now();save('jobs/'+id)};
export function add(x){const id=crypto.randomUUID();S.jobs[id]=JSON.parse(JSON.stringify({open:'Unverified',status:'Saved',created:Date.now(),updated:Date.now(),...x}));save('jobs/'+id,1);return id}

/* ---------- messages and long jobs ---------- */
export const note=(t,act,label)=>{$('#note').hidden=!t;$('#note span').textContent=t||'';$('#note button')?.remove();if(t&&act){const b=document.createElement('button');b.dataset.act=act;b.textContent=label;$('#note div').append(b)}};
export function toast(t,fn){const e=$('#toast');e.hidden=false;e.textContent='';const s=document.createElement('span');s.textContent=t;e.append(s);undo=fn;if(fn){const b=document.createElement('button');b.textContent='Undo';b.dataset.act='undo';e.append(b)}clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,fn?8000:3500)}
export async function run(key,label,fn){
  if(S.busy[key])return;
  const ctl=new AbortController,o=S.busy[key]={label,ctl};delete S.err[key];render();
  const say=t=>{o.label=t;document.querySelectorAll('[data-busy]').forEach(e=>{if(e.dataset.busy===key)e.textContent=t})};
  try{await fn(ctl.signal,say)}catch(e){if(!ctl.signal.aborted){S.err[key]=e.plain||'Something went wrong. Try again.';if(!e.plain)console.error(e)}}
  delete S.busy[key];soft();
}
export const busy=k=>S.busy[k]?`<div class="busy"><span data-busy="${esc(k)}" role="status">${esc(S.busy[k].label)}</span><button data-act="stop" data-arg="${esc(k)}">Stop</button></div>`:S.err[k]?`<p class="bad" role="alert">${esc(S.err[k])}</p>`:'';
function give(name,data){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([data]));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),60000);toast('Saved '+name+' to your downloads')}

/* ---------- actions ---------- */
export const A={
 stop(k){S.busy[k]?.ctl.abort()},undo(){undo?.();$('#toast').hidden=true;render()},reload(){for(const p of stuck)pending.delete(p);location.reload()},
 async folder(){try{await api('folder',{method:'POST'})}catch{toast('Open your user folder, then JobSearchAgent')}},
 keep(i){const x=S.search.found.jobs[i],j=add({...x,seen:undefined});location.hash='job-'+j},
 add(){const d=S.draft,u=(d.ju||'').trim();
  if(u&&!link(u)){S.err.add='Paste the full link, starting with https://';return render()}
  if(!d.jt?.trim()||!d.jc?.trim()){S.err.add='A job needs a title and a company.';return render()}
  delete S.err.add;const id=add({title:d.jt.trim(),company:d.jc.trim(),place:d.jp||'',pay:d.jy||'',url:u,text:d.jx||'',textFrom:d.read&&d.read===d.jx?'link':''});S.draft={};S.adding=false;location.hash='job-'+id},
 readnew(){const d=S.draft,u=link((d.ju||'').trim());if(!u){S.err.add='Paste the full link, starting with https://';return render()}
  delete S.err.add;run('add','Reading the posting…',async signal=>{const p=await readPosting(u,signal);d.jt||=p.title;d.jc||=p.company;d.jp||=p.place;d.jy||=p.pay;if(!d.jx)d.jx=d.read=p.text})},
 lookup(id){const j=S.jobs[id];run('look'+id,'Reading the posting…',async signal=>{const p=await readPosting(j.url,signal);j.text=p.text;j.textFrom='link';if(p.pay&&(!j.pay||j.pay==='Not listed'))j.pay=p.pay;j.place||=p.place;touch(id)})},
 adding(){S.adding=!S.adding;delete S.err.add;render()},
 filter(f){S.filter=f;render()},step(a){const[id,s]=a.split(':');S.step[id]=s;render()},
 del(id){const j=S.jobs[id];delete S.jobs[id];save('jobs/'+id,1);location.hash='applications';render();toast('Deleted '+j.title,()=>{S.jobs[id]=j;save('jobs/'+id,1)})},
 open(a){const[id,v]=a.split(':'),j=S.jobs[id];j.open=v;if(v==='Closed')j.status='Closed';else if(j.status==='Closed')j.status='Saved';touch(id);render()},
 result(a){const[id,v]=a.split(':'),j=S.jobs[id];j.status=v;if(v.startsWith('Submitted')){j.applied||=today();j.follow||=today(7)}touch(id);render();toast('Logged as '+v)},
 bank(a){const[id,i]=a.split(':'),x=S.jobs[id].answers[i];S.profile.bank=[...(S.profile.bank||[]).filter(b=>b.q!==x.q),{q:x.q,a:x.a}];save('profile',1);toast('Added to your answer bank')},
 dropans(a){const[id,i]=a.split(':');S.jobs[id].answers.splice(i,1);touch(id);render()},
 addbank(){(S.profile.bank??=[]).push({q:'',a:''});render();$(`#b-q-${S.profile.bank.length-1}`)?.focus()},
 delbank(i){const old=S.profile.bank;S.profile.bank=old.filter((_,k)=>k!=i);save('profile',1);render();toast('Answer removed',()=>{S.profile.bank=old;save('profile',1)})},
 copy(a,el){const t=el.dataset.text??document.getElementById(a)?.value??'';navigator.clipboard.writeText(t).then(()=>toast('Copied'),()=>{document.getElementById(a)?.select?.();toast(/Mac/.test(navigator.platform)?'Press ⌘C to copy':'Press Ctrl+C to copy')})},
 async docx(a){const[id,k]=a.split(':'),j=S.jobs[id],t=j[k];try{const blob=await toDocx(t),n=[k==='resume'?'Resume':'Cover letter',S.profile.name,j.company].filter(Boolean).join(' - ').replace(/[^\p{L}\p{N} ._-]/gu,'')+'.docx',f=(holes(t).length?'DRAFT ':'')+n;give(f,blob);if(k==='resume'){j.file=f;touch(id)}}catch(e){console.error(e);toast('The file couldn\'t be made. Copy the text instead.')}},
 csv(){give('Application_Tracker.csv',csvText())},mdout(){give('Apply_Resume_slicerV1.md',mdText())}
};
/* new answers replace old ones to the same question */
export function mergeAnswers(id,got){const j=S.jobs[id],qs=new Set(got.map(a=>a.q));j.answers=[...(j.answers||[]).filter(a=>!qs.has(a.q)),...got];touch(id)}

/* ---------- views ---------- */
const val=p=>p.split('.').reduce((o,k)=>o?.[k],S);
export const inp=(path,label,o={})=>{const id='f-'+path.replace(/\W/g,'-'),v=val(path)??'',at=`id="${id}" data-bind="${esc(path)}"`;return `<div class="${o.wide?'wide':''}"><label for="${id}">${esc(label)}</label>${o.opts?`<select ${at}><option value="">${o.none||'Choose…'}</option>${[...new Set([...o.opts,...(v&&!o.opts.includes(v)?[v]:[])])].map(x=>`<option${x===v?' selected':''}>${esc(x)}</option>`).join('')}</select>`:o.area?`<textarea ${at} class="${o.tall?'tall':''}" placeholder="${esc(o.ph)}">${esc(v)}</textarea>`:`<input ${at} type="${o.type||'text'}" value="${esc(v)}" placeholder="${esc(o.ph)}">`}</div>`};
export const fitBox=n=>`<div class="fit"><b>${n||'–'}</b><i aria-hidden="true">${[1,2,3,4,5].map(i=>`<span class="${i<=n?'on':''}"></span>`).join('')}</i><span class="small mute">${V.fitLabel||'fit of 5'}</span></div>`;
export const out=(u,t,c='')=>link(u)?`<a class="btn ${c}" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t}</a>`:'';
const pick=(k,label,acc)=>`<label class="btn" style="margin:0" tabindex="0">${label}<input type="file" data-file="${k}" accept="${acc}" hidden></label>`;
export const needResume=()=>S.profile.resume?'':`<div class="empty"><h3>Your resume isn't here yet</h3><p>This step uses only facts from your resume and profile.</p><a class="btn go" href="#profile">Add your resume</a></div>`;

const SEARCHES=c=>{
  const q=(c.titles||'').split(/[,;\n]/)[0].trim(),remote=/Remote/.test(c.arr),place=remote?'':(c.place||'').replace(/,?\s*(within\s*)?\d+\s*(mi|miles|km)\b.*/i,'').trim();if(!q)return[];
  const u=(b,o)=>b+'?'+new URLSearchParams(Object.entries(o).filter(x=>x[1])),g=s=>u('https://www.google.com/search',{q:s});
  return[['Employer career pages',g(`"${q}" ${remote?'remote':place} (site:greenhouse.io OR site:jobs.lever.co OR site:jobs.ashbyhq.com OR site:myworkdayjobs.com OR site:icims.com OR site:smartrecruiters.com)`)],
   ...(remote?[['Remote Rocketship',g(`"${q}" site:remoterocketship.com`)],['We Work Remotely',u('https://weworkremotely.com/remote-jobs/search',{term:q})]]:[]),
   ['LinkedIn',u('https://www.linkedin.com/jobs/search/',{keywords:q,location:place,f_WT:remote?'2':''})],['Indeed',u('https://www.indeed.com/jobs',{q:remote?q+' remote':q,l:place})],['USAJOBS',u('https://www.usajobs.gov/Search/Results',{k:q,l:place})]];
};
function vSearch(){
  const c=S.search,f=c.found,have=new Map(Object.entries(S.jobs).map(([id,j])=>[same(j),id])),more=SEARCHES(c);
  return `<div class="band"><div class="wrap top"><h1>Find openings worth your time</h1><p>${V.searchIntro}</p>
  <div class="grid">${inp('search.titles','Job titles or keywords',{ph:'Accountant, Staff Accountant',wide:1})}${inp('search.arr','Work arrangement',{opts:['Remote only','Hybrid','On-site','Open to any']})}${V.days?inp('search.days','Most on-site days a week',{opts:['1','2','3','4'],none:'Any'}):''}${inp('search.place','Location',{ph:'Chicago, IL'})}${inp('search.pay','Minimum pay',{ph:'$80,000 a year'})}${inp('search.creds','Credentials and key skills',{ph:'CPA, NetSuite, Excel'})}${inp('search.not','Leave out',{ph:'Companies, industries, title words'})}${inp('search.boards','More employers to check directly',{area:1,wide:1,ph:'Paste links to company job pages on Greenhouse, Lever, Ashby or SmartRecruiters, one per line.\nhttps://job-boards.greenhouse.io/company'})}</div>
  <div class="row" style="margin-top:20px"><button class="go" data-act="search" ${S.busy.search?'disabled':''}>${f?'Search again':'Search openings'}</button><span class="small">${V.searchPrivacy}</span></div></div></div>
  <div class="wrap"><div class="sec stackv">${busy('search')}${f?`<div><h2>${f.jobs.length?`${f.jobs.length} opening${f.jobs.length===1?'':'s'}, best fit first`:'No good matches this time'}</h2><p class="mute small" style="margin-top:8px">Searched ${new Date(f.at).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}${f.plan?.titles?.length?' for '+esc(f.plan.titles.join(', ')):''}. ${esc(f.dropped)}</p>${f.jobs.length?'<p class="small" style="margin-top:8px"><b>Every listing is unverified until you open it.</b> Some will already be closed.</p>':'<p style="margin-top:8px">Try more title variants or a lower pay floor, add employers to check, or use the links below.</p>'}</div>
  <div>${f.jobs.map((x,i)=>`<article class="job">${fitBox(x.fit)}<div><h3>${esc(x.title)}</h3><p>${esc(x.company)}</p><dl><dt>Pay</dt><dd>${esc(x.pay)}</dd><dt>Where</dt><dd>${esc(x.place||'Not stated')}</dd><dt>Matches</dt><dd>${esc(x.matched||'–')}</dd><dt>Main gap</dt><dd>${esc(x.gap||'None seen')}</dd><dt>Posted</dt><dd>${esc(x.posted)}</dd><dt>Source</dt><dd>${esc(x.from||host(x.url))}</dd></dl></div><div class="acts">${have.has(same(x))?`<a class="btn" href="#job-${esc(have.get(same(x)))}">Saved, open</a>`:`<button class="go" data-act="keep" data-arg="${i}">Save and prepare</button>`}${out(x.url,'Open posting')}</div></article>`).join('')}</div>`:S.busy.search?'':`<div class="empty"><h2>Your results will appear here</h2><p>Each one shows pay, location limits, what matches, the main gap and a direct link. Save the ones you like to check your fit and prepare the application.</p>${S.profile.resume?'':'<p>Adding your resume first makes the later steps much better.</p><a class="btn" href="#profile">Add your resume</a>'}</div>`}</div>
  <div class="sec stackv"><div><h2>Search the bigger sites yourself</h2><p class="mute" style="margin-top:8px">The app can't search all of these for you. ${more.length?'Each link opens your search there.':'Add a job title above and your searches will appear here.'} When you find a job you like, copy its link and add it under Applications.</p></div><div class="links">${more.map(([t,u])=>out(u,esc(t))).join('')}</div></div></div>`;
}
function vApps(){
  const all=Object.entries(S.jobs),due=all.filter(([,j])=>j.follow&&j.follow<=today()&&!GROUPS.Finished.includes(j.status)),q=S.q.toLowerCase();
  const ls=all.filter(([,j])=>GROUPS[S.filter].includes(j.status)&&(j.title+' '+j.company+' '+(j.place||'')).toLowerCase().includes(q)).sort(([,a],[,b])=>S.sort==='fit'?(b.fit||0)-(a.fit||0):S.sort==='follow'?(a.follow||'9').localeCompare(b.follow||'9'):b.updated-a.updated);
  return `<div class="band"><div class="wrap top"><h1>${all.length?`${all.filter(([,j])=>sent(j)).length} sent, ${all.filter(([,j])=>GROUPS['To do'].includes(j.status)).length} to do`:'Applications'}</h1><p>${due.length?`${due.length} follow-up${due.length===1?' is':'s are'} due.`:'Every job you save, from first look to final answer.'}</p><div class="row" style="margin-top:20px"><button class="go" data-act="adding">Add a job</button>${pick('csv','Import tracker CSV','.csv')}${all.length?'<button data-act="csv">Export CSV</button>':''}</div></div></div>
  <div class="wrap"><div class="sec stackv">${S.adding?`<form data-form="add" class="empty" style="justify-items:stretch"><h2>Add a job you found</h2><div class="grid">${inp('draft.ju','Link to the posting',{ph:'https://',wide:1})}<div class="wide row"><button type="button" data-act="readnew" ${S.busy.add?'disabled':''}>Fill in from the link</button><span class="small mute">Works on many employer sites. LinkedIn and Indeed block it.</span></div>${inp('draft.jt','Job title')}${inp('draft.jc','Company')}${inp('draft.jx','Posting text',{area:1,wide:1})}</div>${busy('add')}<div class="row"><button class="go">Add job</button><button type="button" data-act="adding">Cancel</button></div></form>`:''}
  ${S.err.csv?`<p class="bad" role="alert">${esc(S.err.csv)}</p>`:''}
  ${all.length?`<div class="chips">${Object.entries(GROUPS).map(([g,s])=>`<button data-act="filter" data-arg="${g}" aria-pressed="${S.filter===g}">${g} ${all.filter(([,j])=>s.includes(j.status)).length}</button>`).join('')}</div><div class="grid"><div><label for="q">Find</label><input id="q" type="search" value="${esc(S.q)}" placeholder="Title, company or place"></div><div><label for="sort">Sort by</label><select id="sort">${[['new','Last changed'],['fit','Best fit'],['follow','Follow-up date']].map(([v,t])=>`<option value="${v}"${S.sort===v?' selected':''}>${t}</option>`).join('')}</select></div></div>
  <div>${ls.map(([id,j])=>`<div class="app"><div class="n" title="Fit of 5">${esc(j.fit||'–')}</div><a href="#job-${id}"><b>${esc(j.title)}</b><br><span class="mute">${esc(j.company)}${j.place?', '+esc(j.place):''}</span></a><div>${inp(`jobs.${id}.status`,'Status',{opts:STATUS})}</div><div>${inp(`jobs.${id}.follow`,j.follow&&j.follow<=today()&&!GROUPS.Finished.includes(j.status)?'Follow-up (due)':'Follow-up',{type:'date'})}</div></div>`).join('')||'<p class="mute">Nothing matches that filter.</p>'}</div>`:S.adding?'':`<div class="empty"><h2>No applications yet</h2><p>Save an opening from Search, add one from its link, or import the Application_Tracker.csv from your repo.</p><a class="btn go" href="#search">Search openings</a></div>`}</div></div>`;
}
function vJob(id){
  const j=S.jobs[id];if(!j)return `<div class="wrap sec"><div class="empty"><h2>That job isn't here</h2><a class="btn" href="#applications">Back to applications</a></div></div>`;
  const st=S.step[id]||=(j.resume?'apply':j.prep?'docs':'fit'),b=`jobs.${id}.`;
  return `<div class="band"><div class="wrap top"><a href="#applications">Applications</a><h1 style="margin-top:12px">${esc(j.title)}</h1><p>${esc([j.company,j.place,j.pay].filter(Boolean).join(' · '))}</p><div class="row" style="margin-top:18px">${out(j.url,'Open posting','go')}<button data-act="open" data-arg="${id}:Open" aria-pressed="${j.open==='Open'}">${j.open==='Open'?'✓ Confirmed open':'It\'s still open'}</button><button data-act="open" data-arg="${id}:${j.open==='Closed'?'Unverified':'Closed'}">${j.open==='Closed'?'Marked closed, undo':'It\'s closed'}</button></div><p class="small">Sign that it's closed: ${esc(site(j.url).closed)}</p></div></div>
  <div class="wrap"><div class="steps">${[['fit','Check fit'],['docs','Resume and letter'],['apply','Apply'],['log','Log']].map(([k,t])=>`<button data-act="step" data-arg="${id}:${k}" aria-pressed="${st===k}">${t}</button>`).join('')}</div>${{fit:jFit,docs:jDocs,apply:jApply,log:jLog}[st](id,j,b)}</div>`;
}
const blocked=(k,id,j)=>!j.text||!S.profile.resume||S.busy[k+id]?'disabled':'';
function jFit(id,j,b){const p=j.prep;return `<div class="sec stackv">${p?`<div class="job" style="padding-top:0">${fitBox(j.fit)}<div><h2>${esc(p.verdict)}</h2><p style="margin-top:6px">${esc(p.why)}</p><p class="mute" style="margin-top:10px">${esc(p.summary)}</p></div></div>
  <div><h3 style="margin-bottom:10px">What they ask for, and ${V.proofTitle}</h3>${(p.reqs||[]).map(r=>`<div class="req"><div>${esc(r.need)}</div><div>${r.proof?esc(r.proof):`<span class="bad">${V.gapText}</span>`}</div></div>`).join('')||'<p class="mute">No separate requirements were found in the posting text.</p>'}</div>
  <div class="two">${p.points?.length?`<div><h3>Points to make</h3><ul>${p.points.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}${p.ask?.length?`<div><h3>${V.askTitle}</h3><ul>${p.ask.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}</div>`:''}
  <div class="stackv">${needResume()}<h3>Posting text</h3><p class="mute small">${j.textFrom==='link'?'This was read from the posting\'s link. Check that nothing is missing.':'Open the posting, copy the whole description and paste it here.'}</p>${busy('look'+id)}${inp(b+'text','Job description',{area:1,ph:'Paste the job description'})}
  ${busy('fit'+id)}<div class="row"><button class="go" data-act="fit" data-arg="${id}" data-needs="${b}text" ${blocked('fit',id,j)}>${p?'Check fit again':'Check my fit'}</button>${link(j.url)?`<button data-act="lookup" data-arg="${id}" ${S.busy['look'+id]?'disabled':''}>Read the text from the link</button>`:''}</div></div></div>`}
function jDocs(id,j,b){const doc=(k,t)=>{const h=holes(j[k]),f=`f-jobs-${id.replace(/\W/g,'-')}-${k}`;return `<div class="stackv" style="align-content:start"><div class="row sp"><h3>${t}</h3><span class="small mute" data-count="${b}${k}">${words(j[k])} words</span></div>${h.length?`<p class="bad small">Draft, not ready to upload. Fill in ${h.map(esc).join(', ')}</p>`:''}${inp(b+k,'Edit the text',{area:1,tall:1})}<div class="row"><button data-act="copy" data-arg="${f}">Copy</button><button data-act="docx" data-arg="${id}:${k}">Download Word file</button></div></div>`};
  return `<div class="sec stackv">${needResume()}${!j.text?'<p class="bad">Add the posting text under Check fit first.</p>':''}${V.docsTop(id,j,b)}${busy('write'+id)}<div class="row"><button class="go" data-act="write" data-arg="${id}" ${blocked('write',id,j)}>${j.resume?'Write new versions':V.writeLabel}</button>${j.resume?'<span class="small mute">This replaces the text below, including your edits.</span>':''}</div></div>
  ${j.resume||j.letter?`<div class="sec two">${doc('resume','Resume')}${doc('letter','Cover letter')}</div>${j.docNotes?`<div class="sec"><h3>Check before you send</h3><p style="white-space:pre-line;margin-top:8px">${esc(j.docNotes)}</p></div>`:''}`:''}`}
function jApply(id,j,b){const p=S.profile,s=site(j.url),miss=KEYS.filter(k=>!p[k]&&k!=='resume'),lab=k=>F.flatMap(x=>x[1]).find(x=>x[0]===k)?.[1]||k,h=holes(j.resume);
  const chk=[[!sent(j),sent(j)?`Already logged as "${j.status}". Check your email before sending again.`:'Not sent before'],[j.open==='Open',j.open==='Open'?'You confirmed the posting is open':'Open the posting and confirm it is still open'],[j.resume&&!h.length,!j.resume?'No tailored resume yet':h.length?'The resume still has blanks to fill':'Resume is ready'],[!miss.length,miss.length?'Missing from your profile: '+miss.map(lab).join(', '):'Profile has the basics']];
  return `<div class="sec two"><div class="stackv" style="align-content:start"><h2>Before you start</h2><ul class="chk">${chk.map(([ok,t])=>`<li class="${ok?'':'no'}">${esc(t)}</li>`).join('')}</ul><div class="row">${out(formUrl(j),'Open the application form','go')}</div><p class="small mute">Copy the answers below into the form. Only you press the final button.</p></div>
  <div><h2>${s.n?'How '+s.n+' forms work':'How to handle the form'}</h2><ul class="chk" style="margin-top:14px">${[['Form',s.form],['Resume',s.cv],['Watch for',s.watch]].map(([a,t])=>`<li><b>${a}.</b> ${esc(t)}</li>`).join('')}<li class="no"><b>This sends it:</b> ${esc(s.last)}</li></ul></div></div>
  <div class="sec stackv"><h2>Answers to copy</h2>${F.slice(0,3).map(([t,fs],n)=>{const has=fs.filter(([k])=>p[k]||KEYS.includes(k));return has.length?`<details id="g${n}" ${closedDetails.has('g'+n)?'':'open'}><summary><b>${t}</b></summary><div style="margin-top:10px">${has.map(([k,l])=>`<div class="ans"><span class="mute">${esc(l)}</span>${p[k]?`<span>${esc(p[k])}</span><button data-act="copy" data-arg="" data-text="${esc(p[k])}" aria-label="Copy ${esc(l)}">Copy</button>`:'<span class="bad">Missing</span><a class="btn" href="#profile">Add</a>'}</div>`).join('')}</div></details>`:''}).join('')}</div>
  <div class="sec stackv"><div><h2>The employer's own questions</h2><p class="mute" style="margin-top:6px">${V.questionsIntro}</p></div>${inp(b+'questions','Paste questions from the form, one per line',{area:1,ph:'Why do you want to work here? (500 characters)'})}${busy('ans'+id)}<div><button class="go" data-act="answers" data-arg="${id}" data-needs="${b}questions" ${!j.questions||S.busy['ans'+id]?'disabled':''}>${V.answersLabel}</button></div>
  ${(j.answers||[]).map((a,i)=>{const f=`f-jobs-${id.replace(/\W/g,'-')}-answers-${i}-a`;return `<div class="stackv" style="gap:8px"><div class="row sp"><b>${esc(a.q)}</b><span class="small ${/Missing|For you/.test(a.k)?'bad':'mute'}">${{Missing:'Needs your answer','For you':'Only you can sign or agree to this'}[a.k]||esc(a.k)}${a.basis?': '+esc(a.basis):''}</span></div>${inp(`${b}answers.${i}.a`,'Answer',{area:1})}<div class="row"><button data-act="copy" data-arg="${f}">Copy</button><button data-act="bank" data-arg="${id}:${i}">Keep in answer bank</button><button data-act="dropans" data-arg="${id}:${i}">Remove</button></div></div>`}).join('')}</div>
  <div class="sec stackv"><h2>After you press submit</h2><p>What did the page show? Pressing the button isn't proof. On this site, look for: ${esc(s.ok)}</p><div class="row"><button class="go" data-act="result" data-arg="${id}:Submitted - confirmed">It confirmed receipt</button><button data-act="result" data-arg="${id}:Submitted - unconfirmed">I'm not sure it went through</button><button data-act="result" data-arg="${id}:Refused">It showed an error</button></div>${j.status==='Submitted - unconfirmed'?'<p class="bad">Don\'t send it again yet. Check your email or the candidate portal first.</p>':''}</div>`}
function jLog(id,j,b){return `<div class="sec stackv"><div class="grid">${inp(b+'title','Job title')}${inp(b+'company','Company')}${inp(b+'place','Location')}${inp(b+'pay','Pay')}${inp(b+'url','Posting link',{wide:1})}${inp(b+'status','Status',{opts:STATUS})}${inp(b+'applied','Date applied',{type:'date'})}${inp(b+'follow','Follow-up date',{type:'date'})}${inp(b+'file','Resume file used')}${inp(b+'reason','Reason or missing information',{wide:1})}${inp(b+'notes','Notes',{area:1,wide:1,ph:'Contacts, interview times, what was said'})}</div><div><button class="bad" data-act="del" data-arg="${id}">Delete this job</button></div></div>`}
function vProfile(){const p=S.profile,miss=KEYS.filter(k=>!p[k]).length;return `<div class="band"><div class="wrap top"><h1>${miss?`${miss} key detail${miss===1?'':'s'} still missing`:'Your profile is ready'}</h1><p>This is the only source the app uses for facts about you. Blank fields are flagged, never guessed.</p><div class="row" style="margin-top:20px">${pick('resume','Load resume file','.pdf,.docx,.txt,.md')}${pick('profile','Load profile from repo (.md)','.md,.txt')}<button data-act="mdout">Export profile</button></div>${S.err.resume||S.err.profile?`<p role="alert"><b>${esc(S.err.resume||S.err.profile)}</b></p>`:''}</div></div>
  <div class="wrap"><section class="sec stackv"><h2>Resume</h2>${inp('profile.resume','Full resume text, with exact dates, employers and titles',{area:1,tall:1,ph:'Paste your resume, or load a PDF or Word file above'})}${busy('fill')}<div class="row"><button class="go" data-act="fill" data-needs="profile.resume" ${!p.resume||S.busy.fill?'disabled':''}>Fill blank fields from my resume</button></div></section>
  ${F.map(([t,fs])=>`<section class="sec stackv"><div><h2>${t}</h2>${t[0]==='V'?`<p class="mute small" style="margin-top:6px">${V.selfIdNote}</p>`:''}</div><div class="grid">${fs.map(([k,l,o,w])=>inp('profile.'+k,l,{opts:o,area:w,wide:w})).join('')}</div></section>`).join('')}
  <section class="sec stackv"><div><h2>Answer bank</h2><p class="mute small" style="margin-top:6px">Answers you approve here are reused word for word.</p></div>${(p.bank||[]).map((x,i)=>`<div class="grid" style="align-items:end"><div><label for="b-q-${i}">Question</label><input id="b-q-${i}" data-bind="profile.bank.${i}.q" value="${esc(x.q)}"></div><div><label for="b-a-${i}">Approved answer</label><textarea id="b-a-${i}" data-bind="profile.bank.${i}.a" style="min-height:44px">${esc(x.a)}</textarea></div><div><button data-act="delbank" data-arg="${i}">Remove</button></div></div>`).join('')}<div><button data-act="addbank">Add an answer</button></div></section>
  <section class="sec"><p class="small"><b>Saved only on this computer.</b> Your profile and jobs are files in the JobSearchAgent folder inside your user folder. They are never saved online, so back up that folder if you want a copy. The files aren't encrypted, so anyone who uses this computer account can open them. ${V.privacy()} Don't store passwords, Social Security, passport or bank numbers here. Type those into the employer's form yourself.</p><button data-act="folder" style="margin-top:14px">Show the folder</button></section></div>`}

/* ---------- drawing and events ---------- */
export function render(){
  if(!S.ready)return;
  deferred=false;const h=location.hash.slice(1)||'search',a=document.activeElement?.id,tab=h.startsWith('job-')?'applications':h;
  document.querySelectorAll('nav a').forEach(x=>x.hash==='#'+tab?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current'));
  view.innerHTML=h.startsWith('job-')?vJob(h.slice(4)):({applications:vApps,profile:vProfile,...V.views}[h]||vSearch)();
  if(shown!==h){shown=h;scrollTo(0,0)}else if(a)document.getElementById(a)?.focus({preventScroll:true});
}
const typing=()=>view.contains(document.activeElement)&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
export function soft(){if(typing()||down)deferred=true;else render()}
function listen(){
  addEventListener('hashchange',render);
  addEventListener('pointerdown',()=>down=true,true);addEventListener('pointerup',()=>setTimeout(()=>{down=false;if(deferred)soft()},50),true);
  addEventListener('focusout',()=>setTimeout(()=>{if(deferred&&!down)soft()},300));
  document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b&&!b.disabled)A[b.dataset.act]?.(b.dataset.arg,b)});
  document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('label[tabindex]')){e.preventDefault();e.target.querySelector('input').click()}if(e.key==='Enter'&&e.target.matches('[data-bind^="search."]:not(textarea)')){e.preventDefault();A.search()}});
  document.addEventListener('submit',e=>{e.preventDefault();if(e.target.dataset.form==='add')A.add()});
  document.addEventListener('toggle',e=>{if(e.target.id?.startsWith('g')&&e.target.isConnected)e.target.open?closedDetails.delete(e.target.id):closedDetails.add(e.target.id)},true);
  document.addEventListener('input',e=>{
    const t=e.target,p=t.dataset.bind;
    if(t.id==='q'){S.q=t.value;const n=t.selectionStart;render();const q=$('#q');q?.focus();try{q.setSelectionRange(n,n)}catch{}return}
    if(!p)return;const ks=p.split('.'),k=ks.pop(),o=ks.reduce((o,x)=>o[x]??={},S);o[k]=t.value;
    if(ks[0]==='jobs'){S.jobs[ks[1]].updated=Date.now();save('jobs/'+ks[1]);if(k==='text')S.jobs[ks[1]].textFrom='';if(ks[2]==='answers'&&o.k==='Missing'&&t.value)o.k='Drafted'}
    else if(ks[0]==='profile'||ks[0]==='search')save(ks[0]);
    document.querySelectorAll('[data-needs]').forEach(b=>{if(b.dataset.needs===p)b.disabled=!t.value.trim()||(b.dataset.act==='fit'&&!S.profile.resume)});
    document.querySelectorAll('[data-count]').forEach(b=>{if(b.dataset.count===p)b.textContent=words(t.value)+' words'});
  });
  document.addEventListener('change',async e=>{
    const t=e.target,k=t.dataset.file;if(t.id==='sort'){S.sort=t.value;return render()}
    if(t.matches('select[data-bind^="jobs."]')&&t.dataset.bind.endsWith('.status')){const id=t.dataset.bind.split('.')[1],j=S.jobs[id];if(j.status.startsWith('Submitted')){j.applied||=today();j.follow||=today(7);touch(id)}return render()}
    /* wait for the focus to settle, so the next field isn't replaced under the person's cursor */
    if(/^search\.(titles|arr|place)$/.test(t.dataset.bind||''))return setTimeout(soft);
    if(!k||!t.files[0])return;delete S.err[k];try{await FILES[k](t.files[0])}catch(x){S.err[k]=x.plain||'That file couldn\'t be read. Try another format or paste the text.'}render();
  });
  /* don't lose the last keystrokes when the page closes */
  addEventListener('visibilitychange',()=>{if(document.hidden)for(const p of pending.keys()){clearTimeout(pending.get(p));flush(p,1)}});
  addEventListener('beforeunload',e=>{if(pending.size)e.preventDefault()});
}
export async function start(version){
  V=version;Object.assign(A,V.actions);listen();
  try{await load();await V.ready?.();S.ready=true;render()}
  catch(e){console.error(e);view.innerHTML=`<div class="band"><div class="wrap top"><h1>Your saved data couldn't be opened</h1><p>${esc(e.plain||e.message)}</p><div class="row" style="margin-top:20px"><button class="go" data-act="reload">Try again</button></div></div></div>`}
}
