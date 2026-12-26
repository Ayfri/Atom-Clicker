-- One degraded session alert per player or device and per (build, cause) a day, none for a browser with a sped up clock, and none
-- for a modest device until the same cause shows up on three of them.
alter table public.client_sessions drop constraint if exists client_sessions_notify_skipped_check;
alter table public.client_sessions add constraint client_sessions_notify_skipped_check
	check (notify_skipped in ('cause', 'clock', 'global', 'hardware', 'no_webhook', 'player'));

-- The cause, problem and summary freeze once the alert went out. A degraded session that turns smooth again also keeps them,
-- so it still counts among the devices of its cause.
create or replace function public.update_client_session(
	p_cause text, p_degraded boolean, p_game jsonb, p_id uuid, p_perf jsonb, p_problem text, p_summary text, p_write_key uuid
) returns boolean
language plpgsql
set search_path = public
as $$
begin
	update client_sessions
	set cause = case when notified_at is not null or (degraded and p_problem is null) then cause else p_cause end,
		degraded = degraded or p_degraded,
		degraded_at = coalesce(degraded_at, case when p_degraded then now() end),
		game = p_game,
		last_seen_at = now(),
		perf = p_perf,
		problem = case when notified_at is not null or (degraded and p_problem is null) then problem else p_problem end,
		summary = case when notified_at is not null or (degraded and p_problem is null) then summary else p_summary end,
		updates = updates + 1
	where id = p_id
		and write_key = p_write_key
		and updates < 300
		and started_at > now() - interval '2 days';
	return found;
end;
$$;

create or replace function public.send_degraded_session_to_discord() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_devices integer;
	v_modest_devices integer;
	v_skip text;
	v_webhook text;
begin
	perform pg_advisory_xact_lock(hashtext('client_sessions_discord'));

	-- Devices degraded on this build and cause in the last 24 h, this one included. Updates stop 2 days after started_at, so
	-- such a row started less than 3 days ago, which keeps the read on the started_at index.
	select count(distinct d.device_key),
		count(distinct d.device_key) filter (where (d.device->>'cores')::numeric <= 2 or (d.device->>'memoryGb')::numeric <= 4)
	into v_devices, v_modest_devices
	from (
		select s.device_key, s.device from client_sessions s
		where s.started_at > now() - interval '3 days' and s.degraded_at > now() - interval '24 hours'
			and s.app_version = new.app_version and s.cause is not distinct from new.cause and s.notify_skipped is distinct from 'clock'
		union all
		select new.device_key, new.device
	) d;

	v_skip := case
		-- More visible time than the server saw go by: the browser clock runs fast, its timings mean nothing.
		when (new.perf->'totals'->>'visibleMs')::numeric > extract(epoch from now() - new.started_at + interval '5 minutes') * 1000 then 'clock'
		-- Identical machines can share a device_key when the browser refuses storage: one alert less, the row is kept anyway.
		when exists (
			select 1 from client_sessions s
			where s.notified_at > now() - interval '24 hours' and s.id <> new.id and (s.user_id = new.user_id or s.device_key = new.device_key)
		) then 'player'
		when exists (
			select 1 from client_sessions s
			where s.notified_at > now() - interval '24 hours' and s.app_version = new.app_version and s.cause is not distinct from new.cause
		) then 'cause'
		-- One modest device being slow is expected, three with the same cause point at the game. An unknown value is not modest.
		when ((new.device->>'cores')::numeric <= 2 or (new.device->>'memoryGb')::numeric <= 4) and v_devices < 3 then 'hardware'
		when (select count(*) from client_sessions s where s.notified_at > now() - interval '1 hour') >= 6 then 'global'
	end;

	if v_skip is null then
		v_webhook := coalesce(nullif(get_secret('DISCORD_PERF_WEBHOOK_URL'), ''), nullif(get_secret('DISCORD_ERROR_WEBHOOK_URL'), ''));
		if v_webhook is null then
			v_skip := 'no_webhook';
		end if;
	end if;

	if v_skip is not null then
		new.notify_skipped := v_skip;
		return new;
	end if;

	new.notified_at := now();
	-- The summary is built and sanitized by the server, device fields come from the row and lose their backticks here.
	perform net.http_post(
		url := v_webhook,
		body := jsonb_build_object(
			'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb),
			'embeds', jsonb_build_array(jsonb_build_object(
				'color', 16753920,
				'description', substring(coalesce(new.summary, 'No summary'), 1, 3800),
				'fields', jsonb_build_array(
					jsonb_build_object('inline', false, 'name', 'Device', 'value', '```' || substring(replace(
						coalesce(new.in_app_browser || E' in-app browser\n', '') ||
						substring(new.user_agent, 1, 160) ||
						E'\nScreen: ' || coalesce(new.device->>'screenWidth', '?') || 'x' || coalesce(new.device->>'screenHeight', '?') ||
						' @' || coalesce(new.device->>'pixelRatio', '?') ||
						E'\nCores: ' || coalesce(new.device->>'cores', '?') || ', memory: ' || coalesce(new.device->>'memoryGb', '?') || ' GB' ||
						E'\nStandalone: ' || coalesce(new.device->>'standalone', '?'), '`', ''), 1, 900) || '```'),
					jsonb_build_object('inline', true, 'name', 'Build', 'value', '`' || replace(new.app_version, '`', '') || '`'),
					jsonb_build_object('inline', true, 'name', 'Player', 'value', '`' || coalesce(new.user_id::text, 'Anonymous') || '`'),
					jsonb_build_object('inline', false, 'name', 'Seen on', 'value',
						v_devices || case when v_devices = 1 then ' device' else ' devices' end ||
						' in 24 h, ' || v_modest_devices || ' with 4 GB of memory or 2 cores at most')
				),
				'footer', jsonb_build_object('text', 'Session ' || new.id::text),
				'timestamp', now()::text,
				'title', substring('Degraded session: ' || coalesce(new.problem, 'unclassified'), 1, 250),
				'url', 'https://supabase.com/dashboard/project/lsdiecobeqxchkiffdwj/editor'
			)),
			'username', 'Atom Clicker Performance'
		),
		headers := jsonb_build_object('Content-Type', 'application/json')
	);
	return new;
end;
$$;

revoke execute on function public.update_client_session(text, boolean, jsonb, uuid, jsonb, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.send_degraded_session_to_discord() from public, anon, authenticated;
