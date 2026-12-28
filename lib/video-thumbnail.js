import {decodeRelayBytes} from './afterhours-upload-bytes.js'
export const THUMBNAIL_MAX_BYTES=128*1024
// Validate a bounded, still WebP (both lossy and lossless). Never accept another
// MIME type or animated content at the same-origin thumbnail URL.
export function validThumbnail(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<30||bytes.length>THUMBNAIL_MAX_BYTES||
  bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||bytes.readUInt32LE(4)+8!==bytes.length)return false
 let image=false,extended=false,colorProfile=false,hasColorProfile=false,canvasWidth,canvasHeight
 for(let pos=12;pos<bytes.length;){
  if(pos+8>bytes.length)return false
  const type=bytes.toString('ascii',pos,pos+4),size=bytes.readUInt32LE(pos+4),start=pos+8,end=start+size
  if(end+(size&1)>bytes.length)return false
  let width,height
  if(type==='VP8X'){
   if(pos!==12||size!==10||bytes[start]&2)return false
   extended=true;hasColorProfile=Boolean(bytes[start]&32)
   width=canvasWidth=1+bytes.readUIntLE(start+4,3);height=canvasHeight=1+bytes.readUIntLE(start+7,3)
  }else if(type==='ICCP'){
   // Chromium canvas emits an embedded sRGB color profile. It is metadata,
   // not another image; cap it and require the matching WebP feature flag.
   if(!extended||!hasColorProfile||colorProfile||image||size<128||size>16384)return false
   colorProfile=true
  }else if(type==='VP8 '){
   if(image||size<10||bytes[start]&1||bytes[start+3]!==157||bytes[start+4]!==1||bytes[start+5]!==42)return false
   width=bytes.readUInt16LE(start+6)&0x3fff;height=bytes.readUInt16LE(start+8)&0x3fff;image=true
  }else if(type==='VP8L'){
   if(image||size<5||bytes[start]!==47)return false
   const dims=bytes.readUInt32LE(start+1)
   width=(dims&0x3fff)+1;height=((dims>>>14)&0x3fff)+1;image=true
  }else if(type!=='ALPH')return false
  if(width!==undefined&&(!width||!height||width>480||height>480))return false
  if(image&&width!==undefined&&extended&&(width!==canvasWidth||height!==canvasHeight))return false
  pos=end+(size&1)
 }
 return image&&hasColorProfile===colorProfile
}
export function decodeVideoThumbnail(base64,byteSize){
 if(!Number.isSafeInteger(byteSize)||byteSize>THUMBNAIL_MAX_BYTES)return null
 const bytes=decodeRelayBytes(base64,byteSize)
 return validThumbnail(bytes)?bytes:null
}
