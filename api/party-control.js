import {currentAccount,sameOrigin} from '../lib/auth-db.js'
import {createControlHandler} from '../lib/party-control-handler.js'
export default createControlHandler({currentAccount,sameOrigin})
