-- Collider: every injection broadcasts the new total, so an open Collider window follows it without polling.

create or replace function public.inject_collider(
	p_cooldown_seconds integer,
	p_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
	v_last timestamptz;
	v_today integer;
	v_total bigint;
begin
	insert into public.collider_players (user_id) values (p_user_id)
		on conflict (user_id) do nothing;

	select last_injected_at into v_last
	from public.collider_players
	where user_id = p_user_id
	for update;

	if v_last is not null and v_last > now() - make_interval(secs => p_cooldown_seconds) then
		return public.get_collider(p_cooldown_seconds, p_user_id) || jsonb_build_object('status', 'cooldown');
	end if;

	update public.collider_players
	set injections = injections + 1,
		last_injected_at = now()
	where user_id = p_user_id;

	-- Supabase's pg_safeupdate rejects an UPDATE without a WHERE clause, even on this single row.
	update public.collider_total
	set today = case when today_date = (now() at time zone 'utc')::date then today + 1 else 1 end,
		today_date = (now() at time zone 'utc')::date,
		total = total + 1
	where id
	returning total, today into v_total, v_today;

	-- realtime.send traps its own errors, a Realtime outage never blocks an injection.
	perform realtime.send(jsonb_build_object('today', v_today, 'total', v_total), 'total', 'collider', true);

	return public.get_collider(p_cooldown_seconds, p_user_id) || jsonb_build_object('status', 'ok');
end;
$$;

revoke all on function public.inject_collider(integer, uuid) from public, anon, authenticated;

-- The channel is private and has no insert policy on purpose: a player able to broadcast could fake a total, which would inflate the
-- production bonus of the others and get their honest scores refused by the audit.
create policy collider_total_select_broadcast on realtime.messages
	for select to authenticated
	using ((select realtime.topic()) = 'collider' and extension = 'broadcast');
