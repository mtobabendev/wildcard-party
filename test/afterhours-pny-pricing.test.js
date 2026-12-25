import {test} from 'node:test'
import assert from 'node:assert/strict'
import {emptyContent,normalizeContent} from '../src/afterhours/contentModel.js'
import {emptyStripagram,normalizeStripagram,STRIPAGRAM_POST_DEFAULTS} from '../src/afterhours/stripagramModel.js'
const post={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',title:'Preview',body:'A preview.',mediaId:null,link:''}
test('optional PNY price survives owner content normalization and free defaults are unchanged',()=>{
 for(const [content,normalize,p] of [[emptyContent(),normalizeContent,post],[emptyStripagram('erica'),normalizeStripagram,{...post,...STRIPAGRAM_POST_DEFAULTS}]]){
  assert.equal(normalize({...content,posts:[p]},'erica').posts[0].pnyPrice,undefined)
  for(const price of [0,250,1000000])assert.equal(normalize({...content,posts:[{...p,pnyPrice:price}]},'erica').posts[0].pnyPrice,price)
  for(const price of [-1,1.5,'250',1000001,null])assert.equal(normalize({...content,posts:[{...p,pnyPrice:price}]},'erica'),null)
 }
})
