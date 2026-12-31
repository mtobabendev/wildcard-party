import { databaseSql, partyDatabaseUrl } from './database-sql.js'
import { creatorLayoutFiles } from './creator-layout-files.js'
// Production release mode is changed only after an Owner-verified migration.
export const creatorLayoutMode=()=>process.env.VERCEL_ENV==='production'?'staging':process.env.PARTY_CREATOR_LAYOUT_FILES==='1'?'files':'database'
const filesEnabled=()=>creatorLayoutMode()==='files'
import { emptyContent } from '../src/afterhours/contentModel.js'
import { emptyStripagram, withKandyMirrorPost } from '../src/afterhours/stripagramModel.js'
let schema
function sqlClient() {
  if (!partyDatabaseUrl()) throw new Error('Database unavailable')
  return databaseSql(partyDatabaseUrl())
}
async function ready() {
  const sql=sqlClient()
  if (!schema) schema=sql`CREATE TABLE IF NOT EXISTS wildcard_creator_content (
    area varchar(16) PRIMARY KEY CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn')),
    revision integer NOT NULL DEFAULT 0, content jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`.catch(e=>{schema=null;throw e})
  await schema
  return sql
}
export async function readContent(area) {
  if(filesEnabled())return creatorLayoutFiles().read('afterhours',area)
  const sql=await ready()
  const [row]=await sql`SELECT revision, content FROM wildcard_creator_content WHERE area=${area}`
  return row || {revision:0,content:emptyContent()}
}
export async function saveContent(area, revision, content) {
  if(filesEnabled())return creatorLayoutFiles().save('afterhours',area,revision,content)
  if(creatorLayoutMode()==='staging')return null
  const sql=await ready()
  await sql`INSERT INTO wildcard_creator_content (area,content) VALUES (${area},${JSON.stringify(emptyContent())}::jsonb) ON CONFLICT (area) DO NOTHING`
  const [row]=await sql`UPDATE wildcard_creator_content SET revision=revision+1,content=${JSON.stringify(content)}::jsonb,updated_at=now()
    WHERE area=${area} AND revision=${revision} RETURNING revision,content`
  return row || null
}

let stripagramSchema
async function stripagramReady(){
 const sql=sqlClient()
 if(!stripagramSchema)stripagramSchema=sql`CREATE TABLE IF NOT EXISTS wildcard_stripagram_content (
   area varchar(16) PRIMARY KEY CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn')),
   revision integer NOT NULL DEFAULT 0, content jsonb NOT NULL,
   updated_at timestamptz NOT NULL DEFAULT now()
 )`.catch(e=>{stripagramSchema=null;throw e})
 await stripagramSchema
 return sql
}
export async function readStripagram(area){
 if(filesEnabled()){const row=await creatorLayoutFiles().read('stripagram',area);return area==='kandy'?{...row,content:withKandyMirrorPost(row.content)}:row}
 const sql=await stripagramReady()
 const [row]=await sql`SELECT revision,content FROM wildcard_stripagram_content WHERE area=${area}`
 if(!row)return {revision:0,content:emptyStripagram(area)}
 return area==='kandy'?{...row,content:withKandyMirrorPost(row.content)}:row
}
export async function saveStripagram(area,revision,content){
 if(filesEnabled())return creatorLayoutFiles().save('stripagram',area,revision,content)
 if(creatorLayoutMode()==='staging')return null
 const sql=await stripagramReady()
 await sql`INSERT INTO wildcard_stripagram_content(area,content) VALUES (${area},${JSON.stringify(emptyStripagram(area))}::jsonb) ON CONFLICT(area) DO NOTHING`
 const [row]=await sql`UPDATE wildcard_stripagram_content SET revision=revision+1,content=${JSON.stringify(content)}::jsonb,updated_at=now() WHERE area=${area} AND revision=${revision} RETURNING revision,content`
 return row||null
}


// Temporary migration operation. Read the original row, copy without replacing
// any destination, and verify the source did not change during the copy.
export async function seedCreatorLayout(surface,area){
 if(creatorLayoutMode()!=='staging'||!['afterhours','stripagram'].includes(surface))throw new Error('Layout migration unavailable.')
 const read=()=>surface==='stripagram'?readStripagram(area):readContent(area)
 const before=await read(), files=creatorLayoutFiles()
 const confirmed=await files.seed(surface,area,before), after=await read()
 const equal=(a,b)=>JSON.stringify({revision:a.revision,content:a.content})===JSON.stringify({revision:b.revision,content:b.content})
 if(!equal(before,confirmed)||!equal(before,after))throw new Error('Layout revision changed.')
 return {ok:true,revision:before.revision}
}
