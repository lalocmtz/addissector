-- Estudio: bitácora del cerebro que aprende (cada imagen generada, revisada o
-- corregida) para medir la tasa de corrección por video y consolidar reglas.
-- El libro de reglas, los ganadores y los patrones viven en estudio_docs
-- (col = 'libro' | 'ganadores' | 'patrones').
create table if not exists public.estudio_eventos (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  marca text, proyecto text, escena text,
  tipo text not null,           -- generada | qa_ok | qa_falla | regla | correccion_manual | consolidacion
  origen text,                  -- nueva | revisor | correccion | eduardo
  categoria text,               -- producto | personaje | anatomia | telefono_texto | accion | lesion | escena | estilo | otro
  detalle text, usd numeric,
  created_at timestamptz not null default now()
);
create index if not exists estudio_eventos_user on public.estudio_eventos (user_id, created_at);
create index if not exists estudio_eventos_proy on public.estudio_eventos (user_id, proyecto);
alter table public.estudio_eventos enable row level security;
drop policy if exists estudio_eventos_own on public.estudio_eventos;
create policy estudio_eventos_own on public.estudio_eventos for all using (auth.uid() = user_id);
