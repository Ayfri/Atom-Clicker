-- Size limits on the profile columns players write themselves, each player reading only their own row, and bounds on the error log:
-- a daily insert cap, an hourly Discord cap and a 90 day retention.

-- Null passes every check.
alter table public.profiles
	add constraint profiles_picture_https check (picture like 'https://%' and char_length(picture) <= 2048),
	add constraint profiles_save_size check (octet_length(save::text) < 1000000),
	add constraint profiles_username_length check (char_length(username) between 1 and 64);

-- Stops the migration here if no unique index covers username alone: the signup below relies on one, and would fail without it.
explain insert into public.profiles (id, username) values (gen_random_uuid(), 'probe') on conflict (username) do nothing;

-- Skips empty names, cuts the one kept and drops an unusable avatar, so the checks above never make a signup fail. A taken name gets
-- the first free `-2`, `-3`... The insert itself claims it, so signups sharing a name at the same moment all go through.
create or replace function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
	v_name text := coalesce(
		nullif(new.raw_user_meta_data->>'username', ''),
		nullif(new.raw_user_meta_data->>'full_name', ''),
		nullif(new.raw_user_meta_data->>'name', ''),
		nullif(split_part(new.email, '@', 1), ''),
		'Anonymous'
	);
	v_number integer := 1;
	v_picture text := coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture');
	v_suffix text := '';
begin
	loop
		-- Only a taken username moves on to the next one, any other violation still raises.
		insert into public.profiles (id, username, picture)
		values (
			new.id,
			left(v_name, 64 - length(v_suffix)) || v_suffix,
			case when v_picture like 'https://%' and char_length(v_picture) <= 2048 then v_picture end
		)
		on conflict (username) do nothing;
		exit when found;
		v_number := v_number + 1;
		v_suffix := '-' || v_number;
	end loop;
	return new;
end;
$$;

-- A row holds the cloud save, so it is private to its player. The leaderboard and public profiles are read by the server.
drop policy if exists "Public profiles viewable" on public.profiles;
create policy "Users can view own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);

revoke execute on function public.get_leaderboard(integer) from public, anon, authenticated;

-- The request limit of the error route is counted per Worker isolate, so the table bounds what a day can add. A row over the cap is
-- dropped without an error.
create or replace function public.cap_error_logs() returns trigger
language plpgsql
set search_path = public
as $$
begin
	if (select count(*) from error_logs where created_at > now() - interval '24 hours') >= 200 then
		return null;
	end if;
	return new;
end;
$$;

create or replace trigger error_logs_cap
	before insert on public.error_logs
	for each row
	execute function public.cap_error_logs();

create or replace function public.send_error_to_discord() returns trigger
language plpgsql
security definer
set search_path = public
as $function$
DECLARE
	webhook_url TEXT;
	discord_payload JSONB;
	browser_ua TEXT;
	screen_info TEXT;
	client_info TEXT;
	game_state_summary JSONB;
	warnings_count INT;
	save_status TEXT;
	embed_color INT;
BEGIN
	webhook_url := get_secret('DISCORD_ERROR_WEBHOOK_URL');

	IF webhook_url IS NULL OR webhook_url = '' THEN
		RETURN NEW;
	END IF;

	-- At most 10 posts per clock hour so a burst can't flood the channel, the later rows are only stored. This row is already counted.
	IF (SELECT count(*) FROM error_logs WHERE created_at >= date_trunc('hour', now())) > 10 THEN
		RETURN NEW;
	END IF;

	-- Client context, appVersion and sessionId are only present on reports from the new client
	browser_ua := NEW.browser_info->>'userAgent';
	screen_info := COALESCE(
		(NEW.browser_info->>'screenWidth')::TEXT || 'x' || (NEW.browser_info->>'screenHeight')::TEXT,
		'Unknown'
	);
	client_info := COALESCE(SUBSTRING(browser_ua, 1, 120), 'Unknown') ||
		E'\nScreen: ' || screen_info ||
		E'\nLang: ' || COALESCE(NEW.browser_info->>'language', 'Unknown') ||
		E'\nBuild: ' || COALESCE(NEW.browser_info->>'appVersion', 'Unknown') ||
		E'\nSession: ' || COALESCE(NEW.browser_info->>'sessionId', 'Unknown');

	-- Save integrity, tells a genuine bug apart from an edited save at a glance
	warnings_count := CASE
		WHEN jsonb_typeof(NEW.game_state->'saveWarnings') = 'array' THEN jsonb_array_length(NEW.game_state->'saveWarnings')
		ELSE 0
	END;
	save_status := CASE
		WHEN NEW.game_state->>'saveTampered' = 'true' THEN '⚠️ Edited outside the game'
		WHEN NEW.game_state->>'saveTampered' = 'false' AND warnings_count > 0 THEN '⚠️ ' || warnings_count::TEXT || ' plausibility warning(s)'
		WHEN NEW.game_state->>'saveTampered' = 'false' THEN '✅ Clean'
		ELSE '❔ Unknown'
	END;
	embed_color := CASE WHEN NEW.game_state->>'saveTampered' = 'true' THEN 16753920 ELSE 16711680 END;

	-- Curated summary, each COALESCE falls back to the pre-allow-list payload shape
	game_state_summary := jsonb_build_object(
		'atoms', COALESCE(NEW.game_state->'atoms', NEW.game_state->'currencies'->'Atoms'->'amount'),
		'protons', COALESCE(NEW.game_state->'protons', NEW.game_state->'currencies'->'Protons'->'amount'),
		'electrons', COALESCE(NEW.game_state->'electrons', NEW.game_state->'currencies'->'Electrons'->'amount'),
		'photons', COALESCE(NEW.game_state->'photons', NEW.game_state->'currencies'->'Photons'->'amount'),
		'totalXP', NEW.game_state->'totalXP',
		'totalClicks', COALESCE(NEW.game_state->'totalClicks', NEW.game_state->'totalClicksAllTime'),
		'upgrades', NEW.game_state->'upgrades',
		'achievements', NEW.game_state->'achievements',
		'realm', COALESCE(NEW.game_state->'realm', NEW.game_state->'selectedRealmId'),
		'radiationMass', COALESCE(NEW.game_state->'radiationMass', NEW.game_state->'radiation'->'mass'),
		'saveVersion', NEW.game_state->'version'
	);

	-- Text sent by the client loses its backticks, so it stays inside its code span or block.
	discord_payload := jsonb_build_object(
		'allowed_mentions', jsonb_build_object('parse', '[]'::JSONB),
		'username', 'Atom Clicker Errors',
		'embeds', jsonb_build_array(
			jsonb_build_object(
				'title', '🚨 Production Error',
				'url', 'https://supabase.com/dashboard/project/lsdiecobeqxchkiffdwj/editor/254431',
				'description', '```' || SUBSTRING(replace(COALESCE(NEW.error_message, 'Unknown error'), '`', ''), 1, 2000) || '```',
				'color', embed_color,
				'timestamp', NEW.created_at::TEXT,
				'fields',
					jsonb_build_array(
						jsonb_build_object(
							'name', '🔗 URL',
							'value', '`' || SUBSTRING(replace(COALESCE(NEW.url, 'Unknown'), '`', ''), 1, 256) || '`',
							'inline', true
						),
						jsonb_build_object(
							'name', '👤 User ID',
							'value', '`' || COALESCE(NEW.user_id::TEXT, 'Anonymous') || '`',
							'inline', true
						),
						jsonb_build_object(
							'name', '🛡️ Save',
							'value', save_status,
							'inline', true
						),
						jsonb_build_object(
							'name', '🖥️ Client',
							'value', '```' || SUBSTRING(replace(client_info, '`', ''), 1, 900) || '```',
							'inline', false
						),
						jsonb_build_object(
							'name', '🎮 Game State',
							'value', '```json' || E'\n' || SUBSTRING(replace(game_state_summary::TEXT, '`', ''), 1, 800) || E'\n```',
							'inline', false
						)
					)
					||
					CASE
						WHEN NEW.stack_trace IS NOT NULL THEN
							jsonb_build_array(
								jsonb_build_object(
									'name', '📜 Stack Trace',
									'value', '```' || SUBSTRING(replace(NEW.stack_trace, '`', ''), 1, 1000) || '```',
									'inline', false
								)
							)
						ELSE '[]'::JSONB
					END,
				'footer', jsonb_build_object(
					'text', 'Error ID: ' || NEW.id::TEXT
				)
			)
		)
	);

	PERFORM net.http_post(
		url := webhook_url,
		body := discord_payload,
		headers := jsonb_build_object(
			'Content-Type', 'application/json'
		)
	);
	RETURN NEW;
END;
$function$;

revoke execute on function public.cap_error_logs() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.send_error_to_discord() from public, anon, authenticated;

select cron.schedule(
	'error-logs-retention',
	'37 4 * * *',
	$$delete from public.error_logs where created_at < now() - interval '90 days'$$
);
