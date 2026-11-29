// Plain text only; no HTML injection, no automatic notification.
export function discoveryParts(value){
 if(typeof value!=='string')return []
 const parts=[],pattern=/(^|[^\p{L}\p{N}_@#])([@#][a-zA-Z0-9_]{1,40})(?![a-zA-Z0-9_])/gu
 let last=0
 for(const m of value.matchAll(pattern)){
  const at=m.index+m[1].length,token=m[2]
  if(at>last)parts.push({text:value.slice(last,at)})
  if(token[0]==='@'&&!/^@[a-zA-Z0-9_]{3,24}$/.test(token))parts.push({text:token})
  else parts.push({text:token,search:token,type:token[0]==='@'?'member':'all'})
  last=at+token.length
 }
 if(last<value.length)parts.push({text:value.slice(last)})
 return parts
}
export function threadComments(comments){
 const roots=new Set(comments.filter(c=>!c.parentId).map(c=>c.id)),children=new Map()
 for(const c of comments)if(c.parentId&&roots.has(c.parentId)){if(!children.has(c.parentId))children.set(c.parentId,[]);children.get(c.parentId).push(c)}
 return comments.flatMap(c=>c.parentId&&roots.has(c.parentId)?[]:[c,...(children.get(c.id)||[])])
}
