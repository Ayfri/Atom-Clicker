-- Achievement Quarks go through claim_achievement_quarks, which only pays achievements the server saw earned. This older grant paid any
-- id it was given and nothing calls it anymore.
drop function if exists public.grant_achievement_quarks(uuid, text[], integer);
