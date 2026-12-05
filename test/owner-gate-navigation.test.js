import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('Creator Manager is role-checked in both Messenger layouts',()=>{
 const s=readFileSync(new URL('../src/comms/Messenger.jsx',import.meta.url),'utf8');
 assert.match(s,/creatorAdminAccount === account.id && <a href="\/\?app=afterhours-admin" target=\{embedded \? "_blank" : undefined\} rel=\{embedded \? "noopener noreferrer" : undefined\}>Creator Manager<\/a>/);
 assert.match(s,/result.creatorAdmin === true/);
});
