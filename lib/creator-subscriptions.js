import {randomUUID} from 'node:crypto'
import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {ensureAfterHoursSchema,validAccountId,validArea} from './afterhours-access.js'

const LOCKED='wildcard:creator-updates:non-login:v1'
export const CREATOR_BOTS=Object.freeze({
 penny:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb11',handle:'penny-updates',name:'Penny'},
 kandy:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb12',handle:'kandy-updates',name:'Kandy'},
 ashley:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb13',handle:'ashley-updates',name:'Ashley'},
 lucy:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb14',handle:'lucy-updates',name:'Lucy'},
 erica:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb15',handle:'erica-updates',name:'Erica'},
})
export const CREATOR_BOT_IDS=Object.values(CREATOR_BOTS).map(b=>b.id)
export function isCreatorBot(id,handle){return Object.values(CREATOR_BOTS).some(b=>b.id===id&&b.handle===handle)}
const link=area=>'https://www.wildcarddev.com/'+area+'/after-hours'
const welcome={
 penny:"Welcome to my little corner of WildCard DEV! ♠ Explore the collections, make yourself at home, and discover what’s new.",
 kandy:"Welcome to my creative corner! ♫ Come explore my music, art and collections. I’m glad you found your way here.",
 ashley:"Welcome to Ashley’s collection and Time Capsule. Thank you for taking a moment to explore the memories and creative work.",
 lucy:"Welcome to my corner of WildCard DEV! You're in—take a look around, and tell us which projects or posts you'd like to see next.",
 erica:"Welcome to my lab after hours! ♠ Explore the collections, meet the crew and tell us what you'd like to see next.",
}
export const welcomeMessage=area=>welcome[area]+'\n'+link(area)+'\nAutomated creator welcome. Optional updates can be stopped at any time by replying STOP.'
export const followupMessages=area=>[
 'A quick hello from the '+CREATOR_BOTS[area].name+' updates inbox! Have you explored the collections yet? '+link(area),
 'What would you like to see next: photo collections, videos, or a behind-the-scenes look at our projects? Your feedback is welcome.',
 'One last check-in from the '+CREATOR_BOTS[area].name+' updates inbox. Visit anytime for new posts: '+link(area),
].map(s=>s+'\nAutomated update · Reply STOP to opt out.')
function database(){if(!partyDatabaseUrl())throw Object.assign(Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'});return databaseSql(partyDatabaseUrl())}
export function normalizeSubscriptionAction(body){
 if(!body||!['subscribe','unsubscribe','updates'].includes(body.action))return null
 if(body.action!=='unsubscribe'&&typeof body.followups!=='boolean')return null
 return {action:body.action,followups:body.action==='unsubscribe'?false:body.followups}
}
const asStatus=row=>({active:row?.active===true,followups:row?.followups===true})
export async function subscriptionFor(accountId,area,sql=database()){
 if(!validAccountId(accountId)||!validArea(area))return asStatus(null)
 const [row]=await sql`SELECT active,followups FROM party_social.creator_subscriptions WHERE account_id=${accountId}::uuid AND area=${area}`
 return asStatus(row)
}
export async function hasCreatorAccess(accountId,area){
 if(!validAccountId(accountId)||!validArea(area))return false
 await ensureAfterHoursSchema()
 const sql=database()
 const rows=await sql`SELECT 1 FROM public.wildcard_afterhours_grants g JOIN party_social.creator_subscriptions s
   ON s.account_id=g.account_id AND s.area=g.area AND s.active
   WHERE g.account_id=${accountId}::uuid AND g.area=${area} LIMIT 1`
 return rows.length===1
}
// Service identities cannot log in; a conflicting identity is never overwritten.
export async function changeCreatorSubscription(accountId,area,raw,sql=database()){
 const id=validAccountId(accountId),bot=CREATOR_BOTS[validArea(area)],patch=normalizeSubscriptionAction(raw)
 if(!id||!bot||!patch||id===bot.id||CREATOR_BOT_IDS.includes(id))return null
 if(patch.action!=='subscribe'){
  const [row]=await sql`UPDATE party_social.creator_subscriptions SET
   active=CASE WHEN ${patch.action}='unsubscribe' THEN false ELSE active END,
   followups=CASE WHEN ${patch.action}='unsubscribe' THEN false ELSE ${patch.followups} END,
   next_followup_at=CASE WHEN ${patch.followups} AND active AND followup_count<3
     THEN COALESCE(next_followup_at,now()+interval '24 hours') ELSE NULL END
   WHERE account_id=${id}::uuid AND area=${area} AND (active OR ${patch.action}='unsubscribe')
   RETURNING active,followups`
  return row?asStatus(row):null
 }
 await sql`INSERT INTO public.wildcard_accounts(id,handle,display_name,bio,password_hash)
 VALUES (${bot.id}::uuid,${bot.handle},${bot.name+' ♠ · Automated updates'},${'Automated WildCard DEV creator inbox; not a human or live call endpoint.'},${LOCKED})
 ON CONFLICT DO NOTHING`
 // Subscription, conversation and welcome are one statement. A stable subscription ID
 // is the welcome message's idempotency key; retries and resubscriptions cannot duplicate it.
 const [row]=await sql`WITH eligible AS (
   SELECT b.id AS bot_id FROM public.wildcard_accounts b
   JOIN public.wildcard_afterhours_grants g ON g.account_id=${id}::uuid AND g.area=${area}
   WHERE b.id=${bot.id}::uuid AND b.handle=${bot.handle} AND b.password_hash=${LOCKED}
 ), conversation AS (
   INSERT INTO public.wildcard_conversations(id,account_a_id,account_b_id)
   SELECT ${randomUUID()}::uuid,LEAST(${id}::uuid,bot_id),GREATEST(${id}::uuid,bot_id) FROM eligible
   ON CONFLICT(account_a_id,account_b_id) DO UPDATE SET account_a_id=EXCLUDED.account_a_id
   RETURNING id
 ), subscription AS (
   INSERT INTO party_social.creator_subscriptions(id,account_id,area,bot_account_id,conversation_id,followups,next_followup_at)
   SELECT ${randomUUID()}::uuid,${id}::uuid,${area},eligible.bot_id,conversation.id,${patch.followups},
     CASE WHEN ${patch.followups} THEN now()+interval '24 hours' ELSE NULL END
   FROM eligible CROSS JOIN conversation
   ON CONFLICT(account_id,area) DO UPDATE SET active=true,followups=EXCLUDED.followups,
     next_followup_at=CASE WHEN EXCLUDED.followups AND creator_subscriptions.followup_count<3
       THEN COALESCE(creator_subscriptions.next_followup_at,now()+interval '24 hours') ELSE NULL END
   RETURNING *
 ), welcome AS (
   INSERT INTO public.wildcard_messages(id,conversation_id,sender_account_id,client_message_id,body)
   SELECT ${randomUUID()}::uuid,conversation_id,bot_account_id,id,${welcomeMessage(area)}
   FROM subscription WHERE party_social.unblocked(account_id,bot_account_id)
   ON CONFLICT(sender_account_id,client_message_id) DO NOTHING
   RETURNING id
 ) SELECT active,followups FROM subscription`
 return row?asStatus(row):null
}
// Due timestamps live in the database. Inbox polling delivers at most one overdue
// message per creator and never bursts a queue of missed messages at a returning member.
// A trusted scheduler may invoke the same bounded worker for offline delivery.
export async function deliverDueCreatorMessages(sql,accountId){
 const id=validAccountId(accountId)
 if(!id)return
 const bodies=Object.fromEntries(Object.keys(CREATOR_BOTS).map(area=>[area,followupMessages(area)]))
 await sql`WITH due AS MATERIALIZED (
   SELECT s.id,s.area,s.conversation_id,s.bot_account_id,s.followup_count
   FROM party_social.creator_subscriptions s
   JOIN public.wildcard_afterhours_grants g ON g.account_id=s.account_id AND g.area=s.area
   JOIN public.wildcard_accounts b ON b.id=s.bot_account_id AND b.password_hash=${LOCKED}
   WHERE s.account_id=${id}::uuid AND s.active AND s.followups AND s.followup_count<3
     AND s.next_followup_at<=now() AND party_social.unblocked(s.account_id,s.bot_account_id)
     AND NOT EXISTS(SELECT 1 FROM public.wildcard_conversation_preferences p
       WHERE p.conversation_id=s.conversation_id AND p.account_id=s.account_id AND (p.muted OR p.archived OR p.restricted))
   ORDER BY s.next_followup_at LIMIT 5 FOR UPDATE OF s SKIP LOCKED
 ), advanced AS (
   UPDATE party_social.creator_subscriptions s SET followup_count=s.followup_count+1,
    next_followup_at=CASE s.followup_count WHEN 0 THEN now()+interval '3 days'
      WHEN 1 THEN now()+interval '7 days' ELSE NULL END
   FROM due WHERE s.id=due.id RETURNING due.area,due.conversation_id,due.bot_account_id,due.followup_count
 )
 INSERT INTO public.wildcard_messages(id,conversation_id,sender_account_id,client_message_id,body)
 SELECT gen_random_uuid(),conversation_id,bot_account_id,gen_random_uuid(),(${JSON.stringify(bodies)}::jsonb->area->>followup_count)
 FROM advanced`
}
export async function replyToCreatorInbox(sql,message){
 if(!message?.id||!message?.conversationId||!message?.senderAccountId||CREATOR_BOT_IDS.includes(message.senderAccountId))return
 const text=typeof message.body==='string'?message.body.trim():''
 // Human handoff is honest: scripted replies never pretend the creator is typing.
 const stop=/^\s*(stop|unsubscribe|opt out)\s*[.!]?\s*$/i.test(text)
 const body=stop?'Optional creator updates are now off. Your free subscription is unchanged.':
  'Thanks for the message! This is an automated creator inbox. Explore the creator’s profile or use Contact Penny for human help. Reply STOP to turn off optional updates.'
 await sql`WITH source AS (
  SELECT s.id,s.bot_account_id,s.conversation_id FROM party_social.creator_subscriptions s
  JOIN public.wildcard_messages m ON m.id=${message.id}::uuid AND m.conversation_id=s.conversation_id AND m.sender_account_id=s.account_id
  JOIN public.wildcard_accounts b ON b.id=s.bot_account_id AND b.password_hash=${LOCKED}
  WHERE s.account_id=${message.senderAccountId}::uuid AND s.conversation_id=${message.conversationId}::uuid
    AND s.active AND party_social.unblocked(s.account_id,s.bot_account_id)
    AND EXISTS(SELECT 1 FROM public.wildcard_afterhours_grants g WHERE g.account_id=s.account_id AND g.area=s.area)
 ), stopped AS (
  UPDATE party_social.creator_subscriptions SET followups=false,next_followup_at=NULL
  WHERE ${stop} AND id IN (SELECT id FROM source) RETURNING id
 )
 INSERT INTO public.wildcard_messages(id,conversation_id,sender_account_id,client_message_id,body)
 SELECT ${randomUUID()}::uuid,source.conversation_id,source.bot_account_id,${message.id}::uuid,${body} FROM source
 WHERE ${stop} OR (SELECT count(*) FROM public.wildcard_messages m WHERE m.conversation_id=source.conversation_id
 AND m.sender_account_id=source.bot_account_id AND m.created_at>now()-interval '1 minute')<4
 ON CONFLICT(sender_account_id,client_message_id) DO NOTHING`
}
