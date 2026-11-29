import { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'
import { mediaStorageConfig } from './media-storage-routing.js'
import { artworkKey, artworkSpec } from '../src/profiles/artwork-policy.js'
let client
function store(){
 // Use existing Supabase configuration only; never fall back to legacy Neon storage.
 const config=mediaStorageConfig(null,{...process.env,PARTY_MEDIA_STORAGE_PROVIDER:'supabase'})
 client ||= new S3Client(config.clientOptions)
 return {client,bucket:config.bucket}
}
export function decodeArtwork(kind,encoded){return decodeJpeg(artworkSpec(kind),encoded)}
export function decodeJpeg(spec,encoded){
 if(!spec||typeof encoded!=='string'||encoded.length>Math.ceil(spec.maxBytes/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)||encoded.length%4!==0)return null
 const bytes=Buffer.from(encoded,'base64')
 if(bytes.length<20||bytes.length>spec.maxBytes||bytes.toString('base64')!==encoded||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)return null
 // Accept baseline/progressive JPEG with exactly the expected encoded dimensions.
 let i=2,frame=false
 while(i<bytes.length-2){
  if(bytes[i++]!==255)return null
  while(bytes[i]===255)i++
  const marker=bytes[i++]
  if(marker===0xda)return frame?bytes:null
  if(marker===0xd9||i+2>bytes.length)return null
  const len=bytes.readUInt16BE(i)
  if(len<2||i+len>bytes.length-2)return null
  if(marker===0xc0||marker===0xc2){
   if(frame||len<8||bytes[i+2]!==8||bytes.readUInt16BE(i+3)!==spec.height||bytes.readUInt16BE(i+5)!==spec.width)return null
   frame=true
  }
  i+=len
 }
 return null
}
export async function putArtwork(accountId,kind,bytes,storage=store()){
 await storage.client.send(new PutObjectCommand({Bucket:storage.bucket,Key:artworkKey(accountId,kind),Body:bytes,ContentType:'image/jpeg',CacheControl:'private, no-store'}))
}
export async function deleteArtwork(accountId,kind,storage=store()){
 await storage.client.send(new DeleteObjectCommand({Bucket:storage.bucket,Key:artworkKey(accountId,kind)}))
}
export async function getArtwork(accountId,kind,storage=store()){
 const response=await storage.client.send(new GetObjectCommand({Bucket:storage.bucket,Key:artworkKey(accountId,kind)}))
 const max=artworkSpec(kind).maxBytes
 if(response.ContentType!=='image/jpeg'||!Number.isSafeInteger(response.ContentLength)||response.ContentLength<1||response.ContentLength>max){response.Body?.destroy?.();throw new Error('Invalid stored artwork')}
 const chunks=[];let total=0
 for await(const chunk of response.Body){total+=chunk.length;if(total>max){response.Body.destroy?.();throw new Error('Artwork exceeds size limit')}chunks.push(Buffer.from(chunk))}
 if(total!==response.ContentLength)throw new Error('Incomplete artwork')
 return Buffer.concat(chunks)
}
