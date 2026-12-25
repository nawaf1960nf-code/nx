-- مَتن: الأساس — الحسابات، المالك، إعدادات التطبيق، سجل التدقيق.
-- القاعدة: RLS مفعّل على كل جدول، وأقل صلاحيات ممكنة تُمنح صراحةً (لا نعتمد على الافتراضي).

-- مخطط خاص للدوال المساعدة: غير معروض عبر واجهة البيانات.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- لا دالة جديدة تكون قابلة للاستدعاء من الجميع تلقائيًا: كل دالة تُمنح صراحةً لمن يحتاجها.
-- (الصيغة العامة بدون IN SCHEMA مقصودة: الصيغة المقيدة بمخطط لا تلغي منحة PUBLIC الافتراضية.)
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

/* ---------- الملفات الشخصية ---------- */

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) between 1 and 80),
  -- E.164: + ثم 8 إلى 15 رقمًا
  phone text unique check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  birth_date date check (birth_date > date '1900-01-01'),
  sex text check (sex in ('male', 'female')),
  locale text not null default 'ar' check (locale in ('ar', 'en')),
  -- الدور لا يكتبه العميل أبدًا: يحدده السيرفر من private.owner_emails بعد تأكيد الإيميل.
  role text not null default 'user' check (role in ('user', 'coach', 'owner')),
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
-- أعمدة محددة فقط قابلة للتعديل: role وdisabled_at خارجها.
grant update (full_name, phone, birth_date, sex, locale) on table public.profiles to authenticated;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- إيميلات المالك: تُدخل من لوحة سوبابيس (SQL) أو بمفتاح الخدمة فقط.
create table private.owner_emails (
  email text primary key check (email = lower(email))
);
alter table private.owner_emails enable row level security;
revoke all on table private.owner_emails from public, anon, authenticated;

create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- هل المستخدم الحالي هو المالك؟ SECURITY DEFINER حتى لا تدور سياسات profiles على نفسها.
create function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'owner' and p.disabled_at is null
  );
$$;

-- هل هذا الحساب مالك أو مدرب (يجوز مشاركة صورة معه)؟ لا يكشف شيئًا غير نعم/لا.
create function private.is_staff(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.profiles p
    where p.id = p_user and p.role in ('owner', 'coach') and p.disabled_at is null
  );
$$;

revoke execute on function private.is_owner() from public;
revoke execute on function private.is_staff(uuid) from public;
grant execute on function private.is_owner() to authenticated;
grant execute on function private.is_staff(uuid) to authenticated;

/* ---------- إعدادات التطبيق (المالك فقط) ---------- */

create table public.app_settings (
  id boolean primary key default true check (id), -- صف واحد فقط
  signup_open boolean not null default true,
  indexing_allowed boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.app_settings (id) values (true);

alter table public.app_settings enable row level security;
revoke all on table public.app_settings from anon, authenticated;
grant select on table public.app_settings to authenticated;
grant update (signup_open, indexing_allowed) on table public.app_settings to authenticated;

create policy app_settings_owner_select on public.app_settings
  for select to authenticated
  using ((select private.is_owner()));

create policy app_settings_owner_update on public.app_settings
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

create function private.app_settings_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger app_settings_stamp before update on public.app_settings
  for each row execute function private.app_settings_stamp();

-- ما يحتاجه الزائر بدون حساب: هل التسجيل مفتوح؟ هل الفهرسة مسموحة؟ (قيمتان فقط، بلا أي بيانات).
create function public.public_app_flags()
returns table (signup_open boolean, indexing_allowed boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.signup_open, s.indexing_allowed from public.app_settings s;
$$;
revoke execute on function public.public_app_flags() from public;
grant execute on function public.public_app_flags() to anon, authenticated;

/* ---------- سجل التدقيق ---------- */

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_user_id uuid,
  details jsonb not null default '{}'::jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);

alter table public.audit_log enable row level security;
revoke all on table public.audit_log from anon, authenticated;
grant select on table public.audit_log to authenticated;

-- المالك يقرأ السجل. لا أحد يكتب فيه مباشرة: الكتابة من دوال السيرفر فقط.
create policy audit_log_owner_select on public.audit_log
  for select to authenticated
  using ((select private.is_owner()));

/* ---------- إنشاء الملف عند التسجيل، وتحديد المالك ---------- */

create function private.handle_new_user()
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

  -- بيانات التسجيل يكتبها المستخدم عن نفسه: نأخذ الصالح منها ونتجاهل الباقي. الدور لا يُقرأ منها أبدًا.
  v_name := nullif(left(btrim(v_meta ->> 'full_name'), 80), '');
  v_phone := v_meta ->> 'phone';
  if v_phone is null or v_phone !~ '^\+[1-9][0-9]{7,14}$' then v_phone := null; end if;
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

-- المالك = إيميل في القائمة + إيميل مؤكَّد. بدون التأكيد أي أحد يسجل بإيميل المالك قبله.
create function private.sync_owner_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_should boolean;
begin
  v_should := new.email_confirmed_at is not null
    and exists (select 1 from private.owner_emails o where o.email = lower(new.email));
  update public.profiles p
    set role = case when v_should then 'owner' when p.role = 'owner' then 'user' else p.role end
    where p.id = new.id;
  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public;
revoke execute on function private.sync_owner_role() from public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create trigger on_auth_user_confirmed
  after update of email, email_confirmed_at on auth.users
  for each row execute function private.sync_owner_role();

/* ---------- لوحة المالك: الحقول الأساسية فقط ---------- */

-- المالك يرى قائمة الحسابات بحقولها الأساسية. لا قياسات، لا صور، لا دورة، لا تمارين:
-- تلك الجداول ليس للمالك عليها أي سياسة، وهذه الدالة لا تلمسها.
create function public.admin_list_accounts(p_limit integer default 100, p_offset integer default 0)
returns table (
  id uuid,
  email text,
  full_name text,
  phone text,
  sex text,
  birth_date date,
  role text,
  disabled_at timestamptz,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  email_confirmed boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_owner()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select p.id, u.email::text, p.full_name, p.phone, p.sex, p.birth_date, p.role, p.disabled_at,
           p.created_at, u.last_sign_in_at, u.email_confirmed_at is not null
    from public.profiles p
    join auth.users u on u.id = p.id
    order by p.created_at desc
    limit least(greatest(p_limit, 1), 500) offset greatest(p_offset, 0);
end;
$$;

create function public.admin_set_account_disabled(p_user uuid, p_disabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_owner()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'cannot disable yourself' using errcode = '22023';
  end if;
  update public.profiles set disabled_at = case when p_disabled then now() end where id = p_user;
  insert into public.audit_log (actor_id, action, target_user_id, details)
  values ((select auth.uid()), case when p_disabled then 'account.disable' else 'account.enable' end, p_user, '{}'::jsonb);
end;
$$;

revoke execute on function public.admin_list_accounts(integer, integer) from public, anon;
revoke execute on function public.admin_set_account_disabled(uuid, boolean) from public, anon;
grant execute on function public.admin_list_accounts(integer, integer) to authenticated;
grant execute on function public.admin_set_account_disabled(uuid, boolean) to authenticated;
