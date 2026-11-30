import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import vm from 'node:vm';

const root=new URL('../',import.meta.url);
const read=file=>readFile(new URL(file,root),'utf8');
const module_=await read('eitaa-backbutton.js');
const index=await read('index.html');
const sw=await read('sw.js');
const games=['2048','arcade-runner','asteroids','breakout','flappy','game-runner','mushroom-killer','mushroom-platformer','pacman','pong','river-raid','snake','space-invaders','tetris','tictactoe'];
const SDK_URL='<script src="https://developer.eitaa.com/eitaa-web-app.js" defer></script>';

test('official Eitaa SDK is loaded from the documented URL in every page head',async()=>{
 for(const page of ['index.html',...games.map(g=>`${g}.html`)]){
  const html=await read(page);
  assert.ok(html.includes(SDK_URL),`${page} loads the official SDK`);
  const sdkAt=html.indexOf(SDK_URL),firstScript=html.indexOf('<script',html.indexOf('<head'));
  assert.equal(sdkAt,firstScript,`${page} loads the SDK before any other script`);
 }
 const files=await readdir(root);
 assert.equal(files.includes('eitaa-web-app.js'),false,'the SDK is never copied into the project');
});

test('shared back-button module is loaded by hub, all games and internal pages',async()=>{
 for(const page of ['index.html',...games.map(g=>`${g}.html`)]){
  const html=await read(page);
  assert.ok(html.includes('<script src="eitaa-backbutton.js" defer></script>'),page);
 }
 const restore=await read('cloud/restore.html');
 assert.ok(restore.includes(SDK_URL)&&restore.includes('<script src="../eitaa-backbutton.js" defer></script>'));
 assert.ok(sw.includes("'eitaa-backbutton.js'"),'offline cache includes the module');
});

test('the hub decides when the Eitaa back button is shown',()=>{
 assert.match(index,/function arkidCanGoBack\(\) \{\s*return !!\(modalStack\.length \|\| sideMenuOpen\);/);
 assert.match(index,/function arkidBackAction\(\) \{\s*if \(modalStack\.length\) \{ requestCloseModal\(modalStack\[modalStack\.length - 1\]\.id\); return; \}\s*if \(sideMenuOpen\) \{ closeSideMenu\(\); return; \}/);
 assert.match(index,/window\.arkidCanGoBack = arkidCanGoBack;/);
 assert.match(index,/window\.arkidBackAction = arkidBackAction;/);
 const overlay=index.slice(index.indexOf('function syncOverlayState()'),index.indexOf('function focusDialog('));
 assert.match(overlay,/window\.ArkidBackButton\?\.refresh\?\.\(\)/,'modals and side menu refresh the button');
 const tab=index.slice(index.indexOf('function setActiveTab(tab)'),index.indexOf('function arkidCanGoBack()'));
 assert.match(tab,/window\.ArkidBackButton\?\.refresh\?\.\(\)/,'tab changes refresh the button');
});

function sandbox(opts={}){
 const bb={isVisible:false,calls:[],handlers:[],show(){this.isVisible=true;this.calls.push('show')},hide(){this.isVisible=false;this.calls.push('hide')},onClick(cb){this.handlers.push(cb)}};
 const timers=[],intervals=[];
 const win={_listeners:{},addEventListener(type,fn){(this._listeners[type]=this._listeners[type]||[]).push(fn)}};
 const dialog=opts.dialog||null,link=opts.link||null;
 const document={readyState:'complete',_listeners:{},addEventListener(type,fn){(this._listeners[type]=this._listeners[type]||[]).push(fn)},querySelector(sel){if(sel==='dialog[open]')return dialog;if(String(sel).includes('index.html'))return link;return null}};
 const location={pathname:opts.path||'/',href:'http://example.test'+(opts.path||'/')};
 if(opts.sdk==='stub'){
  win.Eitaa={WebApp:{platform:'android'}};
 } else if(opts.sdk!==false){
  win.Eitaa={WebApp:{platform:'android',initData:'',BackButton:bb,onEvent(){},offEvent(){}}};
 }
 const context={window:win,document,location,console,setTimeout(fn){timers.push(fn);return timers.length},clearTimeout(){},setInterval(fn){intervals.push(fn);return intervals.length},clearInterval(){}};
 vm.createContext(context);
 vm.runInContext(module_,context);
 return {context,win,bb,location,timers,runTimers(){while(timers.length)timers.shift()()}};
}

test('without the Eitaa SDK nothing is called and nothing throws',()=>{
 const s=sandbox({sdk:false});
 assert.equal(s.win.ArkidBackButton.isAvailable(),false);
 assert.equal(s.win.ArkidBackButton.isVisible(),false);
 assert.equal(s.win.ArkidBackButton.refresh(),false);
 assert.equal(s.bb.calls.length,0);
});

test('an SDK stub without BackButton stays inert instead of failing',()=>{
 const s=sandbox({sdk:'stub'});
 assert.equal(s.win.ArkidBackButton.isAvailable(),false);
 assert.equal(s.win.ArkidBackButton.refresh(),false);
});

test('hub root hides the button and any internal level shows it again',()=>{
 const s=sandbox({path:'/'});
 assert.equal(s.win.ArkidBackButton.isAvailable(),true);
 assert.equal(s.bb.isVisible,false);
 assert.deepEqual(s.bb.calls,['hide']);
 s.win.arkidCanGoBack=()=>true;
 assert.equal(s.win.ArkidBackButton.refresh(),true);
 assert.equal(s.bb.isVisible,true);
 s.win.arkidCanGoBack=()=>false;
 s.win.ArkidBackButton.refresh();
 assert.equal(s.bb.isVisible,false);
});

test('a single click handler is registered and it runs the hub back action',()=>{
 const s=sandbox({path:'/'});
 let actions=0,open=true;
 s.win.arkidCanGoBack=()=>open;
 s.win.arkidBackAction=()=>{actions+=1;open=false};
 s.win.ArkidBackButton.refresh();
 assert.equal(s.bb.handlers.length,1);
 s.bb.handlers[0]();
 assert.equal(actions,1);
 s.runTimers();
 assert.equal(s.bb.isVisible,false,'closing the last level hides the button again');
 s.win.ArkidBackButton.refresh();
 assert.equal(s.bb.handlers.length,1,'refreshing never registers another handler');
 assert.equal(s.bb.calls.filter(c=>c==='show').length,1,'show is only sent when visibility changes');
});

test('loading the module twice never duplicates the SDK handler',()=>{
 const s=sandbox({path:'/'});
 vm.runInContext(module_,s.context);
 vm.runInContext(module_,s.context);
 assert.equal(s.bb.handlers.length,1);
});

test('inside a game page the button is visible and returns to the hub',()=>{
 const s=sandbox({path:'/snake.html',link:{href:'http://example.test/index.html'}});
 assert.equal(s.bb.isVisible,true);
 s.bb.handlers[0]();
 assert.equal(s.location.href,'http://example.test/index.html');
});

test('an open in-game dialog closes before leaving the game',()=>{
 let closed=0;
 const s=sandbox({path:'/tictactoe.html',dialog:{close(){closed+=1}},link:{href:'http://example.test/index.html'}});
 s.bb.handlers[0]();
 assert.equal(closed,1);
 assert.equal(s.location.href,'http://example.test/tictactoe.html','the page is not left yet');
});

test('every game and internal page offers a hub link for the fallback',async()=>{
 for(const name of games){
  const html=await read(`${name}.html`);
  assert.match(html,/href="\.?\/?index\.html"/,name);
 }
 assert.match(await read('cloud/restore.html'),/href="\.\.\/index\.html"/);
});
