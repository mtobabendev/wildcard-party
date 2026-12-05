import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('Party reuses contact assist outside Owner administration without eager video loading',()=>{
 const main=read('src/main.jsx'),router=read('src/components/PennyContactRouter.jsx')
 assert.match(main,/!isAccessAdmin && <PennyContactRouter/)
 assert.match(main,/https:\/\/www\.wildcarddev\.com\/static\/PennyContactAssistVideo\.webm/)
 assert.match(router,/preload="none"/)
 assert.match(router,/prefers-reduced-motion/)
 assert.match(router,/node.removeAttribute\('src'\)/)
 assert.match(router,/event.ctrlKey/)
 assert.match(router,/anchor.hasAttribute\('download'\)/)
 assert.match(router,/url.origin === 'https:\/\/party\.wildcarddev\.com'/)
 assert.match(router,/Skip animation & continue/)
})
