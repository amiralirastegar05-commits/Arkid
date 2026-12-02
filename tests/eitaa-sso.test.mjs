import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import vm from 'node:vm';

const root=new URL('../',import.meta.url);
const read=file=>readFile(new URL(file,root),'utf8');

const index=await read('index.html');
const authJs=await read('auth.js');
const moduleSource=await read('cloud/eitaa-auth.js');
const config=await read('cloud/config.js');
const worker=await read('worker/src/index.js');
const eitaaWorker=await read('worker/src/eitaa.js');
const adminWorker=await read('worker/src/supabase-admin.js');
const migration=await read('supabase/migrations/006_eitaa_accounts.sql');
const sw=await read('sw.js');

test('the browser never holds Eitaa or Supabase secrets', async()=>{
 const frontend=[index,authJs,moduleSource,config,await read('cloud/restore.js'),await read('cloud/arcade-auth.js')].join('\n');
 assert.doesNotMatch(frontend,/sb_secret_|service_role|SUPABASE_SERVICE_ROLE_KEY/);
 assert.doesNotMatch(frontend,/EITAA_BOT_TOKEN|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9/);
 assert.match(worker,/env\.EITAA_BOT_TOKEN/);
 assert.match(adminWorker,/env\.SUPABASE_SERVICE_ROLE_KEY/);
 assert.match(await read('worker/wrangler.toml'),/EITAA_BOT_TOKEN/,'deployment docs list the secret');
});

test('Eitaa SSO is wired from the hub and the cloud restore page', async()=>{
 assert.match(index,/<script type="module" src="cloud\/eitaa-auth\.js"><\/script>/);
 assert.match(await read('cloud/restore.js'),/await import\('\.\/eitaa-auth\.js'\)/);
 assert.match(sw,/cloud\/eitaa-auth\.js/);
 assert.match(moduleSource,/window\.Eitaa && window\.Eitaa\.WebApp/);
 assert.match(moduleSource,/app\.initData/);
 assert.doesNotMatch(moduleSource,/initDataUnsafe/,'unsafe data is never used for authentication');
 assert.doesNotMatch(moduleSource,/localStorage\.setItem\([^)]*initData/);
});

test('the Eitaa map is a server-only table with RLS and no client grants', ()=>{
 assert.match(migration,/create table if not exists public\.eitaa_accounts/);
 assert.match(migration,/eitaa_user_id bigint primary key/);
 assert.match(migration,/supabase_user_id uuid not null unique references auth\.users\(id\)/);
 assert.match(migration,/alter table public\.eitaa_accounts enable row level security/);
 assert.match(migration,/revoke all on public\.eitaa_accounts from public, anon, authenticated/);
 assert.doesNotMatch(migration,/create policy/,'no client policy is added');
});

test('the worker validates the signature and auth_date before any account work', async()=>{
 const route=worker.slice(worker.indexOf('async function handleEitaaLogin'),worker.indexOf('async function handleEitaaLink'));
 assert.ok(route.indexOf('validateInitData') < route.indexOf('findEitaaAccount'),'signature check comes first');
 assert.match(eitaaWorker,/reason: "expired"/);
 assert.match(eitaaWorker,/reason: "invalid_signature"/);
 assert.match(eitaaWorker,/reason: "auth_date_in_future"/);
 assert.match(eitaaWorker,/secureEqualHex/);
 assert.match(await read('worker/src/eitaa.js'),/charCodeAt\(i\) \^ b\.charCodeAt\(i\)/,'constant-time comparison');
});

test('the Eitaa welcome message is sent once and only with write permission', ()=>{
 const welcome=worker.slice(worker.indexOf('async function sendWelcomeMessage'),worker.indexOf('async function handleEitaaLogin'));
 assert.match(welcome,/if \(!profile\.allows_write_to_pm\) return \{ sent: false, reason: "no_permission" \}/);
 assert.match(worker,/if \(!account\.welcome_sent_at\)/);
 assert.match(worker,/welcome_sent_at: new Date\(\)\.toISOString\(\)/);
 assert.match(worker,/sendMessage/);
});

test('phone numbers, contacts and payment are not part of the sign-in flow', async()=>{
 const sources=[index,moduleSource,authJs,worker].join('\n');
 assert.doesNotMatch(sources,/requestContact|request_contact|contact_data|phone_number/i);
 assert.doesNotMatch(moduleSource,/openInvoice|openLink|payment/i);
});

test('the existing email/password and BackButton features are preserved', async()=>{
 assert.match(await read('cloud/arcade-auth.js'),/signInWithPassword/);
 assert.match(authJs,/signInWithPassword|auth\.signIn\(/);
 assert.match(authJs,/id="arkidAuthForm"/);
 assert.match(await read('eitaa-backbutton.js'),/BackButton/);
 assert.match(index,/developer\.eitaa\.com\/eitaa-web-app\.js/);
});

/* ───────── runtime behaviour of the browser module ───────── */

function stripModule(source){
 return source.replace(/^import\b[\s\S]*?;\s*$/gm,'').replace(/^export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/gm,'');
}

function sandbox({initData='auth_date=1&hash='+('a'.repeat(64)),session=true,login={ok:true,payload:{token_hash:'th',type:'magiclink',profile:{name:'بازیکن'}}},verifyError=null,link={ok:true,payload:{merged:true,snapshot:{copied:true}}},fetchThrows=false}={}){
 const calls=[];
 const state={
  window:{
   __ARKID_EITAA_WAIT_MS:0,
   dispatchEvent(){}
  }
 };
 state.window.window=state.window;
 state.window.Eitaa={WebApp:{initData}};
 const verifyCalls=[];
 const client={auth:{verifyOtp:async payload=>{verifyCalls.push(payload);return {error:verifyError}}}};
 const sessionValue=session?{access_token:'session-token',user:{id:'user-1',app_metadata:{provider:'email'}}}:null;
 state.window.ArkidAuth={
  getSession:async()=>({data:{session:sessionValue}}),
  getClient:()=>client
 };
 const context={
  window:state.window,
  API_BASE_URL:'https://api.example',
  isConfigured:()=>true,
  fetch:async(url,options={})=>{
   if(fetchThrows) throw Error('offline');
   calls.push({url,options,body:options.body?JSON.parse(options.body):null});
   const result=url.endsWith('/v1/eitaa/link')?link:login;
   return {ok:result.ok,status:result.ok?200:401,json:async()=>result.payload};
  },
  CustomEvent:class { constructor(type,init){this.type=type;this.detail=init?.detail} },
  setTimeout,clearTimeout,console,Promise,Date,JSON,Number,Object,Boolean,String,Error
 };
 vm.createContext(context);
 vm.runInContext(stripModule(moduleSource),context);
 return {window:state.window,calls,verifyCalls};
}

test('inside Eitaa without a session the module exchanges initData for a session', async()=>{
 const s=sandbox({session:false});
 await s.window.ArkidEitaaAuth.ready;
 assert.equal(s.window.ArkidEitaaAuth.state.status,'signed_in');
 assert.equal(s.calls.length,1);
 assert.equal(s.calls[0].url,'https://api.example/v1/eitaa/login');
 assert.ok(s.calls[0].body.initData.startsWith('auth_date='));
 assert.equal(s.calls[0].options.headers.Authorization,undefined,'login is unauthenticated by design');
 assert.equal(s.verifyCalls.length,1);
 assert.equal(s.verifyCalls[0].token_hash,'th');
 assert.equal(s.verifyCalls[0].type,'magiclink');
});

test('an existing Supabase session is never replaced automatically', async()=>{
 const s=sandbox({session:true});
 await s.window.ArkidEitaaAuth.ready;
 assert.equal(s.calls.length,0,'no login request when a session exists');
 assert.equal(s.window.ArkidEitaaAuth.state.status,'session_exists');
});

test('without the Eitaa SDK nothing is requested', async()=>{
 const s=sandbox({initData:''});
 await s.window.ArkidEitaaAuth.ready;
 assert.equal(s.calls.length,0);
 assert.equal(s.window.ArkidEitaaAuth.state.status,'no_sdk');
 assert.equal(s.window.ArkidEitaaAuth.canLink(),false);
});

test('a rejected initData leaves the user in the normal local mode', async()=>{
 const s=sandbox({session:false,login:{ok:false,payload:{error:'invalid_init_data',reason:'expired'}}});
 await s.window.ArkidEitaaAuth.ready;
 assert.equal(s.window.ArkidEitaaAuth.state.status,'failed');
 assert.equal(s.window.ArkidEitaaAuth.state.reason,'expired');
 assert.equal(s.verifyCalls.length,0,'no session exchange after rejection');
});

test('a network failure or failed session exchange never throws', async()=>{
 const offline=sandbox({session:false,fetchThrows:true});
 await offline.window.ArkidEitaaAuth.ready;
 assert.equal(offline.window.ArkidEitaaAuth.state.status,'failed');
 assert.equal(offline.window.ArkidEitaaAuth.state.reason,'network');

 const broken=sandbox({session:false,verifyError:Error('bad token')});
 await broken.window.ArkidEitaaAuth.ready;
 assert.equal(broken.window.ArkidEitaaAuth.state.status,'failed');
 assert.equal(broken.window.ArkidEitaaAuth.state.reason,'session_exchange_failed');
});

test('explicit linking sends the session token and reports the merge result', async()=>{
 const s=sandbox();
 await s.window.ArkidEitaaAuth.ready;
 const result=await s.window.ArkidEitaaAuth.link();
 assert.equal(result.ok,true);
 assert.equal(result.merged,true);
 assert.equal(result.snapshotCopied,true);
 const call=s.calls.find(entry=>entry.url.endsWith('/v1/eitaa/link'));
 assert.equal(call.options.headers.Authorization,'Bearer session-token');
 assert.equal(s.calls.every(entry=>entry.url.startsWith('https://api.example/')),true,'initData only goes to the Arkid worker');
});

test('linking without an e-mail session is refused by the client too', async()=>{
 const s=sandbox({session:false});
 await s.window.ArkidEitaaAuth.ready;
 const result=await s.window.ArkidEitaaAuth.link();
 assert.equal(result.ok,false);
 assert.equal(result.reason,'no_session');
});
