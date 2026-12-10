import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../mushroom-platformer.html',import.meta.url),'utf8');

/* تابع‌های خالص را از دل فایل بازی بیرون می‌کشیم و در سندباکس اجرا می‌کنیم */
const genStart=source.indexOf('function mulberry32');
const generator=source.slice(genStart,source.indexOf('/* تصادف',genStart));
const rollStart=source.indexOf('function rollBlockContents');
const roller=source.slice(rollStart,source.indexOf('function ',rollStart+10));
const sandbox={};
sandbox.window=sandbox;
vm.runInNewContext('const POWER_TYPES=["mushroom","star","feather","clock"];\n'+generator+'\n'+roller+'\nglobalThis.roll=rollBlockContents;globalThis.seed=mulberry32;',sandbox);

test('lucky blocks roll every kind of prize, including empty ones',()=>{
  assert.equal(typeof sandbox.roll,'function');
  const r=sandbox.seed(1234);
  const seen={};
  for(let i=0;i<4000;i++){
    const value=sandbox.roll(r);
    seen[value]=(seen[value]||0)+1;
  }
  for(const kind of ['empty','coin','coins','gem','life']) assert.ok(seen[kind]>0,kind+' must be reachable');
  for(const power of ['mushroom','star','feather','clock']) assert.ok(seen[power]>0,power+' must be reachable');
  const total=Object.values(seen).reduce((a,b)=>a+b,0);
  assert.ok(seen.empty/total>0.12&&seen.empty/total<0.36,'empty should be a real but not dominant outcome');
  assert.ok(seen.coin/total>0.15,'coins stay common');
});

test('a level row can hold one or two question blocks, each with its own content',()=>{
  assert.match(source,/const blockCount = Math\.min\(n, r\(\) < 0\.4 \? 2 : 1\)/);
  assert.match(source,/const slots = new Set\(\);/);
  assert.match(source,/contents: isBlock \? rollBlockContents\(r\) : 'coin'/);
});

test('bumping a block pays out every content type',()=>{
  const bump=source.slice(source.indexOf('function bumpBlock'),source.indexOf('function collectCoin'));
  for(const kind of ["'coin'","'coins'","'gem'","'life'","'empty'"]) assert.ok(bump.includes(kind),kind+' handled in bumpBlock');
  assert.match(bump,/for \(let k = 0; k < 3; k\+\+\) collectCoin/);
  assert.match(bump,/wl\.lives\+\+/);
  assert.match(bump,/floatText\(wl, cx, top, 'پوچ!'/);
  assert.match(bump,/Snd\.bump\(\)/, 'empty blocks still make the bump sound');
});
