/* Checks the local server. Run with: node --test tests/server.test.mjs */
import{test,before,after}from'node:test';import assert from'node:assert/strict';import http from'node:http';import{writeFileSync,mkdirSync}from'node:fs';import{join}from'node:path';import{spawnSync}from'node:child_process';
import{boot,pause,root}from'./start.mjs';

let s,ai,seen=[],closed=0;const KEY='sk-test-Abc_123.xyz',AI=9471;
before(async()=>{
  ai=http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d).on('end',()=>{seen.push({url:q.url,auth:q.headers.authorization,body:b});
    if(q.url==='/v1/models')return r.end('{"data":[{"id":"m"}]}');
    if(b.includes('redirect')){r.writeHead(302,{Location:'http://localhost:1/'});return r.end()}
    if(b.includes('refuse')){r.statusCode=401;return r.end('{"error":{"message":"no"}}')}
    r.on('close',()=>{if(!r.writableEnded)closed++});r.write('data: one é\n\n');
    if(b.includes('hang'))return;
    if(b.includes('cut'))return setTimeout(()=>r.destroy(),200);
    setTimeout(()=>r.end('data: two\n\n'),900)})}).listen(AI);
  s=await boot('any-llm',8791);
});
after(()=>{s?.stop();ai?.close();ai?.closeAllConnections()});
const put=(name,v,text)=>s.api('file?name='+encodeURIComponent(name),{method:'PUT',headers:{'X-Version':v},body:text});
const llm=o=>s.api('llm',{method:'PUT',body:JSON.stringify({provider:'custom',kind:'openai',url:`http://localhost:${AI}/v1`,model:'m',...o})});
const chat=(t,o)=>s.api('llm/chat',{method:'POST',body:JSON.stringify({t}),...o});

test('pages, and only pages',async()=>{
  const r=await fetch(s.base+'/');assert.equal(r.status,200);assert.match(r.url,/\/any-llm\/$/);assert.match(r.headers.get('content-security-policy'),/default-src 'none'/);
  for(const p of['/any-llm/app.js','/shared/core.js','/shared/style.css','/shared/vendor/docx.js'])assert.equal((await fetch(s.base+p)).status,200,p);
  for(const p of['/no-ai/','/windows/server.ps1','/macos/server.pl','/CLAUDE.md','/shared/..%2fREADME.md','/shared/nothing.js'])assert.equal((await fetch(s.base+p)).status,404,p);
});
test('other websites are kept out',async()=>{
  assert.equal((await fetch(s.base+'/api/files')).status,403);
  assert.equal((await fetch(s.base+'/api/files',{headers:{'X-Token':'x'}})).status,403);
  const code=await new Promise((ok,no)=>http.get({host:'localhost',port:8791,path:'/ping',headers:{Host:'evil.example'}},r=>ok(r.statusCode)).on('error',no));assert.notEqual(code,200);
});
test('saving, reading, deleting',async()=>{
  let r=await put('profile','new','{"name":"Zoë ✓"}');assert.equal(r.status,200);const v=(await r.json()).version;
  r=await s.api('file?name=profile');assert.equal(r.headers.get('x-version'),v);assert.equal(await r.text(),'{"name":"Zoë ✓"}');assert.equal(s.file('profile.json'),'{"name":"Zoë ✓"}');
  r=await put('profile',v,'{"name":"B"}');assert.equal(r.status,200);const v2=(await r.json()).version;assert.notEqual(v2,v);
  assert.equal((await put('profile',v,'{}')).status,409);assert.equal(s.file('profile.json'),'{"name":"B"}');
  await pause(20);writeFileSync(join(s.data,'profile.json'),'{"name":"other"}');assert.equal((await put('profile',v2,'{}')).status,409);assert.equal(s.file('profile.json'),'{"name":"other"}');
  const id='jobs/ab-1',w=(await(await put(id,'new','{}')).json()).version;assert.deepEqual((await(await s.api('files')).json()).files,['profile',id]);
  assert.equal((await s.api('file?name='+encodeURIComponent(id),{method:'DELETE',headers:{'X-Version':w}})).status,200);assert(!s.exists('jobs/ab-1.json'));
  for(const n of['../x','jobs/../../x','any-llm','jobs/a.b','Profile'])assert.notEqual((await put(n,'new','{}')).status,200,n);
});
test('twenty saves at once keep every file whole',async()=>{
  const big='x'.repeat(200000),r=await Promise.all([...Array(20).keys()].map(i=>put('jobs/n'+i,'new',JSON.stringify({i,big}))));assert(r.every(x=>x.status===200));
  for(let i=0;i<20;i++)assert.equal(JSON.parse(s.file(`jobs/n${i}.json`)).i,i);
  const same=await Promise.all([...Array(8).keys()].map(i=>put('search','new',`{"i":${i}}`)));assert.equal(same.filter(x=>x.status===200).length,1);
});
test('reading a web page',async()=>{
  /* A site that is briefly down (5xx) is asked again. Every other answer counts the first time. */
  const get=async url=>{for(let i=0;;i++){const r=await s.api('fetch',{method:'POST',body:JSON.stringify({url})});if(i===3||!(r.headers.get('x-status')>=500))return r;await pause(3000)}};
  const r=await get('https://raw.githubusercontent.com/github/gitignore/main/README.md');assert.equal(r.status,200,await r.clone().text());assert.equal(r.headers.get('x-status'),'200');assert.match(await r.text(),/GitHub’s collection/);
  assert.equal((await get('https://raw.githubusercontent.com/github/gitignore/main/none')).headers.get('x-status'),'404');
  const moved=await get('https://github.com/github/gitignore/raw/main/README.md');assert.match(moved.headers.get('x-url'),/raw\.githubusercontent/);
  for(const u of['http://example.com/','https://localhost/','https://127.0.0.1/','https://[::1]/','https://10.0.0.1/','https://169.254.169.254/','file:///etc/passwd','https://github.com:8443/','-o/x'])assert.notEqual((await get(u)).status,200,u);
});
test('questions go only to Remote Rocketship',async()=>{
  const ask=(url,body)=>s.api('fetch',{method:'POST',body:JSON.stringify({url,body})}),rocket='https://www.remoterocketship.com/api/openclaw/mcp/',q=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{_meta:{note:'é'}}});
  for(const u of['https://github.com/','https://www.remoterocketship.com/','https://www.remoterocketship.com/api/openclaw/mcp/x','https://www.remoterocketship.com.evil.example/api/openclaw/mcp/'])assert.equal((await ask(u,q)).status,400,u);
  const r=await ask(rocket,q);assert.equal(r.status,200,await r.clone().text());const t=await r.text();console.log('Remote Rocketship answered',r.headers.get('x-status'));
  /* The site may turn away GitHub's computers, so only a normal answer is checked further */
  if(r.headers.get('x-status')==='200')assert.match(t,/search_remote_jobs/);
});
test('the key is kept out of files and goes only where it was entered',async()=>{
  let r=await llm({key:KEY});assert.equal(r.status,200,await r.clone().text());assert.equal((await r.json()).hasKey,true);
  assert(!s.file('any-llm.json').includes(KEY));assert(!(await(await s.api('llm')).text()).includes(KEY));
  r=await s.api('llm/models');assert.equal(await r.text(),'{"data":[{"id":"m"}]}');assert.equal(seen.at(-1).auth,'Bearer '+KEY);
  assert.equal((await(await llm({model:'n'})).json()).hasKey,true);
  assert.equal((await(await llm({url:'http://localhost:9472/v1'})).json()).hasKey,false);
  assert.equal((await(await llm({})).json()).hasKey,false);await s.api('llm/models');assert.equal(seen.at(-1).auth,undefined);
  assert.equal((await llm({url:'http://8.8.8.8/v1',key:KEY})).status,400);assert.equal((await llm({url:'ftp://x/'})).status,400);
});
test('answers from a model arrive bit by bit',async()=>{
  await llm({});const r=await chat('é');assert.equal(r.status,200);const d=r.body.getReader(),t=new TextDecoder,start=Date.now(),first=t.decode((await d.read()).value,{stream:true});
  assert.match(first,/one/);assert(!first.includes('two'));assert(Date.now()-start<800);let rest=first;for(;;){const x=await d.read();if(x.done)break;rest+=t.decode(x.value,{stream:true})}
  assert.equal(rest,'data: one é\n\ndata: two\n\n');assert.equal(seen.at(-1).body,'{"t":"é"}');
});
test('refusals, redirects, cut-off answers and a model that is off',async()=>{
  let r=await chat('refuse');assert.equal(r.status,401);assert.match(await r.text(),/"no"/);
  assert.equal((await chat('redirect')).status,502);
  await assert.rejects(async()=>{const x=await chat('cut');await x.text()});
  await llm({url:'http://localhost:9473/v1'});r=await chat('x');assert.equal(r.status,500);assert((await r.json()).error);
});
test('saving still works during a long answer, and Stop ends it',async()=>{
  await llm({});const c=new AbortController,r=await chat('hang',{signal:c.signal});await r.body.getReader().read();
  assert.equal((await put('jobs/during','new','{}')).status,200);const n=closed;c.abort();
  /* Windows only notices when the model next sends something */
  if(!s.windows){await pause(1500);assert.equal(closed,n+1)}
});
test('no-ai has no way to reach a model',async()=>{const n=await boot('no-ai',8792);try{assert.equal((await n.api('llm')).status,404);assert.equal((await n.api('llm/chat',{method:'POST',body:'{}'})).status,404);assert.equal((await fetch(n.base+'/any-llm/')).status,404)}finally{n.stop()}});
