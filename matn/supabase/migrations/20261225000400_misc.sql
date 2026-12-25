-- مَتن: رسائل الدعم، الخطط والاستحقاقات (جاهزية الدخل)، وتعديلات المالك على مكتبة التمارين.

/* ---------- رسائل الدعم ---------- */

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  -- صاحب المحادثة (المستخدم)، حتى لو كاتب الرسالة هو المالك
  user_id uuid not null references auth.users (id) on delete cascade,
  sender text not null check (sender in ('user', 'owner')),
  sender_id uuid not null default auth.uid(),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index support_messages_thread_idx on public.support_messages (user_id, created_at);

alter table public.support_messages enable row level security;
revoke all on table public.support_messages from anon, authenticated;
grant select on table public.support_messages to authenticated;
grant insert (user_id, sender, body) on table public.support_messages to authenticated;
grant update (read_at) on table public.support_messages to authenticated;

create policy support_select_own on public.support_messages
  for select to authenticated using (user_id = (select auth.uid()));
create policy support_select_owner on public.support_messages
  for select to authenticated using ((select private.is_owner()));

create policy support_insert_user on public.support_messages
  for insert to authenticated
  with check (user_id = (select auth.uid()) and sender = 'user' and sender_id = (select auth.uid()));
create policy support_insert_owner on public.support_messages
  for insert to authenticated
  with check (sender = 'owner' and sender_id = (select auth.uid()) and (select private.is_owner()));

-- علامة «مقروءة»: المستخدم لرسائل المالك في محادثته، والمالك لرسائل المستخدمين.
create policy support_mark_read_user on public.support_messages
  for update to authenticated
  using (user_id = (select auth.uid()) and sender = 'owner')
  with check (user_id = (select auth.uid()) and sender = 'owner');
create policy support_mark_read_owner on public.support_messages
  for update to authenticated
  using (sender = 'user' and (select private.is_owner()))
  with check (sender = 'user' and (select private.is_owner()));

/* ---------- الخطط والاستحقاقات ---------- */

create table public.plans (
  id text primary key check (id ~ '^[a-z0-9_]{1,40}$'),
  name jsonb not null,
  price_cents integer not null default 0 check (price_cents >= 0),
  currency text not null default 'SAR' check (char_length(currency) = 3),
  period text not null default 'none' check (period in ('none', 'month', 'year')),
  -- مفاتيح المزايا التي تفتحها الخطة (تطابق lib/plans/features.ts)
  features jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.plans (id, name, price_cents, features)
values ('free', '{"ar": "المجانية", "en": "Free"}'::jsonb, 0, '{}'::jsonb);

alter table public.plans enable row level security;
revoke all on table public.plans from anon, authenticated;
grant select on table public.plans to anon, authenticated;
grant insert, update on table public.plans to authenticated;

-- الخطط معلومات عامة (صفحة الأسعار). التعديل للمالك فقط.
create policy plans_read_active_anon on public.plans
  for select to anon using (active);
create policy plans_read_active on public.plans
  for select to authenticated using (active or (select private.is_owner()));
create policy plans_owner_insert on public.plans
  for insert to authenticated with check ((select private.is_owner()));
create policy plans_owner_update on public.plans
  for update to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));

create trigger plans_touch before update on public.plans
  for each row execute function private.touch_updated_at();

create table public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id text not null references public.plans (id),
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled')),
  source text not null default 'grant' check (source in ('grant', 'purchase', 'promo')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);
create index entitlements_user_idx on public.entitlements (user_id, status);
create index entitlements_plan_idx on public.entitlements (plan_id);

alter table public.entitlements enable row level security;
revoke all on table public.entitlements from anon, authenticated;
grant select on table public.entitlements to authenticated;

-- المستخدم يقرأ استحقاقاته فقط. لا أحد يكتب من المتصفح: الكتابة بمفتاح الخدمة (بعد دفع أو منحة).
create policy entitlements_select_own on public.entitlements
  for select to authenticated using (user_id = (select auth.uid()));
create policy entitlements_select_owner on public.entitlements
  for select to authenticated using ((select private.is_owner()));

/* ---------- تعديلات المالك على مكتبة التمارين ---------- */

create table public.exercise_overrides (
  exercise_id text primary key check (char_length(exercise_id) <= 120),
  -- حقول من Exercise يغيّرها المالك (مثل youtubeId أو hidden)
  data jsonb not null check (pg_column_size(data) <= 65536),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null
);

alter table public.exercise_overrides enable row level security;
revoke all on table public.exercise_overrides from anon, authenticated;
grant select on table public.exercise_overrides to anon, authenticated;
grant insert, update, delete on table public.exercise_overrides to authenticated;

-- محتوى عام (شرح تمارين)، يقرؤه الجميع ويكتبه المالك فقط.
create policy exercise_overrides_read_all on public.exercise_overrides
  for select to anon, authenticated using (true);
create policy exercise_overrides_owner_insert on public.exercise_overrides
  for insert to authenticated with check ((select private.is_owner()));
create policy exercise_overrides_owner_update on public.exercise_overrides
  for update to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));
create policy exercise_overrides_owner_delete on public.exercise_overrides
  for delete to authenticated using ((select private.is_owner()));

create trigger exercise_overrides_touch before update on public.exercise_overrides
  for each row execute function private.touch_updated_at();
