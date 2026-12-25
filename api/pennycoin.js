import {currentAccount} from '../lib/auth-db.js'
import {openWalletStore} from '../lib/pny-wallet-store.js'
import {createWalletHandler} from '../lib/pny-wallet-handler.js'
import {hasAreaGrant} from '../lib/afterhours-access.js'
import {canManageCreators} from '../lib/creator-admin.js'
import {readContent,readStripagram} from '../lib/creator-content.js'
export async function getUnlockPrice(account,action){
 if(!await canManageCreators(account,process.env)&&!await hasAreaGrant(account.id,action.area))return null
 const {content}=await (action.surface==='stripagram'?readStripagram:readContent)(action.area)
 const price=content.posts.find(p=>p.id===action.postId)?.pnyPrice
 return Number.isSafeInteger(price)&&price>0&&price<=1000000?price:null
}
export default createWalletHandler({getAccount:currentAccount,openStore:openWalletStore,getUnlockPrice})
