import { mediaCatalogFiles } from './media-catalog-files.js'
import { mediaFilesEnabled,requireMediaCatalogWritable } from './media-catalog-mode.js'
import { pricesForArea,assignMediaPrices } from './pny-media-prices.js'
import { databaseSql, partyDatabaseUrl } from './database-sql.js'
import { ensureMediaSchema } from './afterhours-media.js'
import { validAccountId, validArea } from './afterhours-access.js'
import { openWalletStore } from './pny-wallet-store.js'
export const MAX_PRICE=1000000, MAX_ITEMS=100
export function contentIds(value){
 if(!Array.isArray(value)||!value.length||value.length>MAX_ITEMS)return null
 const ids=value.map(validAccountId)
 return ids.every(Boolean)&&new Set(ids).size===ids.length?ids.sort():null
}
export const validPrice=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX_PRICE
export function allocatePrice(ids,total){
 if(!contentIds(ids)||!validPrice(total)||(total>0&&total<ids.length))return null
 const base=Math.floor(total/ids.length),extra=total%ids.length
 return [...ids].sort().map((id,i)=>({id,price:base+(i<extra?1:0)}))
}
export function quoteContent(rows,ids,owned){
 const byId=new Map(rows.map(row=>[row.id,row]))
 if(ids.some(id=>!byId.has(id)))return null
 const items=ids.filter(id=>!owned.has(id)).map(id=>({id,price:Number(byId.get(id).pny_price)}))
 if(items.some(item=>!validPrice(item.price)||item.price===0))return null
 return {items,cost:items.reduce((sum,item)=>sum+item.price,0)}
}
export function settleContent(wallet,cost){
 if(!Number.isSafeInteger(cost)||cost<=0||!Number.isSafeInteger(wallet.balance)||wallet.balance<cost)return null
 const balance=wallet.balance-cost
 return {...wallet,balance,history:[{game:'Content unlock',time:Date.now(),wager:cost,payout:0,balance},...(wallet.history||[])].slice(0,30)}
}
const sqlFor=()=>databaseSql(partyDatabaseUrl())
export async function ownedContent(accountId){
 const store=await openWalletStore()
 return new Set(await store.ownedContent(accountId))
}
export async function hasContentUnlock(accountId,id){
 return (await ownedContent(accountId)).has(id)
}
export async function priceItems(area,ids){
 if(mediaFilesEnabled()){
  const requested=new Set(ids),prices=await pricesForArea(area)
  return (await mediaCatalogFiles().ready(area)).filter(r=>requested.has(r.id)&&prices[r.id]!==-1&&/^(image|video)\//.test(r.content_type)).map(r=>({id:r.id,pny_price:prices[r.id]||0}))
 }
 await ensureMediaSchema()
 const sql=sqlFor()
 return sql`SELECT id,pny_price FROM wildcard_afterhours_media
 WHERE area=${area} AND state='ready' AND (content_type LIKE 'image/%' OR content_type LIKE 'video/%')
 AND id IN (SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`
}
export async function setContentPrices(area,items){
 requireMediaCatalogWritable()
 if(!validArea(area)||!Array.isArray(items)||!items.length||items.length>MAX_ITEMS||
 !contentIds(items.map(x=>x.id))||items.some(x=>!validPrice(x.price)))return false
 if(mediaFilesEnabled()){
  const ready=new Set((await mediaCatalogFiles().ready(area)).filter(r=>/^(image|video)\//.test(r.content_type)).map(r=>r.id))
  if(items.some(x=>!ready.has(x.id)))return false
  return assignMediaPrices(area,items)
 }
 await ensureMediaSchema()
 const sql=sqlFor()
 const rows=await sql`WITH selected AS MATERIALIZED (
   SELECT m.id, incoming.price FROM wildcard_afterhours_media m
   JOIN jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS incoming(id uuid, price integer) ON incoming.id=m.id
   WHERE m.area=${area} AND m.state='ready' AND (m.content_type LIKE 'image/%' OR m.content_type LIKE 'video/%')
   FOR UPDATE OF m
 ) UPDATE wildcard_afterhours_media m SET pny_price=selected.price FROM selected
 WHERE m.id=selected.id AND (SELECT count(*) FROM selected)=${items.length} RETURNING m.id`
 return rows.length===items.length
}
export async function collectionItems(accountId,owned){
 if(!owned.size)return []
 if(mediaFilesEnabled()){
  const sql=sqlFor()
  const grants=await sql`SELECT g.area FROM wildcard_afterhours_grants g
   JOIN party_social.creator_subscriptions s ON s.area=g.area AND s.account_id=g.account_id AND s.active
   WHERE g.account_id=${accountId}::uuid`
  const granted=new Set(grants.map(r=>r.area)),prices=new Map()
  for(const area of granted)prices.set(area,await pricesForArea(area))
  return (await mediaCatalogFiles().ready()).filter(r=>granted.has(r.area)&&owned.has(r.id)&&prices.get(r.area)?.[r.id]!==-1)
   .sort((a,b)=>a.area.localeCompare(b.area)).map(r=>({id:r.id,area:r.area,type:r.content_type,collection:r.collection_override,name:r.display_name}))
 }
 await ensureMediaSchema()
 const sql=sqlFor()
 const rows=await sql`SELECT m.id,m.area,m.content_type,m.collection_override,m.display_name
 FROM wildcard_afterhours_media m JOIN wildcard_afterhours_grants g ON g.area=m.area AND g.account_id=${accountId}::uuid
 JOIN party_social.creator_subscriptions s ON s.area=g.area AND s.account_id=g.account_id AND s.active
 WHERE m.state='ready' AND m.id IN (SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify([...owned])}::jsonb))
 ORDER BY m.area,m.created_at DESC,m.id DESC`
 return rows.map(r=>({id:r.id,area:r.area,type:r.content_type,collection:r.collection_override,name:r.display_name}))
}


