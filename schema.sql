-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text check (char_length(display_name) <= 40),
  address_form text not null default 'neutral' check (address_form in ('female','male','neutral')),
  learning_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  notes text,
  planned_date date,
  planned_time time,
  deadline timestamptz,
  duration_min int check (duration_min between 1 and 1440),
  priority text not null default 'medium' check (priority in ('high','medium','low')),
  status text not null default 'not_started' check (status in ('not_started','in_progress','completed','postponed')),
  position int not null default 0,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_user_date on public.tasks (user_id, planned_date);

create table public.chat_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

-- What the assistant remembers. The user can see and delete it.
create table public.memories (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

-- History used later for learning (postponements, completions, durations).
create table public.task_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  task_id uuid not null,
  event text not null check (event in ('created','completed','postponed','rescheduled')),
  duration_min int,
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.stamp_task() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status <> 'completed' then new.completed_at := null;
  elsif tg_op = 'INSERT' or old.status <> 'completed' then new.completed_at := now();
  end if;
  return new;
end $$;
create trigger tasks_stamp before insert or update on public.tasks
  for each row execute function public.stamp_task();

create function public.log_task_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare kind text;
begin
  if not coalesce((select learning_enabled from public.profiles where id = new.user_id), false) then return new; end if;
  if tg_op = 'INSERT' then kind := 'created';
  elsif new.status = 'completed' and old.status <> 'completed' then kind := 'completed';
  elsif new.status = 'postponed' and old.status <> 'postponed' then kind := 'postponed';
  elsif new.planned_date is distinct from old.planned_date then kind := 'rescheduled';
  end if;
  if kind is not null then
    insert into public.task_events (user_id, task_id, event, duration_min)
    values (new.user_id, new.id, kind, new.duration_min);
  end if;
  return new;
end $$;
create trigger tasks_log after insert or update on public.tasks
  for each row execute function public.log_task_event();

-- Every user can reach only their own rows.
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.chat_messages enable row level security;
alter table public.memories enable row level security;
alter table public.task_events enable row level security;

revoke all on public.profiles, public.tasks, public.chat_messages, public.memories, public.task_events from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.tasks, public.chat_messages, public.memories to authenticated;
grant select, delete on public.task_events to authenticated;

create policy own_read on public.profiles for select to authenticated using (id = auth.uid());
create policy own_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy own_rows on public.tasks to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_rows on public.chat_messages to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_rows on public.memories to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_read on public.task_events for select to authenticated using (user_id = auth.uid());
create policy own_delete on public.task_events for delete to authenticated using (user_id = auth.uid());
