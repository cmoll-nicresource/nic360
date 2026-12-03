-- Additive: PublicationIssue.adChoices (relationship -> publication-ads,
-- hasMany), the editor's pick where active ads share a rank. Adds a nullable
-- column, index and foreign key to the issue relationship tables (live and
-- versions); no row is changed. Safe to run more than once.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.publication_issues_rels ADD COLUMN IF NOT EXISTS publication_ads_id integer;
CREATE INDEX IF NOT EXISTS publication_issues_rels_publication_ads_id_idx ON public.publication_issues_rels USING btree (publication_ads_id);
DO $$ BEGIN
  ALTER TABLE public.publication_issues_rels ADD CONSTRAINT publication_issues_rels_publication_ads_fk FOREIGN KEY (publication_ads_id) REFERENCES public.publication_ads(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public._publication_issues_v_rels ADD COLUMN IF NOT EXISTS publication_ads_id integer;
CREATE INDEX IF NOT EXISTS _publication_issues_v_rels_publication_ads_id_idx ON public._publication_issues_v_rels USING btree (publication_ads_id);
DO $$ BEGIN
  ALTER TABLE public._publication_issues_v_rels ADD CONSTRAINT _publication_issues_v_rels_publication_ads_fk FOREIGN KEY (publication_ads_id) REFERENCES public.publication_ads(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMIT;
