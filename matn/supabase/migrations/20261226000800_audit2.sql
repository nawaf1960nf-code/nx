-- مَتن: إصلاحات المراجعة الأمنية الثانية (docs/review/security/AUDIT2.md).
-- ملف جديد يُطبَّق بعد السبعة السابقة ولا يعدّل أيًّا منها: الدوال تُستبدل هنا بنفس تواقيعها.
--
-- AUD-11b  فلتر الاسم يرفض علامات الاتجاه والمحارف غير المرئية؛ تاريخ الميلاد لا يُمسح بعد حفظه.
-- AUD-12b  sync_ops: فحص شكل الصف + سقف لكل مستخدم.
-- P8-01    المدرب يستلم مخططًا من قائمة حقول صريحة، لا كائن البرنامج كما هو.
-- P8-02    سجل العميل: نوافذ منفصلة لكل صنف، وأحداث الموافقة والاطلاع لا تُزاح بضجيج الطرف الآخر.
-- P8-03    سقوف يومية داخل القاعدة على ما تنشئه الدوال من صفوف، ولا حدث حين لا يتغير شيء.
-- P8-04    تغيير اسم المدرب يمر بفلتر الاسم ويُسجَّل لكل عميل مرتبط.
-- P8-05    «تمرّن اليوم» والسلسلة يُحسبان بتوقيت صاحب البيانات لا بتوقيت الناظر.
-- P8-06    حساب معطَّل: وصول مدربه وشريكه إليه معلَّق ما دام معطَّلًا.
-- I-1 معاينة الدعوة للشريك · I-2 الرد لا يكشف صلاحية الرمز · I-6 إيقاف وضع المدرب · I-7 تاريخ خاطئ بلا استثناء.

/* =====================================================================
   AUD-11b + P8-04: قاعدة واحدة لكل اسم يراه طرف آخر.
   ===================================================================== */

-- غير المرئي: محارف تحكم C0/C1، الواصلة اللينة، علامات الاتجاه (ALM/LRM/RLM والتضمين والعزل)، المحارف عديمة العرض
-- (ZWSP/ZWNJ/ZWJ/WJ/BOM)، فواصل السطر والفقرة، حشوات هانغل، محددات التنويع، ومحارف الوسوم.
-- هذه تجعل اسمين مختلفين يظهران متطابقين أو تقلب ترتيب النص، فلا تُقبل في أي اسم يراه طرف آخر.
create function private.name_invisible_pattern()
returns text
language sql
immutable
set search_path = ''
as $$
  select '[\u0001-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb\U000e0000-\U000e007f]'::text;
$$;
revoke execute on function private.name_invisible_pattern() from public;

-- اسم الحساب يرفض فوقها < و > (كما في ترحيل 000600). اسم المدرب الظاهر يرفض غير المرئي فقط: هو نص يُعرض كنص.
create function private.name_forbidden_pattern()
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.left(private.name_invisible_pattern(), -1) || '<>]';
$$;
revoke execute on function private.name_forbidden_pattern() from public;

create function private.name_has_invisible(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_name, '') ~ private.name_invisible_pattern();
$$;
revoke execute on function private.name_has_invisible(text) from public;

create function private.name_has_forbidden(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_name, '') ~ private.name_forbidden_pattern();
$$;
revoke execute on function private.name_has_forbidden(text) from public;

-- الإدراج (من محفِّز التسجيل) ينظّف ولا يرفض حتى لا يفشل إنشاء الحساب؛ التعديل يرفض.
-- SECURITY DEFINER حتى تنادي دوال الفلتر الخاصة مهما كان دور من يعدّل الصف.
create or replace function private.profile_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if private.name_has_forbidden(new.full_name) then
      new.full_name := nullif(btrim(regexp_replace(new.full_name, private.name_forbidden_pattern(), '', 'g')), '');
    end if;
    if new.birth_date is not null and (new.birth_date <= date '1900-01-01' or new.birth_date > (current_date - interval '13 years')) then
      new.birth_date := null;
    end if;
    return new;
  end if;
  if new.full_name is distinct from old.full_name and private.name_has_forbidden(new.full_name) then
    raise exception 'invalid name' using errcode = '23514';
  end if;
  if new.birth_date is distinct from old.birth_date then
    -- تاريخ الميلاد شرط العمر (13 سنة): بعد حفظه يُصحَّح ولا يُمسح.
    if new.birth_date is null
       or new.birth_date <= date '1900-01-01' or new.birth_date > (current_date - interval '13 years') then
      raise exception 'invalid birth date' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.profile_rules() from public;

-- أي تعديل يذكر عمود تاريخ الميلاد صراحةً لا يقبل null، حتى لو كان فارغًا أصلًا (حساب دخل بقوقل مثلًا يبقى فارغًا
-- إلى أن يُدخل صاحبه تاريخًا صحيحًا). المحفِّز «update of» يعمل فقط حين يكون العمود في قائمة SET.
create function private.profile_birth_not_null()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.birth_date is null then
    raise exception 'birth date is required' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function private.profile_birth_not_null() from public;
create trigger profile_birth_not_null before update of birth_date on public.profiles
  for each row execute function private.profile_birth_not_null();

/* =====================================================================
   AUD-12b: sync_ops يكتبه sync_push فقط في الاستعمال الطبيعي، لكن الإدراج المباشر مسموح بالسياسة
   (sync_push تعمل بصلاحية المنادي). لذلك الصف نفسه يُفحص، وله سقف لكل مستخدم.
   ===================================================================== */

create table private.sync_ops_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  op_count bigint not null default 0
);
alter table private.sync_ops_usage enable row level security;
revoke all on table private.sync_ops_usage from public, anon, authenticated;

insert into private.sync_ops_usage (user_id, op_count)
  select o.user_id, count(*) from public.sync_ops o group by o.user_id;

-- الصف لا يحمل إلا ما تكتبه sync_push: اسم جدول من الستة، معرّف جهاز قصير، ورقم نسخة موجب (أكبر صف ~150 بايت).
-- السقف: مليون عملية لكل مستخدم (ضعف حصة الصفوف)، والقديم يُمسح بعد 180 يومًا فينقص العدّاد.
create function private.sync_ops_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count bigint;
begin
  if new.tbl is null or new.tbl not in ('workout_sessions', 'set_logs', 'set_revisions', 'body_metrics', 'cycle_logs', 'user_records') then
    raise exception 'unknown table' using errcode = '23514';
  end if;
  if new.device_id is null or char_length(new.device_id) not between 1 and 64 or new.client_rev is null or new.client_rev < 1 or new.server_rev is null then
    raise exception 'invalid operation' using errcode = '23514';
  end if;
  -- وقت التطبيق يختمه السيرفر: تاريخ مستقبلي من العميل كان سيُبقي الصف خارج المسح الدوري.
  new.applied_at := now();
  insert into private.sync_ops_usage as u (user_id, op_count) values (new.user_id, 1)
    on conflict (user_id) do update set op_count = u.op_count + 1
    returning u.op_count into v_count;
  if v_count > 1000000 then
    raise exception 'operation quota exceeded' using errcode = '53400';
  end if;
  return new;
end;
$$;
revoke execute on function private.sync_ops_guard() from public;
create trigger sync_ops_guard before insert on public.sync_ops
  for each row execute function private.sync_ops_guard();

create function private.sync_ops_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.sync_ops_usage u set op_count = greatest(u.op_count - g.n, 0)
    from (select user_id, count(*) as n from gone group by user_id) g
    where u.user_id = g.user_id;
  return null;
end;
$$;
revoke execute on function private.sync_ops_gone() from public;
create trigger sync_ops_gone after delete on public.sync_ops
  referencing old table as gone
  for each statement execute function private.sync_ops_gone();

/* =====================================================================
   أدوات المرحلة 8: سقف يومي لكل حساب وفعل (P8-03)، وتوقيت صاحب البيانات (P8-05).
   ===================================================================== */

create table private.p8_quota (
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null check (char_length(action) between 1 and 40),
  window_start timestamptz not null default now(),
  hits integer not null default 0,
  primary key (user_id, action)
);
alter table private.p8_quota enable row level security;
revoke all on table private.p8_quota from public, anon, authenticated;

-- نافذة 24 ساعة لكل (حساب، فعل). تعمل داخل القاعدة فتسري على النداء المباشر بلا مسارات الموقع.
create function private.p8_quota_ok(p_user uuid, p_action text, p_max integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hits integer;
begin
  insert into private.p8_quota as q (user_id, action, window_start, hits)
  values (p_user, p_action, now(), 1)
  on conflict (user_id, action) do update
    set hits = case when q.window_start < now() - interval '24 hours' then 1 else q.hits + 1 end,
        window_start = case when q.window_start < now() - interval '24 hours' then now() else q.window_start end
  returning q.hits into v_hits;
  return v_hits <= p_max;
end;
$$;
revoke execute on function private.p8_quota_ok(uuid, text, integer) from public;

-- إزاحة توقيت المستخدم بالدقائق شرق UTC كما أرسلها جهازه هو آخر مرة فتح صفحة الشريك.
create table private.user_tz (
  user_id uuid primary key references auth.users (id) on delete cascade,
  offset_min integer not null check (offset_min between -720 and 840),
  updated_at timestamptz not null default now()
);
alter table private.user_tz enable row level security;
revoke all on table private.user_tz from public, anon, authenticated;

-- بلا قيمة محفوظة: توقيت الرياض (+180)، وهو توقيت الخدمة الافتراضي في بقية الموقع.
create function private.user_offset(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select z.offset_min from private.user_tz z where z.user_id = p_user), 180);
$$;
revoke execute on function private.user_offset(uuid) from public;

create function private.is_enabled(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = p_user and p.disabled_at is null);
$$;
revoke execute on function private.is_enabled(uuid) from public;

/* =====================================================================
   شريك التمرين
   ===================================================================== */

-- P8-05: اليوم يُحسب بتوقيت صاحب البيانات. المعامل الثالث باقٍ للتوافق ولا يُستخدم.
-- P8-06: صاحب بيانات معطَّل = لا شيء.
create or replace function private.partner_shared_view(p_owner uuid, p_link uuid, p_offset_min integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_s public.partner_shares%rowtype;
  v_out jsonb;
  v_off integer := private.user_offset(p_owner);
begin
  if not private.is_enabled(p_owner) then
    return '{}'::jsonb;
  end if;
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
        and private.local_day(w.started_at, v_off) = private.local_day(now(), v_off)));
  end if;
  if v_s.share_streak then
    v_out := v_out || pg_catalog.jsonb_build_object('streak', private.done_streak(p_owner, v_off));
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

-- p_offset_min هو توقيت المنادي نفسه: يُحفظ له ويُستخدم لبياناته هو عند شركائه. لا أثر له على ما يراه من غيره.
create or replace function public.partner_overview(p_offset_min integer default 0)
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
  v_suspended boolean;
begin
  if p_offset_min is not null then
    insert into private.user_tz as z (user_id, offset_min) values (v_uid, greatest(-720, least(840, p_offset_min)))
    on conflict (user_id) do update set offset_min = excluded.offset_min, updated_at = now()
      where z.offset_min is distinct from excluded.offset_min;
  end if;
  for r in
    select l.id, l.user_a, l.user_b, l.created_at from public.partner_links l
    where l.ended_at is null and v_uid in (l.user_a, l.user_b) order by l.created_at
  loop
    v_other := case when r.user_a = v_uid then r.user_b else r.user_a end;
    v_suspended := not private.is_enabled(v_other);
    v_links := v_links || pg_catalog.jsonb_build_object(
      'id', r.id,
      'since', r.created_at,
      'partner_name', private.first_name(v_other),
      'suspended', v_suspended,
      'mine', (select private.share_flags(s.share_today, s.share_streak, s.share_summary, s.share_prs) from public.partner_shares s where s.link_id = r.id and s.owner = v_uid),
      'theirs', private.partner_shared_view(v_other, r.id, null));
    -- صاحب البيانات يعرف أن شريكه اطّلع (مرة في الساعة على الأكثر لكل رابط، حتى لا يتضخم السجل).
    if not v_suspended
       and exists (select 1 from public.partner_shares s where s.link_id = r.id and s.owner = v_other and (s.share_today or s.share_streak or s.share_summary or s.share_prs))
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

-- P8-03: 20 دعوة في اليوم لكل حساب.
create or replace function public.partner_create_invite(p_today boolean, p_streak boolean, p_summary boolean, p_prs boolean)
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
  if not private.p8_quota_ok(v_uid, 'partner_invite', 20) then
    return pg_catalog.jsonb_build_object('status', 'too_many_invites');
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

-- صف الدعوة الصالحة لهذا المنادي أو null (نفس قاعدة دعوة المدرب).
create function private.partner_valid_invite(p_uid uuid, p_code text, p_lock boolean)
returns public.partner_invites
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_inv public.partner_invites%rowtype;
begin
  if p_lock then
    select * into v_inv from public.partner_invites i where i.code_hash = private.invite_code_hash(p_code) for update;
  else
    select * into v_inv from public.partner_invites i where i.code_hash = private.invite_code_hash(p_code);
  end if;
  if not found or v_inv.used_at is not null or v_inv.revoked_at is not null or v_inv.expires_at <= now() or v_inv.inviter = p_uid
     or not private.is_enabled(v_inv.inviter) then
    return null;
  end if;
  return v_inv;
end;
$$;
revoke execute on function private.partner_valid_invite(uuid, text, boolean) from public;

-- I-1: قبل القبول، الاسم الأول لصاحب الدعوة وما سيشاركه فقط. لا يستهلك الرمز، ويُحسب محاولة.
create function public.partner_peek_invite(p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_inv public.partner_invites;
begin
  if not private.invite_attempt_ok(v_uid, 'partner') then
    return pg_catalog.jsonb_build_object('status', 'throttled');
  end if;
  v_inv := private.partner_valid_invite(v_uid, p_code, false);
  if v_inv.id is null then
    return pg_catalog.jsonb_build_object('status', 'invalid');
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'inviter_name', private.first_name(v_inv.inviter),
    'shares', private.share_flags(v_inv.share_today, v_inv.share_streak, v_inv.share_summary, v_inv.share_prs));
end;
$$;

-- I-2: حد روابط المنادي نفسه يُفحص قبل النظر في الرمز (لا يكشف شيئًا عنه)؛ وكل ما يخص الرمز الصحيح
-- (مرتبطان أصلًا، صاحب الدعوة بلغ حدّه) يرجع «invalid» مثل الرمز الخاطئ.
create or replace function public.partner_accept_invite(p_code text, p_today boolean, p_streak boolean, p_summary boolean, p_prs boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_inv public.partner_invites;
  v_link uuid;
begin
  if not private.invite_attempt_ok(v_uid, 'partner') then
    return pg_catalog.jsonb_build_object('status', 'throttled');
  end if;
  if (select count(*) from public.partner_links l where l.ended_at is null and v_uid in (l.user_a, l.user_b)) >= 10 then
    return pg_catalog.jsonb_build_object('status', 'too_many_links');
  end if;
  v_inv := private.partner_valid_invite(v_uid, p_code, true);
  if v_inv.id is null
     or exists (select 1 from public.partner_links l where l.ended_at is null and least(l.user_a, l.user_b) = least(v_uid, v_inv.inviter) and greatest(l.user_a, l.user_b) = greatest(v_uid, v_inv.inviter))
     or (select count(*) from public.partner_links l where l.ended_at is null and v_inv.inviter in (l.user_a, l.user_b)) >= 10 then
    return pg_catalog.jsonb_build_object('status', 'invalid');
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

-- P8-03: لا حدث إذا لم يتغير شيء، و60 تغييرًا في اليوم.
create or replace function public.partner_set_shares(p_link uuid, p_today boolean, p_streak boolean, p_summary boolean, p_prs boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_cur public.partner_shares%rowtype;
begin
  select s.* into v_cur from public.partner_shares s
  where s.link_id = p_link and s.owner = v_uid
    and exists (select 1 from public.partner_links l where l.id = p_link and l.ended_at is null and v_uid in (l.user_a, l.user_b))
  for update;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  if v_cur.share_today = coalesce(p_today, false) and v_cur.share_streak = coalesce(p_streak, false)
     and v_cur.share_summary = coalesce(p_summary, false) and v_cur.share_prs = coalesce(p_prs, false) then
    return pg_catalog.jsonb_build_object('status', 'ok');
  end if;
  if not private.p8_quota_ok(v_uid, 'partner_shares', 60) then
    return pg_catalog.jsonb_build_object('status', 'too_many');
  end if;
  update public.partner_shares s
  set share_today = coalesce(p_today, false), share_streak = coalesce(p_streak, false), share_summary = coalesce(p_summary, false), share_prs = coalesce(p_prs, false), updated_at = now()
  where s.link_id = p_link and s.owner = v_uid;
  insert into public.partner_events (user_id, link_id, event, details)
  values (v_uid, p_link, 'shares_changed', pg_catalog.jsonb_build_object('shares', private.share_flags(p_today, p_streak, p_summary, p_prs)));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

/* =====================================================================
   المدرب البشري
   ===================================================================== */

alter table public.trainer_events drop constraint trainer_events_event_check;
alter table public.trainer_events add constraint trainer_events_event_check check (event in (
  'trainer_enabled', 'trainer_renamed', 'trainer_disabled', 'invite_created', 'invite_revoked', 'consented', 'consent_changed', 'weights_shared', 'viewed',
  'comment_added', 'comment_deleted', 'proposal_created', 'proposal_withdrawn', 'proposal_accepted', 'proposal_declined', 'link_ended'));

-- P8-04: الاسم يمر بفلتر المحارف غير المرئية المشترك مع أسماء الحسابات، وتغييره بعد الموافقة يُسجَّل لكل عميل مرتبط (القديم والجديد).
-- P8-03: حدث «trainer_enabled» مرة واحدة عند التفعيل، ولا شيء إذا لم يتغير الاسم، و10 تغييرات في اليوم.
create or replace function public.trainer_enable(p_name text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_name text := pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g'));
  v_old text;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 60 or private.name_has_invisible(v_name) then
    return pg_catalog.jsonb_build_object('status', 'invalid_name');
  end if;
  select t.display_name into v_old from public.trainer_profiles t where t.user_id = v_uid for update;
  if not found then
    if not private.p8_quota_ok(v_uid, 'trainer_enable', 10) then
      return pg_catalog.jsonb_build_object('status', 'too_many');
    end if;
    insert into public.trainer_profiles (user_id, display_name) values (v_uid, v_name);
    insert into public.trainer_events (trainer, actor, event) values (v_uid, v_uid, 'trainer_enabled');
    return pg_catalog.jsonb_build_object('status', 'ok');
  end if;
  if v_old = v_name then
    return pg_catalog.jsonb_build_object('status', 'ok');
  end if;
  if not private.p8_quota_ok(v_uid, 'trainer_enable', 10) then
    return pg_catalog.jsonb_build_object('status', 'too_many');
  end if;
  update public.trainer_profiles t set display_name = v_name where t.user_id = v_uid;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  select l.id, v_uid, l.client, v_uid, 'trainer_renamed', pg_catalog.jsonb_build_object('from', v_old, 'to', v_name)
  from public.trainer_links l where l.trainer = v_uid and l.ended_at is null;
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- I-6: إيقاف وضع المدرب. كل الروابط النشطة تنتهي (بسجل عند كل عميل)، الدعوات تُمسح، والاسم يُحذف.
create function public.trainer_disable()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_ended integer;
begin
  if not exists (select 1 from public.trainer_profiles t where t.user_id = v_uid) then
    return pg_catalog.jsonb_build_object('status', 'not_trainer');
  end if;
  with ended as (
    update public.trainer_links l set ended_at = now(), ended_by = v_uid, share_body_weight = false
    where l.trainer = v_uid and l.ended_at is null
    returning l.id, l.client
  ), wiped as (
    delete from public.trainer_shared_weights w using ended e where w.link_id = e.id
  ), withdrawn as (
    update public.trainer_proposals p set status = 'withdrawn', decided_at = now() from ended e where p.link_id = e.id and p.status = 'pending'
  ), logged as (
    insert into public.trainer_events (link_id, trainer, client, actor, event, details)
    select e.id, v_uid, e.client, v_uid, 'link_ended', pg_catalog.jsonb_build_object('by', 'trainer') from ended e
  )
  select count(*) into v_ended from ended;
  -- الدعوات مربوطة بصف المدرب وتُحذف معه.
  delete from public.trainer_profiles t where t.user_id = v_uid;
  insert into public.trainer_events (trainer, actor, event, details) values (v_uid, v_uid, 'trainer_disabled', pg_catalog.jsonb_build_object('links_ended', v_ended));
  return pg_catalog.jsonb_build_object('status', 'ok', 'links_ended', v_ended);
end;
$$;

-- P8-03: 30 دعوة في اليوم.
create or replace function public.trainer_create_invite()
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
  if not private.p8_quota_ok(v_uid, 'trainer_invite', 30) then
    return pg_catalog.jsonb_build_object('status', 'too_many_invites');
  end if;
  v_code := private.new_invite_code();
  insert into public.trainer_invites (trainer, code_hash, expires_at) values (v_uid, private.invite_code_hash(v_code), v_expires) returning id into v_id;
  insert into public.trainer_events (trainer, actor, event, details) values (v_uid, v_uid, 'invite_created', pg_catalog.jsonb_build_object('invite', v_id));
  return pg_catalog.jsonb_build_object('status', 'ok', 'invite_id', v_id, 'code', v_code, 'expires_at', v_expires);
end;
$$;

-- I-2: نفس قاعدة الشريك. حد العميل نفسه (3 مدربين) قبل النظر في الرمز؛ ما يخص الرمز الصحيح يرجع «invalid».
create or replace function public.trainer_accept_invite(p_code text, p_share_body_weight boolean)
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
  if (select count(*) from public.trainer_links l where l.client = v_uid and l.ended_at is null) >= 3 then
    return pg_catalog.jsonb_build_object('status', 'too_many_links');
  end if;
  v_inv := private.trainer_valid_invite(v_uid, p_code, true);
  if v_inv.id is null
     or exists (select 1 from public.trainer_links l where l.trainer = v_inv.trainer and l.client = v_uid and l.ended_at is null)
     or (select count(*) from public.trainer_links l where l.trainer = v_inv.trainer and l.ended_at is null) >= 50 then
    return pg_catalog.jsonb_build_object('status', 'invalid');
  end if;
  update public.trainer_invites i set used_at = now(), used_by = v_uid where i.id = v_inv.id;
  insert into public.trainer_links (trainer, client, share_body_weight) values (v_inv.trainer, v_uid, coalesce(p_share_body_weight, false)) returning id into v_link;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (v_link, v_inv.trainer, v_uid, v_uid, 'consented', pg_catalog.jsonb_build_object(
    'scope', pg_catalog.jsonb_build_array('program', 'workout_logs', 'adherence', 'prs'), 'body_weight', coalesce(p_share_body_weight, false)));
  return pg_catalog.jsonb_build_object('status', 'ok', 'link_id', v_link);
end;
$$;

-- P8-03: لا حدث إذا لم يتغير شيء، و60 تغييرًا في اليوم. الإيقاف يمسح الأوزان دائمًا حتى لو بلغ الحد.
create or replace function public.trainer_set_consent(p_link uuid, p_share_body_weight boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_trainer uuid;
  v_cur boolean;
  v_new boolean := coalesce(p_share_body_weight, false);
begin
  select l.trainer, l.share_body_weight into v_trainer, v_cur from public.trainer_links l
  where l.id = p_link and l.client = v_uid and l.ended_at is null for update;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;
  if not v_new then
    delete from public.trainer_shared_weights w where w.link_id = p_link;
  end if;
  if v_cur = v_new then
    return pg_catalog.jsonb_build_object('status', 'ok');
  end if;
  -- سحب الموافقة لا يُرفض أبدًا؛ الحد على إعادة التشغيل فقط.
  if v_new and not private.p8_quota_ok(v_uid, 'trainer_consent', 60) then
    return pg_catalog.jsonb_build_object('status', 'too_many');
  end if;
  update public.trainer_links l set share_body_weight = v_new where l.id = p_link;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (p_link, v_trainer, v_uid, v_uid, 'consent_changed', pg_catalog.jsonb_build_object('body_weight', v_new));
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

-- I-7: نص بشكل تاريخ لكنه ليس تاريخًا (2026-13-45) يرجع null بدل استثناء.
create function private.safe_date(p_text text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_text is null or p_text !~ '^\d{4}-\d{2}-\d{2}$' then
    return null;
  end if;
  return p_text::date;
exception when others then
  return null;
end;
$$;
revoke execute on function private.safe_date(text) from public;

create or replace function public.trainer_share_weights(p_link uuid, p_rows jsonb)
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
  v_day date;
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
    if jsonb_typeof(v_row) <> 'object' or coalesce(v_row ->> 'weight_g', '') !~ '^\d{5,6}$'
       or (v_row ->> 'weight_g')::integer not between 20000 and 400000 then
      return pg_catalog.jsonb_build_object('status', 'invalid');
    end if;
    v_day := private.safe_date(v_row ->> 'date');
    if v_day is null or v_day < date '1900-01-01' or v_day > current_date + 1 then
      return pg_catalog.jsonb_build_object('status', 'invalid');
    end if;
  end loop;
  delete from public.trainer_shared_weights w where w.link_id = p_link;
  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    insert into public.trainer_shared_weights (link_id, measured_on, weight_g)
    values (p_link, private.safe_date(v_row ->> 'date'), (v_row ->> 'weight_g')::integer)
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

-- P8-06: رابط عميل معطَّل = معلَّق. كل دوال المدرب (عرض، تعليق، اقتراح) تمر من هنا.
create or replace function private.trainer_link_client(p_trainer uuid, p_link uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.client from public.trainer_links l
  where l.id = p_link and l.trainer = p_trainer and l.ended_at is null and private.is_enabled(l.client);
$$;
revoke execute on function private.trainer_link_client(uuid, uuid) from public;

/* ---------- P8-01: مخطط البرنامج بقائمة حقول صريحة ---------- */

create function private.outline_text(p jsonb, p_max integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p) = 'string' then pg_catalog.left(p #>> '{}', p_max) end;
$$;
revoke execute on function private.outline_text(jsonb, integer) from public;

create function private.outline_localized(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('ar', coalesce(private.outline_text(p -> 'ar', 300), ''), 'en', coalesce(private.outline_text(p -> 'en', 300), ''));
$$;
revoke execute on function private.outline_localized(jsonb) from public;

-- بند واحد: المعرّف، التمرين، عدد المجموعات، الاسم، والهدف (النوع ومدى التكرارات فقط). أي بند بشكل آخر يُسقط.
create function private.outline_item(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p) = 'object'
     and char_length(coalesce(private.outline_text(p -> 'id', 121), '')) between 1 and 120
     and char_length(coalesce(private.outline_text(p -> 'exerciseId', 121), '')) between 1 and 120
     and jsonb_typeof(p -> 'sets') = 'number' and (p ->> 'sets') ~ '^\d{1,2}$'
     and jsonb_typeof(p -> 'target') = 'object'
     and ((p -> 'target' ->> 'kind') in ('time', 'distance', 'amrap')
          or ((p -> 'target' ->> 'kind') = 'reps'
              and jsonb_typeof(p -> 'target' -> 'min') = 'number' and (p -> 'target' ->> 'min') ~ '^(\d{1,3}|1000)$'
              and jsonb_typeof(p -> 'target' -> 'max') = 'number' and (p -> 'target' ->> 'max') ~ '^(\d{1,3}|1000)$'))
    then pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'id', p ->> 'id',
      'exerciseId', p ->> 'exerciseId',
      'sets', (p ->> 'sets')::integer,
      'name', case when jsonb_typeof(p -> 'name') = 'object' then private.outline_localized(p -> 'name') end,
      'target', case when (p -> 'target' ->> 'kind') = 'reps'
        then pg_catalog.jsonb_build_object('kind', 'reps', 'min', (p -> 'target' ->> 'min')::integer, 'max', (p -> 'target' ->> 'max')::integer)
        else pg_catalog.jsonb_build_object('kind', p -> 'target' ->> 'kind') end))
  end;
$$;
revoke execute on function private.outline_item(jsonb) from public;

-- البرنامج كما يحتاجه عرض المدرب واقتراحه: المعرّف، العنوان، أيام الأسبوع، والأيام ببنودها. لا ملاحظات ولا نصائح
-- ولا أي مفتاح آخر رفعه الجهاز. الأشكال غير المتوقعة (days ليست مصفوفة...) تنتج قوائم فارغة لا خطأ.
create function private.program_outline(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p) = 'object' and char_length(coalesce(private.outline_text(p -> 'id', 121), '')) between 1 and 120 then
    pg_catalog.jsonb_build_object(
      'id', p ->> 'id',
      'title', private.outline_localized(p -> 'title'),
      'daysPerWeek', case when jsonb_typeof(p -> 'daysPerWeek') = 'number' and (p ->> 'daysPerWeek') ~ '^[1-7]$' then (p ->> 'daysPerWeek')::integer end,
      'days', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'id', d.v ->> 'id',
          'name', private.outline_localized(d.v -> 'name'),
          'blocks', coalesce((
            select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
              'items', coalesce((
                select pg_catalog.jsonb_agg(private.outline_item(i.v) order by i.n)
                from pg_catalog.jsonb_array_elements(case when jsonb_typeof(b.v -> 'items') = 'array' then b.v -> 'items' else '[]'::jsonb end) with ordinality as i(v, n)
                where i.n <= 60 and private.outline_item(i.v) is not null), '[]'::jsonb)) order by b.n)
            from pg_catalog.jsonb_array_elements(case when jsonb_typeof(d.v -> 'blocks') = 'array' then d.v -> 'blocks' else '[]'::jsonb end) with ordinality as b(v, n)
            where b.n <= 40 and jsonb_typeof(b.v) = 'object'), '[]'::jsonb)) order by d.n)
        from pg_catalog.jsonb_array_elements(case when jsonb_typeof(p -> 'days') = 'array' then p -> 'days' else '[]'::jsonb end) with ordinality as d(v, n)
        where d.n <= 60 and jsonb_typeof(d.v) = 'object'
          and char_length(coalesce(private.outline_text(d.v -> 'id', 121), '')) between 1 and 120), '[]'::jsonb))
  end;
$$;
revoke execute on function private.program_outline(jsonb) from public;

create or replace function private.active_program(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'program', private.program_outline(r.data -> 'program'),
    'started_on', case when (r.data ->> 'startedOn') ~ '^\d{4}-\d{2}-\d{2}$' then r.data ->> 'startedOn' end,
    'week_order', case when jsonb_typeof(r.data -> 'weekOrder') = 'array' and jsonb_array_length(r.data -> 'weekOrder') <= 14 then (
      select coalesce(pg_catalog.jsonb_agg(case when jsonb_typeof(w.v) = 'string' then pg_catalog.to_jsonb(pg_catalog.left(w.v #>> '{}', 120)) else 'null'::jsonb end order by w.n), '[]'::jsonb)
      from pg_catalog.jsonb_array_elements(r.data -> 'weekOrder') with ordinality as w(v, n)) end)
  from public.user_records r
  where r.user_id = p_user and r.kind = 'userPrograms' and r.deleted_at is null and (r.data ->> 'active') = 'true' and (r.data ->> 'startedOn') is not null
  order by r.updated_at desc limit 1;
$$;
revoke execute on function private.active_program(uuid) from public;

-- P8-06: عميل معطَّل لا يظهر في القائمة ولا تُقرأ أرقامه ما دام معطَّلًا.
create or replace function public.trainer_state()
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
    'suspended_clients', (select count(*) from public.trainer_links l where l.trainer = v_uid and l.ended_at is null and not private.is_enabled(l.client)),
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
      from public.trainer_links l where l.trainer = v_uid and l.ended_at is null and private.is_enabled(l.client)), '[]'::jsonb));
end;
$$;

-- P8-03: 200 تعليق في اليوم لكل مدرب (فوق سقف 500 تعليق حي لكل رابط).
create or replace function public.trainer_add_comment(p_link uuid, p_session uuid, p_body text)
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
  if (select count(*) from public.trainer_comments c where c.link_id = p_link and c.deleted_at is null) >= 500
     or not private.p8_quota_ok(v_uid, 'trainer_comment', 200) then
    return pg_catalog.jsonb_build_object('status', 'too_many');
  end if;
  insert into public.trainer_comments (link_id, session_id, author, body) values (p_link, p_session, v_uid, v_body) returning id into v_id;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (p_link, v_uid, v_client, v_uid, 'comment_added', pg_catalog.jsonb_build_object('comment', v_id, 'session', p_session));
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', v_id);
end;
$$;

-- P8-03: 30 اقتراحًا في اليوم لكل مدرب (كل اقتراح حتى 64 كيلوبايت؛ السحب وإعادة الاقتراح كان بلا سقف).
create or replace function public.trainer_propose(p_link uuid, p_base text, p_title text, p_note text, p_adjustments jsonb)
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
  if (select count(*) from public.trainer_proposals p where p.link_id = p_link and p.status = 'pending') >= 3
     or not private.p8_quota_ok(v_uid, 'trainer_proposal', 30) then
    return pg_catalog.jsonb_build_object('status', 'too_many');
  end if;
  insert into public.trainer_proposals (link_id, base, title, note, adjustments) values (p_link, p_base, v_title, v_note, p_adjustments) returning id into v_id;
  insert into public.trainer_events (link_id, trainer, client, actor, event, details)
  values (p_link, v_uid, v_client, v_uid, 'proposal_created', pg_catalog.jsonb_build_object('proposal', v_id));
  return pg_catalog.jsonb_build_object('status', 'ok', 'id', v_id);
end;
$$;

-- P8-02: سجل العميل بأربع نوافذ منفصلة، فلا يزيح صنف صنفًا:
--   الموافقة: ما يفعله العميل نفسه أو يحتاج موافقته (150)، ومعه موافقة كل رابط نشط دائمًا.
--   الاطلاع: «viewed» (150، وهو مرة في الساعة لكل رابط على الأكثر)، ومعه أول وآخر اطلاع لكل رابط نشط دائمًا.
--   الاسم: تغييرات اسم المدرب (30).
--   الضجيج: تعليقات واقتراحات المدرب (60).
create or replace function public.trainer_mine()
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
      from public.trainer_events e
      where e.id in (
        (select e2.id from public.trainer_events e2 where e2.client = v_uid
           and e2.event in ('consented', 'consent_changed', 'weights_shared', 'proposal_accepted', 'proposal_declined', 'link_ended')
         order by e2.at desc, e2.id desc limit 150)
        union all
        (select e2.id from public.trainer_events e2 where e2.client = v_uid and e2.event = 'viewed' order by e2.at desc, e2.id desc limit 150)
        union all
        (select e2.id from public.trainer_events e2 where e2.client = v_uid and e2.event = 'trainer_renamed' order by e2.at desc, e2.id desc limit 30)
        union all
        (select e2.id from public.trainer_events e2 where e2.client = v_uid
           and e2.event in ('comment_added', 'comment_deleted', 'proposal_created', 'proposal_withdrawn')
         order by e2.at desc, e2.id desc limit 60)
        union all
        (select e2.id from public.trainer_events e2
         join public.trainer_links l on l.id = e2.link_id and l.client = v_uid and l.ended_at is null
         where e2.client = v_uid and e2.event = 'consented')
        union all
        (select x.id from public.trainer_links l
         cross join lateral (
           (select e3.id from public.trainer_events e3 where e3.link_id = l.id and e3.event = 'viewed' order by e3.at asc, e3.id asc limit 1)
           union all
           (select e3.id from public.trainer_events e3 where e3.link_id = l.id and e3.event = 'viewed' order by e3.at desc, e3.id desc limit 1)) x
         where l.client = v_uid and l.ended_at is null))), '[]'::jsonb));
end;
$$;

/* ---------- مسح الدعوات الميتة (مهمة سيرفر فقط، مع بقية المسح اليومي) ---------- */

create function private.purge_dead_invites(p_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
  total integer := 0;
begin
  if p_days < 7 then
    raise exception 'dead invites are kept at least 7 days' using errcode = '22023';
  end if;
  delete from public.partner_invites i
    where coalesce(i.used_at, i.revoked_at, i.expires_at) < now() - pg_catalog.make_interval(days => p_days) and (i.used_at is not null or i.revoked_at is not null or i.expires_at < now());
  get diagnostics n = row_count;
  total := total + n;
  delete from public.trainer_invites i
    where coalesce(i.used_at, i.revoked_at, i.expires_at) < now() - pg_catalog.make_interval(days => p_days) and (i.used_at is not null or i.revoked_at is not null or i.expires_at < now());
  get diagnostics n = row_count;
  total := total + n;
  delete from private.p8_quota q where q.window_start < now() - interval '2 days';
  delete from private.invite_attempts a where a.window_start < now() - interval '2 days';
  return total;
end;
$$;
revoke execute on function private.purge_dead_invites(integer) from public, authenticated;
grant execute on function private.purge_dead_invites(integer) to service_role;

/* ---------- المنح: الدوال الجديدة للمسجَّلين فقط ---------- */

revoke execute on function public.partner_peek_invite(text) from public, anon;
grant execute on function public.partner_peek_invite(text) to authenticated;
revoke execute on function public.trainer_disable() from public, anon;
grant execute on function public.trainer_disable() to authenticated;
