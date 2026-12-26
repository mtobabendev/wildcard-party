import {useProfileDetails,ProfileDetailsEditor,ProfileDetailsDisplay,FeaturedPhoto} from './ProfileDetails.jsx'
import PartyPhotos from './PartyPhotos.jsx'
import { useState } from 'react'
import PartyFriends from './PartyFriends.jsx'
import { ProfilePrivacy,ConnectedProfile } from './ConnectedProfile.jsx'
import { profileInitial } from './profile-model.js'
import { MemberArtwork, useMemberArtwork } from './MemberArtwork.jsx'
import MemberTimeline from './MemberTimeline.jsx'
import './profiles.css'

const penny = {
  displayName: 'Penny Bella Morningstar',
  handle: 'lilith.root',
  bio: 'Controlled chaos. Uncontrolled compassion. Community concierge, operator and Queen of Spades.',
  avatar: '/assets/penny/card-art/PennyFBProfilePic1-poster.webp',
  role: 'WILDCARD PARTY · SITE PERSONA',
}

function ProfileHeader({ profile, house, actions, artwork }) {
  return <section className={'panel party-profile-header' + (house ? ' party-profile-house' : ' profile-theme-'+(profile.details?.theme||'spade'))}>
    <div className="party-profile-cover" aria-hidden="true"><span>♠</span>{!house && <MemberArtwork kind="cover" artwork={artwork}/>}<small>WILDCARD PARTY // {house ? 'QUEEN OF SPADES' : 'MEMBER IDENTITY'}</small></div>
    <div className="party-profile-identity">
      <div className="party-profile-avatar">
        {profile.avatar ? <img src={profile.avatar} alt="" width="104" height="104" decoding="async" /> : <><span aria-hidden="true">{profileInitial(profile.displayName)}</span><MemberArtwork kind="avatar" artwork={artwork}/></>}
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

export default function PartyProfiles({ initialFriends=false, initialMember=null, account, posts, accountLoading, feedLoading, feedError, onEdit, onSignIn, onFeed, onMessage, onAskPenny }) {
  const [view, setView] = useState((initialFriends||initialMember===account?.id)&&account?'member':'penny')
  const [tab, setTab] = useState(initialFriends&&account?'friends':'timeline')
  const [visitor,setVisitor]=useState(()=>initialMember&&account&&initialMember!==account.id?{id:initialMember,actor:account.id}:null)
  const house = view === 'penny'
  const custom = useProfileDetails(!house?account?.id:null)
  const profile = house ? penny : account?{...account,details:custom.details}:null
  const artwork = useMemberArtwork(account?.id)
  function select(next) { setVisitor(null);setView(next); setTab('timeline') }
  if(initialMember&&!account)return <section className="panel party-profile-empty">
    <h1>{accountLoading?'Opening member profile…':'Member profile'}</h1>
    {!accountLoading&&<><p>Sign in to view this member under their existing privacy settings.</p><button type="button" onClick={onSignIn}>Sign in</button></>}
  </section>
  if(visitor?.actor===account?.id&&account?.id)return <ConnectedProfile key={visitor.id} memberId={visitor.id} Header={ProfileHeader} onBack={()=>setVisitor(null)}/>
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
      <ProfileHeader profile={profile} house={house} artwork={artwork} actions={house ? <button type="button" onClick={onAskPenny}>✦ Ask Penny</button> : <><button type="button" onClick={onEdit}>Edit profile</button><button type="button" onClick={onMessage}>Messenger</button></>} />
      {!house && <><ProfilePrivacy key={account.id}/>{artwork.editor}<ProfileDetailsEditor state={custom}/></>}
      <nav className="party-profile-tabs" aria-label="Profile sections">
        {(house ? ['timeline', 'about'] : ['timeline', 'about', 'friends','photos']).map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>{name === 'timeline' ? 'Timeline' : name === 'about' ? 'About' : name==='photos'?'Photos':'Friends'}</button>)}
        <span className="party-profile-planned">{house ? 'Member friendships only · Photos planned' : 'Member albums'}</span>
      </nav>
      <div className="party-profile-body">
        <aside className="panel party-profile-about">
          <span className="panel-label">INTRO</span>
          <h2>About</h2>
          <p>{profile.bio || 'No bio added yet.'}</p>
          {!house&&<ProfileDetailsDisplay details={profile.details}/>}
          {house ? <a href="https://www.wildcarddev.com/">WildCard DEV ↗</a> : <button type="button" onClick={onEdit}>Edit bio</button>}
        </aside>
        <section className="party-profile-timeline" aria-label={tab === 'timeline' ? 'Timeline' : 'About this profile'}>
          {!house&&tab==='timeline'&&<FeaturedPhoto key={profile.details?.featuredPhoto||'none'} details={profile.details}/>}
          {tab==='photos'&&!house?<PartyPhotos key={account.id} account={account} mineOnly/>:tab === 'friends' && !house ? <PartyFriends key={account.id} onVisit={id=>setVisitor({id,actor:account.id})} /> : tab === 'about' ? <article className="panel party-profile-entry"><h2>About {profile.displayName}</h2><p>{profile.bio || 'No bio added yet.'}</p><p className="party-profile-muted">@{profile.handle}</p>{!house&&<ProfileDetailsDisplay details={profile.details}/>}</article>
          : house ? <article className="panel party-profile-entry"><span className="panel-label">HOUSE NOTICE</span><h2>Welcome to WildCard Party</h2><p>Our community has a new home. Personal profiles are the first step toward a more connected Party.</p><button type="button" onClick={onFeed}>Explore the feed</button><small className="party-profile-muted">Site introduction · not a member-authored post</small></article>
          : <MemberTimeline key={account.id} account={account} onFeed={onFeed} />}
        </section>
      </div>
    </>}
  </div>
}
