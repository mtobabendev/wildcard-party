// Production release mode advances only after source-to-file comparison.
export const mediaCatalogMode=()=>process.env.VERCEL_ENV==='production'?'staging':process.env.PARTY_MEDIA_CATALOG_FILES==='1'?'files':'database'
export const mediaFilesEnabled=()=>mediaCatalogMode()==='files'
export function requireMediaCatalogWritable(){
 if(mediaCatalogMode()==='staging')throw new Error('Private media edits briefly paused for verified migration.')
}
