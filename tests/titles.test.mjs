/* Checks which job titles count as the same job. Run with: node --test tests/titles.test.mjs */
import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';import{join}from'node:path';import{root}from'./start.mjs';
/* the pages load these as modules, which Node only assumes for .mjs files */
const load=f=>import('data:text/javascript;base64,'+Buffer.from(readFileSync(join(root,'shared',f))).toString('base64'));
const{titleMatch,searchTerms}=await load('titles.js'),{EMPLOYERS}=await load('employers.js');
const check=(want,kind,titles)=>{for(const t of titles)assert.equal(titleMatch(t,[want]),kind,`${want} / ${t}`)};

test('a short form finds the long one, and the other way round',()=>{
  check('CISO','exact',['CISO','Chief Information Security Officer','Chief Information Security Officer (CISO)','Vice President, Information Security & CISO','Field CISO','Deputy CISO','vCISO']);
  check('Chief Information Security Officer','exact',['CISO','Interim CISO']);
  check('VP Engineering','exact',['Vice President of Engineering','SVP, Engineering']);
  check('software developer','exact',['Senior Software Engineer','SWE II']);check('front-end engineer','exact',['Frontend Engineer','Front End Engineer']);
  check('IT Manager','exact',['Information Technology Manager']);check('Sr. Accountant','exact',['Senior Accountant','Staff Accountant']);
});
test('neighbors are related, not the same',()=>{
  check('CISO','related',['Head of Security','VP, Information Security','Director of Cybersecurity','Senior Director, Security Engineering']);
  check('Accountant','related',['Accounting Analyst']);
});
test('different work is left out',()=>{
  check('CISO','',['Chief Information Officer','Security Engineer','Executive Assistant to the CISO','Regional Sales Director, Security','Director of Physical Security','Technical Product Marketing Director (Cybersecurity)','Account Director, National Security']);
  check('Account Manager','',['Accounting Manager']);check('Product Manager','',['Account Executive, Product','Product Marketing Specialist']);check('CIO','',['Chief Information Security Officer']);
});
test('searches start with the title as typed',()=>{assert.deepEqual(searchTerms(['CISO']).slice(0,2),['CISO','chief information security officer']);assert.deepEqual(searchTerms(['Beekeeper']),['Beekeeper'])});
test('employers are listed once',()=>{for(const[k,v]of Object.entries(EMPLOYERS)){const n=v.trim().split(/\s+/).map(x=>x.toLowerCase());assert.equal(new Set(n).size,n.length,k);assert(n.every(x=>/^[\w.-]+$/.test(x)),k)}});
