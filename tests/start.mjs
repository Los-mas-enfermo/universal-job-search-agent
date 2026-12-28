/* Starts one version the way its launcher does, on this kind of computer, with its own data folder and port. */
import{spawn}from'node:child_process';import{mkdtempSync,existsSync,readFileSync}from'node:fs';import{tmpdir}from'node:os';import{join,dirname}from'node:path';import{fileURLToPath}from'node:url';
export const root=dirname(dirname(fileURLToPath(import.meta.url)));
export const pause=ms=>new Promise(r=>setTimeout(r,ms));
export async function boot(app,port){
  const data=mkdtempSync(join(tmpdir(),'job-search-')),windows=process.env.SERVER?process.env.SERVER==='windows':process.platform==='win32';
  const launcher=readFileSync(join(root,windows?`windows/start-${app}.cmd`:`macos/start-${app}.command`),'utf8');
  if(!launcher.includes(app))throw new Error('the launcher starts something else');
  const[cmd,args]=windows?[process.env.POWERSHELL||'powershell',['-NoProfile','-ExecutionPolicy','Bypass','-File',join(root,'windows/server.ps1'),'-App',app,'-Port',port,'-Data',data,'-NoBrowser']]:[existsSync('/usr/bin/perl')?'/usr/bin/perl':'perl',[join(root,'macos/server.pl'),'--app',app,'--port',port,'--data',data,'--no-browser']];
  const p=spawn(cmd,args.map(String),{stdio:['ignore','pipe','pipe']});let out='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>out+=d);p.on('error',e=>out+=e.message);p.on('exit',(c,g)=>out+=`\nstopped with ${g||c}`);
  const base=`http://localhost:${port}`;
  for(let i=0;i<120;i++){try{const r=await fetch(base+'/ping');if(await r.text()==='job-search-agent '+app){
    const token=(await(await fetch(base+`/${app}/`)).text()).match(/name="token" content="(\w+)"/)[1];
    return{base,data,token,app,windows,stop:()=>p.kill(),log:()=>out,exists:f=>existsSync(join(data,f)),file:f=>readFileSync(join(data,f),'utf8'),
      api:(path,o={})=>fetch(base+'/api/'+path,{...o,headers:{'X-Token':token,...o.headers}})}}}catch{}await pause(250)}
  p.kill();throw new Error('the server did not start\n'+out);
}
