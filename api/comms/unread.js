import {notificationDatabase,notificationCount} from '../../lib/notifications.js'
import {
  currentAccount,
  databaseNotConfigured,
} from '../../lib/auth-db.js'
import { totalUnreadCount } from '../../lib/comms-db.js'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')

  try {
    const account = await currentAccount(req)
    if (!account) {
      return res.status(401).json({ error: 'Sign in is required for COMMS.' })
    }

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET')
      return res.status(405).json({ error: 'Method not allowed.' })
    }

    const unreadCount = await totalUnreadCount(account.id)
    // Opt-in on the existing Party shell poll; keep Messenger clients unchanged.
    let socialUnreadCount
    if(req.query?.social==='1'){
      try{socialUnreadCount=await notificationCount(notificationDatabase(),account.id)}catch{/* Do not break existing Messenger unread state. */}
    }
    return res.status(200).json({ unreadCount,...(socialUnreadCount===undefined?{}:{socialUnreadCount}) })
  } catch (error) {
    if (databaseNotConfigured(error)) {
      return res.status(503).json({ error: 'COMMS persistence is not connected yet.' })
    }

    console.error('comms unread api error', error)
    return res.status(500).json({ error: 'Unread state could not be loaded.' })
  }
}
