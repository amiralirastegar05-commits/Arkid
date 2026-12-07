import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const html=await read('index.html');
const pixel=await read('pixel-avatar.js');
const studio=await read('avatar-studio.js');
const studioCss=await read('avatar-studio.css');
const migration=await read('supabase/migrations/007_profile_avatar.sql');
const auth=await read('cloud/arcade-auth.js');
const authUi=await read('auth.js');
const sw=await read('sw.js');

function loadPixel(){
  const sandbox={window:{}};
  sandbox.globalThis=sandbox;
  sandbox.window=sandbox;
  vm.runInNewContext(pixel,sandbox);
  return sandbox.ArkidPixelAvatar;
}

test('pixel avatar generator is self-contained pixel art with a normalized option set',()=>{
  const api=loadPixel();
  assert.ok(api,'module must expose ArkidPixelAvatar');
  for(const field of ['skin','face','eyes','brows','mouth','hair','hairColor','outfit','outfitColor','accessory']){
    assert.ok(Array.isArray(api.CATALOG[field])&&api.CATALOG[field].length>=4,field+' needs at least four options');
  }
  const cfg=api.normalize({face:'oval',hair:'short',outfit:'hoodie',accessory:'none',skin:'sand',hairColor:'midnight',outfitColor:'teal',eyes:'round',brows:'soft',mouth:'smile'});
  assert.equal(cfg.face,'oval');
  assert.equal(api.normalize({face:'nope',hair:42}).face,api.DEFAULT.face);
  const svg=api.renderSVG(cfg,{size:64});
  assert.match(svg,/viewBox="0 0 16 16"/);
  assert.match(svg,/shape-rendering="crispEdges"/);
  assert.doesNotMatch(svg,/(?:src|href)="https?:/,'avatar must not reference remote assets');
  assert.doesNotMatch(svg,/url\(/,'no external paint servers');
  assert.doesNotMatch(svg,/<image/i,'avatar is drawn with shapes only');
  assert.equal(api.renderSVG(cfg,{size:64}),svg,'same config renders identically');
  assert.notEqual(api.renderSVG({...cfg,hair:'mohawk'}),svg,'changing hair changes the art');
  assert.ok(api.hash(cfg).length>=4);
  assert.match(api.label(cfg),/\S/);
});

test('avatar studio never uploads or fetches; it only stores the small config',()=>{
  assert.doesNotMatch(studio,/\bfetch\s*\(/);
  assert.doesNotMatch(studio,/XMLHttpRequest|FormData|WebSocket|navigator\.sendBeacon/);
  assert.doesNotMatch(studio,/<input[^>]+type="file"/,'no file uploads in the avatar studio');
  assert.match(studio,/localStorage\.setItem\(KEY/);
  assert.match(studio,/arcade_avatar_custom_v1/);
  assert.match(studio,/ArkidAuth\.saveAvatar|auth\.saveAvatar/);
  assert.match(studio,/arkid-avatar-change/);
  assert.match(studio,/root\.ArkidAvatarStudio/);
});

test('the studio is reachable from the existing avatar modal without touching classic avatars',()=>{
  assert.match(html,/<link rel="stylesheet" href="avatar-studio.css">/);
  assert.match(html,/<script src="pixel-avatar.js"><\/script>/);
  assert.match(html,/<script src="avatar-studio.js"><\/script>/);
  assert.match(html,/id="openAvatarStudio"/);
  assert.match(html,/id="avatarGrid"/,'classic avatar grid stays');
  assert.match(html,/SECRET_AVATARS|ALL_AVATARS/,'unlockable classic avatars stay');
  assert.match(html,/openAvatarModal/);
  assert.match(html,/ArkidAvatarStudio\.open\(\)/);
  assert.match(studioCss,/\.avs-sheet\{/);
  assert.match(studioCss,/@media \(max-width:520px\)/);
});

test('custom avatars paint everywhere the classic avatar appears and clear on preset selection',()=>{
  assert.match(html,/const CUSTOM_AVATAR_KEY = 'arcade_avatar_custom_v1'/);
  assert.match(html,/function getCustomAvatar\(\)/);
  assert.match(html,/function paintAvatar\(el, index\)[\s\S]{0,400}getCustomAvatar\(\)/);
  assert.match(html,/function clearCustomAvatar\(syncCloud\)/);
  assert.match(html,/clearCustomAvatar\(true\);\s*const p = getProfile\(\); p\.avatar = index/,'choosing a preset drops the custom avatar');
  assert.match(html,/data-au-rank-avatar/,'leaderboard shows the player avatar');
  assert.match(html,/window\.arkidPaintAvatar/);
  assert.match(html,/PROFILE|profileAvatar/);
  assert.match(html,/getAvatarImage[\s\S]{0,300}ArkidPixelAvatar\.renderSVG/,'share card uses the custom avatar');
  assert.match(authUi,/id="arkidAuthAvatar"/,'account panel shows the avatar');
  assert.match(authUi,/arkidPaintAvatar/);
});

test('avatar cloud sync is validated, silent when the migration is pending, and schema is safe',()=>{
  assert.match(auth,/async saveAvatar\(config\)/);
  assert.match(auth,/async getAvatar\(\)/);
  assert.match(auth,/sanitizeAvatar\(config\)/);
  assert.match(auth,/migration_pending/);
  assert.match(auth,/\[A-Za-z0-9_-\]\{1,16\}/,'only short ids can be stored');
  assert.match(migration,/add column if not exists avatar_config jsonb/);
  assert.match(migration,/profiles_avatar_config_shape/);
  assert.match(migration,/jsonb_typeof\(avatar_config\) = 'object'/);
  assert.doesNotMatch(migration,/drop table|delete from|truncate/i);
  assert.match(sw,/pixel-avatar\.js/);
  assert.match(sw,/avatar-studio\.js/);
  assert.match(sw,/avatar-studio\.css/);
});
