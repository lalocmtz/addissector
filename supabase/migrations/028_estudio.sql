-- Estudio de Anuncios IA dentro de AdDissector: documentos (proyectos, marcas,
-- marcas_docs) y archivos en Supabase en lugar del artifact de claude.ai.
create table if not exists public.estudio_docs (
  user_id uuid not null references auth.users(id) on delete cascade,
  col text not null, id text not null, data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false, updated_at timestamptz not null default now(),
  primary key (user_id, col, id)
);
create index if not exists estudio_docs_upd on public.estudio_docs (user_id, col, updated_at);
create table if not exists public.estudio_assets (
  id text primary key, user_id uuid not null references auth.users(id) on delete cascade,
  path text not null, content_type text, size_bytes bigint, created_at timestamptz not null default now()
);
create index if not exists estudio_assets_user on public.estudio_assets (user_id, created_at);
alter table public.estudio_docs enable row level security;
alter table public.estudio_assets enable row level security;
drop policy if exists estudio_docs_own on public.estudio_docs;
create policy estudio_docs_own on public.estudio_docs for all using (auth.uid() = user_id);
drop policy if exists estudio_assets_own on public.estudio_assets;
create policy estudio_assets_own on public.estudio_assets for all using (auth.uid() = user_id);
