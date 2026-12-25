-- مَتن: صور التطور (بيانات وصفية فقط؛ الملف في مخزن خاص) ومشاركتها بموافقة صاحبها.
--
-- الخصوصية:
-- - الصورة يراها صاحبها فقط. المالك/المدرب لا يرى أي صورة إلا بمشاركة فعّالة لتلك الصورة بالذات.
-- - المشاركة: صورة واحدة، تنتهي خلال 48 ساعة كحد أقصى، يلغيها صاحبها متى شاء.
-- - كل إنشاء/فتح/إلغاء يُكتب في سجل يراه صاحب الصورة.

create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- مسار الملف داخل المخزن الخاص، ويبدأ دائمًا بمعرّف صاحبه: "<user_id>/<اسم عشوائي>.jpg"
  storage_path text not null unique
    check (char_length(storage_path) <= 300 and split_part(storage_path, '/', 1) = user_id::text and storage_path !~ '\.\.'),
  taken_on date not null default current_date,
  pose text check (pose in ('front', 'side', 'back', 'other')),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index progress_photos_user_idx on public.progress_photos (user_id, taken_on desc);

alter table public.progress_photos enable row level security;
revoke all on table public.progress_photos from anon, authenticated;
grant select, insert, delete on table public.progress_photos to authenticated;
grant update (taken_on, pose, note, deleted_at) on table public.progress_photos to authenticated;

create policy progress_photos_select_own on public.progress_photos
  for select to authenticated using (user_id = (select auth.uid()));
create policy progress_photos_insert_own on public.progress_photos
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy progress_photos_update_own on public.progress_photos
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy progress_photos_delete_own on public.progress_photos
  for delete to authenticated using (user_id = (select auth.uid()));

/* ---------- المشاركات ---------- */

create table public.photo_shares (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.progress_photos (id) on delete cascade,
  -- صاحب الصورة
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- من يُسمح له برؤيتها (المالك أو مدرب)
  shared_with uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '48 hours'),
  check (shared_with <> user_id)
);
create index photo_shares_user_idx on public.photo_shares (user_id, created_at desc);
create index photo_shares_recipient_idx on public.photo_shares (shared_with, expires_at);
create index photo_shares_photo_idx on public.photo_shares (photo_id);

create table public.photo_share_events (
  id bigint generated always as identity primary key,
  share_id uuid,
  photo_id uuid,
  -- صاحب الصورة: هو من يقرأ هذا السجل
  user_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid,
  event text not null check (event in ('created', 'viewed', 'revoked')),
  at timestamptz not null default now()
);
create index photo_share_events_user_idx on public.photo_share_events (user_id, at desc);

-- هل الصورة ملك المستخدم الحالي؟ (دالة بدل استعلام داخل السياسة حتى لا تدور السياسات على بعضها)
create function private.owns_photo(p_photo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.progress_photos p
    where p.id = p_photo and p.user_id = (select auth.uid()) and p.deleted_at is null
  );
$$;

-- هل للمستخدم الحالي مشاركة فعّالة (غير منتهية وغير ملغاة) على ملف بهذا المسار؟
create function private.can_read_shared_object(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.photo_shares s
    join public.progress_photos p on p.id = s.photo_id
    where p.storage_path = p_path
      and p.deleted_at is null
      and s.shared_with = (select auth.uid())
      and s.revoked_at is null
      and s.expires_at > now()
  );
$$;

revoke execute on function private.owns_photo(uuid) from public;
revoke execute on function private.can_read_shared_object(text) from public;
grant execute on function private.owns_photo(uuid) to authenticated;
grant execute on function private.can_read_shared_object(text) to authenticated;

alter table public.photo_shares enable row level security;
revoke all on table public.photo_shares from anon, authenticated;
grant select on table public.photo_shares to authenticated;
grant insert (photo_id, shared_with, expires_at) on table public.photo_shares to authenticated;
-- التعديل الوحيد المسموح: الإلغاء.
grant update (revoked_at) on table public.photo_shares to authenticated;

create policy photo_shares_select_own on public.photo_shares
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy photo_shares_select_recipient on public.photo_shares
  for select to authenticated
  using (shared_with = (select auth.uid()) and revoked_at is null and expires_at > now());

create policy photo_shares_insert_own on public.photo_shares
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.owns_photo(photo_id)
    and private.is_staff(shared_with)
  );

create policy photo_shares_revoke_own on public.photo_shares
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- الوقت يحدده السيرفر: الإنشاء الآن، والانتهاء 48 ساعة كحد أقصى، والإلغاء لا يُتراجع عنه.
create function private.photo_share_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.revoked_at := null;
    new.expires_at := least(coalesce(new.expires_at, now() + interval '48 hours'), now() + interval '48 hours');
    if new.expires_at <= now() then
      new.expires_at := now() + interval '48 hours';
    end if;
  else
    if old.revoked_at is not null then
      new.revoked_at := old.revoked_at;
    elsif new.revoked_at is not null then
      new.revoked_at := now();
    end if;
  end if;
  return new;
end;
$$;

create function private.photo_share_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.photo_share_events (share_id, photo_id, user_id, actor_id, event)
      values (new.id, new.photo_id, new.user_id, (select auth.uid()), 'created');
  elsif old.revoked_at is null and new.revoked_at is not null then
    insert into public.photo_share_events (share_id, photo_id, user_id, actor_id, event)
      values (new.id, new.photo_id, new.user_id, (select auth.uid()), 'revoked');
  end if;
  return null;
end;
$$;

revoke execute on function private.photo_share_guard() from public;
revoke execute on function private.photo_share_audit() from public;

create trigger photo_shares_guard before insert or update on public.photo_shares
  for each row execute function private.photo_share_guard();
create trigger photo_shares_audit after insert or update on public.photo_shares
  for each row execute function private.photo_share_audit();

alter table public.photo_share_events enable row level security;
revoke all on table public.photo_share_events from anon, authenticated;
grant select on table public.photo_share_events to authenticated;

create policy photo_share_events_select_own on public.photo_share_events
  for select to authenticated
  using (user_id = (select auth.uid()));

-- المستلم يفتح الصورة المشاركة من هنا فقط: ترجع مسار الملف وتسجل الفتح في سجل صاحب الصورة.
-- (بعدها ينشئ رابطًا مؤقتًا من المخزن؛ سياسة المخزن تتحقق من نفس المشاركة.)
create function public.open_shared_photo(p_share uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_path text;
  v_photo uuid;
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select p.storage_path, p.id, s.user_id into v_path, v_photo, v_owner
    from public.photo_shares s
    join public.progress_photos p on p.id = s.photo_id
    where s.id = p_share
      and s.shared_with = v_uid
      and s.revoked_at is null
      and s.expires_at > now()
      and p.deleted_at is null;
  if v_path is null then
    raise exception 'share not found, expired or revoked' using errcode = '42501';
  end if;
  insert into public.photo_share_events (share_id, photo_id, user_id, actor_id, event)
    values (p_share, v_photo, v_owner, v_uid, 'viewed');
  return v_path;
end;
$$;
revoke execute on function public.open_shared_photo(uuid) from public, anon;
grant execute on function public.open_shared_photo(uuid) to authenticated;

/* ---------- المخزن الخاص ---------- */

insert into storage.buckets (id, name, public)
values ('progress-photos', 'progress-photos', false)
on conflict (id) do update set public = false;

-- المسار يبدأ بمعرّف المستخدم: "<auth.uid()>/..."
create policy "progress photos: owner reads" on storage.objects
  for select to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "progress photos: owner uploads" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "progress photos: owner replaces" on storage.objects
  for update to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "progress photos: owner deletes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- المستلم يقرأ ملفًا واحدًا فقط: الذي له عليه مشاركة فعّالة الآن.
create policy "progress photos: shared read" on storage.objects
  for select to authenticated
  using (bucket_id = 'progress-photos' and private.can_read_shared_object(name));
