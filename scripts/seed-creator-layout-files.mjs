// Run only in an authorized server environment with existing Party configuration.
// Keep editing paused from the initial snapshot through the verified cutover.
import { readContent,readStripagram } from '../lib/creator-content.js'
import { creatorLayoutFiles } from '../lib/creator-layout-files.js'

const areas=['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn']
if(process.env.PARTY_CREATOR_LAYOUT_FILES==='1')throw new Error('Run before enabling file-backed layouts.')
const mode=process.argv[2]
if(!['seed','verify'].includes(mode))throw new Error('Choose seed or verify.')
const files=creatorLayoutFiles()
const sources=areas.flatMap(area=>[
  {surface:'afterhours',area,read:()=>readContent(area)},
  {surface:'stripagram',area,read:()=>readStripagram(area)}
])
const snapshot=await Promise.all(sources.map(async source=>({...source,row:await source.read()})))
const same=(a,b)=>JSON.stringify({revision:a.revision,content:a.content})===JSON.stringify({revision:b.revision,content:b.content})
for(const {surface,area,row} of snapshot){
  if(mode==='seed')await files.seed(surface,area,row)
  else if(!same(row,await files.read(surface,area)))throw new Error('File revision or content differs from database.')
}
for(const {surface,area,row,read} of snapshot){
  if(!same(row,await read())||!same(row,await files.read(surface,area)))throw new Error('Layout changed during migration; leave existing database configuration enabled.')
}
console.log('Verified all 20 creator layout files against source revisions and content. No database rows changed.')
