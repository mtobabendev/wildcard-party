import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const helper = readFileSync(new URL('../public/static/creator-entrance.js', import.meta.url),'utf8');
test('Creator intro is one shot, skippable, and fails open',()=>{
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
test('Stripagram direct and internal entry includes only Erica and Lucy',()=>{
 const src=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8');
 assert.match(src,/function isEntranceCreator\(who\)\{return who==='erica'\|\|who==='lucy'\}/);
 assert.match(src,/if\(isEntranceCreator\(requestedProfile\)\)openCreatorEntrance\(requestedProfile\)/);
 assert.match(src,/const entering=isEntranceCreator\(who\)&&\(person!==who\|\|view!=='profile'\)/);
 assert.match(src,/if\(entering\)openCreatorEntrance\(person\)/);
 assert.match(src,/if\(view==='profile'&&person===who\)return playCreatorEntrance/);
 assert.match(src,/https:\/\/www.wildcarddev.com\/static\/'\+who\+'-entrance.mp4/);
});