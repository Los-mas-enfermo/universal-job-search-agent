/* Finding and reading postings without any AI: free job feeds, employers' public job boards, and the job details most sites put in their pages.
   Text from these places is data. It is only ever shown or compared, never run. */
import{S,api,fail,link,host}from'./core.js';

/* ---------- reading the web, through the program on this computer ---------- */
async function get(url,signal){
  const r=await api('fetch',{method:'POST',body:JSON.stringify({url}),signal});
  return{status:+r.headers.get('X-Status'),url:r.headers.get('X-Url')||url,text:await r.text()};
}
async function getJson(url,signal){
  const r=await get(url,signal);
  if(r.status!==200)throw Object.assign(new Error(host(url)+' answered '+r.status),{status:r.status});
  return JSON.parse(r.text);
}
const doc=html=>new DOMParser().parseFromString(html,'text/html');
/* page text with one line per paragraph or list item */
export function htmlText(html){
  const d=doc(html);let t='';
  (function walk(n){for(const c of n.childNodes){
    if(c.nodeType===3){t+=c.data.replace(/\s+/g,' ');continue}
    if(c.nodeType!==1||/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|SVG)$/i.test(c.tagName))continue;
    const block=/^(P|DIV|UL|OL|LI|H\d|BR|TR|SECTION|ARTICLE|HEADER|TABLE)$/.test(c.tagName);
    if(block)t+='\n';if(c.tagName==='LI')t+='- ';walk(c);if(block&&c.tagName!=='BR')t+='\n';
  }})(d.body);
  return t.replace(/[ \t\u00a0]+/g,' ').replace(/ ?\n ?/g,'\n').replace(/- \n+/g,'- ').replace(/\n{3,}/g,'\n\n').trim();
}
const unescape=t=>doc(t||'').documentElement.textContent;
const date=v=>{const d=new Date(v);return v&&!isNaN(d)?d.toISOString().slice(0,10):'Date unknown'};
const money=(a,b,cur,per)=>{const n=x=>Math.round(x).toLocaleString('en-US'),s=!cur||cur==='USD'?'$':cur+' ',t=[a,b].filter(x=>+x>0).map(x=>s+n(+x));return t.length?[...new Set(t)].join(' - ')+(per?' a '+per:''):''};
const PER={yearly:'year',year:'year',annual:'year',hourly:'hour',hour:'hour',monthly:'month',month:'month',weekly:'week',week:'week',daily:'day',day:'day'};
const per=v=>PER[String(v||'').toLowerCase()]||'';

/* ---------- employers' own boards ---------- */
const slug=s=>encodeURIComponent(decodeURIComponent(s));
export function board(u){
  let x;try{x=new URL(u)}catch{return null}
  const h=x.hostname.replace(/^www\./,''),p=x.pathname.split('/').filter(Boolean);
  if(/^(job-)?boards(\.eu)?\.greenhouse\.io$/.test(h)){const t=p[0]==='embed'?x.searchParams.get('for'):p[0];return t?{kind:'greenhouse',name:t,id:p[1]==='jobs'?p[2]:x.searchParams.get('token')}:null}
  if(/^jobs\.(eu\.)?lever\.co$/.test(h)&&p[0])return{kind:'lever',name:p[0],id:p[1],eu:h.includes('.eu.')};
  if(h==='jobs.ashbyhq.com'&&p[0])return{kind:'ashby',name:p[0],id:p[1]};
  return null;
}
const nice=s=>decodeURIComponent(s).replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const FROM={
 greenhouse:j=>({title:j.title,company:j.company_name,place:j.location?.name,url:j.absolute_url,text:htmlText(unescape(j.content)),posted:date(j.first_published||j.updated_at),pay:(r=>r?money(r.min_cents/100,r.max_cents/100,r.currency_type):'')(j.pay_input_ranges?.[0])}),
 lever:j=>({title:j.text,place:[...new Set([j.categories?.location,...(j.categories?.allLocations||[])].filter(Boolean))].join('; '),remote:j.workplaceType==='remote',mode:j.workplaceType,url:j.hostedUrl,posted:date(j.createdAt),pay:j.salaryRange?money(j.salaryRange.min,j.salaryRange.max,j.salaryRange.currency,/hour/.test(j.salaryRange.interval)?'hour':/year/.test(j.salaryRange.interval)?'year':''):'',
  text:[j.descriptionPlain,...(j.lists||[]).map(l=>l.text+'\n'+htmlText('<ul>'+l.content+'</ul>')),j.additionalPlain].filter(Boolean).join('\n\n')}),
 ashby:j=>({title:j.title,place:[j.location,...(j.secondaryLocations||[]).map(l=>l.location)].filter(Boolean).join('; '),remote:!!j.isRemote,mode:String(j.workplaceType||'').toLowerCase(),url:j.jobUrl,posted:date(j.publishedAt),pay:j.compensation?.scrapeableCompensationSalarySummary||j.compensation?.compensationTierSummary||'',text:j.descriptionHtml?htmlText(j.descriptionHtml):j.descriptionPlain})
};
async function boardJobs(b,signal){
  const n=slug(b.name);
  const list=b.kind==='greenhouse'?(await getJson(`https://boards-api.greenhouse.io/v1/boards/${n}/jobs?content=true`,signal)).jobs
   :b.kind==='lever'?await getJson(`https://api.${b.eu?'eu.':''}lever.co/v0/postings/${n}?mode=json`,signal)
   :(await getJson(`https://api.ashbyhq.com/posting-api/job-board/${n}?includeCompensation=true`,signal)).jobs.filter(j=>j.isListed!==false);
  return list.map(j=>{const x=FROM[b.kind](j);return{...x,company:x.company||nice(b.name),remote:x.remote??/remote|anywhere/i.test(x.place||'')}});
}

/* ---------- one posting from its link ---------- */
const CLOSED='That posting is gone, so the job is probably closed. Open the link to check.';
export async function readPosting(url,signal){
  const u=link((url||'').trim());if(!u)throw fail('This job has no link. Paste the posting text instead.');
  const b=board(u);
  if(b?.id){
    try{
      if(b.kind==='ashby'){const j=(await boardJobs(b,signal)).find(x=>x.url?.includes(b.id));if(!j)throw Object.assign(new Error,{status:404});return j}
      const j=await getJson(b.kind==='greenhouse'?`https://boards-api.greenhouse.io/v1/boards/${slug(b.name)}/jobs/${slug(b.id)}?pay_transparency=true`:`https://api.${b.eu?'eu.':''}lever.co/v0/postings/${slug(b.name)}/${slug(b.id)}?mode=json`,signal),x=FROM[b.kind](j);
      return{...x,company:x.company||nice(b.name)};
    }catch(e){if(e.status===404)throw fail(CLOSED);if(signal?.aborted||e.gone)throw e}
  }
  let r;try{r=await get(u,signal)}catch(e){if(signal?.aborted||e.gone)throw e;throw fail('That page couldn\'t be reached. Open it and paste the text here.')}
  if(r.status===404||r.status===410)throw fail(CLOSED);
  const j=r.status===200&&fromPage(r.text);
  if(!j||j.text.length<200)throw fail(r.status===200?'This site doesn\'t put the job\'s text where the app can read it. Open the posting and paste the text here.':'This site blocked the app from reading the page. Open the posting and paste the text here.');
  return j;
}
/* schema.org JobPosting, which most employer sites include for Google */
export function fromPage(html){
  const all=[];
  for(const s of doc(html).querySelectorAll('script[type="application/ld+json"]')){try{(function dig(v){if(Array.isArray(v))v.forEach(dig);else if(v&&typeof v==='object'){if([].concat(v['@type']).includes('JobPosting'))all.push(v);if(v['@graph'])dig(v['@graph'])}})(JSON.parse(s.textContent))}catch{}}
  const j=all[0];if(!j)return null;
  const raw=String(j.description||''),org=j.hiringOrganization,v=j.baseSalary?.value,str=x=>typeof x==='string'?x:x?.name||'';
  const places=[].concat(j.jobLocation||[]).map(l=>{const a=l?.address;return typeof a==='string'?a:[a?.addressLocality,a?.addressRegion,str(a?.addressCountry)].filter(Boolean).join(', ')}).filter(Boolean),remote=[].concat(j.jobLocationType||[]).includes('TELECOMMUTE'),limit=[].concat(j.applicantLocationRequirements||[]).map(str).filter(Boolean).join(', ');
  return{title:unescape(String(j.title||'')).trim(),company:unescape(str(org)).trim(),place:remote?'Remote'+(limit?` (${limit} only)`:''):[...new Set(places)].join('; '),remote,
   pay:v&&typeof v==='object'?money(v.minValue??v.value,v.maxValue,j.baseSalary.currency,per(v.unitText)):money(v,null,j.baseSalary?.currency),posted:date(j.datePosted),text:htmlText(/&lt;\w/.test(raw)&&!/<\w/.test(raw)?unescape(raw):raw)};
}

/* ---------- free feeds of remote jobs ---------- */
/* These boards ask apps not to read them often (Remotive: two requests a minute), so each answer is kept for an hour. */
const kept=new Map;
function feed(url,signal){
  const k=kept.get(url);if(k&&Date.now()-k.at<3600000)return k.p;
  const p=get(url,signal).then(r=>{if(r.status!==200)throw new Error(host(url)+' answered '+r.status);return r.text});
  kept.set(url,{at:Date.now(),p});p.catch(()=>kept.delete(url));return p;
}
const feedJson=async(url,signal)=>JSON.parse(await feed(url,signal));
const FEEDS=[
 /* "once" marks one feed of everything recent, read once and filtered here */
 {n:'Remotive',once:1,async get(q,signal){return(await feedJson('https://remotive.com/api/remote-jobs',signal)).jobs.map(j=>({title:j.title,company:j.company_name,place:j.candidate_required_location,pay:j.salary,posted:date(j.publication_date),url:j.url,text:htmlText(j.description)}))}},
 {n:'Jobicy',async get(q,signal){return((await feedJson('https://jobicy.com/api/jobs?count=100&tag='+encodeURIComponent(q.slice(0,50)),signal)).jobs||[]).map(j=>({title:unescape(j.jobTitle),company:unescape(j.companyName),place:[].concat(j.jobGeo||[]).join(', '),pay:money(j.salaryMin,j.salaryMax,j.salaryCurrency,per(j.salaryPeriod)),posted:date(j.pubDate),url:j.url,text:htmlText(j.jobDescription)}))}},
 {n:'We Work Remotely',once:1,async get(q,signal){
   const x=new DOMParser().parseFromString(await feed('https://weworkremotely.com/remote-jobs.rss',signal),'text/xml');if(x.querySelector('parsererror'))throw new Error('not a feed');
   return[...x.querySelectorAll('item')].map(i=>{const t=k=>i.getElementsByTagName(k)[0]?.textContent.trim()||'',full=t('title'),at=full.indexOf(': ');return{title:at<0?full:full.slice(at+2),company:at<0?'Not stated':full.slice(0,at),place:t('region'),posted:date(t('pubDate')),url:t('link')||t('guid'),text:htmlText(t('description'))}})}},
 {n:'Remote OK',once:1,async get(q,signal){return(await feedJson('https://remoteok.com/api',signal)).filter(j=>j.position).map(j=>({title:unescape(j.position),company:unescape(j.company),place:j.location,pay:money(j.salary_min,j.salary_max,'USD','year'),posted:date(j.date),url:j.url,text:htmlText(j.description)}))}}
];

/* ---------- comparing words ---------- */
const STOP=new Set('a an and any are as at be been by can for from has have he her his how if in into is it its job more most must new not of on or our other out per she so such than that the their them then these they this to up us was we were what when where which who will with within work working works would you your role team teams company ability able strong excellent good great including include includes experience experienced years year plus preferred required requirements requirement qualifications skills skill knowledge understanding proven demonstrated related relevant across using use used well highly also etc environment position candidate candidates looking ideal degree equivalent field minimum least'.split(' '));
export const stem=w=>w.length>4?w.replace(/ies$/,'y').replace(/(ss)$/,'$1').replace(/([^s])s$/,'$1').replace(/(ing|ed|ment)$/,''):w;
export const tokens=t=>((t||'').toLowerCase().match(/[a-z0-9][a-z0-9+#.]*/g)||[]).map(w=>w.replace(/\.+$/,'')).filter(w=>(w.length>1||/^[cr]$/.test(w))&&!STOP.has(w)).map(stem);
export const list=t=>(t||'').split(/[,;\n|•]+/).map(x=>x.replace(/^[\s\-*]+|[\s.]+$/g,'')).filter(x=>x&&x.length<60);
/* does the text contain this term as whole words? */
const cleaned=t=>' '+(t||'').toLowerCase().replace(/[^a-z0-9+#]+/g,' ')+' ';
/* "Excel" is also an everyday verb, so it only counts with its capital */
export const has=(text,term)=>{const t=cleaned(term).trim();if(t==='excel')return/\bExcel\b(?! (in|at)\b)/.test(text||'');return!!t&&cleaned(text).includes(' '+t+' ')};
const LEVEL=/^(senior|sr|junior|jr|lead|staff|principal|entry|level|mid|associate|i|ii|iii|iv|remote)$/;
/* titles keep their endings, because an account manager is not an accounting manager */
const titleWords=t=>(t||'').toLowerCase().replace(/[^a-z0-9+#]+/g,' ').trim().split(' ').filter(x=>x&&!STOP.has(x)).map(x=>x.length>3?x.replace(/ies$/,'y').replace(/([^s])s$/,'$1'):x);
export const titleFits=(title,want)=>{const have=new Set(titleWords(title)),w=titleWords(want),core=w.filter(x=>!LEVEL.test(x)),need=core.length?core:w;return need.length>0&&need.every(x=>have.has(x))};
/* the most years any requirement asks for */
export const yearsAsked=t=>Math.max(0,...[...(t||'').matchAll(/(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d{1,2})?\s*\+?\s*(?:years?|yrs?)\b(?=[^.\n]{0,60}(?:experience|in\b|of\b|as\b|with\b))/gi)].map(m=>+m[1]).filter(n=>n<=20));
/* yearly amounts in a pay line: [lowest, highest] */
export function payRange(t){
  t=String(t||'');const k=/hour|\/\s*hr|hourly/i.test(t)?2080:/month/i.test(t)?12:/week/i.test(t)?52:/\bday|daily/i.test(t)?260:1;
  const n=[...t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k)?\b/gi)].map(m=>[parseFloat(m[1].replace(/,/g,'')),m[2]]),anyK=n.some(x=>x[1]);
  const v=n.map(([x,s])=>(s||(anyK&&x<1000)?x*1000:x)).filter(x=>x>=5).map(x=>k===1&&x<300?x*2080:x*k);
  return v.length?[Math.min(...v),Math.max(...v)]:null;
}
const otherMoney=t=>/[€£¥₹]|\b(EUR|GBP|CAD|AUD|INR|CHF|SGD|PLN)\b/i.exec(t||'')?.[0].toUpperCase()||'';
/* can this person apply from their country? true, false or unknown */
const US=/\b(usa|u\.?s\.?a?|united states|north america|americas)\b/i,OPEN=/worldwide|anywhere|global|^\s*$/i;
function countryOk(place){
  const c=(S.profile.country||'').trim();if(!c||OPEN.test(place||''))return null;
  if(/^(u\.?s\.?a?\.?|united states.*|america)$/i.test(c))return US.test(place)?true:/\b(europe|emea|apac|asia|uk|united kingdom|germany|canada|india|latam|africa|australia|france|spain|poland|brazil|mexico|portugal|netherlands|ireland)\b/i.test(place)?false:null;
  return has(place,c)?true:US.test(place)?false:null;
}
function nearPlace(jobPlace,want){
  const city=(want||'').replace(/\d+\s*(mi|miles|km)\b.*/i,'').split(/[;\n]|\bor\b/i).map(x=>x.split(',')[0].trim()).filter(Boolean);
  return!city.length||city.some(c=>has(jobPlace,c));
}

/* ---------- search ---------- */
/* Returns {jobs, dropped, titles}. Every job came from a feed in this search, so links are never made up. */
export async function findJobs(c,titles,signal,say){
  const remoteOnly=/Remote/.test(c.arr),local=!remoteOnly&&(c.place||'').replace(/,?\s*(within\s*)?\d+\s*(mi|miles|km)\b.*/i,'').trim();
  const bad=list(c.not),min=payRange(c.pay)?.[0],calls=[],trouble=[];
  const boards=[...new Set((c.boards||'').split(/\s+/).filter(Boolean))];
  const go=(name,p,o)=>calls.push(p.then(r=>r.filter(x=>x.title&&link(x.url)).map(x=>({...o,...x,from:name})),e=>{if(e.gone)throw e;if(!signal.aborted){console.warn(name,e);trouble.push(name)}return[]}));
  say('Reading job boards…');
  /* the free feeds hold only remote jobs */
  if(!/On-site|Hybrid/.test(c.arr))for(const f of FEEDS){
    for(const t of f.once?titles.slice(0,1):titles.slice(0,4))go(f.n,f.get(t,signal),{remote:true});
  }
  for(const u of boards.slice(0,30)){const b=board(u);if(b)go(nice(b.name)+' careers',boardJobs(b,signal));else trouble.push(u.slice(0,80)+' (not a Greenhouse, Lever or Ashby page)')}
  const raw=(await Promise.all(calls)).flat();signal.throwIfAborted();
  const seen=new Set,n={title:0,not:0,place:0,pay:0,twin:0},jobs=[];
  for(const x of raw){
    x.remote??=/remote|anywhere/i.test(x.place||'');
    if(!titles.some(t=>titleFits(x.title,t))){n.title++;continue}
    if(bad.some(w=>has(x.title,w)||has(x.company,w))){n.not++;continue}
    const away=x.remote&&countryOk(x.place)===false;
    if(away||(remoteOnly&&!x.remote)||(!x.remote&&c.arr!=='Remote only'&&!nearPlace(x.place,local))||(/On-site|Hybrid/.test(c.arr)&&(x.mode==='remote'||(!x.mode&&x.remote)))||(c.arr==='On-site'&&x.mode==='hybrid')||(c.arr==='Hybrid'&&/^on-?site$/.test(x.mode||''))){n.place++;continue}
    const r=payRange(x.pay);if(min&&r&&r[1]<min&&otherMoney(x.pay)===otherMoney(c.pay)){n.pay++;continue}
    const k=(x.company+'|'+x.title+'|'+(x.remote?'':x.place)).toLowerCase().replace(/[^a-z0-9|]/g,'');if(seen.has(k)){n.twin++;continue}seen.add(k);
    jobs.push({title:x.title.trim(),company:(x.company||'Not stated').trim(),pay:x.pay||'Not listed',place:x.remote&&!/remote/i.test(x.place||'')?`Remote (${x.place||'limits not stated'})`:x.place||'',posted:x.posted,url:x.url,from:x.from,text:x.text||'',textFrom:'link'});
  }
  const why=[[n.not,'on your leave-out list'],[n.place,'outside your location or arrangement'],[n.pay,'below your pay'],[n.twin,'listed twice']].filter(x=>x[0]).map(x=>x[0]+' '+x[1]);
  if(calls.length&&trouble.length&&!raw.length)throw fail('None of the job boards could be read. Check your internet connection and try again.');
  if(!calls.length)throw fail('The free job boards list only remote jobs. For local jobs, paste links to employers\' job pages above, or use the links below.');
  return{jobs,dropped:`Read ${raw.length} listings; ${n.title} had other titles.${why.length?' Dropped '+why.join(', ')+'.':''}${trouble.length?' Couldn\'t read '+[...new Set(trouble)].join(', ')+'.':''}`};
}

/* a 1-5 word-match score for a listing against the search and, on this computer only, the profile */
export function score(x,c){
  const p=S.profile,asked=list(c.creds),mine=[...new Set([...asked,...list(p.certs),...list(p.skills)].map(t=>t.toLowerCase()))],text=x.title+'\n'+x.text;
  const hits=mine.filter(t=>has(text,t)),miss=asked.filter(t=>!has(text,t)),y=yearsAsked(x.text),short=y&&p.years&&+p.years<y;
  let f=!mine.length?3:hits.length>=5||(hits.length&&hits.length/mine.length>=.6)?5:hits.length>=2||(hits.length&&hits.length/mine.length>=.3)?4:hits.length?3:2;
  if(short)f-=+p.years<y-2?2:1;
  return{fit:Math.min(5,Math.max(1,f)),matched:hits.slice(0,8).join(', ')||(mine.length?'Title only':'Title. Add key skills for a better score'),gap:short?`Asks for ${y} years; you have ${p.years}`:miss.length?`Doesn't mention ${miss.slice(0,3).join(', ')}`:'None found by matching words'};
}
