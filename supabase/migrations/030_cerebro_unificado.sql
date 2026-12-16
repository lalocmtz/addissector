-- Cerebro unificado: orgánico (cuentas, posts), voz del cliente (comentarios,
-- reseñas, encuestas), veredicto con dinero real por creativo y signo de cada
-- aprendizaje (funciona | evitar). Solo agrega: no cambia ni borra nada.

create table if not exists public.organico_cuenta (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  brand_id uuid not null references public.brands(id) on delete cascade,
  plataforma text not null check (plataforma in ('tiktok','instagram')),
  handle text not null,
  tipo text not null default 'propia' check (tipo in ('propia','creador','competidor')),
  clave_anuncio text,
  seguidores integer,
  activa boolean not null default true,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (brand_id, plataforma, handle)
);
comment on column public.organico_cuenta.clave_anuncio is 'Texto que identifica a este creador en el nombre de los anuncios de Meta (ej. OSCAR).';

create table if not exists public.organico_post (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  brand_id uuid not null references public.brands(id) on delete cascade,
  cuenta_id uuid not null references public.organico_cuenta(id) on delete cascade,
  plataforma text not null,
  ext_id text not null,
  url text not null,
  caption text,
  thumbnail_url text,
  publicado_at timestamptz,
  vistas bigint, likes bigint, comentarios bigint, compartidos bigint, guardados bigint,
  duracion numeric,
  automatico boolean not null default false,
  comentarios_leidos_at timestamptz,
  synced_at timestamptz not null default now(),
  unique (brand_id, plataforma, ext_id)
);
create index if not exists organico_post_rank on public.organico_post (brand_id, vistas desc);
create index if not exists organico_post_cuenta on public.organico_post (cuenta_id);

-- Todo lo que dice la gente, venga de donde venga. Nunca guarda quién lo dijo.
create table if not exists public.voz_texto (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  brand_id uuid not null references public.brands(id) on delete cascade,
  origen text not null check (origen in ('comentario','resena','encuesta','pregunta')),
  alcance text not null default 'propia' check (alcance in ('propia','creador','competidor','cliente')),
  post_id uuid references public.organico_post(id) on delete cascade,
  clave text not null,
  texto text not null,
  likes integer not null default 0,
  fecha timestamptz,
  lote text,
  created_at timestamptz not null default now(),
  unique (brand_id, clave)
);
create index if not exists voz_texto_rank on public.voz_texto (brand_id, alcance, likes desc);
create index if not exists voz_texto_post on public.voz_texto (post_id);

create table if not exists public.voz_lectura (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  brand_id uuid not null references public.brands(id) on delete cascade,
  alcance text not null,
  dias integer,
  n_textos integer not null,
  n_posts integer not null default 0,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists voz_lectura_ult on public.voz_lectura (brand_id, created_at desc);

alter table public.creatives
  add column if not exists veredicto text,
  add column if not exists veredicto_datos jsonb,
  add column if not exists veredicto_at timestamptz,
  add column if not exists ingesta_veredicto text,
  add column if not exists nota text;
comment on column public.creatives.veredicto is 'ganador | medio | perdedor | sin_senal | referencia — calculado con gasto y ROAS reales.';

alter table public.learnings add column if not exists signo text;
comment on column public.learnings.signo is 'funciona | evitar | dudoso (se escribió cuando el cerebro creía que todo anuncio era ganador).';

do $$ declare t text; begin
  foreach t in array array['organico_cuenta','organico_post','voz_texto','voz_lectura'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_own') then
      execute format('create policy %I on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t || '_own', t);
    end if;
  end loop;
end $$;

-- Gasto y resultado por anuncio en una ventana (null = toda la historia).
create or replace function public.cerebro_gasto(p_brand uuid, p_dias integer default null)
returns table (ad_id text, ad_name text, spend numeric, revenue numeric, purchases numeric, impressions numeric, ultimo date)
language sql stable security invoker set search_path = public as $$
  select d.ad_id, (array_agg(d.ad_name order by d.date desc))[1], sum(d.spend), coalesce(sum(d.revenue), 0), coalesce(sum(d.purchases), 0), coalesce(sum(d.impressions), 0), max(d.date)
  from ad_daily d
  where d.brand_id = p_brand and d.ad_id is not null and (p_dias is null or d.date > current_date - p_dias)
  group by d.ad_id having sum(d.spend) > 0
  order by sum(d.spend) desc
$$;
revoke all on function public.cerebro_gasto(uuid, integer) from public, anon, authenticated;
grant execute on function public.cerebro_gasto(uuid, integer) to service_role;
