/* Comparing job titles. Employers write the same job many ways, so titles are put into one spelling first ("CISO" and "Chief Information Security Officer"),
   then compared by whole words. RELATED adds neighboring titles, which the page labels so nobody takes them for an exact match. */

/* one spelling for each abbreviation or variant. Longer phrases come before the shorter ones inside them */
const SPELL=[
 [/\binfo ?sec\b|\bcyber ?sec\b|\bcyber(?: security)?\b|\bcybersecurity\b|\b(?:information|info|it) (?:and )?(?:cyber ?)?security\b/g,'infosec security'],
 [/\b[dv]?ciso\b/g,'chief infosec security officer'],[/\bcto\b/g,'chief technology officer'],[/\bcio\b/g,'chief information officer'],[/\bcfo\b/g,'chief financial officer'],[/\bceo\b/g,'chief executive officer'],[/\bcoo\b/g,'chief operating officer'],[/\bcmo\b/g,'chief marketing officer'],[/\bcpo\b/g,'chief product officer'],[/\bchro\b/g,'chief human resources officer'],[/\bcro\b/g,'chief revenue officer'],[/\bcdo\b/g,'chief data officer'],
 [/\bchief (?:people|hr) officer\b/g,'chief human resources officer'],[/\bchief operations officer\b/g,'chief operating officer'],[/\bchief finance officer\b/g,'chief financial officer'],[/\bchief technical officer\b/g,'chief technology officer'],
 [/\b(?:s|e|a)?vp\b/g,'vice president'],[/\bdir\b/g,'director'],[/\bmgr\b/g,'manager'],[/\bsupv\b/g,'supervisor'],[/\bsr\b/g,'senior'],[/\bjr\b/g,'junior'],[/\bengr?\b/g,'engineer'],[/\bdev ops\b/g,'devops'],[/\bdev\b/g,'developer'],[/\badmin\b/g,'administrator'],[/\basst\b/g,'assistant'],[/\brep\b/g,'representative'],[/\bcoord\b/g,'coordinator'],
 [/\bswe\b|\bsde\b|\bsoftware (?:development engineer|developer|programmer)\b|\bprogrammer\b/g,'software engineer'],[/\bsdet\b|\bqa engineer\b/g,'quality assurance engineer'],[/\bqa\b/g,'quality assurance'],[/\bsre\b/g,'site reliability engineer'],[/\bsysadmin\b/g,'system administrator'],
 [/\bfront ?end\b/g,'frontend'],[/\bback ?end\b/g,'backend'],[/\bfull ?stack\b/g,'fullstack'],[/\bml\b/g,'machine learning'],[/\bai\b/g,'artificial intelligence'],[/\bux\b/g,'user experience'],[/\bbi\b/g,'business intelligence'],
 [/\bfp a\b/g,'financial planning analysis'],[/\bfinancial planning (?:and|&) analysis\b/g,'financial planning analysis'],[/\bhrbp\b/g,'human resources business partner'],[/\b(?:hr|people) business partner\b/g,'human resources business partner'],[/\bhr\b/g,'human resources'],[/\bgrc\b/g,'governance risk compliance'],
 [/\bcpa\b/g,'certified public accountant'],[/\brn\b/g,'registered nurse'],[/\blpn\b/g,'licensed practical nurse'],[/\bcna\b/g,'certified nursing assistant'],[/\bbdr\b/g,'business development representative'],[/\bsdr\b/g,'sales development representative'],[/\bcsm\b/g,'customer success manager'],[/\bea\b/g,'executive assistant'],[/\bcustomer care\b/g,'customer service']
];
const SMALL=new Set('a an and at by for in of on or the to with'.split(' '));
const LEVEL=/^(senior|junior|lead|staff|principal|entry|level|mid|associate|i|ii|iii|iv|remote)$/;
export function plain(t){
  /* "IT" in capitals is a department, "it" is a word */
  t=' '+(t||'').replace(/\bIT\b|\bI\.T\./g,' information technology ').toLowerCase().replace(/[^\p{L}\p{N}+#&]+/gu,' ').replace(/&/g,' and ').replace(/\s+/g,' ')+' ';
  t=t.replace(/\binformation technology (?=(and )?(cyber ?)?security\b)/g,'it ').replace(/\bfp and a\b/g,'fp a');
  for(const[a,b]of SPELL)t=t.replace(a,b);
  return t.replace(/\s+/g,' ').trim();
}
/* titles keep their endings, because an account manager is not an accounting manager */
const wordsOf=t=>plain(t).split(' ').filter(x=>x&&!SMALL.has(x)).map(x=>x.length>3?x.replace(/ies$/,'y').replace(/([^s])s$/,'$1'):x);
/* "Assistant to the CISO" and "Analyst, Office of the CISO" are not that job */
const notTheJob=t=>t.replace(/\b(?:(?:reporting )?to|for|office of) (?:the |our )?(?:chief|c[a-z]{1,2}os?\b|[se]?vp\b|president|director).*$/i,'').replace(/\bCISO (?:focus|advisory)\b/i,'');
const contains=(have,want)=>{const w=wordsOf(want),core=w.filter(x=>!LEVEL.test(x)),need=core.length?core:w;return need.length>0&&need.every(x=>have.has(x))};
export const titleFits=(title,want)=>contains(new Set(wordsOf(notTheJob(title||''))),want);

/* [the job, neighboring titles, words that make a neighbor different work] */
const SELLS='sales account partner partnership marketing product physical national recruiter recruiting legal counsel facility industrial solution presales customer safety underwriter relations';
const RELATED=[
 ['chief information security officer','chief security officer; head of security; vice president security; director information security; director security; head of infosec; deputy ciso; field ciso',SELLS],
 ['director information security','head of security; director security; ciso; vice president security',SELLS],
 ['security engineer','application security engineer; cloud security engineer; security analyst; security architect',SELLS],
 ['security analyst','soc analyst; security operations analyst; governance risk compliance analyst; security engineer',SELLS],
 ['chief technology officer','vice president engineering; head of engineering; head of technology',SELLS],
 ['chief information officer','vice president information technology; head of information technology; director information technology',SELLS],
 ['chief financial officer','vice president finance; head of finance; finance director',SELLS],
 ['chief marketing officer','vice president marketing; head of marketing','sales account partner engineer'],
 ['chief operating officer','vice president operations; head of operations','sales security revenue marketing people'],
 ['chief human resources officer','vice president people; head of people; head of human resources; vice president human resources','sales account'],
 ['accountant','accounting specialist; bookkeeper; general ledger accountant; accounting analyst',''],
 ['controller','accounting manager; director accounting','firmware hardware embedded'],
 ['financial analyst','financial planning analysis analyst; finance analyst; fp&a manager',''],
 ['software engineer','backend engineer; frontend engineer; fullstack engineer; platform engineer; application developer','sales'],
 ['site reliability engineer','devops engineer; infrastructure engineer; platform engineer','sales'],
 ['devops engineer','site reliability engineer; infrastructure engineer; platform engineer','sales'],
 ['data scientist','machine learning engineer; applied scientist; research scientist','sales'],
 ['data analyst','business intelligence analyst; analytics engineer; business analyst','sales'],
 ['product manager','product owner; technical product manager; head of product','marketing'],
 ['project manager','program manager; delivery manager; implementation manager',''],
 ['program manager','project manager; technical program manager',''],
 ['user experience designer','product designer; interaction designer; user interface designer','mechanical industrial'],
 ['product designer','user experience designer; interaction designer','mechanical industrial'],
 ['customer service representative','customer support representative; customer support specialist; customer experience associate','sales'],
 ['customer success manager','client success manager; account manager; customer experience manager',''],
 ['account executive','sales executive; sales representative; account manager',''],
 ['recruiter','talent acquisition specialist; talent partner; sourcer',''],
 ['human resources manager','human resources business partner; people operations manager; human resources generalist',''],
 ['executive assistant','administrative assistant; administrative business partner; office manager',''],
 ['administrative assistant','executive assistant; office coordinator; office manager',''],
 ['technical writer','documentation specialist; documentation engineer; content developer',''],
 ['content writer','copywriter; content strategist; content marketing manager',''],
 ['compliance manager','compliance officer; risk manager; governance risk compliance manager','sales'],
 ['operations manager','business operations manager; director operations','sales marketing revenue security'],
 ['lawyer','counsel; attorney; legal counsel','']
].map(([job,near,not])=>({job,near:near.split('; '),not:new Set(wordsOf(not))}));
const key=t=>wordsOf(t).filter(x=>!LEVEL.test(x)).sort().join(' ');
const family=want=>RELATED.find(r=>key(r.job)===key(want));
/* 'exact' when the title is one of the wanted ones, 'related' when it is a neighbor, otherwise '' */
export function titleMatch(title,wants){
  if(wants.some(w=>titleFits(title,w)))return'exact';
  const have=new Set(wordsOf(notTheJob(title||'')));
  return wants.some(w=>{const f=family(w);return f&&![...have].some(x=>f.not.has(x))&&f.near.some(n=>contains(have,n))})?'related':'';
}
/* what to type into a job board's own search: the title as given, then spelled out or shortened, then its closest neighbors */
export function searchTerms(wants,max=6){
  const terms=wants.map(w=>[w,...(family(w)?[family(w).job,...family(w).near.slice(0,3)]:[])]),out=[];
  for(let i=0;i<6;i++)for(const t of terms)if(t[i]&&!out.some(o=>o.toLowerCase()===t[i].toLowerCase()))out.push(t[i]);
  return out.slice(0,max);
}
