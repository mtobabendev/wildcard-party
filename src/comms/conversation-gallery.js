// Only messages already authorized and loaded into the selected conversation.
export function conversationMedia(messages,conversationId){
 if(!conversationId)return []
 const items=[],seen=new Set()
 for(const message of messages||[]){
  const a=message?.attachment
  if(message?.conversationId!==conversationId||!a?.id||(!a.isImage&&!a.isVideo)||seen.has(a.id))continue
  seen.add(a.id);items.push({id:a.id,name:a.name,contentType:a.contentType,isImage:a.isImage===true,isVideo:a.isVideo===true})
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
