-- A save the audit found forged can pass again after a prestige resets its counters. Its submissions are still accepted, but for 30
-- days its score cannot enter the top 100. A new game is not concerned.
create or replace function public.record_score(
	p_user_id uuid,
	p_atoms numeric,
	p_level integer,
	p_valid boolean,
	p_issues text[],
	p_warnings text[],
	p_snapshot jsonb,
	p_username text default null,
	p_picture text default null,
	p_achievement_ids text[] default null
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
	v_best numeric;
	v_board_atoms numeric;
	v_board_level integer;
	v_held boolean := false;
	v_latest score_snapshots%rowtype;
	v_status text := case when p_valid then 'valid' else 'rejected' end;
begin
	-- The profile row lock serialises the submissions of one player.
	select case when atoms ~ '^[0-9.eE+-]+$' then atoms::numeric end into v_best from profiles where id = p_user_id for update;
	if not found then
		raise exception 'Profile not found for user %', p_user_id;
	end if;

	-- Ranking the score reads every profile, so only a tagged save pays for it.
	if p_valid and exists (
		select 1 from score_snapshots
		where user_id = p_user_id
			and status = 'rejected'
			and 'forged' = any(issues)
			and received_at > now() - interval '30 days'
			and snapshot->'startDate' = p_snapshot->'startDate'
	) then
		select count(*) < 100 into v_held
		from (
			select 1 from profiles
			where id <> p_user_id and case when atoms ~ '^[0-9.eE+-]+$' then atoms::numeric > p_atoms end
			limit 100
		) as above;
	end if;

	-- A held score is never stored, so no rollback or later game can bring it to the board.
	if v_held then
		select coalesce(max(atoms), 0), coalesce(max(level), 0) into p_atoms, p_level from score_snapshots where user_id = p_user_id and status = 'valid';
	end if;

	select * into v_latest from score_snapshots where user_id = p_user_id order by opened_at desc limit 1;

	-- A tagged row keeps its game: another one opens its own row instead of taking the tag over.
	if v_latest.id is not null and v_latest.status = v_status and v_latest.opened_at > now() - interval '1 hour'
		and ('forged' <> all(v_latest.issues) or v_latest.snapshot->'startDate' = p_snapshot->'startDate') then
		update score_snapshots
		set atoms = greatest(atoms, p_atoms),
			issues = case when 'forged' = any(issues) and 'forged' <> all(p_issues) then array_append(p_issues, 'forged') else p_issues end,
			level = greatest(level, p_level),
			received_at = now(),
			snapshot = p_snapshot,
			warnings = array(select distinct unnest(warnings || p_warnings))
		where id = v_latest.id;
	else
		insert into score_snapshots (atoms, issues, level, snapshot, status, user_id, warnings)
		values (p_atoms, p_issues, p_level, p_snapshot, v_status, p_user_id, p_warnings);
		-- A month of hourly rows is enough to roll back to, the best valid row always stays.
		delete from score_snapshots s
		where s.user_id = p_user_id
			and s.received_at < now() - interval '30 days'
			and s.id is distinct from (select id from score_snapshots where user_id = p_user_id and status = 'valid' order by atoms desc limit 1);
	end if;

	-- The board only ever shows verified rows, so a score written before the audit existed is replaced by the first verified one.
	if p_valid then
		-- Only a state that passes the audit proves its achievements, a Quark claim pays for the ones remembered here.
		perform remember_achievements(p_user_id, p_achievement_ids);
		select max(atoms), max(level) into v_board_atoms, v_board_level from score_snapshots where user_id = p_user_id and status = 'valid';
		update profiles
		set atoms = case when v_held then atoms else v_board_atoms::text end,
			last_updated = case when not v_held and (v_best is null or v_board_atoms > v_best) then now() else last_updated end,
			level = case when v_held then level else v_board_level end,
			picture = coalesce(p_picture, picture),
			updated_at = now(),
			username = coalesce(p_username, username)
		where id = p_user_id;
		return jsonb_build_object('status', 'valid');
	end if;

	-- A rejected state within three orders of magnitude of the board score taints it, along with every valid row it could have grown from.
	if v_best is null or p_atoms * 1000 >= v_best then
		update score_snapshots set status = 'rolled_back' where user_id = p_user_id and status = 'valid' and atoms * 1000 >= p_atoms;
		-- A save held before it ever had a score leaves a valid row at 0, which must not put the player on the board.
		select nullif(max(atoms), 0), max(level) into v_board_atoms, v_board_level from score_snapshots where user_id = p_user_id and status = 'valid';
		update profiles set atoms = coalesce(v_board_atoms::text, ''), level = coalesce(v_board_level, 0), updated_at = now() where id = p_user_id;
		return jsonb_build_object('status', 'rolled_back');
	end if;

	return jsonb_build_object('status', 'rejected');
end;
$$;

revoke execute on function public.record_score(uuid, numeric, integer, boolean, text[], text[], jsonb, text, text, text[]) from public, anon, authenticated;
