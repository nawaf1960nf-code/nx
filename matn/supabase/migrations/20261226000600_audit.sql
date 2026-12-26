-- مَتن: إصلاحات المراجعة الأمنية المستقلة (docs/review/security/AUDIT.md) + تشفير البيانات الخاصة.
-- ملف جديد يُطبَّق بعد الخمسة السابقة؛ لا يغيّر معنى أي ملف مطبَّق.

/* =====================================================================
   AUD-04: وقت الحذف يختمه السيرفر، والمسح النهائي يعتمد عليه وحده.
   AUD-12: سقف لحجم الصف ولعدد صفوف المستخدم.
   AUD-14: معرّف السجل فريد لكل مستخدم لا عالميًا، والرفض لا يعيد نص خطأ القاعدة.
   ===================================================================== */

create table private.sync_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  row_count bigint not null default 0
);
alter table private.sync_usage enable row level security;
revoke all on table private.sync_usage from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['workout_sessions', 'set_logs', 'set_revisions', 'body_metrics', 'cycle_logs', 'user_records']
  loop
    execute format('alter table public.%I add column server_deleted_at timestamptz', t);
    execute format('alter table public.%I drop constraint %I, add primary key (user_id, id)', t, t || '_pkey');
    execute format('drop index if exists public.%I', t || '_deleted_idx');
    execute format('create index %I on public.%I (server_deleted_at) where server_deleted_at is not null', t || '_server_deleted_idx', t);
  end loop;
end;
$$;

alter table public.sync_ops drop constraint sync_ops_pkey, add primary key (user_id, record_id, tbl, device_id, client_rev);

alter table public.workout_sessions
  add constraint workout_sessions_ids_len check (char_length(program_id) <= 200 and char_length(day_id) <= 200),
  add constraint workout_sessions_readiness_size check (pg_column_size(readiness) <= 8192);
alter table public.set_logs
  add constraint set_logs_ids_len check (char_length(item_id) <= 200 and char_length(block_id) <= 200);
alter table public.set_revisions
  add constraint set_revisions_values_size check (pg_column_size(before_values) <= 8192 and pg_column_size(after_values) <= 8192);
alter table public.body_metrics
  add constraint body_metrics_measurements_size check (pg_column_size(measurements_mm) <= 8192);

-- قبل كل إدراج/تعديل: منع تغيير صاحب السجل، سقف الحجم، قفل المستخدم، رقم نسخة جديد، وختم وقت الحذف.
create or replace function private.sync_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := case when tg_table_name = 'user_records' then 300000 else 65536 end;
  v_rows bigint;
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id is immutable' using errcode = '42501';
  end if;
  -- الطول النصي لا الحجم المضغوط: نص مكرر يُضغط جيدًا ويمر من فحص الحجم على القرص.
  if octet_length(to_jsonb(new)::text) > v_limit then
    raise exception 'row too large' using errcode = '54000';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.sync_lock_key(new.user_id));
  new.server_rev := nextval('private.sync_rev_seq');
  new.server_updated_at := now();
  -- وقت الحذف كما رآه السيرفر: لا يُؤخذ من الجهاز أبدًا. التراجع عن الحذف يمسحه.
  if new.deleted_at is null then
    new.server_deleted_at := null;
  elsif tg_op = 'INSERT' or old.deleted_at is null or old.server_deleted_at is null then
    new.server_deleted_at := now();
  else
    new.server_deleted_at := old.server_deleted_at;
  end if;
  if tg_op = 'INSERT' then
    insert into private.sync_usage as u (user_id, row_count) values (new.user_id, 1)
      on conflict (user_id) do update set row_count = u.row_count + 1
      returning u.row_count into v_rows;
    if v_rows > 500000 then
      raise exception 'row quota exceeded' using errcode = '53400';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.sync_stamp() from public;

-- سجلات محذوفة قبل هذا الترحيل: مهلة الثلاثين يومًا تبدأ من الآن (الاتجاه الآمن).
do $$
declare
  t text;
begin
  foreach t in array array['workout_sessions', 'set_logs', 'body_metrics', 'cycle_logs', 'user_records']
  loop
    execute format('update public.%I set deleted_at = deleted_at where deleted_at is not null', t);
  end loop;
end;
$$;

create or replace function public.sync_push(p_changes jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_item jsonb;
  v_tbl text;
  v_row jsonb;
  v_id uuid;
  v_device text;
  v_rev integer;
  v_base bigint;
  v_cur jsonb;
  v_cur_rev bigint;
  v_op_rev bigint;
  v_new_rev bigint;
  v_cols text;
  v_out jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) > 500 then
    raise exception 'p_changes must be an array of at most 500 items' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(private.sync_lock_key(v_uid));

  for v_item in select value from jsonb_array_elements(p_changes)
  loop
    v_tbl := v_item ->> 'tbl';
    begin
      if v_tbl is null or v_tbl not in ('workout_sessions', 'set_logs', 'set_revisions', 'body_metrics', 'cycle_logs', 'user_records') then
        raise exception 'unknown table' using errcode = '22023';
      end if;
      -- صاحب السجل هو المستخدم الحالي دائمًا مهما أرسل العميل؛ أختام السيرفر لا تأتي من العميل.
      v_row := ((v_item -> 'row') - 'server_rev' - 'server_updated_at' - 'server_deleted_at') || jsonb_build_object('user_id', v_uid);
      v_id := (v_row ->> 'id')::uuid;
      v_device := v_row ->> 'device_id';
      v_rev := (v_row ->> 'client_rev')::integer;
      v_base := (v_item ->> 'base')::bigint;
      if v_id is null or v_device is null or v_rev is null then
        raise exception 'id, device_id and client_rev are required' using errcode = '22023';
      end if;

      select o.server_rev into v_op_rev
        from public.sync_ops o
        where o.user_id = v_uid and o.record_id = v_id and o.tbl = v_tbl and o.device_id = v_device and o.client_rev = v_rev;
      execute format('select to_jsonb(t) from public.%I t where t.user_id = $2 and t.id = $1', v_tbl) into v_cur using v_id, v_uid;
      v_cur_rev := (v_cur ->> 'server_rev')::bigint;

      if v_op_rev is not null then
        if v_cur is null or v_cur_rev = v_op_rev then
          v_out := v_out || jsonb_build_object('tbl', v_tbl, 'id', v_id, 'status', 'ok', 'server_rev', v_op_rev);
        else
          v_out := v_out || jsonb_build_object('tbl', v_tbl, 'id', v_id, 'status', 'ok', 'server_rev', v_op_rev,
                                               'current_rev', v_cur_rev, 'row', v_cur);
        end if;

      elsif v_cur is null then
        execute format(
          'insert into public.%I select * from jsonb_populate_record(null::public.%I, $1) returning server_rev', v_tbl, v_tbl)
          into v_new_rev using v_row;
        insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev)
          values (v_tbl, v_id, v_device, v_rev, v_uid, v_new_rev);
        v_out := v_out || jsonb_build_object('tbl', v_tbl, 'id', v_id, 'status', 'ok', 'server_rev', v_new_rev);

      elsif v_tbl <> 'set_revisions'
        and ((v_cur ->> 'device_id' = v_device and v_rev > (v_cur ->> 'client_rev')::integer)
             or v_base is not distinct from v_cur_rev) then
        select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
          from pg_catalog.pg_attribute a
          where a.attrelid = format('public.%I', v_tbl)::regclass
            and a.attnum > 0 and not a.attisdropped
            and a.attname not in ('id', 'user_id', 'server_rev', 'server_updated_at', 'server_deleted_at');
        execute format(
          'update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where t.user_id = $3 and t.id = $2 returning t.server_rev',
          v_tbl, v_cols, v_cols, v_tbl)
          into v_new_rev using v_row, v_id, v_uid;
        insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev)
          values (v_tbl, v_id, v_device, v_rev, v_uid, v_new_rev);
        v_out := v_out || jsonb_build_object('tbl', v_tbl, 'id', v_id, 'status', 'ok', 'server_rev', v_new_rev);

      else
        v_out := v_out || jsonb_build_object('tbl', v_tbl, 'id', v_id, 'status', 'conflict', 'server_rev', v_cur_rev, 'row', v_cur);
      end if;
    exception when others then
      -- سجل واحد فاسد لا يُسقط الدفعة كلها. للعميل تصنيف قصير فقط: لا نص خطأ القاعدة ولا أسماء القيود.
      v_out := v_out || jsonb_build_object('tbl', v_tbl, 'id', v_item -> 'row' ->> 'id', 'status', 'rejected',
        'error', case
          when sqlstate = '54000' then 'too_large'
          when sqlstate = '53400' then 'quota'
          when sqlstate = '42501' then 'forbidden'
          when sqlstate like '23%' or sqlstate like '22%' then 'invalid'
          else 'rejected'
        end);
    end;
  end loop;
  return v_out;
end;
$$;
revoke execute on function public.sync_push(jsonb) from public, anon;
grant execute on function public.sync_push(jsonb) to authenticated;

create or replace function private.purge_soft_deleted(p_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  t text;
  n integer;
  total integer := 0;
begin
  if p_days < 30 then
    raise exception 'deleted records are kept at least 30 days' using errcode = '22023';
  end if;
  foreach t in array array['workout_sessions', 'set_logs', 'set_revisions', 'body_metrics', 'cycle_logs', 'user_records']
  loop
    -- المهلة من لحظة رأى السيرفر الحذف، لا من تاريخ أرسله الجهاز.
    execute format(
      'with gone as (delete from public.%I where server_deleted_at < now() - make_interval(days => $1) returning user_id),
            per as (select user_id, count(*) as n from gone group by user_id),
            upd as (update private.sync_usage u set row_count = greatest(u.row_count - per.n, 0) from per where u.user_id = per.user_id)
       select coalesce(sum(n), 0)::integer from per', t) into n using p_days;
    total := total + n;
  end loop;
  delete from public.sync_ops where applied_at < now() - interval '180 days';
  return total;
end;
$$;
revoke execute on function private.purge_soft_deleted(integer) from public, authenticated;
grant execute on function private.purge_soft_deleted(integer) to service_role;

/* =====================================================================
   AUD-05: عدّاد يُقرأ بلا زيادة (لحساب المحاولات الفاشلة فقط).
   ===================================================================== */

create function public.rate_limit_peek(p_key text, p_max integer, p_window_seconds integer)
returns table (allowed boolean, remaining integer, retry_after_seconds integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(r.hits, 0) < p_max,
    greatest(p_max - coalesce(r.hits, 0), 0),
    case when coalesce(r.hits, 0) < p_max then 0
         else greatest(ceil(extract(epoch from (r.window_start + make_interval(secs => p_window_seconds) - clock_timestamp())))::integer, 1) end
  from (select 1) one
  left join private.rate_limits r
    on r.key = p_key and r.window_start + make_interval(secs => p_window_seconds) > clock_timestamp();
$$;
revoke execute on function public.rate_limit_peek(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_peek(text, integer, integer) to service_role;

/* =====================================================================
   AUD-08: رقم الجوال لا يُعدَّل مباشرة؛ التعديل عبر دالة محدودة المحاولات.
   AUD-11: قواعد الملف الشخصي في القاعدة نفسها.
   ===================================================================== */

revoke update (phone) on table public.profiles from authenticated;

-- ترجع: ok | taken | invalid | throttled. خمس محاولات في اليوم لكل حساب، فلا تصلح لفحص أرقام بالجملة.
create function public.set_my_phone(p_phone text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ok boolean;
begin
  if v_uid is null or not (select private.is_active()) then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_phone is not null and p_phone !~ '^\+[1-9][0-9]{7,14}$' then
    return 'invalid';
  end if;
  if p_phone is null then
    update public.profiles set phone = null where id = v_uid;
    return 'ok';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_uid and p.phone = p_phone) then
    return 'ok';
  end if;
  select h.allowed into v_ok from public.rate_limit_hit('phone:set:' || v_uid::text, 5, 86400) h;
  if not v_ok then
    return 'throttled';
  end if;
  begin
    update public.profiles set phone = p_phone where id = v_uid;
  exception when unique_violation then
    return 'taken';
  end;
  return 'ok';
end;
$$;
revoke execute on function public.set_my_phone(text) from public, anon;
grant execute on function public.set_my_phone(text) to authenticated;

-- الإدراج (من محفِّز التسجيل) ينظّف ولا يرفض حتى لا يفشل إنشاء الحساب؛ التعديل يرفض.
create function private.profile_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_bad_name constant text := '[\u0001-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>]';
begin
  if tg_op = 'INSERT' then
    if new.full_name is not null and new.full_name ~ v_bad_name then
      new.full_name := nullif(btrim(regexp_replace(new.full_name, v_bad_name, '', 'g')), '');
    end if;
    if new.birth_date is not null and (new.birth_date <= date '1900-01-01' or new.birth_date > (current_date - interval '13 years')) then
      new.birth_date := null;
    end if;
    return new;
  end if;
  if new.full_name is distinct from old.full_name and new.full_name ~ v_bad_name then
    raise exception 'invalid name' using errcode = '23514';
  end if;
  if new.birth_date is distinct from old.birth_date and new.birth_date is not null
     and (new.birth_date <= date '1900-01-01' or new.birth_date > (current_date - interval '13 years')) then
    raise exception 'invalid birth date' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function private.profile_rules() from public;
create trigger profiles_rules before insert or update on public.profiles
  for each row execute function private.profile_rules();

/* =====================================================================
   AUD-09: دور المالك يتبع القائمة: حذف الإيميل يسحب الدور فورًا.
   ===================================================================== */

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join auth.users u on u.id = p.id
    join private.owner_emails o on o.email = lower(u.email)
    where p.id = (select auth.uid()) and p.role = 'owner' and p.disabled_at is null and u.email_confirmed_at is not null
  );
$$;

create function private.owner_email_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles p set role = 'user'
    from auth.users u
    where u.id = p.id and p.role = 'owner' and lower(u.email) = old.email
      and not exists (select 1 from private.owner_emails o where o.email = lower(u.email));
  return null;
end;
$$;
revoke execute on function private.owner_email_removed() from public;
create trigger owner_emails_removed after delete or update on private.owner_emails
  for each row execute function private.owner_email_removed();

/* =====================================================================
   AUD-10: كل قراءة للصورة المشتركة من المستلم تُسجَّل، من أي طريق.
   AUD-12: حد حجم ونوع للمخزن، وبلا مجلدات فرعية.
   ===================================================================== */

-- تُستدعى من سياسة القراءة نفسها: لا قراءة بلا تسجيل. إذا تعذّرت الكتابة (معاملة للقراءة فقط) تفشل القراءة.
create function private.read_shared_object_logged(p_path text)
returns boolean
language plpgsql
volatile
security definer
cost 10000
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_share uuid;
  v_photo uuid;
  v_owner uuid;
begin
  if v_uid is null or not private.is_staff(v_uid) then
    return false; -- من سُحب دوره لا يقرأ حتى لو المشاركة ما زالت سارية
  end if;
  select s.id, p.id, s.user_id into v_share, v_photo, v_owner
    from public.photo_shares s
    join public.progress_photos p on p.id = s.photo_id
    where p.storage_path = p_path and p.deleted_at is null
      and s.shared_with = v_uid and s.revoked_at is null and s.expires_at > now()
    limit 1;
  if v_share is null then
    return false;
  end if;
  -- السياسة قد تُقيَّم أكثر من مرة في الطلب الواحد: حدث واحد كل ثانيتين يكفي.
  if not exists (
    select 1 from public.photo_share_events e
    where e.share_id = v_share and e.actor_id = v_uid and e.event = 'viewed' and e.at > now() - interval '2 seconds'
  ) then
    insert into public.photo_share_events (share_id, photo_id, user_id, actor_id, event)
      values (v_share, v_photo, v_owner, v_uid, 'viewed');
  end if;
  return true;
end;
$$;
revoke execute on function private.read_shared_object_logged(text) from public;
grant execute on function private.read_shared_object_logged(text) to authenticated;

drop policy "progress photos: shared read" on storage.objects;
create policy "progress photos: shared read (logged)" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] <> (select auth.uid())::text
    and private.read_shared_object_logged(name)
  );

update storage.buckets
  set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
  where id = 'progress-photos';

drop policy "progress photos: owner uploads" on storage.objects;
create policy "progress photos: owner uploads" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and array_length(storage.foldername(name), 1) = 1
    and char_length(name) <= 120
  );
drop policy "progress photos: owner replaces" on storage.objects;
create policy "progress photos: owner replaces" on storage.objects
  for update to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'progress-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and array_length(storage.foldername(name), 1) = 1
    and char_length(name) <= 120
  );

-- مشاركات انتهت ولم يُمسح ملفها بعد (ينظفها السيرفر بمفتاح الخدمة: lib/server/account-ops.ts).
create function public.expired_photo_shares(p_limit integer default 100)
returns table (share_id uuid, photo_id uuid, storage_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, p.id, p.storage_path
  from public.photo_shares s
  join public.progress_photos p on p.id = s.photo_id
  where s.expires_at < now() or s.revoked_at is not null
  order by s.expires_at
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;
revoke execute on function public.expired_photo_shares(integer) from public, anon, authenticated;
grant execute on function public.expired_photo_shares(integer) to service_role;

/* =====================================================================
   تشفير البيانات الخاصة على الجهاز: سجل الدورة وقياسات الجسم.
   السيرفر يخزن نصًا مشفَّرًا فقط (العمود enc) والمفتاح ملفوفًا بعبارة سر لا تغادر الجهاز.
   القاعدة نفسها ترفض أي صف غير مشفَّر في هذين الجدولين.
   ===================================================================== */

create table public.user_keys (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  version smallint not null default 1 check (version = 1),
  kdf text not null check (kdf = 'PBKDF2-SHA256'),
  iterations integer not null check (iterations between 300000 and 5000000),
  salt text not null check (salt ~ '^[A-Za-z0-9_-]{22,64}$'),
  wrapped_key text not null check (wrapped_key ~ '^[A-Za-z0-9_-]{60,200}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.user_keys enable row level security;
revoke all on table public.user_keys from anon, authenticated;
grant select, insert on table public.user_keys to authenticated;
grant update (iterations, salt, wrapped_key) on table public.user_keys to authenticated;
create policy user_keys_select_own on public.user_keys for select to authenticated using (user_id = (select auth.uid()));
create policy user_keys_insert_own on public.user_keys for insert to authenticated with check (user_id = (select auth.uid()));
create policy user_keys_update_own on public.user_keys for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy user_keys_active_only on public.user_keys as restrictive for all to authenticated
  using ((select private.is_active())) with check ((select private.is_active()));
create trigger user_keys_touch before update on public.user_keys
  for each row execute function private.touch_updated_at();

alter table public.cycle_logs add column enc text;
alter table public.body_metrics add column enc text;
-- لا بيانات حقيقية قبل هذا الترحيل؛ أي صف قديم غير مشفَّر يُمسح من السيرفر (نسخة الجهاز تبقى وتُرفع مشفَّرة).
delete from public.cycle_logs where enc is null;
delete from public.body_metrics where enc is null;
alter table public.cycle_logs
  add constraint cycle_logs_encrypted_only check (
    enc is not null and char_length(enc) between 42 and 16000 and enc ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$'
    and logged_on = date '1970-01-01' and kind = 'note' and flow is null and note is null
  );
alter table public.body_metrics
  add constraint body_metrics_encrypted_only check (
    enc is not null and char_length(enc) between 42 and 16000 and enc ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$'
    and measured_on = date '1970-01-01' and measured_at = timestamptz '1970-01-01 00:00:00+00'
    and weight_g is null and measurements_mm = '{}'::jsonb and body_fat_permille is null and note is null
  );
