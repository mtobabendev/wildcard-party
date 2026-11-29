import {S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3'
import {mediaStorageConfig} from './media-storage-routing.js'
import {validPostId} from './post-engagement.js'
import {decodeJpeg} from './profile-artwork.js'
import {PHOTO} from '../src/profiles/photo-policy.js'
let client
export function photoKey(id){if(!validPostId(id))throw new Error('Invalid photo');return 'party-photos-v1/'+id.toLowerCase()+'.jpg'}
export function decodePhoto(encoded){return decodeJpeg(PHOTO,encoded)}
function store(){const c=mediaStorageConfig(null,{...process.env,PARTY_MEDIA_STORAGE_PROVIDER:'supabase'});client ||= new S3Client(c.clientOptions);return {client,bucket:c.bucket}}
export async function putPhoto(id,bytes,s=store()){
 if(!Buffer.isBuffer(bytes)||!decodePhoto(bytes.toString('base64')))throw new Error('Invalid photo')
 await s.client.send(new PutObjectCommand({Bucket:s.bucket,Key:photoKey(id),Body:bytes,ContentType:'image/jpeg',CacheControl:'private, no-store'}))
}
export async function removePhoto(id,s=store()){await s.client.send(new DeleteObjectCommand({Bucket:s.bucket,Key:photoKey(id)}))}
export async function getPhoto(id,s=store()){
 const r=await s.client.send(new GetObjectCommand({Bucket:s.bucket,Key:photoKey(id)}))
 if(r.ContentType!=='image/jpeg'||!Number.isSafeInteger(r.ContentLength)||r.ContentLength<1||r.ContentLength>PHOTO.maxBytes){r.Body?.destroy?.();throw new Error('Invalid stored photo')}
 let total=0;const chunks=[]
 for await(const c of r.Body){total+=c.length;if(total>PHOTO.maxBytes){r.Body?.destroy?.();throw new Error('Photo exceeds limit')}chunks.push(Buffer.from(c))}
 if(total!==r.ContentLength)throw new Error('Incomplete photo')
 return Buffer.concat(chunks)
}
