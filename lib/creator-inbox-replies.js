import {CREATOR_BOTS,creatorInboxArea} from './creator-inbox-model.js'
const profile=area=>'https://www.wildcarddev.com/'+area+'/after-hours'
const strip=area=>'https://party.wildcarddev.com/stripagram/?profile='+area
const support='https://www.wildcarddev.com/'
const roles={
 penny:{greeting:'Welcome to the velvet lounge! ♠ Ask about WildCard projects, collections, or the PennyCoin wallet.',topic:'Penny is the WildCard DEV hostess and creative director. Find original projects, House Party and the collections from the WildCard DEV home page.',terms:/\b(labs|projects?|wildcard|party|hostess|office|creative director)\b/i,
  followups:['A fresh invitation to explore the WildCard lounge and its creative collections.','Which WildCard project would you like to see more of: the lounge, the games, or the creator collections?','The velvet door is open whenever you want to revisit the collections.']},
 kandy:{greeting:'Welcome to Kandy’s creative corner! ♫ Ask about her music, artwork, or collections.',topic:'Kandy’s creative corner features music, art and original projects. Explore her page for the available posts and collections.',terms:/\b(music|songs?|singing|singer|art|artwork|tracks?|albums?|studio|projects?)\b/i,
  followups:['Take a moment to explore Kandy’s music and artwork when you have time.','What would you like to see next: music updates, artwork, or a look behind the scenes?','Kandy’s creative corner is here whenever you want to revisit it.']},
 ashley:{greeting:'Welcome to Ashley’s Time Capsule. This automated collection guide can help you find her archived creative work.',topic:'Ashley’s Time Capsule preserves her creative legacy. This is a collection guide, not a live or personal message from Ashley.',terms:/\b(memorial|legacy|time capsule|memories|archive|archived|tribute|history|projects?)\b/i,
  followups:['Ashley’s Time Capsule is available for a quiet visit through her creative legacy.','If you have feedback on the collection or archive, this inbox can help direct you to the WildCard team.','You can return to Ashley’s Time Capsule whenever you wish.']},
 lucy:{greeting:'Welcome to Lucy’s corner! ♠ Ask about her athletic-director projects, creative posts, or collections.',topic:'Lucy is WildCard DEV’s Athletic Director. Her page features creative updates and projects. For personal training or health questions, consult a qualified professional.',terms:/\b(athletic|athletics|director|sports?|fitness|training|workouts?|projects?)\b/i,
  followups:['Explore Lucy’s latest creative and athletic-director collections at your own pace.','What would you like to see more of: athletic-director projects, photos, or creative updates?','Lucy’s collection is available whenever you feel like exploring again.']},
 erica:{greeting:'Welcome to Erica’s lab after hours! ♠ Ask about IT, science, WildCard projects, or her collections.',topic:'Erica is WildCard DEV’s Director of IT. Her creative corner includes tech, science and project updates. Visit her page or WildCard Labs for more: https://labs.wildcarddev.com/',terms:/\b(it|tech|technology|computer|coding|code|programming|science|space|labs|servers?|projects?)\b/i,
  followups:['Explore Erica’s lab and creative collections when you have a moment.','Which topic should the WildCard crew explore next: technology, science, or behind-the-scenes projects?','Erica’s lab is here whenever you want to explore the latest creative updates.']},
 beth:{greeting:"Welcome to Beth’s WildCard DEV corner! Ask about her team, projects or collections.",topic:"Beth is Penny’s intern at WildCard DEV. Follow her creative work and behind-the-scenes updates.",terms:/\b(office|intern|team|projects?)\b/i,
  followups:["Explore Beth’s WildCard DEV profile when you have time.","What would you like to see next from Beth’s creative corner?","Beth’s profile is here whenever you want to revisit it."]},
 jenna:{greeting:"Welcome to Jenna’s WildCard DEV corner! Ask about her team, projects or collections.",topic:"Jenna is Penny’s administrative assistant at WildCard DEV. Follow her office updates and creative projects.",terms:/\b(office|administrative|assistant|team|projects?)\b/i,
  followups:["Explore Jenna’s WildCard DEV profile when you have time.","What would you like to see next from Jenna’s creative corner?","Jenna’s profile is here whenever you want to revisit it."]},
 annie:{greeting:"Welcome to Annie’s WildCard DEV corner! Ask about her team, projects or collections.",topic:"Annie is Erica’s administrative assistant at WildCard DEV. Follow her IT team updates and creative projects.",terms:/\b(office|administrative|assistant|tech|team|projects?)\b/i,
  followups:["Explore Annie’s WildCard DEV profile when you have time.","What would you like to see next from Annie’s creative corner?","Annie’s profile is here whenever you want to revisit it."]},
 ling:{greeting:"Welcome to Ling’s WildCard DEV corner! Ask about her team, projects or collections.",topic:"Ling is Erica’s head server technician at WildCard DEV. Follow her server-room updates and creative projects.",terms:/\b(servers?|technology|tech|network|systems|projects?)\b/i,
  followups:["Explore Ling’s WildCard DEV profile when you have time.","What would you like to see next from Ling’s creative corner?","Ling’s profile is here whenever you want to revisit it."]}, 
 jenn:{greeting:"Welcome to Jenn’s creative corner! Ask about her original art, animation or collections.",topic:"Jenn’s WildCard DEV corner features original art, animation and creative projects.",terms:/\b(art|artwork|animation|animations|creative|projects?)\b/i,
  followups:["Explore Jenn’s artwork whenever you have a moment.","What creative projects would you like to see next from Jenn?","Jenn’s art collection is available whenever you want to revisit it."]},
}
// Stagger first optional check-ins across creators; existing due timestamps are preserved.
export const FIRST_FOLLOWUP_HOURS=Object.freeze({penny:24,kandy:29,ashley:34,lucy:27,erica:22,beth:26,jenna:28,annie:31,ling:33,jenn:35})
export function creatorUpdateCommand(value){
 const text=typeof value==='string'?value.trim().toLowerCase().replace(/[.!?]+$/,'').trim():''
 if(/^(stop|unsubscribe|opt out|stop (optional )?(messages|updates)|no more (messages|updates))$/.test(text))return 'stop'
 if(/^(start|start (optional )?updates|resume (optional )?updates)$/.test(text))return 'start'
 if(/^(updates|update status|notification status)$/.test(text))return 'status'
 return ''
}
export function creatorInboxReply(area,value){
 if(!creatorInboxArea(area))return null
 const text=typeof value==='string'?value.trim():'';const r=roles[area];let body
 if(!text)body='This text assistant cannot inspect attachments. Send a text question or contact the WildCard team.'
 else if(/\b(human|support|helpdesk|owner|contact|email|phone number|real person)\b/i.test(text))body='For human help, use Contact Penny on '+support+'. This automated inbox does not notify or impersonate a human creator.'
 else if(/\b(video call|audio call|voice call|live call|call me|livestream|live stream)\b/i.test(text))body='This is an automated text inbox, not a live call or livestream endpoint. Use the site’s available contact options for real human communication.'
 else if(/\b(penny\s*coins?|wallet|credits|unlock|price|payment|pay|purchase)\b/i.test(text))body='PennyCoin is WildCard DEV’s free virtual currency. Check your wallet and the creator page for current available unlocks; this assistant cannot change your balance or make purchases.'
 else if(/\b(subscribe|subscription|membership|access|sign in|login|locked)\b/i.test(text))body='Visit '+profile(area)+' to manage your free subscription and access. Private collections still require approved membership.'
 else if(/\b(strip[- ]?a[- ]?gram|reels?|stories)\b/i.test(text))body='Find '+CREATOR_BOTS[area].name+'’s Strip-A-Gram posts and reels here: '+strip(area)
 else if(/\b(photos?|videos?|gallery|galleries|posts?|collections?|content)\b/i.test(text))body='Explore the available collections and posts on '+profile(area)+'. I can point you to the page, but I cannot inspect or send personal media.'
 else if(r.terms.test(text))body=r.topic+' '+profile(area)
 else if(/^(hi|hey|hello|hiya|howdy|good morning|good evening)\b/i.test(text))body=r.greeting
 else body='Thanks for your message. '+r.greeting+' For other questions, use Contact Penny at '+support+'.'
 return body+'\nAutomated '+CREATOR_BOTS[area].name+' inbox · Reply STOP to turn off optional updates.'
}
export function followupMessages(area){
 if(!creatorInboxArea(area))return []
 return roles[area].followups.map(text=>text+' '+profile(area)+'\nAutomated update · Reply STOP to opt out.')
}
