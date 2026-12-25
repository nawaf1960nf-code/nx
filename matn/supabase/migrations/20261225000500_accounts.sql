-- مَتن: طبقة الحسابات — حد المحاولات، تعطيل الحساب، إحصاءات المالك (أعداد فقط)،
-- مواضع الإعلانات، تدقيق تغييرات المالك، وصورة واحدة مشتركة في كل وقت.
-- القاعدة نفسها: RLS على كل جدول، ومنح صريحة، ولا دالة تكشف بيانات تدريب أو قياسات أو صور أو دورة.

/* ---------- مفتاح الخدمة (سيرفر الموقع فقط) ---------- */

-- سوبابيس يمنح service_role هذه الصلاحيات افتراضيًا؛ نكتبها صراحةً حتى لا نعتمد على الافتراضي.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

/* ---------- رقم الجوال المكرر لا يكشف وجود حساب ---------- */

-- لو فشل التسجيل بسبب رقم مستخدم لعرف المهاجم أن الرقم مسجل. بدلًا من ذلك:
-- الحساب يُنشأ بلا رقم، وصاحبه يضيف رقمه من صفحة الحساب بعد الدخول (وهناك يظهر خطأ التكرار له وحده).
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_is_owner_email boolean;
  v_open boolean;
  v_name text;
  v_phone text;
  v_birth date;
  v_sex text;
begin
  v_is_owner_email := exists (select 1 from private.owner_emails o where o.email = lower(new.email));
  select s.signup_open into v_open from public.app_settings s;
  if not coalesce(v_open, true) and not v_is_owner_email then
    raise exception 'signup_closed' using errcode = 'P0001';
  end if;

  v_name := nullif(left(btrim(v_meta ->> 'full_name'), 80), '');
  v_phone := v_meta ->> 'phone';
  if v_phone is null or v_phone !~ '^\+[1-9][0-9]{7,14}$' then v_phone := null; end if;
  if v_phone is not null and exists (select 1 from public.profiles p where p.phone = v_phone) then
    v_phone := null;
  end if;
  if (v_meta ->> 'birth_date') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    begin
      v_birth := (v_meta ->> 'birth_date')::date;
      if v_birth <= date '1900-01-01' or v_birth > current_date then v_birth := null; end if;
    exception when others then
      v_birth := null;
    end;
  end if;
  v_sex := case when v_meta ->> 'sex' in ('male', 'female') then v_meta ->> 'sex' end;

  insert into public.profiles (id, full_name, phone, birth_date, sex, role)
  values (
    new.id, v_name, v_phone, v_birth, v_sex,
    case when v_is_owner_email and new.email_confirmed_at is not null then 'owner' else 'user' end
  );
  return new;
end;
$$;
revoke execute on function private.handle_new_user() from public;

/* ---------- الحساب المعطَّل لا يقرأ ولا يكتب ---------- */

create function private.is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.disabled_at is not null
  );
$$;
revoke execute on function private.is_active() from public;
grant execute on function private.is_active() to authenticated;

-- سياسة مقيِّدة (restrictive) فوق سياسات كل جدول يملك المستخدم صفوفه: تُضاف بـ AND على كل السياسات.
do $$
declare
  t text;
begin
  foreach t in array array[
    'workout_sessions', 'set_logs', 'set_revisions', 'body_metrics', 'cycle_logs', 'user_records', 'sync_ops',
    'progress_photos', 'photo_shares', 'photo_share_events', 'support_messages', 'entitlements'
  ]
  loop
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated using ((select private.is_active())) with check ((select private.is_active()))',
      t || '_active_only', t);
  end loop;
end;
$$;

create policy "progress photos: active accounts only" on storage.objects
  as restrictive for all to authenticated
  using (bucket_id <> 'progress-photos' or (select private.is_active()))
  with check (bucket_id <> 'progress-photos' or (select private.is_active()));

/* ---------- حد المحاولات (لمسارات السيرفر فقط) ---------- */

-- نافذة ثابتة لكل مفتاح. المفتاح بصمة (hash) يحسبها السيرفر: لا عنوان IP ولا إيميل خام هنا.
create table private.rate_limits (
  key text primary key check (char_length(key) between 1 and 200),
  window_start timestamptz not null,
  hits integer not null check (hits >= 0)
);
alter table private.rate_limits enable row level security;
revoke all on table private.rate_limits from public, anon, authenticated;

create function public.rate_limit_hit(p_key text, p_max integer, p_window_seconds integer)
returns table (allowed boolean, remaining integer, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_start timestamptz;
  v_hits integer;
begin
  if p_key is null or char_length(p_key) not between 1 and 200 or p_max < 1 or p_window_seconds < 1 then
    raise exception 'bad rate limit arguments' using errcode = '22023';
  end if;
  insert into private.rate_limits as r (key, window_start, hits)
  values (p_key, v_now, 1)
  on conflict (key) do update
    set window_start = case when r.window_start + make_interval(secs => p_window_seconds) <= v_now then v_now else r.window_start end,
        hits = case when r.window_start + make_interval(secs => p_window_seconds) <= v_now then 1 else r.hits + 1 end
  returning r.window_start, r.hits into v_start, v_hits;

  allowed := v_hits <= p_max;
  remaining := greatest(p_max - v_hits, 0);
  retry_after_seconds := case when allowed then 0
    else greatest(ceil(extract(epoch from (v_start + make_interval(secs => p_window_seconds) - v_now)))::integer, 1) end;
  return next;
end;
$$;
revoke execute on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;

create function private.purge_rate_limits()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  delete from private.rate_limits where window_start < now() - interval '2 days';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function private.purge_rate_limits() from public, authenticated;
grant execute on function private.purge_rate_limits() to service_role;

/* ---------- إحصاءات المالك: أعداد فقط ---------- */

create function public.admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_owner()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'accounts', (select count(*) from public.profiles),
    'confirmed', (select count(*) from auth.users u where u.email_confirmed_at is not null),
    'disabled', (select count(*) from public.profiles p where p.disabled_at is not null),
    'new_7d', (select count(*) from public.profiles p where p.created_at > now() - interval '7 days'),
    'new_30d', (select count(*) from public.profiles p where p.created_at > now() - interval '30 days'),
    'active_7d', (select count(*) from auth.users u where u.last_sign_in_at > now() - interval '7 days'),
    'workouts', (select count(*) from public.workout_sessions s where s.deleted_at is null and s.status = 'done'),
    'workouts_7d', (select count(*) from public.workout_sessions s
                    where s.deleted_at is null and s.status = 'done' and s.started_at > now() - interval '7 days'),
    'sets', (select count(*) from public.set_logs l where l.deleted_at is null),
    'active_photo_shares', (select count(*) from public.photo_shares s where s.revoked_at is null and s.expires_at > now())
  );
end;
$$;
revoke execute on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

/* ---------- تدقيق تغييرات المالك ---------- */

create function private.audit_app_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.signup_open is distinct from old.signup_open or new.indexing_allowed is distinct from old.indexing_allowed then
    insert into public.audit_log (actor_id, action, details)
    values ((select auth.uid()), 'settings.update',
            jsonb_build_object('signup_open', new.signup_open, 'indexing_allowed', new.indexing_allowed));
  end if;
  return null;
end;
$$;
revoke execute on function private.audit_app_settings() from public;
create trigger app_settings_audit after update on public.app_settings
  for each row execute function private.audit_app_settings();

create function private.audit_exercise_override()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, action, details)
  values ((select auth.uid()), 'exercise.' || lower(tg_op),
          jsonb_build_object('exercise_id', coalesce(new.exercise_id, old.exercise_id)));
  return null;
end;
$$;
revoke execute on function private.audit_exercise_override() from public;
create trigger exercise_overrides_audit after insert or update or delete on public.exercise_overrides
  for each row execute function private.audit_exercise_override();

/* ---------- شكل تعديل التمرين ---------- */

-- المفاتيح المسموحة فقط، ومعرّف يوتيوب بصيغته المعروفة (11 حرفًا) — الصيغة تُفحص، والوجود الفعلي للفيديو لا.
create function private.valid_exercise_override(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_object_keys(p) k
      where k not in ('hidden', 'nameAr', 'instructionsAr', 'youtubeId')
    )
    and (not p ? 'hidden' or jsonb_typeof(p -> 'hidden') = 'boolean')
    and (not p ? 'nameAr' or (jsonb_typeof(p -> 'nameAr') = 'string' and char_length(p ->> 'nameAr') between 1 and 120))
    and (not p ? 'instructionsAr' or (jsonb_typeof(p -> 'instructionsAr') = 'string' and char_length(p ->> 'instructionsAr') between 1 and 4000))
    and (not p ? 'youtubeId' or (jsonb_typeof(p -> 'youtubeId') = 'string' and p ->> 'youtubeId' ~ '^[A-Za-z0-9_-]{11}$'));
$$;
revoke execute on function private.valid_exercise_override(jsonb) from public;
grant execute on function private.valid_exercise_override(jsonb) to authenticated, service_role;

alter table public.exercise_overrides
  add constraint exercise_overrides_shape check (private.valid_exercise_override(data));

/* ---------- مواضع الإعلانات (كلها مغلقة) ---------- */

create table public.ad_slots (
  placement text primary key check (placement in ('library-end', 'progress-end', 'weekly-report-end')),
  enabled boolean not null default false,
  provider text check (provider is null or provider ~ '^[a-z0-9_-]{1,40}$'),
  unit_id text check (unit_id is null or char_length(unit_id) <= 120),
  updated_at timestamptz not null default now()
);
insert into public.ad_slots (placement) values ('library-end'), ('progress-end'), ('weekly-report-end');

alter table public.ad_slots enable row level security;
revoke all on table public.ad_slots from anon, authenticated;
grant select on table public.ad_slots to anon, authenticated;
grant update (enabled, provider, unit_id) on table public.ad_slots to authenticated;

create policy ad_slots_read_enabled_anon on public.ad_slots
  for select to anon using (enabled);
create policy ad_slots_read on public.ad_slots
  for select to authenticated using (enabled or (select private.is_owner()));
create policy ad_slots_owner_update on public.ad_slots
  for update to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));
create trigger ad_slots_touch before update on public.ad_slots
  for each row execute function private.touch_updated_at();
grant select, insert, update, delete on table public.ad_slots to service_role;

/* ---------- صورة واحدة مشتركة في كل وقت ---------- */

create function private.photo_share_single()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- القفل يمنع طلبين متزامنين من إنشاء مشاركتين.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 4243));
  if exists (
    select 1 from public.photo_shares s
    where s.user_id = new.user_id and s.revoked_at is null and s.expires_at > now()
  ) then
    raise exception 'one active share at a time' using errcode = '23505';
  end if;
  return new;
end;
$$;
revoke execute on function private.photo_share_single() from public;
create trigger photo_shares_single before insert on public.photo_shares
  for each row execute function private.photo_share_single();

-- ما يراه المستلم (المالك/المدرب): المشاركات السارية الموجهة له فقط، مع اسم صاحبها.
create function public.staff_list_photo_shares()
returns table (share_id uuid, user_id uuid, full_name text, created_at timestamptz, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.user_id, p.full_name, s.created_at, s.expires_at
  from public.photo_shares s
  join public.profiles p on p.id = s.user_id
  join public.profiles me on me.id = (select auth.uid()) and me.disabled_at is null
  where s.shared_with = (select auth.uid())
    and s.revoked_at is null
    and s.expires_at > now()
  order by s.created_at desc;
$$;
revoke execute on function public.staff_list_photo_shares() from public, anon;
grant execute on function public.staff_list_photo_shares() to authenticated;

-- لمن يشارك المستخدم صورته: معرّف المالك فقط (بدون إيميل ولا اسم).
create function public.support_recipient()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.profiles p
  where (select auth.uid()) is not null and p.role = 'owner' and p.disabled_at is null
  order by p.created_at
  limit 1;
$$;
revoke execute on function public.support_recipient() from public, anon;
grant execute on function public.support_recipient() to authenticated;
