import { mediaFilesEnabled } from './media-catalog-mode.js'
import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {ensureIdentitySchema} from './auth-db.js'

let schemaPromise
const sqlFor=()=>databaseSql(partyDatabaseUrl())
export async function ensureWalletSchema(){
 if(!schemaPromise)schemaPromise=(async()=>{
  await ensureIdentitySchema()
  const sql=sqlFor()
  await sql`CREATE TABLE IF NOT EXISTS wildcard_pny_wallets (
   account_id uuid PRIMARY KEY REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
   version integer NOT NULL DEFAULT 0 CHECK(version>=0),
   state jsonb NOT NULL DEFAULT '{"balance":6666,"history":[],"craps":null}'::jsonb,
   updated_at timestamptz NOT NULL DEFAULT now()
  )`
  await sql`CREATE TABLE IF NOT EXISTS wildcard_pny_actions (
   account_id uuid NOT NULL REFERENCES wildcard_pny_wallets(account_id) ON DELETE CASCADE,
   request_id uuid NOT NULL,
   version integer NOT NULL CHECK(version>0),
   action jsonb NOT NULL,
   result jsonb NOT NULL,
   state jsonb NOT NULL,
   created_at timestamptz NOT NULL DEFAULT now(),
   PRIMARY KEY(account_id,request_id), UNIQUE(account_id,version)
  )`
 })().catch(error=>{schemaPromise=null;throw error})
 return schemaPromise
}
export function walletStore(sql){
 return {
  async accountExists(id){
   const [row]=await sql`SELECT id FROM wildcard_accounts WHERE id=${id}::uuid`
   return Boolean(row)
  },
  async get(id){
   await sql`INSERT INTO wildcard_pny_wallets(account_id) VALUES(${id}::uuid) ON CONFLICT(account_id) DO NOTHING`
   const [row]=await sql`SELECT version,state FROM wildcard_pny_wallets WHERE account_id=${id}::uuid`
   return row
  },
  async find(id,requestId){
   const [row]=await sql`SELECT version,action,result FROM wildcard_pny_actions WHERE account_id=${id}::uuid AND request_id=${requestId}::uuid`
   return row
  },
  async commit(id,version,requestId,action,result,state){
   // Both update and receipt commit atomically; no client balance or payout is accepted.
   const [row]=await sql`WITH changed AS (
    UPDATE wildcard_pny_wallets SET state=${JSON.stringify(state)}::jsonb, version=version+1, updated_at=now()
    WHERE account_id=${id}::uuid AND version=${version}
    AND NOT EXISTS (SELECT 1 FROM wildcard_pny_actions WHERE account_id=${id}::uuid AND request_id=${requestId}::uuid)
    RETURNING account_id,version,state
   ), receipt AS (
    INSERT INTO wildcard_pny_actions(account_id,request_id,version,action,result,state)
    SELECT account_id,${requestId}::uuid,version,${JSON.stringify(action)}::jsonb,${JSON.stringify(result)}::jsonb,jsonb_build_object('balance',state->'balance','craps',state->'craps','crapsTable',state->'crapsTable') FROM changed
    RETURNING version,result
   ) SELECT changed.version,changed.state,receipt.result FROM changed JOIN receipt USING(version)`
   return row
  },
  // Existing wallet receipts are durable entitlements, not browser flags.
  async ownedContent(id){
   const rows=await sql`SELECT DISTINCT jsonb_array_elements_text(result->'mediaIds') AS id
     FROM wildcard_pny_actions WHERE account_id=${id}::uuid AND action->>'game'='content-unlock'`
   return rows.map(row=>row.id)
  },
  async commitContent(id,version,requestId,action,result,state,items){
   if(mediaFilesEnabled()){
   const [row]=await sql`WITH locked_prices AS MATERIALIZED (
     SELECT prices FROM wildcard_pny_media_prices WHERE area=${action.area} FOR SHARE
    ), priced AS MATERIALIZED (
     SELECT selected.id FROM locked_prices p
     CROSS JOIN jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS selected(id uuid, price integer)
     WHERE selected.price>0 AND (p.prices->>selected.id::text)::integer=selected.price
    ), membership AS MATERIALIZED (
     SELECT g.account_id FROM wildcard_afterhours_grants g JOIN party_social.creator_subscriptions s ON s.account_id=g.account_id AND s.area=g.area AND s.active WHERE g.account_id=${id}::uuid AND g.area=${action.area} FOR SHARE OF g,s
    ), changed AS (
     UPDATE wildcard_pny_wallets SET state=${JSON.stringify(state)}::jsonb, version=version+1, updated_at=now()
     WHERE account_id=${id}::uuid AND version=${version}
     AND (SELECT count(*) FROM priced)=${items.length}
     AND EXISTS (SELECT 1 FROM membership)
     AND NOT EXISTS (SELECT 1 FROM wildcard_pny_actions WHERE account_id=${id}::uuid AND request_id=${requestId}::uuid)
     AND NOT EXISTS (
       SELECT 1 FROM wildcard_pny_actions a CROSS JOIN priced p
       WHERE a.account_id=${id}::uuid AND a.action->>'game'='content-unlock' AND a.result->'mediaIds' ? p.id::text
     )
     RETURNING account_id,version,state
    ), receipt AS (
     INSERT INTO wildcard_pny_actions(account_id,request_id,version,action,result,state)
     SELECT account_id,${requestId}::uuid,version,${JSON.stringify(action)}::jsonb,${JSON.stringify(result)}::jsonb,
       jsonb_build_object('balance',state->'balance','craps',state->'craps','crapsTable',state->'crapsTable') FROM changed
     RETURNING version,result
    ) SELECT changed.version,changed.state,receipt.result FROM changed JOIN receipt USING(version)`
    return row
   }
   const [row]=await sql`WITH priced AS MATERIALIZED (
     SELECT m.id FROM wildcard_afterhours_media m
     JOIN jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS selected(id uuid, price integer)
       ON selected.id=m.id AND selected.price=m.pny_price
     WHERE m.area=${action.area} AND m.state='ready' AND m.pny_price>0
       AND (m.content_type LIKE 'image/%' OR m.content_type LIKE 'video/%')
     FOR SHARE OF m
    ), membership AS MATERIALIZED (
     SELECT g.account_id FROM wildcard_afterhours_grants g JOIN party_social.creator_subscriptions s ON s.account_id=g.account_id AND s.area=g.area AND s.active WHERE g.account_id=${id}::uuid AND g.area=${action.area} FOR SHARE OF g,s
    ), changed AS (
     UPDATE wildcard_pny_wallets SET state=${JSON.stringify(state)}::jsonb, version=version+1, updated_at=now()
     WHERE account_id=${id}::uuid AND version=${version}
     AND (SELECT count(*) FROM priced)=${items.length}
     AND EXISTS (SELECT 1 FROM membership)
     AND NOT EXISTS (SELECT 1 FROM wildcard_pny_actions WHERE account_id=${id}::uuid AND request_id=${requestId}::uuid)
     AND NOT EXISTS (
       SELECT 1 FROM wildcard_pny_actions a CROSS JOIN priced p
       WHERE a.account_id=${id}::uuid AND a.action->>'game'='content-unlock' AND a.result->'mediaIds' ? p.id::text
     )
     RETURNING account_id,version,state
    ), receipt AS (
     INSERT INTO wildcard_pny_actions(account_id,request_id,version,action,result,state)
     SELECT account_id,${requestId}::uuid,version,${JSON.stringify(action)}::jsonb,${JSON.stringify(result)}::jsonb,
       jsonb_build_object('balance',state->'balance','craps',state->'craps','crapsTable',state->'crapsTable') FROM changed
     RETURNING version,result
    ) SELECT changed.version,changed.state,receipt.result FROM changed JOIN receipt USING(version)`
   return row
  },
  async page(id,after,through){
   return sql`SELECT version,action,result,state->'balance' AS balance,state->'craps' AS craps,state->'crapsTable' AS "crapsTable",created_at
   FROM wildcard_pny_actions WHERE account_id=${id}::uuid AND version>${after} AND version<=${through}
   ORDER BY version LIMIT 100`
  }
 }
}
export async function openWalletStore(){
 await ensureWalletSchema()
 return walletStore(sqlFor())
}

