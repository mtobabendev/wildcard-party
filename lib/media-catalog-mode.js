// Production uses the verified private JSON media catalog. Local fixtures
// can retain their isolated SQL store or explicitly enable the file store.
export const mediaCatalogMode=()=>process.env.VERCEL_ENV==='production'?'files':process.env.PARTY_MEDIA_CATALOG_FILES==='1'?'files':'database'
export const mediaFilesEnabled=()=>mediaCatalogMode()==='files'
