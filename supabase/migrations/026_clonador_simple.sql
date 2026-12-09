-- Clonador simple: cuadro de referencia del video y estado de producción por variante.
alter table public.clon_job add column if not exists frame_url text;
alter table public.clon_variant add column if not exists pipeline jsonb;
