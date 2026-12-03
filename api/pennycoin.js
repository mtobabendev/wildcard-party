import {currentAccount} from '../lib/auth-db.js'
import {openWalletStore} from '../lib/pny-wallet-store.js'
import {createWalletHandler} from '../lib/pny-wallet-handler.js'
export default createWalletHandler({getAccount:currentAccount,openStore:openWalletStore})
