import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';

const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const html=await read('index.html');
const css=await read('open-world/open-world.css');
const page=await read('open-world/nightfall.html');
const sw=await read('sw.js');
const gameStat=await stat(new URL('../open-world/nightfall/game.html',import.meta.url));

test('open world is a separate category that does not alter the classic games list',()=>{
  assert.match(html,/<link rel="stylesheet" href="open-world\/open-world.css">/);
  const section=html.slice(html.indexOf('id="openWorldSection"'),html.indexOf('</section>',html.indexOf('id="openWorldSection"')));
  assert.match(section,/class="ow-card"/);
  assert.match(section,/open-world\/nightfall\.html/);
  assert.match(section,/assets\/open-world\/nightfall-cover\.jpg/);
  assert.ok(html.indexOf('id="openWorldSection"')>html.indexOf('id="grid"'),'open world sits beside the classic grid');
  assert.equal((html.match(/class="ow-card"/g)||[]).length,1,'one card so far, ready for more games');
  // the classic catalogue definition is untouched
  for(const id of ['snake','tetris','pacman','2048']) assert.match(html,new RegExp(`id: *'${id}'`));
  assert.match(css,/\.ow-grid\{/);
  assert.match(css,/@media \(max-width:760px\)/);
});

test('the nightfall wrapper isolates the untouched game in a lazy iframe with a real exit',()=>{
  assert.match(page,/<iframe id="owFrame"/);
  assert.doesNotMatch(page,/<iframe[^>]+\ssrc=/,'the 19MB game must load only on demand');
  assert.match(page,/frame\.src = GAME_SRC/);
  assert.ok(gameStat.size>18*1024*1024,'the original bundle is hosted unchanged');
  assert.match(page,/'nightfall\/game\.html'/);
  assert.match(page,/frame\.removeAttribute\('src'\)/,'closing releases the game memory');
  assert.match(page,/id="owClose"/);
  assert.match(page,/Escape/);
  assert.match(page,/href="\.\.\/index\.html"/,'always a visible way back to Arkid');
  assert.doesNotMatch(page,/آفلاین کامل|کاملاً آفلاین/,'no unverified offline promise');
});

test('nightfall is reachable from the hub and kept out of the offline precache',()=>{
  assert.match(sw,/open-world\/nightfall\.html/);
  assert.match(sw,/open-world\/open-world\.css/);
  assert.doesNotMatch(sw,/'open-world\/nightfall\/game\.html'/,'the giant file is never precached');
  assert.match(sw,/content-length/);
  assert.match(sw,/open-world\\\/nightfall\\\//,'runtime cache skips nightfall paths');
});
