import {emptyContent,normalizeContent} from './contentModel.js'
export const STRIPAGRAM_PROFILES={
 penny:{name:'Penny Bella Morningstar',handle:'penny',mark:'♠',bio:'Hostess, creative director and keeper of the velvet curtain. WildCard DEV.',role:'House management'},
 kandy:{name:'Kandy',handle:'kandy',mark:'K',bio:'Music, art and violet-lit creative experiments. WildCard DEV.',role:'Featured artist'},
 ashley:{name:'Ashley',handle:'ashley',mark:'A',bio:'Remembering Ashley through her WildCard DEV creative legacy.',role:'Creator'},
 lucy:{name:'Lucy',handle:'lucy',mark:'L',bio:'WildCard DEV Athletic Director.',role:'Athletic Director'},
 erica:{name:'Erica',handle:'erica',mark:'E',bio:'WildCard DEV Director of IT.',role:'Director of IT'},
 beth:{name:"Beth",handle:'beth',mark:'B',bio:"Beth is Penny’s intern at WildCard DEV. Follow her creative work and behind-the-scenes updates.",role:"Penny's intern"},
 jenna:{name:"Jenna",handle:'jenna',mark:'J',bio:"Jenna is Penny’s administrative assistant at WildCard DEV. Follow her office updates and creative projects.",role:"Penny's administrative assistant"},
 annie:{name:"Annie",handle:'annie',mark:'A',bio:"Annie is Erica’s administrative assistant at WildCard DEV. Follow her IT team updates and creative projects.",role:"Erica's administrative assistant"},
 ling:{name:"Ling",handle:'ling',mark:'L',bio:"Ling is Erica’s head server technician at WildCard DEV. Follow her server-room updates and creative projects.",role:"Head Server Technician"},
 jenn:{name:"Jenn",handle:'jenn',mark:'J',bio:"Explore original AI animations, HeroClix-inspired characters and creative artwork.",role:"Original art & animation"}
}
export const STRIPAGRAM_AREAS=Object.keys(STRIPAGRAM_PROFILES)
export const STRIPAGRAM_REACTIONS=['😍','🔥','💜','😈','👏','❤️','🖤','😂']
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const distinct=a=>new Set(a).size===a.length
const DEMO=[
 ['penny','Main Stage','stage','The Velvet Hour','A WildCard cabaret','♠','#913456','The house is open. Tonight’s program: music, art, and a little theatrical glamour.',216],
 ['kandy','Sound booth','stage','Violet Frequency','Original music showcase','♫','#653b94','A little violet for the soundtrack. Original music takes the stage.',89],
 ['penny','Backstage','backstage','Behind the Curtain','Lighting design study','✧','#a22e4b','A spotlight, a velvet curtain, and the art of making an entrance.',113],
 ['kandy','Gallery','backstage','Color After Dark','Creative studio','◇','#754281','From the sketchbook to the gallery wall. A night of color and sound.',77],
 ['penny','VIP Lounge','vip','Lucky You','An invitation to the arts','♠','#9b5438','Tonight’s house special: a front-row seat to the creative showcase.',144],
 ['kandy','Main Stage','stage','Encore','The final number','♬','#742c82','One more track before the lights go down.',108]
]
const KANDY_MIRROR_ID='00000000-0000-4000-8000-000000000007'
export function withKandyMirrorPost(content){
 if(content.kandyMirrorInitialized===true||content.posts.length>=30)return content
 const post={id:KANDY_MIRROR_ID,place:'Backstage',type:'backstage',title:'Just for Fun',subtitle:'Mirror moment',mark:'K',spot:'#b64583',body:'A little pink, a little personality, and a break from the studio.',likes:0,mediaId:null,link:''}
 return {...content,kandyMirrorInitialized:true,posts:content.posts.some(p=>p.id===KANDY_MIRROR_ID)?content.posts:[post,...content.posts]}
}
export const STRIPAGRAM_POST_DEFAULTS={place:'Main Stage',type:'stage',subtitle:'',mark:'♠',spot:'#913456',likes:0}
export function emptyStripagram(area){
 const posts=DEMO.map(([who,place,type,title,subtitle,mark,spot,body,likes],i)=>({who,id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),place,type,title,subtitle,mark,spot,body,likes,mediaId:null,link:''})).filter(p=>p.who===area).map(({who,...p})=>p)
 const content={...emptyContent(),profile:{...STRIPAGRAM_PROFILES[area]},posts}
 return area==='kandy'?withKandyMirrorPost(content):content
}
export function normalizeStripagram(value,area){
 const base=normalizeContent(value)
 if(!base||Object.keys(base.postOverrides).length||!value.profile||typeof value.profile!=='object')return null
 const p=value.profile
 const text=(v,n)=>typeof v==='string'&&v.length<=n
 if(!text(p.name,120)||!p.name.trim()||!text(p.handle,40)||!/^([a-zA-Z0-9_.-]+)$/.test(p.handle)||!text(p.mark,12)||!p.mark.trim()||!text(p.bio,2000)||!text(p.role,100))return null
 const posts=[]
 for(let i=0;i<base.posts.length;i++){
  const raw=value.posts[i]
  if(!text(raw.place,100)||!['stage','vip','backstage'].includes(raw.type)||!text(raw.subtitle,160)||!text(raw.mark,12)||!text(raw.spot,7)||!/^#[0-9a-f]{6}$/i.test(raw.spot)||!Number.isSafeInteger(raw.likes)||raw.likes<0||raw.likes>1000000)return null
  const {galleryIds,collaborators,reactions,posterId}=raw
  if(posterId!==undefined&&posterId!==null&&(typeof posterId!=='string'||!uuid.test(posterId)||!raw.mediaId))return null
  if(galleryIds!==undefined&&(!Array.isArray(galleryIds)||galleryIds.length>12||!galleryIds.every(id=>typeof id==='string'&&uuid.test(id))||!distinct(galleryIds)||Boolean(raw.mediaId)&&galleryIds.length>0))return null
  if(collaborators!==undefined&&(!Array.isArray(collaborators)||collaborators.length>4||!distinct(collaborators)||!collaborators.every(who=>STRIPAGRAM_AREAS.includes(who)&&who!==area)))return null
  if(reactions!==undefined&&(!reactions||typeof reactions!=='object'||Array.isArray(reactions)||!Object.entries(reactions).every(([who,emoji])=>STRIPAGRAM_AREAS.includes(who)&&STRIPAGRAM_REACTIONS.includes(emoji))))return null
  posts.push({...base.posts[i],place:raw.place,type:raw.type,subtitle:raw.subtitle,mark:raw.mark,spot:raw.spot,likes:raw.likes,...(posterId!==undefined?{posterId}:{}),...(galleryIds!==undefined?{galleryIds:[...galleryIds]}:{}),...(collaborators!==undefined?{collaborators:[...collaborators]}:{}),...(reactions!==undefined?{reactions:{...reactions}}:{})})
 }
 if(value.kandyMirrorInitialized!==undefined&&value.kandyMirrorInitialized!==true)return null
 const {reposts}=value
 if(reposts!==undefined&&(!Array.isArray(reposts)||reposts.length>60||!reposts.every(r=>r&&Object.keys(r).length===2&&STRIPAGRAM_AREAS.includes(r.area)&&r.area!==area&&typeof r.id==='string'&&(uuid.test(r.id)||(r.area==='erica'&&['ig-DffBvejhqOM','ig-Df49Kw7tc5c'].includes(r.id))))||!distinct(reposts.map(r=>r.area+'/'+r.id))))return null
 return {...base,...(reposts!==undefined?{reposts:reposts.map(({area,id})=>({area,id}))}:{}),...(value.kandyMirrorInitialized===true?{kandyMirrorInitialized:true}:{}),orbitCards:emptyContent().orbitCards,profile:{name:p.name.trim(),handle:p.handle,mark:p.mark,bio:p.bio,role:p.role},posts}
}
