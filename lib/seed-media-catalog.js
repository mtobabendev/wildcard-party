import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {ensureMediaSchema} from './afterhours-media.js'
import {mediaCatalogMode} from './media-catalog-mode.js'
import {mediaCatalogFiles} from './media-catalog-files.js'
import {seedPriceLedger} from './pny-media-prices.js'

// Migration only. The source stays authoritative until a separate release;
// neither media objects nor the original catalog are deleted.
export async function seedMediaCatalog(){
 if(mediaCatalogMode()!=='staging')throw Error('Media migration not active.')
 await ensureMediaSchema()
 const sql=databaseSql(partyDatabaseUrl())
 const read=()=>sql`SELECT id,area,state,byte_size,pny_price,created_at,storage_key,uploaded_by,content_type,display_name,collection_override,
  encode(thumbnail_webp,'base64') AS thumbnail_webp_base64
  FROM wildcard_afterhours_media ORDER BY id`
 const before=await read()
 if(!before.length)throw Error('Source catalog unexpectedly empty.')
 const file=await mediaCatalogFiles().seed(before)
 await seedPriceLedger(before)
 const after=await read()
 if(JSON.stringify(before)!==JSON.stringify(after)||file.content.records.length!==before.length)throw Error('Source changed during catalog copy.')
 return {ok:true,total:before.length,ready:before.filter(row=>row.state==='ready').length,
  pending:before.filter(row=>row.state==='pending').length,previews:before.filter(row=>row.thumbnail_webp_base64).length,
  priced:before.filter(row=>Number(row.pny_price)>0).length}
}
