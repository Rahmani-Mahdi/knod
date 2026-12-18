create table if not exists disciplines (
  id text primary key,
  name text not null,
  color text not null,
  description text not null
);

create table if not exists nodes (
  id text primary key,
  title text not null,
  discipline_id text not null references disciplines(id) on delete cascade,
  summary text not null,
  difficulty text not null check (difficulty in ('beginner', 'intermediate', 'advanced'))
);

create table if not exists edges (
  id bigint generated always as identity primary key,
  source text not null references nodes(id) on delete cascade,
  target text not null references nodes(id) on delete cascade,
  relation text not null default 'prerequisite' check (relation in ('prerequisite', 'related')),
  unique (source, target, relation)
);

create table if not exists resources (
  id uuid primary key default gen_random_uuid(),
  node_id text not null references nodes(id) on delete cascade,
  title text not null,
  url text not null,
  type text not null,
  difficulty text check (difficulty in ('beginner', 'intermediate', 'advanced')),
  status text not null default 'pending_review' check (status in ('approved', 'pending_review', 'broken')),
  upvotes int not null default 0,
  submitted_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (node_id, url)
);

create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  node_id text not null references nodes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  status text not null default 'pending_review' check (status in ('approved', 'pending_review')),
  created_at timestamptz not null default now()
);
