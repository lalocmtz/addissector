-- Clonar exacto: referencia preparada (mp4 ≤30 s, audio, primer cuadro) y personas candidatas.
alter table public.clon_job add column if not exists exacto jsonb;
