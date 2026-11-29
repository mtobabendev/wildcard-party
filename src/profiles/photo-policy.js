export const PHOTO=Object.freeze({width:960,height:720,maxBytes:300000,memberSlots:10,globalSlots:100})
export const photoAudience=v=>['private','friends','public'].includes(v)
const text=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max
export const validPhoto=v=>v&&text(v.album,1,60)&&text(v.caption,0,500)&&photoAudience(v.audience)
