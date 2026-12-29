// Shared, non-secret identities for safe inbox routing. No DB or Node imports.
export const CREATOR_BOTS=Object.freeze({
 penny:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb11',handle:'penny-updates',name:'Penny'},
 kandy:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb12',handle:'kandy-updates',name:'Kandy'},
 ashley:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb13',handle:'ashley-updates',name:'Ashley'},
 lucy:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb14',handle:'lucy-updates',name:'Lucy'},
 erica:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb15',handle:'erica-updates',name:'Erica'},
 beth:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb16',handle:'beth-updates',name:'Beth'},
 jenna:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb17',handle:'jenna-updates',name:'Jenna'},
 annie:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb18',handle:'annie-updates',name:'Annie'},
 ling:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb19',handle:'ling-updates',name:'Ling'},
 jenn:{id:'6a19e963-50e6-4eed-a3d8-30a10f05bb1a',handle:'jenn-updates',name:'Jenn'},
})
export const CREATOR_BOT_IDS=Object.values(CREATOR_BOTS).map(b=>b.id)
export function isCreatorBot(id,handle){return Object.values(CREATOR_BOTS).some(b=>b.id===id&&b.handle===handle)}
export function creatorInboxArea(value){return typeof value==='string'&&Object.hasOwn(CREATOR_BOTS,value)?value:''}
export function creatorInboxTarget(conversations,area){
 const bot=CREATOR_BOTS[creatorInboxArea(area)];if(!bot)return null
 return (Array.isArray(conversations)?conversations:[]).find(c=>c.otherAccount?.id===bot.id&&c.otherAccount.handle===bot.handle&&c.otherAccount.isCreatorAssistant===true&&!c.preferences?.archived&&!c.preferences?.restricted)||null
}
