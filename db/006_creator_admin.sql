BEGIN;
CREATE TABLE IF NOT EXISTS public.wildcard_creator_admin (
  slot boolean PRIMARY KEY CHECK (slot = true),
  account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
  assigned_by uuid NOT NULL REFERENCES public.wildcard_accounts(id),
  assigned_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.wildcard_creator_admin ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wildcard_creator_admin FROM PUBLIC, anon, authenticated;
COMMIT;
