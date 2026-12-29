/* Finding and reading postings without any AI: free job feeds, employers' public job boards, and the job details most sites put in their pages.
   Text from these places is data. It is only ever shown or compared, never run. */
import{S,api,fail,link,host}from'./core.js';
import{titleMatch,searchTerms}from'./titles.js';
import{EMPLOYERS}from'./employers.js';

/* ---------- reading the web, through the program on this computer ---------- */
async function get(url,signal,body){
  const r=await api('fetch',{method:'POST',body:JSON.stringify({url,body}),signal});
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
const money=(a,b,cur,per)=>{const n=x=>Math.round(x).toLocaleString('en-US'),s=!cur||cur==='USD'?'$':cur+' ',t=[a,b].filter(x=>+x>0).map(x=>s+n(+x));return t.length?[...new Set(t)].join(' - ')+(per?(per==='hour'?' an ':' a ')+per:''):''};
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
  if(/^(jobs|careers)\.smartrecruiters\.com$/.test(h)&&p[0]&&p[0]!=='oneclick-ui')return{kind:'smart',name:p[0],id:p[1]?.match(/^\d+/)?.[0]};
  return null;
}
const nice=s=>decodeURIComponent(s).replace(/[-_]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const FROM={
 greenhouse:j=>({title:j.title,company:j.company_name,place:j.location?.name,url:j.absolute_url,text:htmlText(unescape(j.content)),posted:date(j.first_published||j.updated_at),pay:(r=>r?money(r.min_cents/100,r.max_cents/100,r.currency_type):'')(j.pay_input_ranges?.[0])}),
 lever:j=>({title:j.text,place:[...new Set([j.categories?.location,...(j.categories?.allLocations||[])].filter(Boolean))].join('; '),remote:j.workplaceType==='remote',mode:j.workplaceType,country:j.country,url:j.hostedUrl,posted:date(j.createdAt),pay:j.salaryRange?money(j.salaryRange.min,j.salaryRange.max,j.salaryRange.currency,/hour/.test(j.salaryRange.interval)?'hour':/year/.test(j.salaryRange.interval)?'year':''):'',
  text:[j.descriptionPlain,...(j.lists||[]).map(l=>l.text+'\n'+htmlText('<ul>'+l.content+'</ul>')),j.additionalPlain].filter(Boolean).join('\n\n')}),
 ashby:j=>({title:j.title,place:[j.location,...(j.secondaryLocations||[]).map(l=>l.location)].filter(Boolean).join('; '),remote:!!j.isRemote,mode:String(j.workplaceType||'').toLowerCase(),country:j.address?.postalAddress?.addressCountry,url:j.jobUrl,posted:date(j.publishedAt),pay:j.compensation?.scrapeableCompensationSalarySummary||j.compensation?.compensationTierSummary||'',text:j.descriptionHtml?htmlText(j.descriptionHtml):j.descriptionPlain}),
 smart:j=>({title:j.name,company:j.company?.name,place:(j.location?.fullLocation||'').replace(/(, )+/g,', '),remote:!!j.location?.remote,mode:j.location?.remote?'remote':j.location?.hybrid?'hybrid':'on-site',url:j.postingUrl||`https://jobs.smartrecruiters.com/${slug(j.company.identifier)}/${slug(j.id)}`,posted:date(j.releasedDate),pay:'',
  text:['jobDescription','qualifications','additionalInformation'].map(k=>j.jobAd?.sections?.[k]?.text).filter(Boolean).map(htmlText).join('\n\n')})
};
const boardUrl=(b,n=slug(b.name))=>b.kind==='greenhouse'?`https://boards-api.greenhouse.io/v1/boards/${n}/jobs`:b.kind==='lever'?`https://api.${b.eu?'eu.':''}lever.co/v0/postings/${n}?mode=json`:b.kind==='smart'?`https://api.smartrecruiters.com/v1/companies/${n}/postings`:`https://api.ashbyhq.com/posting-api/job-board/${n}?includeCompensation=true`;
const shape=(b,j)=>{const x=FROM[b.kind](j);return{...x,company:x.company||nice(b.name),remote:x.remote??/remote|anywhere/i.test(x.place||'')}};
const single=async(b,id,signal)=>shape(b,await getJson(`${boardUrl(b)}/${slug(id)}${b.kind==='greenhouse'?'?pay_transparency=true':''}`,signal));
/* The jobs on one employer's board whose title is wanted. Greenhouse and SmartRecruiters send the posting text separately, so "more" reads it later. */
async function boardJobs(b,wanted,terms,signal){
  let list=[];
  if(b.kind==='smart'){
    /* these employers can have thousands of jobs, so the site is asked for the title, newest 200 at most, as given and spelled out */
    for(const q of terms.slice(0,2))for(let at=0;at<200;at+=100){const d=JSON.parse(await feed(boardUrl(b)+'?'+new URLSearchParams({q,limit:100,offset:at}),signal));list.push(...d.content);if(at+100>=d.totalFound)break}
    list=[...new Map(list.map(j=>[j.id,j])).values()]
  }else{const d=JSON.parse(await feed(boardUrl(b),signal));list=(Array.isArray(d)?d:d.jobs||[]).filter(j=>j.isListed!==false)}
  const later=/greenhouse|smart/.test(b.kind);
  return{read:list.length,jobs:list.filter(j=>wanted(j.title||j.text||j.name)).map(j=>({...shape(b,j),...(later?{text:'',more:sig=>single(b,j.id,sig)}:{})}))};
}

/* ---------- one posting from its link ---------- */
const CLOSED='That posting is gone, so the job is probably closed. Open the link to check.';
export async function readPosting(url,signal){
  const u=link((url||'').trim());if(!u)throw fail('This job has no link. Paste the posting text instead.');
  const b=board(u);
  if(b?.id){
    try{
      if(b.kind==='ashby'){const j=(await getJson(boardUrl(b),signal)).jobs.find(x=>x.jobUrl?.includes(b.id));if(!j)throw Object.assign(new Error,{status:404});return shape(b,j)}
      if(b.kind!=='lever')return await single(b,b.id,signal);
      return shape(b,await getJson(`https://api.${b.eu?'eu.':''}lever.co/v0/postings/${slug(b.name)}/${slug(b.id)}?mode=json`,signal));
    }catch(e){if(e.status===404)throw fail(CLOSED);if(signal?.aborted||e.gone)throw e}
  }
  if(host(u)==='remoterocketship.com')throw fail('Remote Rocketship doesn\'t let apps read its pages. Open the posting and paste the text here.');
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
  return{title:unescape(String(j.title||'')).trim(),company:unescape(str(org)).trim(),place:remote?'Remote'+(limit?` (${limit} only`:''):[...new Set(places)].join('; '),remote,
   pay:v&&typeof v==='object'?money(v.minValue??v.value,v.maxValue,j.baseSalary.currency,per(v.unitText)):money(v,null,j.baseSalary?.currency),posted:date(j.datePosted),text:htmlText(/&lt;\w/.test(raw)&&!/<\w/.test(raw)?unescape(raw):raw)};
}

/* ---------- free feeds of remote jobs ---------- */
/* These boards ask apps not to read them often (Remotive: two requests a minute), so each answer is kept for an hour. */
const kept=new Map;
function feed(url,signal){
  const k=kept.get(url);if(k&&Date.now()-k.at<3600000)return k.p;
  const p=get(url,signal).then(r=>{if(r.status!==200)throw Object.assign(new Error(host(url)+' answered '+r.status),{status:r.status});return r.text});
  kept.set(url,{at:Date.now(),p});p.catch(()=>kept.delete(url));return p;
}
const feedJson=async(url,signal)=>JSON.parse(await feed(url,signal));
/* Remote Rocketship forbids reading its pages, but has a connection for apps and assistants. Without a membership it gives the first 10 matches of each search. */
const ROCKET='https://www.remoterocketship.com/api/openclaw/mcp/',answers=new Map;
async function rocket(name,args,signal){
  const body=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}),k=answers.get(body);if(k&&Date.now()-k.at<3600000)return k.d;
  const r=await get(ROCKET,signal,body);if(r.status!==200)throw Object.assign(new Error('Remote Rocketship answered '+r.status),{status:r.status});
  const m=JSON.parse(r.text),d=!m.error&&!m.result?.isError&&JSON.parse(m.result.content[0].text);if(!d)throw new Error('Remote Rocketship refused: '+r.text.slice(0,300));
  answers.set(body,{at:Date.now(),d});return d;
}
const AMERICA=/^(u\.?s\.?a?\.?|united states.*|america)$/i;
const FEEDS=[
 {n:'Remote Rocketship',async get(q,signal,tell){
   const c=(S.profile.country||'').trim(),d=await rocket('search_remote_jobs',{filters:{jobTitleFilters:[q],itemsPerPage:10,...(c?{locationFilters:[AMERICA.test(c)?'United States':c]}:{})}},signal);
   if(d.totalMatches>d.shown)tell(`Remote Rocketship shares only the first ${d.shown} of its matches per search without a membership.`);
   return(d.jobs||[]).map(j=>{const st=j.usStates||[];return{title:j.title,company:j.company,place:(j.countries||[]).join(', ')+(st.length?`: ${st.slice(0,6).join(', ')}${st.length>6?` and ${st.length-6} more states`:''} only)`:''),mode:j.workplace,pay:(j.salary||'').replace(/ per hour/,' an hour').replace(/ per /,' a '),posted:date(j.datePosted),url:j.jobPage,text:j.summary||'',
    more:async sig=>{const x=(await rocket('get_job_details',{jobId:j.id},sig)).job;return{text:[x.overview,x.responsibilities&&'Responsibilities\n'+x.responsibilities,x.requirements&&'Requirements\n'+x.requirements,x.benefits&&'Benefits\n'+x.benefits].filter(Boolean).join('\n\n').replace(/^• /gm,'- ')}}}})}},
 {n:'Himalayas',async get(q,signal){
   const c=(S.profile.country||'').trim(),u='https://himalayas.app/jobs/api/search?'+new URLSearchParams({q,...(c?{country:AMERICA.test(c)?'US':c}:{})});
   return((await feedJson(u,signal)).jobs||[]).map(j=>{const two=j.salaryPeriod==='fortnightly',k=two?26:1;return{title:j.title,company:j.companyName,place:(j.locationRestrictions||[]).map(l=>l?.name||l).join(', ')||'Worldwide',pay:money(j.minSalary*k,j.maxSalary*k,j.currency,two?'year':per(j.salaryPeriod)),posted:date(j.pubDate*1000),url:j.applicationLink,text:htmlText(j.description)}})}},
 /* "once" marks one feed of everything recent, read once and filtered here */
 {n:'Remotive',once:1,async get(q,signal){return(await feedJson('https://remotive.com/api/remote-jobs',signal)).jobs.map(j=>({title:j.title,company:j.company_name,place:j.candidate_required_location,pay:j.salary,posted:date(j.publication_date),url:j.url,text:htmlText(j.description)}))}},
 {n:'Jobicy',async get(q,signal){return((await feedJson('https://jobicy.com/api/jobs?count=100&tag='+encodeURIComponent(q.slice(0,50)),signal)).jobs||[]).map(j=>({title:unescape(j.jobTitle),company:unescape(j.companyName),place:[].concat(j.jobGeo||[]).join(', '),pay:money(j.salaryMin,j.salaryMax,j.salaryCurrency,per(j.salaryPeriod)),posted:date(j.pubDate),url:j.url,text:htmlText(j.jobDescription)}))}},
 {n:'We Work Remotely',once:1,async get(q,signal){
   const x=new DOMParser().parseFromString(await feed('https://weworkremotely.com/remote-jobs.rss',signal),'text/xml');if(x.querySelector('parsererror'))throw new Error('not a feed');
   return[...x.querySelectorAll('item')].map(i=>{const t=k=>i.getElementsByTagName(k)[0]?.textContent.trim()||'',full=t('title'),at=full.indexOf(': ');return{title:at<0?full:full.slice(at+2),company:at<0?'Not stated':full.slice(0,at),place:t('region'),posted:date(t('pubDate')),url:t('link')||t('guid'),text:htmlText(t('description'))}})}},
 {n:'Working Nomads',once:1,async get(q,signal){return(await feedJson('https://www.workingnomads.com/api/exposed_jobs/',signal)).map(j=>({title:j.title,company:j.company_name,place:j.location,posted:date(j.pub_date),url:j.url,text:htmlText(j.description)}))}},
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
/* the most years any requirement asks for */
export const yearsAsked=t=>Math.max(0,...[...(t||'').matchAll(/(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d{1,2})?\s*\+?\s*(?:years?|yrs?)\b(?=[^.\n]{0,60}(?:experience|in\b|of\b|as\b|with\b))/gi)].map(m=>+m[1]).filter(n=>n<=20));
/* yearly amounts in a pay line: [lowest, highest] */
export function payRange(t){
  t=String(t||'');const k=/hour|\/\s*hr|hourly/i.test(t)?2080:/month/i.test(t)?12:/week/i.test(t)?52:/\bday|daily/i.test(t)?260:1;
  const n=[...t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k)?\b/gi)].map(m=>[parseFloat(m[1].replace(/,/g,'')),m[2]]),anyK=n.some(x=>x[1]);
  const v=n.map(([x,s])=>(s||(anyK&&x<1000)?x*1000:x)).filter(x=>x>=5).map(x=>k===1&&x<300?x*2080:x*k);
  return v.length?[Math.min(...v),Math.max(...v)]:null;
}
const otherMoney=t=>/[€£¥₹]|\b(?:CA|AU|MX|NZ|HK|S|R)(?=\$)|\b(EUR|GBP|CAD|AUD|INR|CHF|SGD|PLN)\b/i.exec(t||'')?.[0].toUpperCase()||'';
/* can this person apply from their country? true, false or unknown */
const US=/\b(usa|u\.?s\.?a?|united states|north america|americas)\b/i,OPEN=/worldwide|anywhere|global|^\s*$/i;
function countryOk(place){
  const c=(S.profile.country||'').trim();if(!c||OPEN.test(place||''))return null;
  if(AMERICA.test(c))return US.test(place)?true:/\b(europe|emea|apac|asia|uk|united kingdom|germany|canada|india|latam|africa|australia|france|spain|poland|brazil|mexico|portugal|netherlands|ireland|israel|japan|singapore|italy|sweden|switzerland|austria|belgium|denmark|norway|finland|czechia|romania|ukraine|turkey|china|hong kong|taiwan|korea|philippines|indonesia|vietnam|thailand|malaysia|new zealand|argentina|colombia|chile|uae|dubai|south africa|nigeria|kenya|egypt)\b/i.test(place)?false:null;
  return has(place,c)?true:US.test(place)?false:null;
}
/* some boards also give the office's country, as a name or a two-letter code */
const elsewhere=v=>!!v&&AMERICA.test((S.profile.country||'').trim())&&!/^(us|usa|united states.*)$/i.test(v.trim());
function nearPlace(jobPlace,want){
  const city=(want||'').replace(/\d+\s*(mi|miles|km)\b.*/i,'').split(/[;\n]|\bor\b/i).map(x=>x.split(',')[0].trim()).filter(Boolean);
  return!city.length||city.some(c=>has(jobPlace,c));
}

/* ---------- search ---------- */
/* run a few at a time, so saving still works and no site gets a burst of requests */
async function inTurn(items,size,fn){let at=0;await Promise.all([...Array(size)].map(async()=>{while(at<items.length)await fn(items[at++])}))}
/* exact titles first, at most three from each employer, newest first, then the rest */
function spread(jobs){
  const n={},s=[...jobs].sort((a,b)=>(a.match==='exact'?0:1)-(b.match==='exact'?0:1)||(b.posted.localeCompare(a.posted))),first=s.filter(x=>(n[x.company]=(n[x.company]||0)+1)<=3);
  return[...first,...s.filter(x=>!first.includes(x))];
}
const MOST=80;
/* Returns {jobs, dropped}. Every job came from a source read in this search, so links are never made up. */
export async function findJobs(c,titles,signal,say){
  const remoteOnly=/Remote/.test(c.arr),local=!remoteOnly&&(c.place||'').replace(/,?\s*(within\s*)?\d+\s*(mi|miles|km)\b.*/i,'').trim();
  const bad=list(c.not),min=payRange(c.pay)?.[0],raw=[],trouble=new Set,told=new Set,busy=new Set,terms=searchTerms(titles),wanted=t=>titleMatch(t,titles);
  let read=0,boardsRead=0,boardsFailed=0,done=0;
  const own=[...new Set((c.boards||'').split(/\s+/).filter(Boolean))].map(u=>[u,board(u)]);
  for(const[u,b]of own)if(!b)trouble.add(u.slice(0,80)+' (not a Greenhouse, Lever, Ashby or SmartRecruiters page)');
  const mine=own.filter(x=>x[1]).map(x=>x[1]).slice(0,60),id=b=>b.kind+'/'+b.name.toLowerCase(),listed=new Set(mine.map(id));
  const boards=[...mine,...Object.entries(EMPLOYERS).flatMap(([kind,v])=>v.trim().split(/\s+/).map(name=>({kind,name}))).filter(b=>!listed.has(id(b)))];
  /* the free feeds hold only remote jobs */
  const calls=/On-site|Hybrid/.test(c.arr)?[]:FEEDS.flatMap(f=>(f.once?terms.slice(0,1):terms.slice(0,f.terms||4)).map(t=>[f,t]));
  const total=calls.length+boards.length,step=()=>say(`Read ${++done} of ${total} job boards and employers…`);
  const failed=e=>{if(signal.aborted||e.gone)throw e;console.warn(e)};
  say('Reading job boards…');
  await Promise.all([
   inTurn(calls,2,async([f,t])=>{if(!busy.has(f.n))try{const r=await f.get(t,signal,x=>told.add(x));read+=r.length;raw.push(...r.map(x=>({remote:true,...x,from:f.n})))}catch(e){failed(e);if(e.status===429)busy.add(f.n);else trouble.add(f.n)}step()}),
   inTurn(boards,4,async b=>{try{const r=await boardJobs(b,wanted,terms,signal);read+=r.read;boardsRead++;raw.push(...r.jobs.map(x=>({...x,own:true,from:x.company+' careers'})))}catch(e){failed(e);boardsFailed++;if(mine.includes(b))trouble.add(nice(b.name)+' careers')}step()})
  ]);
  signal.throwIfAborted();
  if(!read)throw fail('None of the job boards could be read. Check your internet connection and try again.');
  const seen=new Set,n={not:0,place:0,pay:0,twin:0},tooLow=x=>{const r=payRange(x.pay);return min&&r&&r[1]<min&&otherMoney(x.pay)===otherMoney(c.pay)};let fit=[];
  /* when a board and the employer both list a job, the employer's own link wins */
  for(const x of raw.sort((a,b)=>!!b.own-!!a.own)){
    if(!x.title||!link(x.url)||!(x.match=wanted(x.title)))continue;
    x.remote??=/remote|anywhere/i.test(x.place||'');
    if(bad.some(w=>has(x.title,w)||has(x.company,w))){n.not++;continue}
    const at=countryOk(x.place),away=x.remote&&(at===false||(at===null&&!OPEN.test(x.place||'')&&elsewhere(x.country)));
    if(away||(remoteOnly&&!x.remote)||(!x.remote&&c.arr!=='Remote only'&&!nearPlace(x.place,local))||(/On-site|Hybrid/.test(c.arr)&&(x.mode==='remote'||(!x.mode&&x.remote)))||(c.arr==='On-site'&&x.mode==='hybrid')||(c.arr==='Hybrid'&&/^on-?site$/.test(x.mode||''))){n.place++;continue}
    if(tooLow(x)){n.pay++;continue}
    const k=(x.company+'|'+x.title+'|'+(x.remote?'':x.place)).toLowerCase().replace(/[^a-z0-9|]/g,'');if(seen.has(k)){n.twin++;continue}seen.add(k);
    fit.push(x);
  }
  const all=fit.length;fit=spread(fit).slice(0,MOST);
  const bare=fit.filter(x=>x.more);let got=0;
  await inTurn(bare,4,async x=>{say(`Reading posting ${++got} of ${bare.length}…`);try{const y=await x.more(signal).catch(async e=>{if(e.status!==429||/Rocketship/.test(e.message))throw e;await new Promise(r=>setTimeout(r,3000));signal.throwIfAborted();return x.more(signal)});x.text=y.text||x.text;x.pay=y.pay||x.pay}catch(e){failed(e)}});
  signal.throwIfAborted();
  const jobs=fit.filter(x=>!tooLow(x)||!++n.pay).map(x=>({title:x.title.trim(),company:(x.company||'Not stated').trim(),pay:x.pay||'Not listed',place:x.remote&&!/remote/i.test(x.place||'')?`Remote (${x.place||'limits not stated'})`:x.place||'',posted:x.posted,url:x.url,from:x.from,text:x.text||'',textFrom:x.text?'link':'',match:x.match}));
  const why=[[n.not,'on your leave-out list'],[n.place,'outside your location or arrangement'],[n.pay,'below your pay'],[n.twin,'listed twice']].filter(x=>x[0]).map(x=>x[0]+' '+x[1]),near=jobs.filter(x=>x.match==='related').length;
  return{jobs,dropped:`Read ${read.toLocaleString('en-US')} listings, including ${boardsRead} employers' own job pages.${near?` ${near} result${near===1?' has':'s have'} a related title, not the one you typed.`:''}${why.length?' Dropped '+why.join(', ')+'.':''}${all>MOST?` Kept the ${MOST} closest of ${all}.`:''}${trouble.size?' Couldn\'t read '+[...trouble].join(', ')+'.':''}${busy.size?` ${[...busy].join(' and ')} had too many visitors just now, so try again later.`:''}${told.size?' '+[...told].join(' '):''}${boardsFailed?` ${boardsFailed} employer page${boardsFailed===1?'':'s'} didn't answer.`:''}${!remoteOnly||(S.profile.country||'').trim()?'':' Add your country in Profile to leave out remote jobs limited to other countries.'}`};
}

/* a 1-5 word-match score for a listing against the search and, on this computer only, the profile */
export function score(x,c){
  const p=S.profile,asked=list(c.creds),mine=[...new Set([...asked,...list(p.certs),...list(p.skills)].map(t=>t.toLowerCase()))],text=x.title+'\n'+x.text;
  const hits=mine.filter(t=>has(text,t)),miss=asked.filter(t=>!has(text,t)),y=yearsAsked(x.text),short=y&&p.years&&+p.years<y;
  let f=!mine.length?3:hits.length>=5||(hits.length&&hits.length/mine.length>=.6)?5:hits.length>=2||(hits.length&&hits.length/mine.length>=.3)?4:hits.length?3:2;
  if(short)f-=+p.years<y-2?2:1;
  if(x.match==='related')f--;
  return{fit:Math.min(5,Math.max(1,f)),matched:(x.match==='related'?'Related title. ':'')+(hits.slice(0,8).join(', ')||(mine.length?(x.match==='related'?'No listed skills':'Title only'):x.match==='related'?'Add key skills for a better score':'Title. Add key skills for a better score')),gap:short?`Asks for ${y} years; you have ${p.years}`:miss.length?`Doesn't mention ${miss.slice(0,3).join(', ')}`:'None found by matching words'};
}
