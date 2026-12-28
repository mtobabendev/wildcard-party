import {decodeRelayBytes} from './afterhours-upload-bytes.js'
export const THUMBNAIL_MAX_BYTES=128*1024
// Validate a bounded, still WebP (both lossy and lossless). Never accept another
// MIME type or animated content at the same-origin thumbnail URL.
export function validThumbnail(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<30||bytes.length>THUMBNAIL_MAX_BYTES||
  bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||bytes.readUInt32LE(4)+8!==bytes.length)return false
 let image=false
 for(let pos=12;pos<bytes.length;){
  if(pos+8>bytes.length)return false
  const type=bytes.toString('ascii',pos,pos+4),size=bytes.readUInt32LE(pos+4),start=pos+8,end=start+size
  if(end+(size&1)>bytes.length)return false
  let width,height
  if(type==='VP8X'){
   if(size!==10||bytes[start]&2)return false
   width=1+bytes.readUIntLE(start+4,3);height=1+bytes.readUIntLE(start+7,3)
  }else if(type==='VP8 '){
   if(image||size<10||bytes[start]&1||bytes[start+3]!==157||bytes[start+4]!==1||bytes[start+5]!==42)return false
   width=bytes.readUInt16LE(start+6)&0x3fff;height=bytes.readUInt16LE(start+8)&0x3fff;image=true
  }else if(type==='VP8L'){
   if(image||size<5||bytes[start]!==47)return false
   const dims=bytes.readUInt32LE(start+1)
   width=(dims&0x3fff)+1;height=((dims>>>14)&0x3fff)+1;image=true
  }else if(type!=='ALPH')return false
  if(width!==undefined&&(!width||!height||width>480||height>480))return false
  pos=end+(size&1)
 }
 return image
}
export function decodeVideoThumbnail(base64,byteSize){
 if(!Number.isSafeInteger(byteSize)||byteSize>THUMBNAIL_MAX_BYTES)return null
 const bytes=decodeRelayBytes(base64,byteSize)
 return validThumbnail(bytes)?bytes:null
}
