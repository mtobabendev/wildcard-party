-- Apply as existing Party schema owner after approval.
BEGIN;
ALTER TABLE party_social.reports DROP CONSTRAINT reports_kind_check;
ALTER TABLE party_social.reports ADD CONSTRAINT reports_kind_check CHECK(kind IN ('post','restricted','ward','photo','conversation'));
COMMIT;
