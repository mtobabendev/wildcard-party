import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const helper = readFileSync(new URL('../public/static/erica-entrance.js', import.meta.url),'utf8');
test('Erica intro is one shot, skippable, and fails open',()=>{
 assert.match(helper,/prefers-reduced-motion: reduce/);
 assert.match(helper,/tap.addEventListener\('click', finish\)/);
 assert.match(helper,/skip.addEventListener\('click', finish\)/);
 assert.match(helper,/video.addEventListener\('ended', finish\)/);
 assert.match(helper,/video.addEventListener\('error', finish\)/);
 assert.match(helper,/setTimeout\(finish, 4000\)/);
 assert.match(helper,/setTimeout\(finish, 15000\)/);
 assert.match(helper,/video.pause\(\); video.removeAttribute\('src'\); video.load\(\)/);
 assert.match(helper,/video.muted = true/);
 assert.doesNotMatch(helper,/video.loop\s*=/);
});
test('Stripagram direct profile links and internal profile navigation trigger Erica entrance only on entry',()=>{
 const src=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8');
 assert.match(src,/if\(requestedProfile==='erica'\)openEricaEntrance\(\)/);
 assert.match(src,/const entering=who==='erica'&&\(person!==who\|\|view!=='profile'\)/);
 assert.match(src,/if\(entering\)openEricaEntrance\(\)/);
 assert.match(src,/https:\/\/www.wildcarddev.com\/static\/erica-entrance.mp4/);
});
