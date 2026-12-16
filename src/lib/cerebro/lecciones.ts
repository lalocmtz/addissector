// Las lecciones en orden de importancia: lo que una persona confirmó va primero,
// y después manda el dinero que respalda a cada anuncio, no la fecha.
import type { SupabaseClient } from '@supabase/supabase-js';

export interface Leccion { id: string; text: string; evidence: string | null; status: string | null }
interface Fila extends Leccion { source_ad: string | null; source_creative: string | null }

/** Los textos viejos citan ids internos ("id: d39668b7"), que a nadie le dicen nada. */
export function sinIds(t: string): string {
  return String(t ?? '')
    .replace(/\s*\((?:el |de la marca )?ids?:?\s*[0-9a-f]{6,}(?:\s*[,y]\s*(?:id:?\s*)?[0-9a-f]{6,})*\)/gi, '')
    .replace(/\s*\bids?:?\s*[0-9a-f]{8}\b(?:\s*(?:,|y)\s*[0-9a-f]{8}\b)*/gi, '')
    .replace(/\s{2,}/g, ' ').replace(/\s+([.,;:])/g, '$1').trim();
}

export function ordenarLecciones(filas: Fila[], dinero: Map<string, { gasto: number; roas: number | null }>, tope: number): Leccion[] {
  const g = (f: Fila) => (f.source_creative ? dinero.get(f.source_creative)?.gasto ?? 0 : 0);
  const conf = (f: Fila) => Number(f.status === 'confirmed');
  const por = new Map<string, number>();
  return [...filas].sort((a, b) => conf(b) - conf(a) || g(b) - g(a)).filter((f) => {
    if (conf(f) || !f.source_creative) return true;
    // Máximo dos por anuncio: uno solo no debe llenar la lista.
    const n = (por.get(f.source_creative) ?? 0) + 1; por.set(f.source_creative, n); return n <= 2;
  }).slice(0, tope).map((f) => {
    const d = f.source_creative ? dinero.get(f.source_creative) : undefined;
    const nombre = f.source_ad?.trim();
    return { id: f.id, status: f.status, text: sinIds(f.text), evidence: d && nombre ? `${nombre} · gasto $${Math.round(d.gasto).toLocaleString('es-MX')}${d.roas != null ? ` · ROAS ${d.roas.toFixed(2)}` : ''}` : f.evidence };
  });
}

export async function leccionesDe(sb: SupabaseClient, userId: string, brandId: string, signo: 'funciona' | 'evitar', tope: number): Promise<Leccion[]> {
  const { data, error } = await sb.from('learnings').select('id,text,evidence,status,source_ad,source_creative')
    .eq('brand_id', brandId).eq('user_id', userId).eq('active', true).eq('signo', signo).or('status.is.null,status.neq.rejected').order('created_at', { ascending: false }).limit(400);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Fila[];
  const ids = [...new Set(filas.map((f) => f.source_creative).filter((x): x is string => Boolean(x)))];
  const dinero = new Map<string, { gasto: number; roas: number | null }>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data: cs } = await sb.from('creatives').select('id,veredicto_datos').in('id', ids.slice(i, i + 100));
    for (const c of cs ?? []) { const d = (c.veredicto_datos ?? {}) as { gasto?: number; roas?: number | null }; dinero.set(c.id as string, { gasto: Number(d.gasto) || 0, roas: d.roas ?? null }); }
  }
  return ordenarLecciones(filas, dinero, tope);
}
