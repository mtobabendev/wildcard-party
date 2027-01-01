import test from 'node:test'
import assert from 'node:assert/strict'
import {stripagramPostRef,isPublicStripagramPost,engagementAction,REEL_REACTIONS} from '../lib/stripagram-engagement-model.js'
const id='e1fc7255-afd5-4b4e-a7dc-52f3435490b9'
test('published post identity is exact, demo IDs never become persisted posts',()=>{
 assert.deepEqual(stripagramPostRef('erica',id),{area:'erica',id})
 assert.equal(isPublicStripagramPost('erica',id),true)
 assert.equal(isPublicStripagramPost('lucy',id),false)
 assert.equal(isPublicStripagramPost('annie','1e9ed3c9-9707-40d1-92d1-056d3367e28c'),true)
 assert.equal(isPublicStripagramPost('jenna','b6645151-03f4-4b23-85df-13a9553c907f'),true)
 assert.equal(isPublicStripagramPost('beth','b6645151-03f4-4b23-85df-13a9553c907f'),false)
 assert.equal(isPublicStripagramPost('erica','1e9ed3c9-9707-40d1-92d1-056d3367e28c'),false)
 assert.equal(isPublicStripagramPost('ashley','91ec9f6e-b44a-4d61-98bc-25fe28189afd'),true)
 assert.equal(isPublicStripagramPost('beth','63e22a6a-2be3-4340-8be1-6efde449e03d'),true)
 assert.equal(isPublicStripagramPost('beth','91ec9f6e-b44a-4d61-98bc-25fe28189afd'),false)
 assert.equal(isPublicStripagramPost('ashley','63e22a6a-2be3-4340-8be1-6efde449e03d'),false)
 assert.equal(stripagramPostRef('erica','ig-C7chci0BxcH').id,'ig-C7chci0BxcH')
 assert.equal(stripagramPostRef('lucy','ig-C7chci0BxcH'),null)
 assert.equal(stripagramPostRef('erica','ig-DffBvejhqOM'),null)
 assert.equal(isPublicStripagramPost('erica','ig-DffBvejhqOM'),false)
 assert.equal(stripagramPostRef('penny','lights'),null)
 assert.equal(stripagramPostRef('not-creator',id),null)
})
test('all eight approved reactions, comment limits and explicit deletion',()=>{
 for(const value of REEL_REACTIONS)assert.deepEqual(engagementAction({action:'reaction',value}),{action:'reaction',value})
 assert.deepEqual(engagementAction({action:'reaction',value:null}),{action:'reaction',value:null})
 assert.equal(engagementAction({action:'reaction',value:'bogus'}),null)
 assert.deepEqual(engagementAction({action:'comment',clientId:id,body:'  hello  '}),{action:'comment',clientId:id,body:'hello'})
 assert.equal(engagementAction({action:'comment',clientId:id,body:'x'.repeat(241)}),null)
 assert.equal(engagementAction({action:'comment',clientId:'no',body:'a'}),null)
 assert.deepEqual(engagementAction({action:'delete',commentId:id}),{action:'delete',commentId:id})
})
