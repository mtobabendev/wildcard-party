export const AUDIENCES=['public','friends','private','ward']
export const RSVP=['going','interested','declined']
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s
const txt=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max&&!v.includes('\0')
export function validEvent(v,now=Date.now()){
 if(!v||!txt(v.title,3,100)||!txt(v.description,0,1000)||!txt(v.location,0,150)||!AUDIENCES.includes(v.audience)||!validDate(v.startsAt)||!validDate(v.endsAt))return false
 const a=Date.parse(v.startsAt),b=Date.parse(v.endsAt)
 return a>=now-60000&&a<=now+366*86400000&&b>a&&b-a<=7*86400000
}
export function localInput(value){
 const d=new Date(value),p=n=>String(n).padStart(2,'0')
 return Number.isFinite(d.getTime())?d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':'+p(d.getMinutes()):''
}
