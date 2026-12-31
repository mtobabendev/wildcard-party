import { databaseSql,partyDatabaseUrl } from './database-sql.js'
import { AFTER_HOURS_AREAS } from './afterhours-access.js'
const sqlFor=()=>databaseSql(partyDatabaseUrl())
let schema
// Transactional PennyCoin prices belong with the wallet, not the media manifest.
export async function ensurePriceSchema(){
 const sql=sqlFor()
 if(!schema)schema=(async()=>{
  await sql`CREATE TABLE IF NOT EXISTS wildcard_pny_media_prices (
   area varchar(16) PRIMARY KEY, prices jsonb NOT NULL DEFAULT '{}'::jsonb,
   CHECK (jsonb_typeof(prices)='object')
  )`
  // No public client or Supabase REST role may read the wallet price ledger.
  // The existing server-side SQL role is the only intended reader/writer.
  await sql`ALTER TABLE wildcard_pny_media_prices ENABLE ROW LEVEL SECURITY`
  await sql`REVOKE ALL ON TABLE wildcard_pny_media_prices FROM PUBLIC`
  await sql`DO $$ BEGIN
   IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON TABLE wildcard_pny_media_prices FROM anon;
   END IF;
   IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON TABLE wildcard_pny_media_prices FROM authenticated;
   END IF;
  END $$`
 })().catch(e=>{schema=null;throw e})
 await schema
 return sql
}
export async function seedPriceLedger(source){
 const sql=await ensurePriceSchema()
 for(const area of AFTER_HOURS_AREAS){
  const expected=Object.fromEntries(source.filter(r=>r.area===area&&r.state==='ready'&&Number(r.pny_price)>0).map(r=>[r.id,Number(r.pny_price)]))
  await sql`INSERT INTO wildcard_pny_media_prices(area,prices) VALUES (${area},${JSON.stringify(expected)}::jsonb) ON CONFLICT(area) DO NOTHING`
  const [row]=await sql`SELECT prices FROM wildcard_pny_media_prices WHERE area=${area}`
  const normalize=o=>JSON.stringify(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)))
  if(!row||normalize(row.prices)!==normalize(expected))throw Error('Existing price ledger does not match source.')
 }
}
export async function pricesForArea(area){
 const sql=sqlFor()
 const [row]=await sql`SELECT prices FROM wildcard_pny_media_prices WHERE area=${area}`
 if(!row||!row.prices||Object.values(row.prices).some(p=>!Number.isSafeInteger(p)||p< -1||p>1000000))throw Error('Private media prices unavailable.')
 return row.prices
}
export async function assignMediaPrices(area,items){
 const sql=sqlFor()
 const changes=Object.fromEntries(items.map(x=>[x.id,x.price]))
 // One area row protects an atomic multi-file price assignment. A tombstone
 // wins a concurrent removal; an assignment cannot resurrect it.
 const rows=await sql`UPDATE wildcard_pny_media_prices SET prices=prices||${JSON.stringify(changes)}::jsonb
  WHERE area=${area} AND NOT EXISTS (
   SELECT 1 FROM jsonb_object_keys(${JSON.stringify(changes)}::jsonb) AS ids(id) WHERE (prices->>ids.id)::integer=-1
  ) RETURNING area`
 return rows.length===1
}
export async function tombstoneMediaPrice(area,id){
 const sql=sqlFor()
 const rows=await sql`UPDATE wildcard_pny_media_prices SET prices=prices||jsonb_build_object(${id}::text,-1)
  WHERE area=${area} RETURNING area`
 return rows.length===1
}
