import { createHash, timingSafeEqual } from 'node:crypto'
import { isMigratedKey } from './afterhours-r2-ticket.js'
import { matchesR2Metadata } from './afterhours-r2-upload.js'

// One-time, audited recovery set: no user-supplied storage keys or destinations.
export const RECOVERY_TARGETS=Object.freeze([
  {
    "id": "15aa4eb0-341a-474d-8af7-70b670d90f94",
    "area": "kandy",
    "size": 4657992,
    "type": "audio/mpeg"
  },
  {
    "id": "925e6539-f562-4052-8a3a-7c1366e7ac7d",
    "area": "kandy",
    "size": 2587128,
    "type": "audio/mpeg"
  },
  {
    "id": "983e9126-8d07-43af-bd05-20191a3493ee",
    "area": "kandy",
    "size": 5384166,
    "type": "audio/mpeg"
  },
  {
    "id": "a3d2fd03-66d6-40ec-998d-7ab72a4fe2d5",
    "area": "kandy",
    "size": 7889880,
    "type": "audio/mpeg"
  },
  {
    "id": "bbd08c44-ddd0-4a90-afef-08478d564627",
    "area": "kandy",
    "size": 3526401,
    "type": "audio/mpeg"
  },
  {
    "id": "dd50a384-65f5-4b8f-a034-059ff3a5d8b2",
    "area": "kandy",
    "size": 5144670,
    "type": "audio/mpeg"
  },
  {
    "id": "e671e0b2-1707-46ac-94fa-c1952bfa4b92",
    "area": "kandy",
    "size": 3028931,
    "type": "audio/mpeg"
  },
  {
    "id": "ea5e682f-cac0-4a9c-830d-dee8f4b305fd",
    "area": "kandy",
    "size": 4225752,
    "type": "audio/mpeg"
  },
  {
    "id": "acf89a69-1232-4331-80d5-699a38a3beb8",
    "area": "penny",
    "size": 245347,
    "type": "image/jpeg"
  },
  {
    "id": "b478f834-2cd2-4a8c-a544-f19445acce65",
    "area": "penny",
    "size": 14208210,
    "type": "video/mp4"
  },
  {
    "id": "c9b3141d-b3ee-46cd-b842-600505df76fd",
    "area": "penny",
    "size": 12918576,
    "type": "video/webm"
  }
].map(Object.freeze))
const digest=bytes=>createHash('sha256').update(bytes).digest()
const fail=message=>{throw Object.assign(new Error(message),{code:'RECOVERY_NOT_VERIFIED'})}

export async function restoreVerifiedOriginal(index,{lookup,head,readOriginal,write,readDestination}){
  if(!Number.isInteger(index)||index<0||index>=RECOVERY_TARGETS.length)fail('Invalid recovery target.')
  const target=RECOVERY_TARGETS[index], row=await lookup(target.id)
  if(!row||row.id!==target.id||row.area!==target.area||row.storage_key!=='afterhours-v2/'+target.area+'/'+target.id||
    !isMigratedKey(row.storage_key)||Number(row.byte_size)!==target.size||row.content_type!==target.type)fail('Catalog no longer matches approved recovery inventory.')
  const destination=await head(row)
  if(destination&&!matchesR2Metadata(row,destination))fail('Existing destination differs; no overwrite.')
  const source=await readOriginal(row)
  if(!matchesR2Metadata(row,source)||!Buffer.isBuffer(source.bytes)||source.bytes.length!==target.size)fail('Source does not match catalog.')
  const sourceDigest=digest(source.bytes)
  if(!destination){
    const accepted=await write(row,source.bytes)
    if(!accepted)fail('Conditional recovery write was not accepted.')
  }
  if(!matchesR2Metadata(row,await head(row)))fail('Destination metadata not verified.')
  const copied=await readDestination(row)
  if(!Buffer.isBuffer(copied)||copied.length!==target.size||!timingSafeEqual(sourceDigest,digest(copied)))fail('Destination bytes do not match source.')
  return {ok:true,status:destination?'already-verified':'restored',area:target.area,byteSize:target.size}
}
