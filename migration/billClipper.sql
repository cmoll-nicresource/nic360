-- Additive metadata for Bill Clipper. Existing content and versions are retained.
BEGIN;
SET LOCAL lock_timeout = '10s';
ALTER TABLE public.bills ADD COLUMN IF NOT EXISTS state_net_id varchar;
ALTER TABLE public.bills ADD COLUMN IF NOT EXISTS checked_through timestamp(3) with time zone;
ALTER TABLE public.bills ADD COLUMN IF NOT EXISTS state_net jsonb;
ALTER TABLE public._bills_v ADD COLUMN IF NOT EXISTS version_state_net_id varchar;
ALTER TABLE public._bills_v ADD COLUMN IF NOT EXISTS version_checked_through timestamp(3) with time zone;
ALTER TABLE public._bills_v ADD COLUMN IF NOT EXISTS version_state_net jsonb;
ALTER TABLE public.bills_actions ADD COLUMN IF NOT EXISTS state_net_key varchar;
ALTER TABLE public._bills_v_version_actions ADD COLUMN IF NOT EXISTS state_net_key varchar;
CREATE UNIQUE INDEX IF NOT EXISTS bills_state_net_id_idx ON public.bills (state_net_id);
CREATE INDEX IF NOT EXISTS _bills_v_version_version_state_net_id_idx ON public._bills_v (version_state_net_id);
COMMIT;
