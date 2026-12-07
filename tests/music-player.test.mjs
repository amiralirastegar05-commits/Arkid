import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const root=new URL('../',import.meta.url);
const read=path=>readFile(new URL(path,root),'utf8');
const player=await read('music-player.js');
const css=await read('music-player.css');
const html=await read('index.html');
const sw=await read('sw.js');
const nightfall=await read('open-world/nightfall.html');
const files=await readdir(root);
const pages=files.filter(name=>name.endsWith('.html')&&name!=='index.html');

test('music files stay on the device: no upload endpoints and no stored blob URLs',()=>{
  assert.doesNotMatch(player,/\bfetch\s*\(/);
  assert.doesNotMatch(player,/XMLHttpRequest|FormData|navigator\.sendBeacon/);
  assert.doesNotMatch(player,/supabase\.(?:from|storage|functions)/i,'music must never reach Supabase');
  assert.match(player,/URL\.createObjectURL/);
  assert.match(player,/URL\.revokeObjectURL/);
  const storageWrites=[...player.matchAll(/localStorage\.setItem\(([^,]+),/g)].map(m=>m[1]);
  assert.deepEqual(storageWrites,['VOLUME_KEY'],'only the volume pref may be persisted');
  assert.match(player,/localStorage\.setItem\(VOLUME_KEY/);
  assert.doesNotMatch(player,/localStorage\.setItem\([^)]*url/i);
  assert.match(player,/accept="audio\/\*/);
  assert.match(player,/audio\.addEventListener\('ended'/);
});

test('player offers the full control set and supports the common formats',()=>{
  for(const action of ['play','prev','next','shuffle','repeat','close','clear']) assert.match(player,new RegExp(`data-amp="${action}"`),action);
  assert.match(player,/id="ampSeek"/);
  assert.match(player,/id="ampVolume"/);
  assert.match(player,/id="ampName"/);
  assert.match(player,/id="ampList"/);
  assert.match(player,/canPlayType/);
  assert.match(player,/repeatOne/);
  assert.match(player,/state\.shuffle/);
  assert.match(css,/\.amp-fab\{/);
  assert.match(css,/@media \(max-width:520px\)/);
  assert.match(css,/prefers-reduced-motion/);
});

test('the player is loaded on the hub and on every game page without touching game logic',async()=>{
  assert.match(html,/<link rel="stylesheet" href="music-player.css">/);
  assert.match(html,/<script src="music-player.js" defer><\/script>/);
  for(const page of pages){
    const source=await read(page);
    assert.match(source,/music-player\.css/,page+' needs the player styles');
    assert.match(source,/music-player\.js/,page+' needs the player script');
  }
  assert.match(nightfall,/\.\.\/music-player\.css/);
  assert.match(nightfall,/\.\.\/music-player\.js/);
});

test('the service worker caches the player but never the 19MB game file',()=>{
  assert.match(sw,/music-player\.js/);
  assert.match(sw,/music-player\.css/);
  assert.match(sw,/open-world\/nightfall\/,'?|tooBig/);
  assert.doesNotMatch(sw,/open-world\/nightfall\/game\.html'\s*,/,'the giant bundle must not be precached');
});
