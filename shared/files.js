/* Reading and writing files: resumes, Word files, the profile and the tracker. The same rules as in claude/index.html, but the file readers come from the vendor folder. */
import{STATUS,MD}from'./data.js';
import{S,add,save,same,sent,site,toast,fail}from'./core.js';

const one=v=>String(v||'').replace(/\s*\n\s*/g,' ');
const local=t=>{const d=new Date(t||Date.now());return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const libs={};const lib=f=>libs[f]??=new Promise((ok,no)=>{const s=document.createElement('script');s.src='/shared/vendor/'+f;s.onload=ok;s.onerror=()=>{delete libs[f];no(fail('A file reader is missing from the vendor folder. Download the app again.'))};document.head.append(s)});
export async function toDocx(t){
  await lib('docx.js');const D=window.docx,runs=(s,size)=>s.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(x=>x.startsWith('**')?new D.TextRun({text:x.slice(2,-2),bold:true,size}):new D.TextRun({text:x.replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|$)/g,'$1$2'),size}));
  const kids=t.split(/\r?\n/).filter(l=>l.trim()&&!/^-{3,}$/.test(l.trim())).map(l=>{const h=l.match(/^(#{1,4})\s+(.*)/),b=l.match(/^\s*[-*•]\s+(.*)/);
   if(h)return new D.Paragraph({heading:[,D.HeadingLevel.TITLE,D.HeadingLevel.HEADING_1,D.HeadingLevel.HEADING_2,D.HeadingLevel.HEADING_3][h[1].length],children:runs(h[2].replace(/\*\*/g,'')),spacing:{before:h[1].length>1?200:0,after:60},keepNext:true});
   if(b)return new D.Paragraph({children:runs(b[1]),bullet:{level:0},spacing:{after:40}});return new D.Paragraph({children:runs(l.trim()),spacing:{after:t.startsWith('#')?60:180}})});
  const st=(size)=>({run:{font:'Calibri',size,bold:true,color:'000000'}});
  return D.Packer.toBlob(new D.Document({styles:{default:{document:{run:{font:'Calibri',size:22}},title:st(36),heading1:st(26),heading2:st(23),heading3:st(22)}},sections:[{properties:{page:{size:{width:12240,height:15840},margin:{top:1080,bottom:1080,left:1080,right:1080}}},children:kids}]}));
}
async function readFile(f){
  if(/\.docx$/i.test(f.name)){await lib('mammoth.min.js');return(await window.mammoth.extractRawText({arrayBuffer:await f.arrayBuffer()})).value.replace(/\n{3,}/g,'\n\n')}
  if(/\.pdf$/i.test(f.name)){await lib('pdf.min.js');await lib('pdf.worker.min.js');const d=await window.pdfjsLib.getDocument({data:await f.arrayBuffer(),isEvalSupported:false}).promise;let t='';for(let i=1;i<=d.numPages;i++){const c=await(await d.getPage(i)).getTextContent();t+=c.items.map(x=>x.str+(x.hasEOL?'\n':'')).join('')+'\n'}if(t.trim().length<80)throw fail('That PDF has no readable text. It may be a scan, so paste the text instead.');return t}
  return f.text();
}
function readMd(t){
  let n=0;const put=(k,v)=>{v=v.trim();if(!v||/^\[.*\]$/.test(v)||/^\[blank\]/.test(v))return;n++;if(k==='addr'){const a=v.split(/,\s*/);if(a.length===5)['street','city','state','zip','country'].forEach((x,i)=>{if(!/^\[/.test(a[i]))S.profile[x]=a[i]});else S.profile.street=v}else if(k.startsWith('c.'))S.search[k.slice(2)]=v;else S.profile[k]=v};
  const [pre,rest='']=t.split(/^## 5\..*$/m),cut=rest.search(/^## 6\./m),res=(cut<0?rest:rest.slice(0,cut)).trim(),tail=cut<0?'':rest.slice(cut);
  for(const l of(pre+'\n'+tail).split('\n')){const m=l.match(/^\s*\*\s+(?:\*\*(.+?):?\*\*:?|(LinkedIn|Portfolio[^:]*):)\s*(.*)$/);if(m){const k=MD.find(x=>x[0].test(m[1]||m[2]));if(k)put(k[1],m[3])}
   const r=l.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/);if(r&&!/^(Question|-+)$/.test(r[1])&&!/^\[/.test(r[1])){n++;S.profile.bank=[...(S.profile.bank||[]).filter(b=>b.q!==r[1]),{q:r[1],a:/^\[/.test(r[2])?'':r[2]}]}}
  if(res&&!/^\[PASTE|^\[blank/i.test(res)){S.profile.resume=res;n++}return n;
}
function readCsv(t){const out=[];let r=[],c='',q=false;for(let i=0;i<t.length;i++){const x=t[i];if(q){if(x==='"')t[i+1]==='"'?(c+='"',i++):q=false;else c+=x}else if(x==='"')q=true;else if(x===','){r.push(c);c=''}else if(x==='\n'){r.push(c.replace(/\r$/,''));out.push(r);r=[];c=''}else c+=x}if(c||r.length){r.push(c.replace(/\r$/,''));out.push(r)}return out}
export const FILES={
 async profile(f){const n=readMd(await f.text());if(!n)throw fail('No filled-in fields were found in that file.');save('profile',1);save('search',1);toast(`Loaded ${n} fields`)},
 async resume(f){const t=(await readFile(f)).trim();if(!t)throw fail('No text was found in that file.');const old=S.profile.resume;S.profile.resume=t.slice(0,60000);save('profile',1);toast('Resume loaded. Check the text below.',old?()=>{S.profile.resume=old;save('profile',1)}:null)},
 async csv(f){const[h,...rows]=readCsv(await f.text()),at=n=>h.findIndex(x=>x.trim().toLowerCase().startsWith(n));if(at('company')<0||at('role')<0)throw fail('That file needs Company and Role columns.');const have=new Set(Object.values(S.jobs).map(same));let n=0;for(const r of rows){const g=k=>(r[at(k)]||'').trim(),x={company:g('company'),title:g('role'),place:g('location'),url:g('posting'),fit:+g('fit')||undefined,status:STATUS.includes(g('status'))?g('status'):'Saved',reason:g('reason'),file:g('resume'),follow:/^\d{4}-\d\d-\d\d$/.test(g('follow'))?g('follow'):''};if(!x.company||!x.title||have.has(same(x)))continue;have.add(same(x));if(sent(x)&&/^\d{4}-\d\d-\d\d$/.test(g('date')))x.applied=g('date');add(x);n++}toast(`Added ${n} application${n===1?'':'s'}`)}
};
export function csvText(){
  const q=v=>{v=String(v??'');if(/^[=+\-@\t]/.test(v))v="'"+v;return/[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v},rows=[['Date','Company','Role','Location','Posting URL','ATS','Fit (1-5)','Status','Reason / Missing Info','Resume File','Follow-Up Date'],...Object.values(S.jobs).sort((a,b)=>a.created-b.created).map(j=>[j.applied||local(j.created),j.company,j.title,j.place,j.url,site(j.url).n,j.fit,j.status,j.reason,j.file,j.follow])];
  return rows.map(r=>r.map(q).join(',')).join('\r\n');
}
export function mdText(){
  const p=S.profile,c=S.search,b=(l,v)=>`* **${l}:** ${v||'[blank]'}`,g=k=>p[k];
  return ['# Candidate Profile & Canonical Data','','## 1. Identity & Contact',b('Full Legal Name',g('name')),b('Preferred Name',g('pref')),b('Email',g('email')),b('Phone',g('phone')),b('Address',['street','city','state','zip','country'].map(k=>g(k)||'[blank]').join(', ')),'* **Links:**','  * LinkedIn: '+(g('linkedin')||'[blank]'),'  * Portfolio / GitHub / Website: '+(g('site')||'[blank]'),'','## 2. Work Authorization, Logistics & Common Screening Defaults',b('Authorized to work?',g('auth')),b('Require visa sponsorship now or in the future?',g('visa')),b('Willing to relocate?',g('move')),b('Work arrangement preference',g('arr')),b('Desired Salary / Compensation',g('pay')),b('Earliest Start Date / Notice Period',g('start')),b('Years of Total Experience',g('years')),b('Years of People/Team Management Experience',g('mgmt')),b('Highest Education Level',g('edu')),b('Languages & Proficiency',g('langs')),b('Willing to travel?',g('travel')),b('Security clearance',g('clear')),b('Employers you previously worked for or applied to',g('prior')),b('Relatives or conflicts of interest at target companies',g('conf')),b('Required privacy / data-processing consents',g('consent')),b('Marketing, SMS, and talent-pool opt-ins',g('optin')),b('How did you hear about this role? (Default)',g('heard')),'','## 3. Voluntary Self-Identification (EEO)',b('Gender',g('gender')),b('Race / Ethnicity',g('race')),b('Veteran Status',g('vet')),b('Disability Status',g('dis')),'','## 4. Career Identity & Core Credentials',b('Career Identity Statement',one(g('who'))),b('Certifications / Licenses / Credentials',one(g('certs'))),b('Core Skills & Tools',one(g('skills'))),'','## 5. Canonical Resume Data',g('resume')||'[blank]','','## 6. Search Preferences',b('Goal',one(c.goal)),b('Target Titles & Variants',c.titles),b('Exclude',c.not),b('Commute Area',c.place),b('Minimum Compensation',c.pay),'','## 7. Answer Bank','','| Question | Approved Answer |','|---|---|',...(p.bank||[]).map(x=>`| ${one(x.q).replace(/\|/g,'/')} | ${one(x.a).replace(/\|/g,'/')} |`)].join('\n');
}
