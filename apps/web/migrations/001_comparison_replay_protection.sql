-- PagoSync database migration 001
-- Purpose: Prevent duplicate recommendation token usage.
-- Existing comparison history is preserved.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.comparisons
ADD COLUMN recommendation_token_id UUID;

ALTER TABLE public.comparisons
ADD CONSTRAINT comparisons_recommendation_token_id_key
UNIQUE (recommendation_token_id);

COMMIT;
