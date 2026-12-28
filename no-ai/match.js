/* The rules that stand in for an AI: they compare words, reorder what is already in the resume and look answers up.
   Nothing here writes a new claim about the candidate. */
import{tokens,has,list,yearsAsked}from'../shared/jobs.js';

const HEAD={summary:/^(professional |career |executive )?(summary|profile|objective|about( me)?)$/i,experience:/^(professional |work |relevant |career )?(experience|employment|history|work history|employment history)$/i,skills:/^(core |key |technical |professional )?(skills|competencies|core competencies|expertise|tools|technologies)( (&|and) .{2,30})?$/i,education:/^education( (&|and) .{2,30})?$/i,certs:/^(professional )?(certifications?|licen[sc]es?|credentials)( ?(,|&|and) .{2,40})?$/i,projects:/^(selected |key )?projects$/i,other:/^(awards?( (&|and) .{2,20})?|languages|volunteer( experience| work)?|publications|interests|references|affiliations|memberships|training)$/i};
const bare=l=>l.replace(/^#+\s*/,'').replace(/\*\*/g,'').replace(/[:\s]+$/,'').trim();
const headKind=l=>{const b=bare(l);return b.length<50?Object.keys(HEAD).find(k=>HEAD[k].test(b)):undefined};
const BULLET=/^\s*[-*•●▪◦–·]\s+/;

/* resume text split into sections, each with its lines */
export function sections(t){
  const out=[{kind:'top',title:'',lines:[]}];
  for(const l of(t||'').split(/\r?\n/)){const k=headKind(l);if(k)out.push({kind:k,title:bare(l),lines:[]});else out.at(-1).lines.push(l)}
  return out;
}
const linesOf=(t,...kinds)=>sections(t).filter(s=>kinds.includes(s.kind)).flatMap(s=>s.lines).map(l=>l.replace(BULLET,'').trim()).filter(Boolean);

/* ---------- requirements in a posting ---------- */
const ASK=/requirement|qualification|you have|you bring|you.ll (need|bring|have)|you need|must.have|skills|experience|looking for|about you|who you are|preferred|nice.to.have|bonus|desired|what we need/i;
const SOFT=/prefer|nice.to.have|bonus|desired|\ba plus\b|ideally/i;
const NEED=/\b(experience|years?|degree|bachelor|master|proficien\w*|knowledge|certifi\w*|licen[sc]e\w*|familiar\w*|fluent|expertise|clearance|authoriz\w*|must|required|ability to)\b/i;
const PERK=/\b(paid (time|holidays?|leave|vacation|parental)|holidays|vacation|401\(?k|insurance|pto|benefits|equity|bonus(es)? (plan|program|eligible))\b/i;
export function requirements(text){
  const found=[];let on=false,soft=false;
  for(const raw of(text||'').split(/\r?\n/)){
    const l=raw.trim();if(!l)continue;const b=l.replace(BULLET,'').trim(),bullet=BULLET.test(l);
    if(!bullet&&b.length<70&&!/[.!?]$/.test(b)&&(/:$/.test(b)||b.split(/\s+/).length<=7)){on=ASK.test(b);soft=on&&SOFT.test(b);continue}
    if(PERK.test(b))continue;
    if((bullet&&on)||((!on||!bullet)&&NEED.test(b)&&b.length<260))found.push({need:b.slice(0,260),soft:soft||SOFT.test(b)});
  }
  const seen=new Set;return found.filter(r=>{const k=r.need.toLowerCase();return!seen.has(k)&&seen.add(k)}).slice(0,16);
}
const DEGREE=[[/\b(ph\.?d|doctorate|doctoral|j\.?d\.|m\.?d\.)(?!\w)/i,4],[/\b(master'?s?|mba|m\.?s\.?c?|m\.?a\.)(?!\w)/i,3],[/\b(bachelor'?s?|b\.?s\.?c?|b\.?a\.?|undergraduate degree|college degree|university degree)(?!\w)/i,2],[/\bassociate'?s? (degree|of)|\bassociate's\b/i,1]];
const lowest=t=>{const n=DEGREE.filter(d=>d[0].test(t)).map(d=>d[1]);return n.length?Math.min(...n):/\bdegree in\b/i.test(t)?2:0},highest=t=>DEGREE.find(d=>d[0].test(t))?.[1]||0;

/* the closest thing the resume or profile says about one requirement */
function closest(need,p,lines){
  const y=yearsAsked(need),deg=lowest(need),terms=[...list(p.skills),...list(p.certs)].filter(t=>has(need,t));
  if(deg&&/degree|bachelor|master|doctor|ph\.?d|mba|education/i.test(need)&&!y){
    const mine=[p.edu,...linesOf(p.resume,'education')].filter(Boolean),hit=mine.find(l=>highest(l)>=deg);if(hit)return hit;if(!/experience/i.test(need))return''}
  if(y&&p.years&&+p.years<y)return'';
  const want=[...new Set(tokens(need))];let best='',top=0;
  for(const l of lines){const have=new Set(tokens(l)),n=want.filter(w=>have.has(w)).length+terms.filter(t=>has(l,t)).length*2;if(n>top){top=n;best=l}}
  const enough=terms.length?1:Math.max(2,Math.ceil(want.length*.3));
  const parts=[];
  if(terms.length)parts.push('Listed: '+[...new Set(terms)].join(', '));
  if(best&&top>=enough&&!(terms.length&&terms.every(t=>best===t)))parts.push(best.slice(0,220));
  if(y&&p.years&&+p.years>=y&&(parts.length||want.length<3))parts.unshift(p.years+' years of experience in your profile');
  return[...new Set(parts)].join('. ');
}
/* names of tools, licenses and methods the requirements use and the profile doesn't */
export function missingWords(j,p){
  const text=requirements(j.text).map(r=>r.need).join('\n'),own=j.company+' '+j.title;
  const mine=[p.resume,p.skills,p.certs,p.edu,p.langs].join('\n'),count={};
  for(const l of(text||'').split(/\n|(?<=[.!?:])\s+/)){
    const ws=l.replace(BULLET,'').split(/\s+/);
    ws.forEach((w,i)=>{const c=w.replace(/^[^\w]+|[^\w+#]+$/g,'');if(c.length<2||c.length>24)return;const acro=/^[A-Z][A-Z0-9+#&/-]+$/.test(c),name=i>0&&/^[A-Z][a-z0-9]*[A-Z0-9+#][\w+#]*$|^[A-Z][a-z]{2,}$/.test(c);if(acro||name)count[c]=(count[c]||0)+1});
  }
  const NOT=/^(We|You|Our|The|This|And|Or|Us|USA?|UK|EU|Monday|Tuesday|Wednesday|Thursday|Friday|EEO|EOE|LLC|Inc|PTO|HR|CEO|AM|PM|OR|AND|NOT|ID|FAQ|Bachelor|Master|Degree|Company|Team|Remote|Hybrid)$/;
  return Object.entries(count).filter(([w])=>!NOT.test(w)&&!has(mine,w)&&!has(own,w)).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
}
export function checkFit(j,p){
  const own=[...linesOf(p.resume,'summary','experience','skills','projects','certs','education','other'),...[p.who,p.edu,p.langs].filter(Boolean)],lines=own.length?own:(p.resume||'').split('\n').map(l=>l.replace(BULLET,'').trim()).filter(l=>l.length>20);
  const reqs=requirements(j.text).map(r=>({need:r.need,soft:r.soft,proof:closest(r.need,p,lines)}));
  const hard=reqs.filter(r=>!r.soft),gaps=hard.filter(r=>!r.proof),soft=reqs.filter(r=>r.soft&&!r.proof),share=hard.length?1-gaps.length/hard.length:0;
  const blocks=[];
  if(/\b(no|not|unable to|cannot|without)\b[^.\n]{0,60}\bsponsor/i.test(j.text)&&p.visa==='Yes')blocks.push('The posting says it does not offer visa sponsorship, and your profile says you need it.');
  if(/\b(active|current|top secret|ts\/sci|secret)\b[^.\n]{0,40}\bclearance/i.test(j.text)&&(!p.clear||/^(no|none)/i.test(p.clear)))blocks.push('The posting asks for a security clearance, and your profile doesn\'t list one.');
  const y=yearsAsked(j.text);if(y&&p.years&&+p.years<y-2)blocks.push(`The posting asks for ${y} years, and your profile says ${p.years}.`);
  let fit=!reqs.length?0:!hard.length?(soft.length?4:5):share>=.95?(soft.length?4:5):share>=.75?4:share>=.5?3:2;
  if(blocks.length&&fit)fit=Math.min(fit,blocks[0].includes('years')?2:1);
  const miss=missingWords(j,p).slice(0,14);
  return{fit,prep:{verdict:!reqs.length?'Not enough to compare':fit>=4?'Strong word match':fit===3?'Partial word match':'Weak word match',
    why:!reqs.length?'No requirements could be picked out of this text. Read the posting yourself, or paste the full description.':(blocks.length?blocks.join(' ')+' ':'')+`Your resume or profile has something close to ${hard.length-gaps.length} of ${hard.length} requirements${reqs.length>hard.length?` and ${reqs.length-hard.length-soft.length} of ${reqs.length-hard.length} preferred items`:''}.`,
    summary:'This compares words. It can miss experience you described differently, and a shared word isn\'t proof you meet a requirement, so read each line.',
    reqs:reqs.map(({need,proof})=>({need,proof})),points:[],ask:miss,at:Date.now()},gap:gaps[0]?.need||soft[0]?.need||'None seen'};
}

/* ---------- resume and letter ---------- */
const weight=(j)=>{const c={};for(const w of tokens(j.title+' '+j.title+'\n'+requirements(j.text).map(r=>r.need).join('\n')))c[w]=(c[w]||0)+1;return l=>[...new Set(tokens(l))].reduce((n,w)=>n+Math.min(c[w]||0,3),0)};
/* the same resume with section headings marked and, inside each job, the closest bullets first */
export function buildResume(j,p){
  const w=weight(j),out=[];let named=false;
  for(const s of sections(p.resume)){
    if(s.title)out.push('','## '+s.title);
    let run=[];const flush=()=>{run.map((l,i)=>[l,w(l),i]).sort((a,b)=>b[1]-a[1]||a[2]-b[2]).forEach(x=>out.push('- '+x[0]));run=[]};
    for(const raw of s.lines){const l=raw.trim();
      if(BULLET.test(l)){run.push(l.replace(BULLET,'').trim());continue}
      if(run.length&&wraps(l)){run[run.length-1]+=' '+l;continue}
      if(!l){if(run.length)continue;if(out.length&&out.at(-1)!=='')out.push('');continue}
      flush();
      if(!named&&s.kind==='top'){named=true;out.push('# '+bare(l));continue}
      if(s.kind==='skills'&&(l.match(/,/g)||[]).length>=3&&!l.includes(':')){const all=l.replace(/\.$/,'').split(/,\s*(?![^()]*\))/).map(x=>x.trim()).filter(Boolean);out.push(all.map((x,i)=>[x,has(j.text,x)?0:1,i]).sort((a,b)=>a[1]-b[1]||a[2]-b[2]).map(x=>x[0]).join(', '));continue}
      out.push(l);
    }
    flush();
  }
  return out.join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
/* a bullet that wraps carries on in lower case on the next line */
const wraps=l=>/^[a-z(]/.test(l);
function resumeBullets(t){const out=[];let on=false;for(const raw of(t||'').split('\n')){const l=raw.trim();if(BULLET.test(l)){out.push(l.replace(BULLET,'').trim());on=true}else if(on&&wraps(l))out[out.length-1]+=' '+l;else on=false}return out}
export function buildLetter(j,p){
  const w=weight(j),bullets=resumeBullets(p.resume).filter(l=>l.length>28).map((l,i)=>[l,w(l),i]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]||a[2]-b[2]).slice(0,3).map(x=>x[0]);
  return[`Dear ${j.company} hiring team,`,`I am applying for the ${j.title} role at ${j.company}.${p.who?' '+p.who.trim().replace(/([^.!?])$/,'$1.'):''}`,
   `[Say in one or two sentences why you want to work at ${j.company.replace(/[[\]]/g,'')}]`,
   ...(bullets.length?['These parts of my experience are closest to what you ask for:',bullets.map(b=>'- '+b).join('\n')]:['[Add two or three achievements that match the job]']),
   'I would welcome the chance to talk about how I can help your team. Thank you for your time.','Sincerely,\n'+(p.name||'[Your name]')].join('\n\n');
}
export function docNotes(j,p){
  const miss=missingWords(j,p).slice(0,12),gaps=checkFit(j,p).prep.reqs.filter(r=>!r.proof).map(r=>r.need).slice(0,5);
  return['- Your resume says the same things as before. The bullets under each job, and any plain list of skills, now start with the ones closest to this posting.',
   '- Finish the letter: fill in the part in brackets, and turn the bullets into your own sentences if you have time.',
   ...(miss.length?['- Names in the posting that aren\'t in your resume: '+miss.join(', ')+'. Add one only if it is true for you.']:[]),...gaps.map(g=>'- Nothing close in your resume for: '+g)].join('\n');
}

/* ---------- answers ---------- */
const LOOK=[
 [/social security|\bssn\b|passport|bank account|driver.?s? licen[sc]e number|date of birth/i,null],
 [/\b(e-?signature|signature|sign here|certify|attest|acknowledge|i agree|consent|true and (complete|accurate))\b/i,'!'],
 [/sponsor/i,'visa'],[/(authori[sz]ed|eligible|legal(ly)?|right) .{0,40}\bwork\b/i,'auth'],[/relocat/i,'move'],[/clearance/i,'clear'],[/travel/i,'travel'],
 [/salary|compensation|pay (expect|range|require)|desired pay|expected pay/i,'pay'],[/start date|when (can|could) you start|notice period|earliest.*start|available to start/i,'start'],
 [/manag\w+ (people|team|staff|others)|direct reports|people management/i,'mgmt'],[/how many years|years of (total |professional |work )?experience/i,'years'],
 [/preferred (first )?name/i,'pref'],[/linkedin/i,'linkedin'],[/portfolio|github|website/i,'site'],[/hear about|find out about|learn about (this|the|us)|referral source/i,'heard'],
 [/highest .{0,20}(education|degree)|level of education/i,'edu'],[/languages? .{0,20}(speak|fluent|proficien)|speak .{0,20}language/i,'langs'],
 [/(worked|employed|applied|employee) .{0,40}(before|previously|here|past)|previously (worked|employed|applied)|former employee/i,'prior'],[/relative|family member|conflict of interest/i,'conf'],
 [/remote|hybrid|on-?site|work arrangement/i,'arr'],[/veteran/i,'vet'],[/disabilit/i,'dis'],[/\bgender\b/i,'gender'],[/\brace\b|ethnic/i,'race'],
 [/e-?mail/i,'email'],[/phone|mobile number/i,'phone'],[/full (legal )?name|legal name|your name/i,'name'],[/street|home address|mailing address/i,'street'],[/zip|postal/i,'zip'],[/\bcity\b/i,'city'],[/\b(state|province)\b/i,'state'],[/\bcountry\b/i,'country'],[/certification|licen[sc]e/i,'certs']];
/* fields that hold a fact about one place or subject, which the question may word differently */
const CHECK={auth:'check that it is true for the country they name',visa:'check that it fits how they worded it',years:'this is your total, so change it if they ask about one skill',prior:'this is your own list, so answer for this company',conf:'this is your own list, so answer for this company',arr:'check that it fits how they worded it',certs:'check that it fits how they worded it',move:'check that it fits how they worded it'};
export function answer(q,p){
  const mine=new Set(tokens(q)),bank=(p.bank||[]).filter(b=>b.a&&b.q).map(b=>{const t=new Set(tokens(b.q)),n=[...t].filter(x=>mine.has(x)).length;return[b,t.size?n/Math.max(t.size,mine.size):b.q.trim().toLowerCase()===q.trim().toLowerCase()?1:0]}).sort((a,b)=>b[1]-a[1])[0];
  const same=bank&&bank[0].q.trim().toLowerCase()===q.trim().toLowerCase(),rule=LOOK.find(r=>r[0].test(q));
  if(rule&&rule[1]===null)return{q,a:'',k:'Missing',basis:'type this into the employer\'s form yourself'};
  if(rule?.[1]==='!')return{q,a:'',k:'For you',basis:''};
  if(bank&&(same||bank[1]>=.6))return{q,a:bank[0].a,k:'From your answer bank',basis:same?'':'you saved it for "'+bank[0].q+'"'};
  const long=/^(why|describe|tell|explain|share|what (interests|makes|motivates)|give an example|please (describe|explain|tell))/i.test(q.trim());
  if(rule&&!long&&p[rule[1]])return{q,a:String(p[rule[1]]),k:'From your profile',basis:CHECK[rule[1]]||''};
  return{q,a:'',k:'Missing',basis:''};
}

/* ---------- filling the profile from the resume ---------- */
export function readResume(t){
  const s=sections(t),top=s[0].lines.map(l=>bare(l)).filter(Boolean),head=top.join('\n'),d={},of=k=>s.filter(x=>x.kind===k).flatMap(x=>x.lines).map(l=>l.replace(BULLET,'').trim()).filter(Boolean);
  d.email=(t.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)||[''])[0];
  d.phone=(head.match(/(\+?\d{1,3}[\s.-]?)?(\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}/)||[''])[0].trim();
  d.linkedin=(t.match(/(https?:\/\/)?([\w]+\.)?linkedin\.com\/in\/[\w%-]+\/?/i)||[''])[0];
  d.site=(t.match(/(https?:\/\/)?(www\.)?github\.com\/[\w-]+\/?/i)||[''])[0];
  const first=top[0]||'';if(/^[\p{L}][\p{L}.'’-]*(\s+[\p{L}][\p{L}.'’-]*,?){1,4}$/u.test(first)&&!headKind(first)&&!/resume|curriculum|vitae/i.test(first))d.name=first;
  const place=head.split('\n').slice(1).join('\n').match(/(?:^|[|•·,\n]\s*)([A-Z][\p{L}.' -]{1,30}),\s*([A-Z]{2})\b(?:\s+(\d{5}(?:-\d{4})?))?/u);if(place){d.city=place[1].trim();d.state=place[2];d.zip=place[3]||''}
  d.who=of('summary').join(' ').slice(0,600);d.skills=of('skills').join(', ').slice(0,1500);d.certs=of('certs').join(', ').slice(0,600);d.langs=s.filter(x=>/^languages$/i.test(x.title)).flatMap(x=>x.lines).map(l=>l.replace(BULLET,'').trim()).filter(Boolean).join(', ');
  const ed=of('education');d.edu=(ed.filter(l=>highest(l)).sort((a,b)=>highest(b)-highest(a))[0]||'').slice(0,160);
  return d;
}
