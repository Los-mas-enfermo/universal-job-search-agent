/* The version with no AI. Search, fit, resumes and answers come from the rules in match.js. */
import{S,save,touch,run,toast,render,inp,mergeAnswers,start}from'../shared/core.js';
import{findJobs,score,list}from'../shared/jobs.js';
import{checkFit,buildResume,buildLetter,docNotes,answer,readResume}from'./match.js';

const actions={
 search(){
  const c=S.search,titles=list(c.titles);
  if(!titles.length||!c.arr){S.err.search='Add at least one job title and choose a work arrangement.';return render()}
  run('search','Starting…',async(signal,say)=>{
   const r=await findJobs(c,titles,signal,say),ranked=r.jobs.map(x=>({...x,...score(x,c)})).sort((a,b)=>b.fit-a.fit||(b.posted>a.posted?1:b.posted<a.posted?-1:0));
   /* three from each employer first, so one large board doesn't push out the rest, then whatever else fits */
   const n={},first=ranked.filter(x=>(n[x.company]=(n[x.company]||0)+1)<=3),pick=new Set([...first,...ranked.filter(x=>!first.includes(x))].slice(0,40)),jobs=ranked.filter(x=>pick.has(x));
   S.search.found={jobs,plan:{titles:titles.slice(0,10),exclude:[]},dropped:r.dropped+(r.jobs.length>jobs.length?` Showing ${jobs.length} of ${r.jobs.length} that fit.`:''),at:Date.now()};save('search',1);
  })},
 fit(id){const j=S.jobs[id],r=checkFit(j,S.profile);j.prep=r.prep;j.fit=r.fit||undefined;j.gap=r.gap;if(j.status==='Saved')j.status='Prepared';touch(id);render()},
 write(id){const j=S.jobs[id],p=S.profile,old={resume:j.resume,letter:j.letter,docNotes:j.docNotes};
  j.resume=buildResume(j,p);j.letter=buildLetter(j,p);j.docNotes=docNotes(j,p);if(j.status==='Saved')j.status='Prepared';touch(id);render();
  if(old.resume)toast('Replaced the resume and letter',()=>{Object.assign(j,old);touch(id)})},
 answers(id){const qs=S.jobs[id].questions.split('\n').map(q=>q.replace(/^\s*([-*•]|\d+[.)])\s*/,'').trim()).filter(Boolean).slice(0,40);mergeAnswers(id,qs.map(q=>answer(q,S.profile)));render()},
 fill(){const d=readResume(S.profile.resume);let n=0;for(const k in d)if(d[k]&&!S.profile[k]){S.profile[k]=d[k];n++}
  if(d.certs&&!S.search.creds){S.search.creds=d.certs;save('search',1)}save('profile',1);render();toast(n?`Filled ${n} blank field${n===1?'':'s'}. Please check them.`:'Nothing new to fill in')}
};
start({actions,
 searchIntro:'Set what you want. The app reads free job boards and hundreds of employers\' own job pages, then ranks what it finds by matching words.',
 searchPrivacy:'Takes about a minute. Job boards may be sent your job titles and country. Your other details stay here.',
 fitLabel:'word match of 5',proofTitle:'the closest thing in your resume',gapText:'Nothing close found',askTitle:'Names in the posting that aren\'t in your resume',
 writeLabel:'Prepare resume and letter',
 docsTop:()=>'<p>This puts the resume bullets closest to the posting first and starts a letter for you to finish. It doesn\'t write anything new about you.</p>',
 questionsIntro:'Answers come word for word from your profile and answer bank. Anything else is left for you.',answersLabel:'Find my answers',
 selfIdNote:'Optional. Used only for your copy sheet and matching form questions.',
 privacy:()=>'No AI is used. Searching may send your job titles and country to the job boards. Reading a posting contacts that site.'
});
