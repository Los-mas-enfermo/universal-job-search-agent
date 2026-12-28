/* Talking to whichever model the person picked. Requests go through the local server (windows/server.ps1 or macos/server.pl), which holds the key and only calls the saved address. */
import{api,fail,esc,$}from'../shared/core.js';

/* address, whether it needs a key, and where to get one */
export const PROVIDERS={
 ollama:{n:'Ollama, on this computer',kind:'ollama',url:'http://localhost:11434',help:'Free and private. Install Ollama from https://ollama.com, then download a model in it.'},
 lmstudio:{n:'LM Studio, on this computer',kind:'openai',url:'http://localhost:1234/v1',help:'Free and private. In LM Studio, load a model with a context length of at least 16,000 and start the local server.'},
 openai:{n:'OpenAI',kind:'openai',url:'https://api.openai.com/v1',key:1,help:'Get a key at https://platform.openai.com/api-keys'},
 anthropic:{n:'Anthropic (Claude API)',kind:'openai',url:'https://api.anthropic.com/v1',key:1,help:'Get a key at https://platform.claude.com/settings/keys'},
 gemini:{n:'Google Gemini',kind:'openai',url:'https://generativelanguage.googleapis.com/v1beta/openai',key:1,help:'Get a key at https://aistudio.google.com/apikey'},
 openrouter:{n:'OpenRouter (many models)',kind:'openai',url:'https://openrouter.ai/api/v1',key:1,help:'Get a key at https://openrouter.ai/keys'},
 paste:{n:'Any chat website, by copy and paste',kind:'paste',url:'',help:'No key needed. The app gives you each request to paste into ChatGPT, Gemini, Copilot or any other chat, and you paste the answer back.'},
 custom:{n:'Something else',kind:'openai',url:'',key:1,help:'Any service or program with an OpenAI-compatible address, usually ending in /v1.'}
};
export const L={conf:{},draft:{},models:[]};
export async function loadConf(){L.conf=await(await api('llm')).json();L.draft={...L.conf,key:''}}
export const ready=()=>L.conf.kind==='paste'||!!(L.conf.url&&L.conf.model);
const local=u=>{try{return/^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(u).hostname)}catch{return false}};
/* where the text goes, in plain words */
export function destination(c=L.conf){
  if(c.kind==='paste')return'The text goes to whichever chat website you paste it into.';
  if(!c.url)return'No AI model is chosen yet, so nothing is sent to one.';
  if(local(c.url))return/cloud/i.test(c.model||'')?'This model name looks like one that runs online, so your text would leave this computer.':'The model runs on this computer, so your text stays here.';
  let h='';try{h=new URL(c.url).host}catch{}return`The text needed for each request, such as your resume and the posting, is sent to ${h}.`;
}
const explain=e=>{
  let m='';try{const x=JSON.parse(e.body),y=[].concat(x)[0];m=typeof y.error==='string'?y.error:y.error?.message||y.message||''}catch{}
  m=(m||e.plain||'').slice(0,300);
  const why={401:'The key was not accepted. Check it under AI model.',403:'The provider refused the request. Check your key and account.',404:'The model or address wasn\'t found. Check them under AI model.',413:'That is too much text for this model. Shorten the posting or resume.',429:'You\'ve hit the provider\'s limit, or the account has no credit. Try again later.'}[e.status]||(local(L.conf.url)?'The model on this computer didn\'t answer. Check that its program is running.':'The AI provider had a problem. Try again.');
  return fail(why+(m?` It said: ${m}`:''));
};
export async function listModels(){
  try{const d=await(await api('llm/models')).json();L.models=(d.models||d.data||[]).map(m=>String(m.id||m.name||'').replace(/^models\//,'')).filter(Boolean).sort();return L.models}
  catch(e){throw e.gone?e:explain(e)}
}
/* one line of a streamed answer, in either format */
function piece(line,o){
  if(o.kind==='ollama'){const d=JSON.parse(line);if(d.error)throw fail('The model stopped: '+String(d.error).slice(0,300));if(d.done)o.done=true;if(d.done_reason==='length')o.cut=true;return d.message?.content||''}
  if(!line.startsWith('data:'))return'';const t=line.slice(5).trim();if(t==='[DONE]'){o.done=true;return''}if(!t)return'';
  const d=JSON.parse(t);if(d.error)throw fail('The model stopped: '+String(d.error.message||d.error).slice(0,300));
  const c=d.choices?.[0];if(c?.finish_reason){o.done=true;if(c.finish_reason==='length')o.cut=true;if(c.finish_reason==='content_filter')throw fail('The model declined this request. Change the text and try again.')}
  return c?.delta?.content||'';
}
const clean=t=>t.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi,'').trim();
/* Send one request and return the whole answer. o.json asks for JSON, o.onText gets the text so far. */
export async function ask(prompt,signal,o={}){
  const c=L.conf;if(!ready())throw fail('Choose an AI model first, under AI model at the top.');
  if(c.kind==='paste')return paste(prompt,signal);
  const messages=[{role:'user',content:prompt}],body={model:c.model,messages,stream:true};
  /* Ollama otherwise cuts long requests to a small size without saying so */
  if(c.kind==='ollama'){body.options={num_ctx:Math.min(65536,Math.max(8192,Math.ceil((prompt.length/3+5000)/4096)*4096))};if(o.json)body.format='json'}
  else if(new URL(c.url).hostname==='api.anthropic.com')body.max_tokens=16000;
  let r;try{r=await api('llm/chat',{method:'POST',body:JSON.stringify(body),signal})}catch(e){if(signal?.aborted||e.gone)throw e;throw explain(e)}
  const read=r.body.getReader(),dec=new TextDecoder,st={kind:c.kind};let left='',text='';
  const eat=l=>{l=l.trim();if(!l)return;let p;try{p=piece(l,st)}catch(e){if(e.plain)throw e;throw fail('The answer from that address isn\'t in a format the app knows. Check the address under AI model.')}if(p){text+=p;o.onText?.(clean(text))}};
  for(;;){
    let x;try{x=await read.read()}catch(e){if(signal?.aborted)throw e;throw fail('The connection to the model broke off. Try again.')}
    left+=dec.decode(x.value||new Uint8Array,{stream:!x.done});const ls=left.split('\n');left=x.done?'':ls.pop();ls.forEach(eat);if(x.done)break;
  }
  if(st.cut)throw fail('The model ran out of room before finishing. Try a model with a larger limit, or shorten the text.');
  if(!st.done)throw fail('The answer stopped before it was finished. Try again.');
  text=clean(text);if(!text)throw fail('The model sent back an empty answer. Try again or choose another model.');
  return text;
}
export function parse(t){
  const s=clean(t).replace(/^```\w*|```$/gm,'');
  try{const d=JSON.parse(s.slice(s.indexOf('{'),s.lastIndexOf('}')+1));if(d&&typeof d==='object')return d}catch{}
  throw fail('The answer wasn\'t in the form the app needs. Try again, or use a stronger model.');
}
export const askJson=async(prompt,signal,o)=>parse(await ask(prompt,signal,{...o,json:true}));

/* the person carries the request to a chat website and the answer back */
function paste(prompt,signal){
  const d=$('#paste');if(d.open)return Promise.reject(fail('Finish the request that is already open first.'));
  d.innerHTML=`<div class="stackv"><h2 id="paste-h">Ask your AI chat</h2><p>Copy this request into a new chat, then paste the whole answer below.</p><div><label for="paste-q">Request</label><textarea id="paste-q" readonly>${esc(prompt)}</textarea></div><div><button class="go" data-p="copy" type="button">Copy request</button></div><div><label for="paste-a">Answer</label><textarea id="paste-a"></textarea></div><div class="row"><button class="go" data-p="use" type="button">Use this answer</button><button data-p="no" type="button">Cancel</button></div></div>`;
  d.showModal();
  return new Promise((ok,no)=>{
    const end=(f,v)=>{d.onclick=d.oncancel=null;signal?.removeEventListener('abort',stop);if(d.open)d.close();f(v)},stop=()=>end(no,fail('Cancelled.'));
    signal?.addEventListener('abort',stop);d.oncancel=e=>{e.preventDefault();stop()};
    d.onclick=e=>{const b=e.target.dataset.p,a=$('#paste-a').value.trim();if(b==='no')stop();if(b==='use'&&a)end(ok,clean(a));if(b==='use'&&!a)$('#paste-a').focus();
      if(b==='copy')navigator.clipboard.writeText(prompt).then(()=>e.target.textContent='Copied',()=>$('#paste-q').select())};
  });
}
