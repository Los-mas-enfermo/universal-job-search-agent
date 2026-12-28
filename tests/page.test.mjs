/* Checks both versions in a real browser. Needs playwright. Run with: node --test tests/page.test.mjs
   BROWSER can be chromium (the default), webkit (Safari's engine) or msedge. */
import{test,after}from'node:test';import assert from'node:assert/strict';import http from'node:http';import{writeFileSync}from'node:fs';import{join}from'node:path';import{createRequire}from'node:module';
import{boot}from'./start.mjs';
const pw=createRequire(import.meta.url)('playwright'),B=process.env.BROWSER||'chromium',browser=await(B==='msedge'?pw.chromium.launch({channel:'msedge'}):pw[B].launch());
const servers=[];after(async()=>{await browser.close();servers.forEach(s=>s.stop());ai.close();ai.closeAllConnections()});
const RESUME='Jane Q. Doe\nChicago, IL 60601 | (312) 555-0142 | jane@example.com\n\nEXPERIENCE\nAcme Corp, Staff Accountant, Jan 2019 - Present\n• Planned the office party for 40 people\n• Closed the month-end books in 4 days using NetSuite\n\nEDUCATION\nBachelor of Science in Accounting, State University, 2018\n\nSKILLS\nExcel, NetSuite, GAAP';
const POST='Requirements\n- Month-end close in NetSuite\n- Bachelor\'s degree in Accounting\n- Experience with SAP';
const ai=http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d).on('end',()=>{const p=JSON.parse(b).messages[0].content,t=p.includes('Compare this job')?JSON.stringify({fit:4,verdict:'Apply',why:'Good match.',summary:'A role.',reqs:[{need:'SAP',proof:''}],points:['x'],ask:[]}):'ready';r.end('data: '+JSON.stringify({choices:[{delta:{content:t},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n')})}).listen(9481);
async function open(app,port){
  const s=await boot(app,port);servers.push(s);const page=await browser.newPage(),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>m.type()==='error'&&errors.push(m.text()));
  await page.goto(s.base+'/');return{s,page,errors};
}
async function fill(page,s){
  await page.click('nav a[href="#profile"]');const f=join(s.data,'resume.txt');writeFileSync(f,RESUME);
  await page.setInputFiles('[data-file=resume]',f);await page.waitForFunction(()=>document.querySelector('#f-profile-resume').value.length>50);
  await page.click('nav a[href="#applications"]');await page.click('[data-act=adding]');await page.fill('#f-draft-jt','Accountant');await page.fill('#f-draft-jc','Green Inc');await page.fill('#f-draft-jx',POST);await page.click('form .go');
  await page.click('[data-act=fit]');await page.waitForSelector('.req');
}
const wide=page=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);

test('no-ai: resume to Word file, saved across a reload',async()=>{
  const{s,page,errors}=await open('no-ai',8793);await fill(page,s);assert.equal(await page.locator('.req').count(),3);assert.match(await page.locator('.req').nth(2).innerText(),/Nothing close/);
  await page.click('.steps >> text=Resume and letter');await page.click('[data-act=write]');const t=await page.locator('textarea.tall').first().inputValue();assert(t.indexOf('month-end')<t.indexOf('office party'));
  const[d]=await Promise.all([page.waitForEvent('download'),page.locator('[data-act=docx]').first().click()]);assert.match(d.suggestedFilename(),/^Resume.*Green Inc\.docx$/);const word=join(s.data,'r.docx');await d.saveAs(word);
  await page.click('nav a[href="#profile"]');await page.click('[data-act=fill]');assert.equal(await page.inputValue('#f-profile-email'),'jane@example.com');
  await page.setInputFiles('[data-file=resume]',word);await page.waitForFunction(()=>/office party/.test(document.querySelector('#f-profile-resume').value)&&!/•/.test(document.querySelector('#f-profile-resume').value));
  await page.fill('#f-profile-pref','Janie');await page.waitForTimeout(1500);await page.reload();await page.waitForSelector('#f-profile-pref');assert.equal(await page.inputValue('#f-profile-pref'),'Janie');assert.equal(JSON.parse(s.file('profile.json')).pref,'Janie');
  await page.setViewportSize({width:375,height:800});for(const h of['search','applications','profile']){await page.click(`nav a[href="#${h}"]`);await page.waitForTimeout(100);assert.equal(await wide(page),0,h)}
  assert.deepEqual(errors,[]);
});
test('any-llm: choosing a model and checking fit',async()=>{
  const{s,page,errors}=await open('any-llm',8794);await page.selectOption('#m-provider','custom');await page.fill('#m-url','http://localhost:9481/v1');await page.fill('#m-key','sk-page-test');await page.fill('#m-model','m');await page.click('[data-act=usemodel]');
  await page.waitForFunction(()=>/It works/.test(document.querySelector('#toast').innerText));assert(!s.file('any-llm.json').includes('sk-page-test'));
  await fill(page,s);assert.equal(await page.locator('.job h2').innerText(),'Apply');
  await page.click('nav a[href="#model"]');await page.click('[data-act=forgetkey]');await page.waitForFunction(()=>/Key deleted/.test(document.querySelector('#toast').innerText));assert.deepEqual(errors,[]);
});
