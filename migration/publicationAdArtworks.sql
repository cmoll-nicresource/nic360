-- PublicationAd artworks: an ad holds several artworks, and either the one an
-- editor marks as running is used, or they cycle weekly, semi-monthly or
-- monthly. Adds two enum types, two columns and the `publication_ads_artworks`
-- array table, then copies each existing ad's single image in as its first
-- (and running) artwork. Ads that already have artworks are not touched.
--
-- The old `image_id` column stays so the app still running during the deploy
-- keeps working; it is only made optional, because the new app no longer
-- writes it. Nothing is dropped. Safe to run more than once: run it right
-- before deploying, and again after if an ad was created in between.
BEGIN;
SET LOCAL lock_timeout = '10s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_publication_ads_artwork_mode') THEN
    CREATE TYPE public.enum_publication_ads_artwork_mode AS ENUM ('manual', 'cycle');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_publication_ads_cycle_every') THEN
    CREATE TYPE public.enum_publication_ads_cycle_every AS ENUM ('weekly', 'semi-monthly', 'monthly');
  END IF;
END
$$;

ALTER TABLE public.publication_ads
  ADD COLUMN IF NOT EXISTS artwork_mode public.enum_publication_ads_artwork_mode
    DEFAULT 'manual'::public.enum_publication_ads_artwork_mode NOT NULL,
  ADD COLUMN IF NOT EXISTS cycle_every public.enum_publication_ads_cycle_every;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'publication_ads' AND column_name = 'image_id'
  ) THEN
    ALTER TABLE public.publication_ads ALTER COLUMN image_id DROP NOT NULL;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.publication_ads_artworks (
  _order integer NOT NULL,
  _parent_id integer NOT NULL,
  id varchar PRIMARY KEY NOT NULL,
  image_id integer NOT NULL,
  label varchar,
  current boolean DEFAULT false
);

CREATE INDEX IF NOT EXISTS publication_ads_artworks_order_idx ON public.publication_ads_artworks USING btree (_order);
CREATE INDEX IF NOT EXISTS publication_ads_artworks_parent_id_idx ON public.publication_ads_artworks USING btree (_parent_id);
CREATE INDEX IF NOT EXISTS publication_ads_artworks_image_idx ON public.publication_ads_artworks USING btree (image_id);

DO $$ BEGIN
  ALTER TABLE public.publication_ads_artworks ADD CONSTRAINT publication_ads_artworks_parent_id_fk
    FOREIGN KEY (_parent_id) REFERENCES public.publication_ads(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.publication_ads_artworks ADD CONSTRAINT publication_ads_artworks_image_id_media_id_fk
    FOREIGN KEY (image_id) REFERENCES public.media(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Each existing ad's image becomes its first, running artwork. Row ids are
-- 24 hex characters, the shape Payload gives array rows.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'publication_ads' AND column_name = 'image_id'
  ) THEN
    INSERT INTO public.publication_ads_artworks (_order, _parent_id, id, image_id, current)
    SELECT 1, ad.id, left(md5('publication-ad-artwork-' || ad.id::text || '-' || clock_timestamp()::text), 24), ad.image_id, true
    FROM public.publication_ads ad
    WHERE ad.image_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.publication_ads_artworks a WHERE a._parent_id = ad.id);
  END IF;
END
$$;

COMMIT;
