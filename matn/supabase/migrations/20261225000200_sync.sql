-- مَتن: جداول المزامنة (الجلسات، المجموعات، سجل التعديلات، القياسات، الدورة، السجلات العامة)
-- ودالتا sync_push / sync_pull.
--
-- قواعد المزامنة (نفسها في lib/sync/memory-transport.ts):
-- 1. كل سجل له id يتولد على الجهاز؛ إعادة إرسال نفس (id, device_id, client_rev) لا تكرر ولا تغيّر.
-- 2. server_rev رقم يزيد مع كل كتابة (تسلسل واحد)، وكتابات المستخدم الواحد مرتبة بقفل استشاري،
--    فمن قرأ حتى رقم N لن يفوته رقم أصغر يُعتمد لاحقًا.
-- 3. تعديل مبني على نسخة قديمة (base ≠ server_rev) من جهاز آخر = تعارض: لا يُكتب شيء وتُرجَع نسخة السيرفر.
-- 4. لا حذف نهائي من العميل: الحذف = deleted_at، والمسح بعد 30 يومًا بمهمة سيرفر.

create sequence private.sync_rev_seq;

create function private.sync_lock_key(p_user uuid)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.hashtextextended(p_user::text, 4242);
$$;

-- قبل كل إدراج/تعديل: قفل المستخدم، رقم نسخة جديد، ومنع تغيير صاحب السجل.
create function private.sync_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'user_id is immutable' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.sync_lock_key(new.user_id));
  new.server_rev := nextval('private.sync_rev_seq');
  new.server_updated_at := now();
  return new;
end;
$$;
revoke execute on function private.sync_stamp() from public;
revoke execute on function private.sync_lock_key(uuid) from public;
grant execute on function private.sync_lock_key(uuid) to authenticated;

/* ---------- الجلسات ---------- */

create table public.workout_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null check (char_length(device_id) between 1 and 64),
  client_rev integer not null check (client_rev >= 1),
  server_rev bigint not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null,
  program_id text,
  day_id text,
  week_index integer,
  title text not null check (char_length(title) <= 200),
  started_at timestamptz not null,
  ended_at timestamptz,
  status text not null check (status in ('active', 'done', 'abandoned')),
  gym_id uuid,
  readiness jsonb,
  note text check (char_length(note) <= 2000)
);

/* ---------- المجموعات ---------- */

-- session_id بدون مفتاح أجنبي عمدًا: المجموعة لا تُرفض أبدًا لأن جلستها لم تصل بعد
-- (ترتيب وصول الطلبات غير مضمون، وحفظ الوزن أهم من الترابط).
create table public.set_logs (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null check (char_length(device_id) between 1 and 64),
  client_rev integer not null check (client_rev >= 1),
  server_rev bigint not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null,
  session_id uuid not null,
  exercise_id text not null check (char_length(exercise_id) <= 120),
  item_id text,
  block_id text,
  set_index integer not null check (set_index >= 0),
  kind text not null check (kind in ('warmup', 'work')),
  load_type text not null check (load_type in (
    'barbell_total', 'dumbbell_each', 'machine', 'cable', 'bodyweight',
    'bodyweight_plus', 'assisted', 'band', 'time', 'distance')),
  weight_g integer check (weight_g between 0 and 1000000),
  entered_value numeric,
  entered_unit text check (entered_unit in ('kg', 'lb')),
  reps integer check (reps between 0 and 10000),
  rir numeric check (rir >= 0),
  duration_sec numeric check (duration_sec >= 0),
  distance_m numeric check (distance_m >= 0),
  machine_label text check (char_length(machine_label) <= 120),
  gym_id uuid,
  performed_at timestamptz not null,
  is_pr boolean
);

/* ---------- سجل تعديل المجموعات (إضافة فقط) ---------- */

create table public.set_revisions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null check (char_length(device_id) between 1 and 64),
  client_rev integer not null check (client_rev = 1),
  server_rev bigint not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null,
  set_id uuid not null,
  at timestamptz not null,
  before_values jsonb not null,
  after_values jsonb not null
);

/* ---------- قياسات الجسم (خاصة: لا يراها المالك) ---------- */

create table public.body_metrics (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null check (char_length(device_id) between 1 and 64),
  client_rev integer not null check (client_rev >= 1),
  server_rev bigint not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null,
  measured_on date not null,
  measured_at timestamptz not null,
  weight_g integer check (weight_g between 0 and 500000),
  measurements_mm jsonb not null default '{}'::jsonb,
  body_fat_permille integer check (body_fat_permille between 0 and 1000),
  note text check (char_length(note) <= 2000)
);

/* ---------- تتبع الدورة (خاص تمامًا) ---------- */

create table public.cycle_logs (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null check (char_length(device_id) between 1 and 64),
  client_rev integer not null check (client_rev >= 1),
  server_rev bigint not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null,
  logged_on date not null,
  kind text not null check (kind in ('period_start', 'period_end', 'symptom', 'note')),
  flow smallint check (flow between 1 and 3),
  note text check (char_length(note) <= 2000)
);

/* ---------- سجلات عامة: النوادي، البرامج المخصصة، التغذية، الجاهزية، الاختبارات، الإعدادات ---------- */

create table public.user_records (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null check (char_length(device_id) between 1 and 64),
  client_rev integer not null check (client_rev >= 1),
  server_rev bigint not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null,
  kind text not null check (kind in ('gyms', 'userPrograms', 'nutritionLogs', 'readinessLogs', 'fitnessTests', 'settings')),
  data jsonb not null check (pg_column_size(data) <= 262144)
);

/* ---------- سجل العمليات المطبقة (يجعل إعادة الإرسال بلا أثر) ---------- */

create table public.sync_ops (
  tbl text not null,
  record_id uuid not null,
  device_id text not null,
  client_rev integer not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  server_rev bigint not null,
  applied_at timestamptz not null default now(),
  primary key (record_id, tbl, device_id, client_rev)
);
create index sync_ops_user_idx on public.sync_ops (user_id, applied_at);

alter table public.sync_ops enable row level security;
revoke all on table public.sync_ops from anon, authenticated;
grant select, insert on table public.sync_ops to authenticated;

create policy sync_ops_select_own on public.sync_ops
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy sync_ops_insert_own on public.sync_ops
  for insert to authenticated
  with check (user_id = (select auth.uid()));

/* ---------- نفس الصلاحيات والفهارس والمحفزات لكل جداول المزامنة ---------- */

do $$
declare
  t text;
begin
  foreach t in array array['workout_sessions', 'set_logs', 'set_revisions', 'body_metrics', 'cycle_logs', 'user_records']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    -- لا DELETE للعميل: الحذف ناعم فقط.
    if t = 'set_revisions' then
      execute format('grant select, insert on table public.%I to authenticated', t);
    else
      execute format('grant select, insert, update on table public.%I to authenticated', t);
      execute format(
        'create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
        t || '_update_own', t);
    end if;
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      t || '_insert_own', t);
    -- فهرس عمود السياسة + مؤشر السحب.
    execute format('create index %I on public.%I (user_id, server_rev)', t || '_user_rev_idx', t);
    execute format('create index %I on public.%I (deleted_at) where deleted_at is not null', t || '_deleted_idx', t);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function private.sync_stamp()',
      t || '_sync_stamp', t);
  end loop;
end;
$$;

create index set_logs_session_idx on public.set_logs (session_id);
create index set_logs_exercise_idx on public.set_logs (user_id, exercise_id, performed_at desc);
create index set_revisions_set_idx on public.set_revisions (set_id);
create index workout_sessions_started_idx on public.workout_sessions (user_id, started_at desc);
create index body_metrics_day_idx on public.body_metrics (user_id, measured_on desc);
create index cycle_logs_day_idx on public.cycle_logs (user_id, logged_on desc);
create index user_records_kind_idx on public.user_records (user_id, kind);

/* ---------- الرفع ---------- */

-- p_changes: [{ "tbl": "set_logs", "base": 12 | null, "row": { ...أعمدة الجدول... } }, ...]
-- ترجع مصفوفة بنفس الترتيب: { tbl, id, status: ok|conflict|rejected, server_rev, current_rev?, row?, error? }
-- SECURITY INVOKER: كل قراءة وكتابة تمر على سياسات RLS للمستخدم نفسه.
create function public.sync_push(p_changes jsonb)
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
      -- صاحب السجل هو المستخدم الحالي دائمًا مهما أرسل العميل، ورقم نسخة السيرفر لا يأتي من العميل.
      v_row := ((v_item -> 'row') - 'server_rev' - 'server_updated_at') || jsonb_build_object('user_id', v_uid);
      v_id := (v_row ->> 'id')::uuid;
      v_device := v_row ->> 'device_id';
      v_rev := (v_row ->> 'client_rev')::integer;
      v_base := (v_item ->> 'base')::bigint;
      if v_id is null or v_device is null or v_rev is null then
        raise exception 'id, device_id and client_rev are required' using errcode = '22023';
      end if;

      select o.server_rev into v_op_rev
        from public.sync_ops o
        where o.record_id = v_id and o.tbl = v_tbl and o.device_id = v_device and o.client_rev = v_rev;
      execute format('select to_jsonb(t) from public.%I t where t.id = $1', v_tbl) into v_cur using v_id;
      v_cur_rev := (v_cur ->> 'server_rev')::bigint;

      if v_op_rev is not null then
        -- نفس العملية وصلت من قبل (الرد ضاع أو الطلب تكرر): لا كتابة.
        if v_cur is null or v_cur_rev = v_op_rev then
          v_out := v_out || jsonb_build_object('tbl', v_tbl, 'id', v_id, 'status', 'ok', 'server_rev', v_op_rev);
        else
          -- وجهاز آخر كتب فوقها بعدها: نرجع النسخة الحالية معها.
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
        -- نفس الجهاز يكمل على نسخته، أو التعديل مبني على نسخة السيرفر الحالية: يُطبَّق.
        select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
          from pg_catalog.pg_attribute a
          where a.attrelid = format('public.%I', v_tbl)::regclass
            and a.attnum > 0 and not a.attisdropped
            and a.attname not in ('id', 'user_id', 'server_rev', 'server_updated_at');
        execute format(
          'update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where t.id = $2 returning t.server_rev',
          v_tbl, v_cols, v_cols, v_tbl)
          into v_new_rev using v_row, v_id;
        insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev)
          values (v_tbl, v_id, v_device, v_rev, v_uid, v_new_rev);
        v_out := v_out || jsonb_build_object('tbl', v_tbl, 'id', v_id, 'status', 'ok', 'server_rev', v_new_rev);

      else
        v_out := v_out || jsonb_build_object('tbl', v_tbl, 'id', v_id, 'status', 'conflict', 'server_rev', v_cur_rev, 'row', v_cur);
      end if;
    exception when others then
      -- سجل واحد فاسد لا يُسقط الدفعة كلها.
      v_out := v_out || jsonb_build_object('tbl', v_tbl, 'id', v_item -> 'row' ->> 'id', 'status', 'rejected',
                                           'error', sqlstate || ': ' || left(sqlerrm, 200));
    end;
  end loop;
  return v_out;
end;
$$;

/* ---------- السحب ---------- */

create function public.sync_pull(p_since bigint, p_limit integer default 500)
returns table (tbl text, server_rev bigint, row_data jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  select x.tbl, x.server_rev, x.row_data
  from (
    select 'workout_sessions'::text as tbl, t.server_rev, to_jsonb(t) as row_data
      from public.workout_sessions t where t.user_id = (select auth.uid()) and t.server_rev > p_since
    union all
    select 'set_logs', t.server_rev, to_jsonb(t)
      from public.set_logs t where t.user_id = (select auth.uid()) and t.server_rev > p_since
    union all
    select 'set_revisions', t.server_rev, to_jsonb(t)
      from public.set_revisions t where t.user_id = (select auth.uid()) and t.server_rev > p_since
    union all
    select 'body_metrics', t.server_rev, to_jsonb(t)
      from public.body_metrics t where t.user_id = (select auth.uid()) and t.server_rev > p_since
    union all
    select 'cycle_logs', t.server_rev, to_jsonb(t)
      from public.cycle_logs t where t.user_id = (select auth.uid()) and t.server_rev > p_since
    union all
    select 'user_records', t.server_rev, to_jsonb(t)
      from public.user_records t where t.user_id = (select auth.uid()) and t.server_rev > p_since
  ) x
  order by x.server_rev
  limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;

revoke execute on function public.sync_push(jsonb) from public, anon;
revoke execute on function public.sync_pull(bigint, integer) from public, anon;
grant execute on function public.sync_push(jsonb) to authenticated;
grant execute on function public.sync_pull(bigint, integer) to authenticated;

/* ---------- المسح النهائي بعد 30 يومًا (مهمة سيرفر فقط) ---------- */

-- تُشغَّل يوميًا بمفتاح الخدمة أو pg_cron. لا يستطيع أي عميل استدعاءها.
create function private.purge_soft_deleted(p_days integer default 30)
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
    execute format('delete from public.%I where deleted_at < now() - make_interval(days => $1)', t) using p_days;
    get diagnostics n = row_count;
    total := total + n;
  end loop;
  delete from public.sync_ops where applied_at < now() - interval '180 days';
  return total;
end;
$$;
revoke execute on function private.purge_soft_deleted(integer) from public, authenticated;
grant execute on function private.purge_soft_deleted(integer) to service_role;
