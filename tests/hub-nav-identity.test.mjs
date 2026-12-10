import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import vm from 'node:vm';

const root=new URL('../',import.meta.url);
const read=path=>readFile(new URL(path,root),'utf8');
const html=await read('index.html');
const identity=await read('arcade-identity.js');
const sw=await read('sw.js');
const css=await read('music-player.css');
const files=await readdir(root);
const pages=files.filter(n=>n.endsWith('.html')&&n!=='index.html');

test('the bottom navigation collapses to icons while scrolling down and expands on the way back up',()=>{
  assert.match(html,/\.bottom-nav\.nav-compact\{width:min\(296px/);
  assert.match(html,/\.bottom-nav\.nav-compact \.nav-item>span\{max-height:0;opacity:0/);
  assert.match(html,/\.nav-item>span\{display:block;max-height:14px;opacity:1/);
  assert.match(html,/transition:max-height \.3s/);
  assert.match(html,/transition:width \.34s/);
  assert.match(html,/@media \(prefers-reduced-motion:reduce\)\{\.bottom-nav/);
  // scroll direction logic
  assert.match(html,/nav\.classList\.toggle\('nav-compact', compact\)/);
  assert.match(html,/if \(y <= 60\) \{ lastY = y; apply\(false\); return; \}/);
  assert.match(html,/apply\(dy > 0\)/);
  assert.match(html,/\{ passive: true \}\);[\s\S]{0,200}nav\.addEventListener\('click'/);
});

test('every game page receives the hub player name and no longer asks for a name',async()=>{
  assert.match(identity,/var HUB_KEY = 'arcade_profile'/);
  assert.match(identity,/function readHubName\(\)/);
  assert.match(identity,/getElementById\('nameSave'\)/);
  assert.match(identity,/save\.click\(\)/);
  assert.match(identity,/new MutationObserver/);
  assert.match(identity,/setInterval\(check, 400\)/);
  assert.match(identity,/GAME_NAME_KEYS/);
  assert.doesNotMatch(identity,/\bfetch\s*\(|XMLHttpRequest|FormData/,'identity must stay local');
  for(const page of pages){
    const source=await read(page);
    assert.match(source,/arcade-identity\.js/,page+' must load the identity bridge');
  }
  assert.match(sw,/arcade-identity\.js/);
});

test('the identity bridge is verified against a fake hub profile',()=>{
  const sandbox={
    localStorage:{
      store:{arcade_profile:JSON.stringify({name:'سارا',xp:10})},
      getItem(k){return Object.prototype.hasOwnProperty.call(this.store,k)?this.store[k]:null;},
      setItem(k,v){this.store[k]=String(v);}
    },
    document:{
      readyState:'complete',
      getElementById:()=>null,
      addEventListener(){}
    },
    MutationObserver:class{observe(){}},
    setInterval:()=>0,
    Event:class{constructor(t){this.type=t;}},
    console
  };
  sandbox.window=sandbox;
  sandbox.globalThis=sandbox;
  vm.runInNewContext(identity,sandbox);
  assert.equal(sandbox.ArkidIdentity.name,'سارا');
  assert.equal(sandbox.localStorage.store.rr_last_name,'سارا');
  assert.equal(sandbox.localStorage.store.mp_last_name,'سارا');
});

test('the music button docks into the game toolbar as a minimal icon',async()=>{
  assert.match(css,/\.amp-fab-mini\{/);
  assert.match(css,/\.amp-fab-mini \.amp-fab-text\{display:none\}/);
  assert.match(css,/\.amp-panel-docked\{/);
  const music=await read('music-player.js');
  assert.match(music,/root\.ARKID_MUSIC_DOCK !== 'header'/);
  assert.match(music,/header\.insertBefore\(fab, spacer\)/);
  assert.match(music,/panel\.classList\.add\('amp-panel-docked'\)/);
  for(const page of pages){
    const source=await read(page);
    assert.match(source,/ARKID_MUSIC_DOCK/,'game pages opt into the docked toolbar button: '+page);
  }
});
