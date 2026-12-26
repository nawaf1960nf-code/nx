-- مَتن: شريك التمرين + لوحة المدرب (المرحلة 8).
--
-- القاعدة لكل ما في هذا الملف:
-- 1. كل جدول عليه RLS وبلا أي منحة للعميل: لا قراءة ولا كتابة مباشرة. الطريق الوحيد دوال SECURITY DEFINER
--    بمسار بحث فارغ، كل واحدة تتحقق من هوية المنادي وعضويته في الرابط قبل أي شيء.
-- 2. الشريك يرى فقط ما اختاره صاحب البيانات من قائمة ثابتة (تمرّن اليوم؟، السلسلة، ملخص آخر جلسة، الأرقام القياسية).
--    المدرب يرى ما وافق عليه العميل صراحةً: البرنامج، سجل التمارين، الالتزام، الأرقام القياسية، ووزن الجسم فقط إن فعّله العميل.
--    لا دالة هنا تقرأ body_metrics ولا cycle_logs ولا ملاحظات الجلسات ولا الجاهزية ولا الإعدادات (فيها أجوبة البداية) ولا الصور.
-- 3. رموز الدعوة تُولَّد في القاعدة، يُخزَّن بصمتها فقط، تصلح مرة واحدة ولمدة 24 ساعة، وتُلغى.
-- 4. الإنهاء فوري: كل قراءة تشترط ended_at is null في نفس الاستعلام.
-- 5. المالك (owner) لا مسار له هنا: لا سياسة ولا دالة تعطيه شيئًا، ودور profiles.role لا يُلمس.

/* ---------- أدوات مشتركة ---------- */

-- رمز دعوة من 12 حرفًا (60 بت عشوائية من gen_random_uuid، أبجدية بلا حروف ملتبسة).
create function private.new_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  b bytea := pg_catalog.uuid_send(pg_catalog.gen_random_uuid());
  i integer;
  code text := '';
begin
  -- البايتان 6 و8 فيهما بتات ثابتة (النسخة والنوع) فلا يُستخدمان.
  foreach i in array array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13, 14]
  loop
    code := code || pg_catalog.substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (pg_catalog.get_byte(b, i) % 32), 1);
  end loop;
  return code;
end;
$$;
revoke execute on function private.new_invite_code() from public;

-- بصمة الرمز بعد توحيده (حروف كبيرة، بلا شرطات ولا مسافات). الرمز نفسه لا يُخزَّن.
create function private.invite_code_hash(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.upper(pg_catalog.regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')),
    'hex');
$$;
revoke execute on function private.invite_code_hash(text) from public;

-- حد محاولات إدخال الرموز لكل حساب (10 في الساعة) داخل القاعدة نفسها: يعمل حتى لو نودِيت الدالة مباشرة بلا مسارات الموقع.
create table private.invite_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('partner', 'trainer')),
  window_start timestamptz not null default now(),
  hits integer not null default 0,
  primary key (user_id, kind)
);
alter table private.invite_attempts enable row level security;
revoke all on table private.invite_attempts from public, anon, authenticated;

create function private.invite_attempt_ok(p_user uuid, p_kind text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hits integer;
begin
  insert into private.invite_attempts as a (user_id, kind, window_start, hits)
  values (p_user, p_kind, now(), 1)
  on conflict (user_id, kind) do update
    set hits = case when a.window_start < now() - interval '1 hour' then 1 else a.hits + 1 end,
        window_start = case when a.window_start < now() - interval '1 hour' then now() else a.window_start end
  returning a.hits into v_hits;
  return v_hits <= 10;
end;
$$;
revoke execute on function private.invite_attempt_ok(uuid, text) from public;

-- المنادي: مسجَّل وغير معطَّل، وإلا 42501.
create function private.require_user()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (select 1 from public.profiles p where p.id = v_uid and p.disabled_at is null) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;
revoke execute on function private.require_user() from public;

-- الاسم الأول فقط من الملف الشخصي: ما يراه الشريك أو المدرب عن الطرف الآخر.
create function private.first_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(pg_catalog.left(pg_catalog.split_part(pg_catalog.btrim(coalesce(p.full_name, '')), ' ', 1), 40), '')
  from public.profiles p where p.id = p_user;
$$;
revoke execute on function private.first_name(uuid) from public;

-- تاريخ محلي لوقت، بإزاحة دقائق يرسلها المتصفح (محصورة −12..+14 ساعة).
create function private.local_day(p_at timestamptz, p_offset_min integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select ((p_at at time zone 'UTC') + pg_catalog.make_interval(mins => greatest(-720, least(840, coalesce(p_offset_min, 0)))))::date;
$$;
revoke execute on function private.local_day(timestamptz, integer) from public;

-- أيام متتالية فيها جلسة منتهية، تنتهي اليوم أو أمس (غير ذلك صفر).
create function private.done_streak(p_user uuid, p_offset_min integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
    select distinct private.local_day(s.started_at, p_offset_min) as d
    from public.workout_sessions s
    where s.user_id = p_user and s.deleted_at is null and s.status = 'done' and s.started_at > now() - interval '400 days'
  ),
  anchor as (
    select case
      when exists (select 1 from days where d = private.local_day(now(), p_offset_min)) then private.local_day(now(), p_offset_min)
      when exists (select 1 from days where d = private.local_day(now(), p_offset_min) - 1) then private.local_day(now(), p_offset_min) - 1
    end as a
  ),
  numbered as (
    select (select a from anchor) - d as gap, row_number() over (order by d desc) - 1 as rn
    from days where d <= (select a from anchor)
  )
  select count(*)::integer from numbered where gap = rn;
$$;
revoke execute on function private.done_streak(uuid, integer) from public;

/* =====================================================================
   شريك التمرين
   ===================================================================== */

create table public.partner_invites (
  id uuid primary key default gen_random_uuid(),
  inviter uuid not null references auth.users (id) on delete cascade,
  code_hash text not null unique,
  -- ما اختار صاحب الدعوة مشاركته مع من يقبلها.
  share_today boolean not null default false,
  share_streak boolean not null default false,
  share_summary boolean not null default false,
  share_prs boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz
);
create index partner_invites_inviter_idx on public.partner_invites (inviter);

create table public.partner_links (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid references auth.users (id) on delete set null,
  check (user_a <> user_b)
);
create unique index partner_links_active_pair on public.partner_links (least(user_a, user_b), greatest(user_a, user_b)) where ended_at is null;
create index partner_links_a_idx on public.partner_links (user_a);
create index partner_links_b_idx on public.partner_links (user_b);

-- ما يشاركه كل طرف مع الآخر (اتجاهان مستقلان). الافتراضي: لا شيء.
create table public.partner_shares (
  link_id uuid not null references public.partner_links (id) on delete cascade,
  owner uuid not null references auth.users (id) on delete cascade,
  share_today boolean not null default false,
  share_streak boolean not null default false,
  share_summary boolean not null default false,
  share_prs boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (link_id, owner)
);
create index partner_shares_owner_idx on public.partner_shares (owner);

-- سجل المشاركة لصاحب البيانات: متى بدأت، ماذا تغيّر، متى اطّلع الشريك، متى انتهت.
create table public.partner_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  link_id uuid,
  event text not null check (event in ('invite_created', 'invite_revoked', 'link_started', 'shares_changed', 'viewed', 'link_ended')),
  at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);
create index partner_events_user_idx on public.partner_events (user_id, at desc);

do $$
declare
  t text;
begin
  foreach t in array array['partner_invites', 'partner_links', 'partner_shares', 'partner_events']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end;
$$;

create function private.share_flags(p_today boolean, p_streak boolean, p_summary boolean, p_prs boolean)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('today', coalesce(p_today, false), 'streak', coalesce(p_streak, false), 'summary', coalesce(p_summary, false), 'prs', coalesce(p_prs, false));
$$;
revoke execute on function private.share_flags(boolean, boolean, boolean, boolean) from public;

create function public.partner_create_invite(p_today boolean, p_streak boolean, p_summary boolean, p_prs boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_code text;
  v_id uuid;
  v_expires timestamptz := now() + interval '24 hours';
begin
  if (select count(*) from public.partner_invites i where i.inviter = v_uid and i.used_at is null and i.revoked_at is null and i.expires_at > now()) >= 5 then
    return pg_catalog.jsonb_build_object('status', 'too_many_invites');
  end if;
  if (select count(*) from public.partner_links l where l.ended_at is null and v_uid in (l.user_a, l.user_b)) >= 10 then
    return pg_catalog.jsonb_build_object('status', 'too_many_links');
  end if;
  v_code := private.new_invite_code();
  insert into public.partner_invites (inviter, code_hash, share_today, share_streak, share_summary, share_prs, expires_at)
  values (v_uid, private.invite_code_hash(v_code), coalesce(p_today, false), coalesce(p_streak, false), coalesce(p_summary, false), coalesce(p_prs, false), v_expires)
  returning id into v_id;
  insert into public.partner_events (user_id, event, details)
  values (v_uid, 'invite_created', pg_catalog.jsonb_build_object('invite', v_id, 'shares', private.share_flags(p_today, p_streak, p_summary, p_prs)));
  return pg_catalog.jsonb_build_object('status', 'ok', 'invite_id', v_id, 'code', v_code, 'expires_at', v_expires);
end;
$$;

create function public.partner_revoke_invite(p_invite uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  update public.partner_invites i set revoked_at = now()
  where i.id = p_invite and i.inviter = v_uid and i.used_at is null and i.revoked_at is null;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  insert into public.partner_events (user_id, event, details) values (v_uid, 'invite_revoked', pg_catalog.jsonb_build_object('invite', p_invite));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- قبول دعوة. رد واحد «invalid» لكل أسباب الفشل (خطأ، منتهية، مستعملة، ملغاة، دعوتك أنت) حتى لا يُستنتج شيء من الرد.
create function public.partner_accept_invite(p_code text, p_today boolean, p_streak boolean, p_summary boolean, p_prs boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_inv public.partner_invites%rowtype;
  v_link uuid;
begin
  if not private.invite_attempt_ok(v_uid, 'partner') then
    return pg_catalog.jsonb_build_object('status', 'throttled');
  end if;
  select * into v_inv from public.partner_invites i where i.code_hash = private.invite_code_hash(p_code) for update;
  if not found or v_inv.used_at is not null or v_inv.revoked_at is not null or v_inv.expires_at <= now() or v_inv.inviter = v_uid
     or not exists (select 1 from public.profiles p where p.id = v_inv.inviter and p.disabled_at is null) then
    return pg_catalog.jsonb_build_object('status', 'invalid');
  end if;
  if exists (select 1 from public.partner_links l where l.ended_at is null and least(l.user_a, l.user_b) = least(v_uid, v_inv.inviter) and greatest(l.user_a, l.user_b) = greatest(v_uid, v_inv.inviter)) then
    return pg_catalog.jsonb_build_object('status', 'already_linked');
  end if;
  if (select count(*) from public.partner_links l where l.ended_at is null and v_uid in (l.user_a, l.user_b)) >= 10
     or (select count(*) from public.partner_links l where l.ended_at is null and v_inv.inviter in (l.user_a, l.user_b)) >= 10 then
    return pg_catalog.jsonb_build_object('status', 'too_many_links');
  end if;
  update public.partner_invites i set used_at = now(), used_by = v_uid where i.id = v_inv.id;
  insert into public.partner_links (user_a, user_b) values (v_inv.inviter, v_uid) returning id into v_link;
  insert into public.partner_shares (link_id, owner, share_today, share_streak, share_summary, share_prs)
  values (v_link, v_inv.inviter, v_inv.share_today, v_inv.share_streak, v_inv.share_summary, v_inv.share_prs),
         (v_link, v_uid, coalesce(p_today, false), coalesce(p_streak, false), coalesce(p_summary, false), coalesce(p_prs, false));
  insert into public.partner_events (user_id, link_id, event, details)
  values (v_inv.inviter, v_link, 'link_started', pg_catalog.jsonb_build_object('shares', private.share_flags(v_inv.share_today, v_inv.share_streak, v_inv.share_summary, v_inv.share_prs))),
         (v_uid, v_link, 'link_started', pg_catalog.jsonb_build_object('shares', private.share_flags(p_today, p_streak, p_summary, p_prs)));
  return pg_catalog.jsonb_build_object('status', 'ok', 'link_id', v_link);
end;
$$;

create function public.partner_set_shares(p_link uuid, p_today boolean, p_streak boolean, p_summary boolean, p_prs boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  update public.partner_shares s
  set share_today = coalesce(p_today, false), share_streak = coalesce(p_streak, false), share_summary = coalesce(p_summary, false), share_prs = coalesce(p_prs, false), updated_at = now()
  where s.link_id = p_link and s.owner = v_uid
    and exists (select 1 from public.partner_links l where l.id = p_link and l.ended_at is null and v_uid in (l.user_a, l.user_b));
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  insert into public.partner_events (user_id, link_id, event, details)
  values (v_uid, p_link, 'shares_changed', pg_catalog.jsonb_build_object('shares', private.share_flags(p_today, p_streak, p_summary, p_prs)));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- أي طرف ينهي الرابط في أي وقت. بعد هذا السطر لا تُرجع أي دالة شيئًا عن الطرف الآخر.
create function public.partner_end_link(p_link uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_a uuid;
  v_b uuid;
begin
  update public.partner_links l set ended_at = now(), ended_by = v_uid
  where l.id = p_link and l.ended_at is null and v_uid in (l.user_a, l.user_b)
  returning l.user_a, l.user_b into v_a, v_b;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  update public.partner_shares s set share_today = false, share_streak = false, share_summary = false, share_prs = false, updated_at = now() where s.link_id = p_link;
  insert into public.partner_events (user_id, link_id, event, details)
  values (v_a, p_link, 'link_ended', pg_catalog.jsonb_build_object('by_me', v_a = v_uid)),
         (v_b, p_link, 'link_ended', pg_catalog.jsonb_build_object('by_me', v_b = v_uid));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- ما يراه المنادي عن شريك واحد: الحقول المفعّلة فقط، والباقي غير موجود في الرد أصلًا.
create function private.partner_shared_view(p_owner uuid, p_link uuid, p_offset_min integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_s public.partner_shares%rowtype;
  v_out jsonb;
begin
  select s.* into v_s from public.partner_shares s
  join public.partner_links l on l.id = s.link_id and l.ended_at is null
  where s.link_id = p_link and s.owner = p_owner;
  if not found then
    return '{}'::jsonb;
  end if;
  v_out := pg_catalog.jsonb_build_object('shares', private.share_flags(v_s.share_today, v_s.share_streak, v_s.share_summary, v_s.share_prs));
  if v_s.share_today then
    v_out := v_out || pg_catalog.jsonb_build_object('today_done', exists (
      select 1 from public.workout_sessions w
      where w.user_id = p_owner and w.deleted_at is null and w.status = 'done'
        and private.local_day(w.started_at, p_offset_min) = private.local_day(now(), p_offset_min)));
  end if;
  if v_s.share_streak then
    v_out := v_out || pg_catalog.jsonb_build_object('streak', private.done_streak(p_owner, p_offset_min));
  end if;
  if v_s.share_summary then
    v_out := v_out || pg_catalog.jsonb_build_object('summary', (
      select pg_catalog.jsonb_build_object(
        'title', w.title,
        'started_at', w.started_at,
        'duration_min', case when w.ended_at is null then null else greatest(0, round(extract(epoch from (w.ended_at - w.started_at)) / 60))::integer end,
        'exercises', (select count(distinct g.exercise_id) from public.set_logs g where g.user_id = p_owner and g.session_id = w.id and g.deleted_at is null and g.kind = 'work'),
        'sets', (select count(*) from public.set_logs g where g.user_id = p_owner and g.session_id = w.id and g.deleted_at is null and g.kind = 'work'))
      from public.workout_sessions w
      where w.user_id = p_owner and w.deleted_at is null and w.status = 'done'
      order by w.started_at desc limit 1));
  end if;
  if v_s.share_prs then
    v_out := v_out || pg_catalog.jsonb_build_object('prs', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('exercise_id', x.exercise_id, 'weight_g', x.weight_g, 'reps', x.reps, 'performed_at', x.performed_at) order by x.performed_at desc)
      from (
        select g.exercise_id, g.weight_g, g.reps, g.performed_at from public.set_logs g
        where g.user_id = p_owner and g.deleted_at is null and g.is_pr is true and g.weight_g is not null
        order by g.performed_at desc limit 5) x), '[]'::jsonb));
  end if;
  return v_out;
end;
$$;
revoke execute on function private.partner_shared_view(uuid, uuid, integer) from public;

-- كل ما تحتاجه صفحة الشريك: دعواتي المعلّقة، روابطي (ما أشاركه + ما يشاركه الطرف الآخر)، وسجلي.
create function public.partner_overview(p_offset_min integer default 0)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_links jsonb := '[]'::jsonb;
  r record;
  v_other uuid;
begin
  for r in
    select l.id, l.user_a, l.user_b, l.created_at from public.partner_links l
    where l.ended_at is null and v_uid in (l.user_a, l.user_b) order by l.created_at
  loop
    v_other := case when r.user_a = v_uid then r.user_b else r.user_a end;
    v_links := v_links || pg_catalog.jsonb_build_object(
      'id', r.id,
      'since', r.created_at,
      'partner_name', private.first_name(v_other),
      'mine', (select private.share_flags(s.share_today, s.share_streak, s.share_summary, s.share_prs) from public.partner_shares s where s.link_id = r.id and s.owner = v_uid),
      'theirs', private.partner_shared_view(v_other, r.id, p_offset_min));
    -- صاحب البيانات يعرف أن شريكه اطّلع (مرة في الساعة على الأكثر لكل رابط، حتى لا يتضخم السجل).
    if exists (select 1 from public.partner_shares s where s.link_id = r.id and s.owner = v_other and (s.share_today or s.share_streak or s.share_summary or s.share_prs))
       and not exists (select 1 from public.partner_events e where e.user_id = v_other and e.link_id = r.id and e.event = 'viewed' and e.at > now() - interval '1 hour') then
      insert into public.partner_events (user_id, link_id, event) values (v_other, r.id, 'viewed');
    end if;
  end loop;
  return pg_catalog.jsonb_build_object(
    'invites', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', i.id, 'created_at', i.created_at, 'expires_at', i.expires_at,
        'shares', private.share_flags(i.share_today, i.share_streak, i.share_summary, i.share_prs)) order by i.created_at desc)
      from public.partner_invites i where i.inviter = v_uid and i.used_at is null and i.revoked_at is null and i.expires_at > now()), '[]'::jsonb),
    'links', v_links,
    'events', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('event', e.event, 'at', e.at, 'link_id', e.link_id, 'details', e.details) order by e.at desc, e.id desc)
      from (select * from public.partner_events e2 where e2.user_id = v_uid order by e2.at desc, e2.id desc limit 60) e), '[]'::jsonb));
end;
$$;

/* =====================================================================
   المدرب البشري وعملاؤه
   ===================================================================== */

-- «وضع المدرب» اختيار من الحساب نفسه ولا يغيّر profiles.role: لا صلاحيات إدارة ولا وصول لأي شيء بلا موافقة عميل.
create table public.trainer_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 60),
  created_at timestamptz not null default now()
);

create table public.trainer_invites (
  id uuid primary key default gen_random_uuid(),
  trainer uuid not null references public.trainer_profiles (user_id) on delete cascade,
  code_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz
);
create index trainer_invites_trainer_idx on public.trainer_invites (trainer);

create table public.trainer_links (
  id uuid primary key default gen_random_uuid(),
  trainer uuid not null references auth.users (id) on delete cascade,
  client uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  consented_at timestamptz not null default now(),
  -- الاختياري الوحيد: وزن الجسم. البرنامج والسجل والالتزام والأرقام القياسية هي نطاق الموافقة الثابت.
  share_body_weight boolean not null default false,
  ended_at timestamptz,
  ended_by uuid references auth.users (id) on delete set null,
  check (trainer <> client)
);
create unique index trainer_links_active_pair on public.trainer_links (trainer, client) where ended_at is null;
create index trainer_links_client_idx on public.trainer_links (client);

-- وزن الجسم على السيرفر مشفَّر بمفتاح العميل ولا يُقرأ. إن فعّل العميل المشاركة، جهازه يرسل هنا التاريخ والوزن فقط لهذا المدرب.
create table public.trainer_shared_weights (
  link_id uuid not null references public.trainer_links (id) on delete cascade,
  measured_on date not null,
  weight_g integer not null check (weight_g between 20000 and 400000),
  primary key (link_id, measured_on)
);

create table public.trainer_comments (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.trainer_links (id) on delete cascade,
  session_id uuid not null,
  author uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index trainer_comments_link_idx on public.trainer_comments (link_id, created_at desc);

-- اقتراح برنامج: أساس (برنامج العميل الحالي أو برنامج جاهز من التطبيق) + تعديلات على عدد المجموعات والتكرارات.
-- لا يُكتب شيء في بيانات العميل: جهاز العميل هو من يطبّقه بعد قبوله.
create table public.trainer_proposals (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.trainer_links (id) on delete cascade,
  base text not null check (base ~ '^(current|builtin:[a-z0-9-]{1,80})$'),
  title text not null check (char_length(title) between 1 and 80),
  note text check (char_length(note) <= 1000),
  adjustments jsonb not null check (jsonb_typeof(adjustments) = 'array' and pg_column_size(adjustments) <= 65536),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index trainer_proposals_link_idx on public.trainer_proposals (link_id, created_at desc);

create table public.trainer_events (
  id bigint generated always as identity primary key,
  link_id uuid,
  trainer uuid not null references auth.users (id) on delete cascade,
  client uuid references auth.users (id) on delete cascade,
  actor uuid,
  event text not null check (event in (
    'trainer_enabled', 'invite_created', 'invite_revoked', 'consented', 'consent_changed', 'weights_shared', 'viewed',
    'comment_added', 'comment_deleted', 'proposal_created', 'proposal_withdrawn', 'proposal_accepted', 'proposal_declined', 'link_ended')),
  at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);
create index trainer_events_client_idx on public.trainer_events (client, at desc);
create index trainer_events_link_idx on public.trainer_events (link_id, at desc);

do $$
declare
  t text;
begin
  foreach t in array array['trainer_profiles', 'trainer_invites', 'trainer_links', 'trainer_shared_weights', 'trainer_comments', 'trainer_proposals', 'trainer_events']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end;
$$;

create function public.trainer_enable(p_name text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_name text := pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g'));
begin
  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    return pg_catalog.jsonb_build_object('status', 'invalid_name');
  end if;
  insert into public.trainer_profiles (user_id, display_name) values (v_uid, v_name)
  on conflict (user_id) do update set display_name = excluded.display_name;
  insert into public.trainer_events (trainer, actor, event) values (v_uid, v_uid, 'trainer_enabled');
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

create function public.trainer_create_invite()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_code text;
  v_id uuid;
  v_expires timestamptz := now() + interval '24 hours';
begin
  if not exists (select 1 from public.trainer_profiles t where t.user_id = v_uid) then
    return pg_catalog.jsonb_build_object('status', 'not_trainer');
  end if;
  if (select count(*) from public.trainer_invites i where i.trainer = v_uid and i.used_at is null and i.revoked_at is null and i.expires_at > now()) >= 5 then
    return pg_catalog.jsonb_build_object('status', 'too_many_invites');
  end if;
  if (select count(*) from public.trainer_links l where l.trainer = v_uid and l.ended_at is null) >= 50 then
    return pg_catalog.jsonb_build_object('status', 'too_many_links');
  end if;
  v_code := private.new_invite_code();
  insert into public.trainer_invites (trainer, code_hash, expires_at) values (v_uid, private.invite_code_hash(v_code), v_expires) returning id into v_id;
  insert into public.trainer_events (trainer, actor, event, details) values (v_uid, v_uid, 'invite_created', pg_catalog.jsonb_build_object('invite', v_id));
  return pg_catalog.jsonb_build_object('status', 'ok', 'invite_id', v_id, 'code', v_code, 'expires_at', v_expires);
end;
$$;

create function public.trainer_revoke_invite(p_invite uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  update public.trainer_invites i set revoked_at = now() where i.id = p_invite and i.trainer = v_uid and i.used_at is null and i.revoked_at is null;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  insert into public.trainer_events (trainer, actor, event, details) values (v_uid, v_uid, 'invite_revoked', pg_catalog.jsonb_build_object('invite', p_invite));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- صف الدعوة الصالحة لهذا المنادي أو null. تُحسب محاولة في كل نداء.
create function private.trainer_valid_invite(p_uid uuid, p_code text, p_lock boolean)
returns public.trainer_invites
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_inv public.trainer_invites%rowtype;
begin
  if p_lock then
    select * into v_inv from public.trainer_invites i where i.code_hash = private.invite_code_hash(p_code) for update;
  else
    select * into v_inv from public.trainer_invites i where i.code_hash = private.invite_code_hash(p_code);
  end if;
  if not found or v_inv.used_at is not null or v_inv.revoked_at is not null or v_inv.expires_at <= now() or v_inv.trainer = p_uid
     or not exists (select 1 from public.profiles p where p.id = v_inv.trainer and p.disabled_at is null) then
    return null;
  end if;
  return v_inv;
end;
$$;
revoke execute on function private.trainer_valid_invite(uuid, text, boolean) from public;

-- قبل الموافقة: اسم المدرب صاحب الرمز فقط (حتى يعرف العميل لمن يوافق). لا يستهلك الرمز.
create function public.trainer_peek_invite(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_inv public.trainer_invites;
begin
  if not private.invite_attempt_ok(v_uid, 'trainer') then
    return pg_catalog.jsonb_build_object('status', 'throttled');
  end if;
  v_inv := private.trainer_valid_invite(v_uid, p_code, false);
  if v_inv.id is null then
    return pg_catalog.jsonb_build_object('status', 'invalid');
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'trainer_name', (select t.display_name from public.trainer_profiles t where t.user_id = v_inv.trainer));
end;
$$;

-- موافقة العميل الصريحة: هنا فقط ينشأ الرابط، ومعه سجل بما وافق عليه.
create function public.trainer_accept_invite(p_code text, p_share_body_weight boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_inv public.trainer_invites;
  v_link uuid;
begin
  if not private.invite_attempt_ok(v_uid, 'trainer') then
    return pg_catalog.jsonb_build_object('status', 'throttled');
  end if;
  v_inv := private.trainer_valid_invite(v_uid, p_code, true);
  if v_inv.id is null then
    return pg_catalog.jsonb_build_object('status', 'invalid');
  end if;
  if exists (select 1 from public.trainer_links l where l.trainer = v_inv.trainer and l.client = v_uid and l.ended_at is null) then
    return pg_catalog.jsonb_build_object('status', 'already_linked');
  end if;
  if (select count(*) from public.trainer_links l where l.client = v_uid and l.ended_at is null) >= 3
     or (select count(*) from public.trainer_links l where l.trainer = v_inv.trainer and l.ended_at is null) >= 50 then
    return pg_catalog.jsonb_build_object('status', 'too_many_links');
  end if;
  update public.trainer_invites i set used_at = now(), used_by = v_uid where i.id = v_inv.id;
  insert into public.trainer_links (trainer, client, share_body_weight) values (v_inv.trainer, v_uid, coalesce(p_share_body_weight, false)) returning id into v_link;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (v_link, v_inv.trainer, v_uid, v_uid, 'consented', pg_catalog.jsonb_build_object(
    'scope', pg_catalog.jsonb_build_array('program', 'workout_logs', 'adherence', 'prs'), 'body_weight', coalesce(p_share_body_weight, false)));
  return pg_catalog.jsonb_build_object('status', 'ok', 'link_id', v_link);
end;
$$;

create function public.trainer_set_consent(p_link uuid, p_share_body_weight boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_trainer uuid;
begin
  update public.trainer_links l set share_body_weight = coalesce(p_share_body_weight, false)
  where l.id = p_link and l.client = v_uid and l.ended_at is null
  returning l.trainer into v_trainer;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  if not coalesce(p_share_body_weight, false) then
    delete from public.trainer_shared_weights w where w.link_id = p_link;
  end if;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (p_link, v_trainer, v_uid, v_uid, 'consent_changed', pg_catalog.jsonb_build_object('body_weight', coalesce(p_share_body_weight, false)));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- جهاز العميل يرسل آخر أوزانه (تاريخ + وزن فقط) لمدرب فعّل له المشاركة. يستبدل ما سبق.
create function public.trainer_share_weights(p_link uuid, p_rows jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_trainer uuid;
  v_row jsonb;
  v_count integer := 0;
begin
  select l.trainer into v_trainer from public.trainer_links l where l.id = p_link and l.client = v_uid and l.ended_at is null and l.share_body_weight;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 30 then
    return pg_catalog.jsonb_build_object('status', 'invalid');
  end if;
  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    if jsonb_typeof(v_row) <> 'object' or coalesce(v_row ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(v_row ->> 'weight_g', '') !~ '^\d{5,6}$'
       or (v_row ->> 'weight_g')::integer not between 20000 and 400000 then
      return pg_catalog.jsonb_build_object('status', 'invalid');
    end if;
  end loop;
  delete from public.trainer_shared_weights w where w.link_id = p_link;
  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    insert into public.trainer_shared_weights (link_id, measured_on, weight_g)
    values (p_link, (v_row ->> 'date')::date, (v_row ->> 'weight_g')::integer)
    on conflict (link_id, measured_on) do update set weight_g = excluded.weight_g;
    v_count := v_count + 1;
  end loop;
  if not exists (select 1 from public.trainer_events e where e.link_id = p_link and e.event = 'weights_shared' and e.at > now() - interval '1 hour') then
    insert into public.trainer_events (link_id, trainer, client, actor, event, details)
    values (p_link, v_trainer, v_uid, v_uid, 'weights_shared', pg_catalog.jsonb_build_object('count', v_count));
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'count', v_count);
end;
$$;

-- أي طرف ينهي الرابط. الوصول يسقط في نفس اللحظة، والأوزان المشتركة تُمسح، والاقتراحات المعلّقة تُسحب.
create function public.trainer_end_link(p_link uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_trainer uuid;
  v_client uuid;
begin
  update public.trainer_links l set ended_at = now(), ended_by = v_uid, share_body_weight = false
  where l.id = p_link and l.ended_at is null and v_uid in (l.trainer, l.client)
  returning l.trainer, l.client into v_trainer, v_client;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  delete from public.trainer_shared_weights w where w.link_id = p_link;
  update public.trainer_proposals p set status = 'withdrawn', decided_at = now() where p.link_id = p_link and p.status = 'pending';
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (p_link, v_trainer, v_client, v_uid, 'link_ended', pg_catalog.jsonb_build_object('by', case when v_uid = v_client then 'client' else 'trainer' end));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- رابط نشط يملكه هذا المدرب، أو null.
create function private.trainer_link_client(p_trainer uuid, p_link uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.client from public.trainer_links l where l.id = p_link and l.trainer = p_trainer and l.ended_at is null;
$$;
revoke execute on function private.trainer_link_client(uuid, uuid) from public;

-- البرنامج النشط للعميل كما رفعه جهازه (سجل userPrograms)، أو null.
create function private.active_program(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('program', r.data -> 'program', 'started_on', r.data -> 'startedOn', 'week_order', r.data -> 'weekOrder')
  from public.user_records r
  where r.user_id = p_user and r.kind = 'userPrograms' and r.deleted_at is null and (r.data ->> 'active') = 'true' and (r.data ->> 'startedOn') is not null
  order by r.updated_at desc limit 1;
$$;
revoke execute on function private.active_program(uuid) from public;

create function private.planned_per_week(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when (private.active_program(p_user) -> 'program' ->> 'daysPerWeek') ~ '^[1-7]$'
    then (private.active_program(p_user) -> 'program' ->> 'daysPerWeek')::integer end;
$$;
revoke execute on function private.planned_per_week(uuid) from public;

-- حالة المنادي كمدرب: هل فعّل الوضع، دعواته المعلّقة، وقائمة عملائه (الالتزام وآخر نشاط فقط).
create function public.trainer_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_name text;
begin
  select t.display_name into v_name from public.trainer_profiles t where t.user_id = v_uid;
  if v_name is null then
    return pg_catalog.jsonb_build_object('is_trainer', false);
  end if;
  return pg_catalog.jsonb_build_object(
    'is_trainer', true,
    'display_name', v_name,
    'invites', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', i.id, 'created_at', i.created_at, 'expires_at', i.expires_at) order by i.created_at desc)
      from public.trainer_invites i where i.trainer = v_uid and i.used_at is null and i.revoked_at is null and i.expires_at > now()), '[]'::jsonb),
    'clients', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'link_id', l.id,
        'name', private.first_name(l.client),
        'since', l.created_at,
        'body_weight', l.share_body_weight,
        'planned_per_week', private.planned_per_week(l.client),
        'last_activity', (select max(w.started_at) from public.workout_sessions w where w.user_id = l.client and w.deleted_at is null and w.status = 'done'),
        'done_7d', (select count(*) from public.workout_sessions w where w.user_id = l.client and w.deleted_at is null and w.status = 'done' and w.started_at > now() - interval '7 days'),
        'done_28d', (select count(*) from public.workout_sessions w where w.user_id = l.client and w.deleted_at is null and w.status = 'done' and w.started_at > now() - interval '28 days')
      ) order by l.created_at)
      from public.trainer_links l where l.trainer = v_uid and l.ended_at is null), '[]'::jsonb));
end;
$$;

-- ما يراه المدرب عن عميل واحد وافق: البرنامج، آخر 40 جلسة ومجموعاتها، الأرقام القياسية، الالتزام،
-- ووزن الجسم فقط إن فعّله العميل. بلا ملاحظات الجلسة ولا الجاهزية ولا النادي ولا أي جدول خاص.
create function public.trainer_client_view(p_link uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_client uuid := private.trainer_link_client(v_uid, p_link);
  v_weight boolean;
  v_out jsonb;
begin
  if v_client is null then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  select l.share_body_weight into v_weight from public.trainer_links l where l.id = p_link;
  v_out := pg_catalog.jsonb_build_object(
    'status', 'ok',
    'link_id', p_link,
    'name', private.first_name(v_client),
    'body_weight_shared', v_weight,
    'program', private.active_program(v_client),
    'planned_per_week', private.planned_per_week(v_client),
    'sessions', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', w.id, 'title', w.title, 'started_at', w.started_at, 'ended_at', w.ended_at, 'status', w.status,
        'program_id', w.program_id, 'day_id', w.day_id, 'week_index', w.week_index,
        'sets', coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'exercise_id', g.exercise_id, 'set_index', g.set_index, 'kind', g.kind, 'load_type', g.load_type, 'weight_g', g.weight_g,
            'reps', g.reps, 'rir', g.rir, 'duration_sec', g.duration_sec, 'distance_m', g.distance_m, 'is_pr', coalesce(g.is_pr, false)
          ) order by g.performed_at, g.set_index)
          from public.set_logs g where g.user_id = v_client and g.session_id = w.id and g.deleted_at is null), '[]'::jsonb)
      ) order by w.started_at desc)
      from (
        select * from public.workout_sessions w2
        where w2.user_id = v_client and w2.deleted_at is null and w2.status in ('done', 'abandoned')
        order by w2.started_at desc limit 40) w), '[]'::jsonb),
    'prs', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('exercise_id', x.exercise_id, 'weight_g', x.weight_g, 'reps', x.reps, 'performed_at', x.performed_at) order by x.performed_at desc)
      from (
        select g.exercise_id, g.weight_g, g.reps, g.performed_at from public.set_logs g
        where g.user_id = v_client and g.deleted_at is null and g.is_pr is true
        order by g.performed_at desc limit 20) x), '[]'::jsonb),
    'weekly_done', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('weeks_ago', k.n, 'done', (
        select count(*) from public.workout_sessions w
        where w.user_id = v_client and w.deleted_at is null and w.status = 'done'
          and w.started_at > now() - pg_catalog.make_interval(days => 7 * (k.n + 1)) and w.started_at <= now() - pg_catalog.make_interval(days => 7 * k.n))) order by k.n)
      from pg_catalog.generate_series(0, 3) as k(n)), '[]'::jsonb),
    'comments', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c.id, 'session_id', c.session_id, 'body', c.body, 'created_at', c.created_at) order by c.created_at desc)
      from public.trainer_comments c where c.link_id = p_link and c.deleted_at is null), '[]'::jsonb),
    'proposals', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p.id, 'base', p.base, 'title', p.title, 'note', p.note, 'status', p.status, 'created_at', p.created_at, 'decided_at', p.decided_at) order by p.created_at desc)
      from (select * from public.trainer_proposals p2 where p2.link_id = p_link order by p2.created_at desc limit 20) p), '[]'::jsonb));
  if v_weight then
    v_out := v_out || pg_catalog.jsonb_build_object('body_weights', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date', w.measured_on, 'weight_g', w.weight_g) order by w.measured_on desc)
      from public.trainer_shared_weights w where w.link_id = p_link), '[]'::jsonb));
  end if;
  if not exists (select 1 from public.trainer_events e where e.link_id = p_link and e.event = 'viewed' and e.at > now() - interval '1 hour') then
    insert into public.trainer_events (link_id, trainer, client, actor, event) values (p_link, v_uid, v_client, v_uid, 'viewed');
  end if;
  return v_out;
end;
$$;

create function public.trainer_add_comment(p_link uuid, p_session uuid, p_body text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_client uuid := private.trainer_link_client(v_uid, p_link);
  v_body text := pg_catalog.btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  if v_client is null then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 1000 then
    return pg_catalog.jsonb_build_object('status', 'invalid');
  end if;
  -- التعليق على جلسة تخص هذا العميل فقط.
  if not exists (select 1 from public.workout_sessions w where w.id = p_session and w.user_id = v_client and w.deleted_at is null) then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  if (select count(*) from public.trainer_comments c where c.link_id = p_link and c.deleted_at is null) >= 500 then
    return pg_catalog.jsonb_build_object('status', 'too_many');
  end if;
  insert into public.trainer_comments (link_id, session_id, author, body) values (p_link, p_session, v_uid, v_body) returning id into v_id;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (p_link, v_uid, v_client, v_uid, 'comment_added', pg_catalog.jsonb_build_object('comment', v_id, 'session', p_session));
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', v_id);
end;
$$;

create function public.trainer_delete_comment(p_comment uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_link uuid;
  v_client uuid;
begin
  update public.trainer_comments c set deleted_at = now()
  where c.id = p_comment and c.author = v_uid and c.deleted_at is null
    and exists (select 1 from public.trainer_links l where l.id = c.link_id and l.trainer = v_uid and l.ended_at is null)
  returning c.link_id into v_link;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  select l.client into v_client from public.trainer_links l where l.id = v_link;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (v_link, v_uid, v_client, v_uid, 'comment_deleted', pg_catalog.jsonb_build_object('comment', p_comment));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- تعديل واحد: { dayId, itemId, sets 1..20, repsMin?, repsMax? 1..100 } ولا مفاتيح غيرها.
create function private.valid_adjustments(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb;
  k text;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 300 then
    return false;
  end if;
  for v in select * from jsonb_array_elements(p)
  loop
    if jsonb_typeof(v) <> 'object' then return false; end if;
    for k in select jsonb_object_keys(v)
    loop
      if k not in ('dayId', 'itemId', 'sets', 'repsMin', 'repsMax') then return false; end if;
    end loop;
    if jsonb_typeof(v -> 'dayId') is distinct from 'string' or jsonb_typeof(v -> 'itemId') is distinct from 'string' then return false; end if;
    if char_length(v ->> 'dayId') not between 1 and 120 or char_length(v ->> 'itemId') not between 1 and 120 then return false; end if;
    if coalesce(v ->> 'sets', '') !~ '^\d{1,2}$' or (v ->> 'sets')::integer not between 1 and 20 then return false; end if;
    if (v ? 'repsMin') <> (v ? 'repsMax') then return false; end if;
    if v ? 'repsMin' then
      if coalesce(v ->> 'repsMin', '') !~ '^\d{1,3}$' or coalesce(v ->> 'repsMax', '') !~ '^\d{1,3}$' then return false; end if;
      if (v ->> 'repsMin')::integer not between 1 and 100 or (v ->> 'repsMax')::integer not between (v ->> 'repsMin')::integer and 100 then return false; end if;
    end if;
  end loop;
  return true;
end;
$$;
revoke execute on function private.valid_adjustments(jsonb) from public;

create function public.trainer_propose(p_link uuid, p_base text, p_title text, p_note text, p_adjustments jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_client uuid := private.trainer_link_client(v_uid, p_link);
  v_title text := pg_catalog.btrim(coalesce(p_title, ''));
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if v_client is null then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  if coalesce(p_base, '') !~ '^(current|builtin:[a-z0-9-]{1,80})$' or char_length(v_title) not between 1 and 80
     or char_length(coalesce(v_note, '')) > 1000 or not private.valid_adjustments(p_adjustments) then
    return pg_catalog.jsonb_build_object('status', 'invalid');
  end if;
  if (select count(*) from public.trainer_proposals p where p.link_id = p_link and p.status = 'pending') >= 3 then
    return pg_catalog.jsonb_build_object('status', 'too_many');
  end if;
  insert into public.trainer_proposals (link_id, base, title, note, adjustments) values (p_link, p_base, v_title, v_note, p_adjustments) returning id into v_id;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (p_link, v_uid, v_client, v_uid, 'proposal_created', pg_catalog.jsonb_build_object('proposal', v_id));
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', v_id);
end;
$$;

create function public.trainer_withdraw_proposal(p_proposal uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_link uuid;
  v_client uuid;
begin
  update public.trainer_proposals p set status = 'withdrawn', decided_at = now()
  where p.id = p_proposal and p.status = 'pending'
    and exists (select 1 from public.trainer_links l where l.id = p.link_id and l.trainer = v_uid and l.ended_at is null)
  returning p.link_id into v_link;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  select l.client into v_client from public.trainer_links l where l.id = v_link;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (v_link, v_uid, v_client, v_uid, 'proposal_withdrawn', pg_catalog.jsonb_build_object('proposal', p_proposal));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- قرار العميل. القبول هنا يسجّل القرار فقط؛ برنامج العميل يغيّره جهازه هو بعد هذا الرد.
create function public.trainer_decide_proposal(p_proposal uuid, p_accept boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_link uuid;
  v_trainer uuid;
begin
  update public.trainer_proposals p set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now()
  where p.id = p_proposal and p.status = 'pending'
    and exists (select 1 from public.trainer_links l where l.id = p.link_id and l.client = v_uid and l.ended_at is null)
  returning p.link_id into v_link;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  select l.trainer into v_trainer from public.trainer_links l where l.id = v_link;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (v_link, v_trainer, v_uid, v_uid, case when p_accept then 'proposal_accepted' else 'proposal_declined' end, pg_catalog.jsonb_build_object('proposal', p_proposal));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- جهة العميل: مدربيّ، ما وافقت عليه، تعليقاتهم، اقتراحاتهم، وسجل كل ما جرى على بياناتي.
create function public.trainer_mine()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  return pg_catalog.jsonb_build_object(
    'links', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'link_id', l.id,
        'trainer_name', (select t.display_name from public.trainer_profiles t where t.user_id = l.trainer),
        'since', l.created_at,
        'body_weight', l.share_body_weight,
        'comments', coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c.id, 'session_id', c.session_id, 'body', c.body, 'created_at', c.created_at) order by c.created_at desc)
          from public.trainer_comments c where c.link_id = l.id and c.deleted_at is null), '[]'::jsonb),
        'proposals', coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p.id, 'base', p.base, 'title', p.title, 'note', p.note, 'adjustments', p.adjustments, 'status', p.status, 'created_at', p.created_at) order by p.created_at desc)
          from (select * from public.trainer_proposals p2 where p2.link_id = l.id and p2.status in ('pending', 'accepted', 'declined') order by p2.created_at desc limit 10) p), '[]'::jsonb)
      ) order by l.created_at)
      from public.trainer_links l where l.client = v_uid and l.ended_at is null), '[]'::jsonb),
    'events', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('event', e.event, 'at', e.at, 'link_id', e.link_id, 'by', case when e.actor = v_uid then 'me' else 'trainer' end, 'details', e.details - 'comment' - 'proposal' - 'session') order by e.at desc, e.id desc)
      from (select * from public.trainer_events e2 where e2.client = v_uid order by e2.at desc, e2.id desc limit 100) e), '[]'::jsonb));
end;
$$;

/* ---------- المنح: للمسجَّلين فقط، ولا شيء للزائر ---------- */

do $$
declare
  f text;
begin
  foreach f in array array[
    'partner_create_invite(boolean, boolean, boolean, boolean)', 'partner_revoke_invite(uuid)',
    'partner_accept_invite(text, boolean, boolean, boolean, boolean)', 'partner_set_shares(uuid, boolean, boolean, boolean, boolean)',
    'partner_end_link(uuid)', 'partner_overview(integer)',
    'trainer_enable(text)', 'trainer_create_invite()', 'trainer_revoke_invite(uuid)', 'trainer_peek_invite(text)',
    'trainer_accept_invite(text, boolean)', 'trainer_set_consent(uuid, boolean)', 'trainer_share_weights(uuid, jsonb)', 'trainer_end_link(uuid)',
    'trainer_state()', 'trainer_client_view(uuid)', 'trainer_add_comment(uuid, uuid, text)', 'trainer_delete_comment(uuid)',
    'trainer_propose(uuid, text, text, text, jsonb)', 'trainer_withdraw_proposal(uuid)', 'trainer_decide_proposal(uuid, boolean)', 'trainer_mine()'
  ]
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
