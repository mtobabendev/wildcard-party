-- Native creator broadcast channels. Existing WildCard identities, no separate login.
CREATE TABLE IF NOT EXISTS public.wildcard_vip_members (
 area text NOT NULL CHECK (area IN ('penny','kandy','ashley','lucy','erica')),
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 active boolean NOT NULL DEFAULT true, muted boolean NOT NULL DEFAULT false,
 joined_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(area,account_id)
);
CREATE TABLE IF NOT EXISTS public.wildcard_vip_posts (
 id uuid PRIMARY KEY, area text NOT NULL CHECK (area IN ('penny','kandy','ashley','lucy','erica')),
 actor_id uuid REFERENCES public.wildcard_accounts(id) ON DELETE SET NULL,
 body text NOT NULL, media jsonb NOT NULL DEFAULT '[]', poll jsonb NOT NULL DEFAULT '[]',
 replies boolean NOT NULL DEFAULT false, live boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wildcard_vip_posts_area_idx ON public.wildcard_vip_posts(area,created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS public.wildcard_vip_seen (
 post_id uuid REFERENCES public.wildcard_vip_posts(id) ON DELETE CASCADE,
 account_id uuid REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 PRIMARY KEY(post_id,account_id)
);
CREATE TABLE IF NOT EXISTS public.wildcard_vip_reactions (
 post_id uuid REFERENCES public.wildcard_vip_posts(id) ON DELETE CASCADE,
 account_id uuid REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 emoji text NOT NULL, PRIMARY KEY(post_id,account_id,emoji)
);
CREATE TABLE IF NOT EXISTS public.wildcard_vip_votes (
 post_id uuid REFERENCES public.wildcard_vip_posts(id) ON DELETE CASCADE,
 account_id uuid REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 choice integer NOT NULL CHECK(choice BETWEEN 0 AND 4), PRIMARY KEY(post_id,account_id)
);
CREATE TABLE IF NOT EXISTS public.wildcard_vip_replies (
 id uuid PRIMARY KEY, post_id uuid NOT NULL REFERENCES public.wildcard_vip_posts(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wildcard_vip_replies_post_idx ON public.wildcard_vip_replies(post_id,created_at DESC);
ALTER TABLE public.wildcard_vip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wildcard_vip_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wildcard_vip_seen ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wildcard_vip_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wildcard_vip_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wildcard_vip_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wildcard_vip_members,public.wildcard_vip_posts,public.wildcard_vip_seen,public.wildcard_vip_reactions,public.wildcard_vip_votes,public.wildcard_vip_replies FROM PUBLIC;
