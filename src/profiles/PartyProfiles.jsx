import { useState } from 'react'
import PartyFriends from './PartyFriends.jsx'
import { memberTimeline, profileInitial } from './profile-model.js'
import './profiles.css'

const penny = {
  displayName: 'Penny Bella Morningstar',
  handle: 'lilith.root',
  bio: 'Controlled chaos. Uncontrolled compassion. Community concierge, operator and Queen of Spades.',
  avatar: '/assets/penny/card-art/PennyFBProfilePic1-poster.webp',
  role: 'WILDCARD PARTY · SITE PERSONA',
}

function ProfileHeader({ profile, house, actions }) {
  return <section className={'panel party-profile-header' + (house ? ' party-profile-house' : '')}>
    <div className="party-profile-cover" aria-hidden="true"><span>♠</span><small>WILDCARD PARTY // {house ? 'QUEEN OF SPADES' : 'MEMBER IDENTITY'}</small></div>
    <div className="party-profile-identity">
      <div className="party-profile-avatar">
        {profile.avatar ? <img src={profile.avatar} alt="" width="104" height="104" decoding="async" /> : <span aria-hidden="true">{profileInitial(profile.displayName)}</span>}
      </div>
      <div className="party-profile-name">
        <span className="panel-label">{profile.role || 'WILDCARD PARTY · MEMBER'}</span>
        <h1>{profile.displayName}</h1>
        <p>@{profile.handle}</p>
      </div>
      <div className="party-profile-actions">{actions}</div>
    </div>
  </section>
}

export default function PartyProfiles({ account, posts, accountLoading, feedLoading, feedError, onEdit, onSignIn, onFeed, onMessage, onAskPenny }) {
  const [view, setView] = useState('penny')
  const [tab, setTab] = useState('timeline')
  const house = view === 'penny'
  const profile = house ? penny : account
  const timeline = house ? [] : memberTimeline(posts, account?.id)
  function select(next) { setView(next); setTab('timeline') }
  return <div className="party-profiles">
    <nav className="party-profile-switch" aria-label="Profiles">
      <button type="button" aria-pressed={house} onClick={() => select('penny')}>♠ Penny</button>
      <button type="button" aria-pressed={!house} onClick={() => select('member')}>♟ {account?.displayName || 'My profile'}</button>
      <button type="button" onClick={onFeed}>← Feed</button>
    </nav>
    {!profile ? <section className="panel party-profile-empty">
      <h1>{accountLoading ? 'Opening your profile…' : 'Your profile awaits'}</h1>
      {!accountLoading && <><p>Sign in with your existing WildCard account to view your personal timeline.</p><button type="button" onClick={onSignIn}>Sign in</button></>}
    </section> : <>
      <ProfileHeader profile={profile} house={house} actions={house ? <button type="button" onClick={onAskPenny}>✦ Ask Penny</button> : <><button type="button" onClick={onEdit}>Edit profile</button><button type="button" onClick={onMessage}>Messenger</button></>} />
      <nav className="party-profile-tabs" aria-label="Profile sections">
        {(house ? ['timeline', 'about'] : ['timeline', 'about', 'friends']).map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>{name === 'timeline' ? 'Timeline' : name === 'about' ? 'About' : 'Friends'}</button>)}
        <span className="party-profile-planned">{house ? 'Member friendships only · Photos planned' : 'Photos · planned'}</span>
      </nav>
      <div className="party-profile-body">
        <aside className="panel party-profile-about">
          <span className="panel-label">INTRO</span>
          <h2>About</h2>
          <p>{profile.bio || 'No bio added yet.'}</p>
          {house ? <a href="https://www.wildcarddev.com/">WildCard DEV ↗</a> : <button type="button" onClick={onEdit}>Edit bio</button>}
        </aside>
        <section className="party-profile-timeline" aria-label={tab === 'timeline' ? 'Timeline' : 'About this profile'}>
          {tab === 'friends' && !house ? <PartyFriends key={account.id} /> : tab === 'about' ? <article className="panel party-profile-entry"><h2>About {profile.displayName}</h2><p>{profile.bio || 'No bio added yet.'}</p><p className="party-profile-muted">@{profile.handle}</p></article>
          : house ? <article className="panel party-profile-entry"><span className="panel-label">HOUSE NOTICE</span><h2>Welcome to WildCard Party</h2><p>Our community has a new home. Personal profiles are the first step toward a more connected Party.</p><button type="button" onClick={onFeed}>Explore the feed</button><small className="party-profile-muted">Site introduction · not a member-authored post</small></article>
          : feedLoading ? <div className="panel party-profile-entry">Loading recent posts…</div>
          : feedError ? <div className="panel party-profile-entry" role="status">Recent posts are unavailable. {feedError}</div>
          : <>
            <div className="panel party-profile-entry"><h2>Recent posts</h2><p className="party-profile-muted">Your posts from the latest loaded feed. Full timeline history is planned.</p><button type="button" onClick={onFeed}>Write a post in the feed</button></div>
            {timeline.length ? timeline.map(post => <article className="panel party-profile-entry" key={post.id}><header><strong>{profile.displayName}</strong><small>{post.createdAt ? new Date(post.createdAt).toLocaleDateString() : post.time}</small></header><p>{post.text}</p><small>{post.comments || 0} comments</small></article>) : <div className="panel party-profile-entry"><p>No recent posts from your account in the loaded feed.</p></div>}
          </>}
        </section>
      </div>
    </>}
  </div>
}
