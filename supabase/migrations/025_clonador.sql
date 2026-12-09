-- 025 — Clonador de ganadores.
--
-- Un trabajo (clon_job) es UN video de referencia que funcionó — de TikTok Shop,
-- de Meta o subido a mano — más la ficha del producto para el que se va a
-- clonar. De él salen variantes (clon_variant): cada una con su guion, sus
-- tomas, su voz y su MP4 final, y con el registro de lo que hizo al publicarse.
--
-- Todo se lee y escribe desde rutas del servidor con la llave de servicio; la
-- política RLS solo protege el acceso directo.

create table if not exists public.clon_job (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  brand_id     uuid references public.brands(id) on delete set null,
  title        text,
  source       text not null default 'upload',      -- upload | url | library
  source_url   text,
  storage_path text,
  video_url    text,
  duration     numeric,
  mode         text not null default 'iterar',      -- iterar | clonar
  product      jsonb not null default '{}'::jsonb,  -- ficha: nombre, atributos, variante, envío, fotos…
  analysis     jsonb,
  analyzed_at  timestamptz,
  status       text not null default 'nuevo',       -- nuevo | analizado | con_variantes
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists clon_job_user_idx on public.clon_job (user_id, created_at desc);

create table if not exists public.clon_variant (
  id            uuid primary key default gen_random_uuid(),
  job_id        uuid not null references public.clon_job(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  code          text,
  position      int not null default 0,
  kind          text not null default 'hook',       -- original | hook | clon
  hook_type     text,
  avatar        text,
  hook          text,
  headline      text,
  script        text,
  cta           text,
  overlays      jsonb not null default '[]'::jsonb, -- textos en pantalla con su segundo
  shots         jsonb not null default '[]'::jsonb, -- tomas: prompt, fuente, tarea de Kie, clip
  voice         jsonb,                              -- voz: id, audio, alineación por carácter
  checks        jsonb,                              -- revisión de cumplimiento contra la ficha
  final_path    text,
  final_url     text,
  status        text not null default 'guion',      -- guion | tomas | voz | listo | publicado
  published_url text,
  results       jsonb,                              -- vistas, clics, ventas… a los 3-7 días
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists clon_variant_job_idx on public.clon_variant (job_id, position);

alter table public.clon_job enable row level security;
alter table public.clon_variant enable row level security;
drop policy if exists clon_job_own on public.clon_job;
create policy clon_job_own on public.clon_job for all using (auth.uid() = user_id);
drop policy if exists clon_variant_own on public.clon_variant;
create policy clon_variant_own on public.clon_variant for all using (auth.uid() = user_id);
