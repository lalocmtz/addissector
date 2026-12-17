// =============================================================================
// Ficha de marca — UNA sola fuente de verdad: la del Estudio (estudio_docs,
// col 'marcas'). La leen el chat, la voz, las referencias y los documentos que
// salen hacia afuera. Antes el Cerebro tenía su propia versión, más pobre.
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';

const norm = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
/** Marcas que en AdDissector se llaman distinto que en el Estudio. */
const ALIAS: Record<string, string> = { hs: 'herbasana' };

export const CAMPOS_FICHA: [string, string, number][] = [
  ['resumen', 'Marca, producto y economía', 2600], ['ciencia', 'Cómo funciona el producto (investigado)', 2600], ['miedos', 'Miedos sobre el producto y cómo responderlos (investigado)', 3400], ['avatares', 'Avatares', 3200], ['objeciones', 'Objeciones y cómo se responden', 1900],
  ['voz', 'Frases textuales de clientes', 3000], ['oferta', 'Oferta vigente', 900], ['ganadores', 'Lo que ha ganado y por qué', 3000],
  ['cansados', 'Lo que ya se cansó', 1000], ['prohibido', 'Prohibido', 1000], ['reglas', 'Reglas de la marca', 1800], ['notas', 'Prioridades', 1500],
];

export async function fichaCruda(sb: SupabaseClient, userId: string, brandId: string): Promise<{ id: string; data: Record<string, unknown> } | null> {
  const [{ data: marca }, { data: fichas }] = await Promise.all([
    sb.from('brands').select('name').eq('id', brandId).eq('user_id', userId).maybeSingle(),
    sb.from('estudio_docs').select('id,data').eq('user_id', userId).eq('col', 'marcas').eq('deleted', false),
  ]);
  const n = ALIAS[norm(marca?.name)] ?? norm(marca?.name);
  if (!n) return null;
  const f = (fichas ?? []).find((x) => norm(x.id) === n || norm((x.data as Record<string, unknown>)?.nombre) === n);
  return f ? { id: f.id as string, data: (f.data ?? {}) as Record<string, unknown> } : null;
}

export async function fichaMarca(sb: SupabaseClient, userId: string, brandId: string, sin: string[] = []): Promise<string | null> {
  const f = await fichaCruda(sb, userId, brandId).catch(() => null);
  if (!f) return null;
  const partes = CAMPOS_FICHA.filter(([k]) => !sin.includes(k)).map(([k, titulo, max]) => {
    const t = String(f.data[k] ?? '').trim();
    return t ? `## ${titulo}\n${t.length > max ? `${t.slice(0, max)} […]` : t}` : null;
  }).filter(Boolean);
  return partes.length ? partes.join('\n\n') : null;
}
