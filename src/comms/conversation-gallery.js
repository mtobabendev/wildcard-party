export function messageAttachments(message){
 const values=Array.isArray(message?.attachments)?message.attachments:message?.attachment?[message.attachment]:[]
 return values.filter(a=>a?.id)
}
// Only messages already authorized and loaded into the selected conversation.
export function conversationMedia(messages,conversationId){
 if(!conversationId)return []
 const items=[],seen=new Set()
 for(const message of messages||[]){
  if(message?.conversationId!==conversationId)continue
  for(const a of messageAttachments(message)){
   if((!a.isImage&&!a.isVideo)||seen.has(a.id))continue
   seen.add(a.id);items.push({id:a.id,name:a.name,contentType:a.contentType,isImage:a.isImage===true,isVideo:a.isVideo===true})
  }
 }
 return items
}
export function galleryIndex(items,id){return items.findIndex(item=>item.id===id)}
export function galleryStep(items,id,direction){
 const index=galleryIndex(items,id)
 if(index<0||![1,-1].includes(direction))return null
 return items[index+direction]?.id||null
}
export function gallerySwipe(dx,dy){return Math.abs(dx)>=45&&Math.abs(dx)>Math.abs(dy)*1.5?dx<0?1:-1:0}
