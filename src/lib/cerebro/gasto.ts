// =============================================================================
// Cuánto gastó y qué devolvió cada anuncio, y el veredicto de cada creativo.
//
// Antes el cerebro daba por ganador a todo anuncio que se subía. Aquí la regla
// es una sola y sale de la economía de la marca:
//   sin_senal  gastó menos que el piso de señal: no se aprende nada de él
//   ganador    ROAS ≥ objetivo
//   perdedor   ROAS < equilibrio
//   medio      entre los dos: paga su costo, no enseña ni a copiar ni a evitar
//   referencia lo subió una persona para aprender; no tiene números
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveEconomics, type Economics } from '@/lib/meta';
import { signalFloor } from '@/lib/verdict';
import { fetchAll } from '@/lib/fetch-all';

export type Veredicto = 'ganador' | 'medio' | 'perdedor' | 'sin_senal' | 'referencia';

export interface GastoAnuncio { ad_id: string; ad_name: string; spend: number; revenue: number; purchases: number; impressions: number; ultimo: string | null }

export async function gastoPorAnuncio(sb: SupabaseClient, brandId: string, dias: number | null): Promise<GastoAnuncio[]> {
  const filas = await fetchAll<Record<string, unknown>>(() => sb.rpc('cerebro_gasto', { p_brand: brandId, p_dias: dias }) as never);
  return filas.map((r) => ({
    ad_id: String(r.ad_id), ad_name: String(r.ad_name ?? ''), spend: Number(r.spend) || 0, revenue: Number(r.revenue) || 0,
    purchases: Number(r.purchases) || 0, impressions: Number(r.impressions) || 0, ultimo: (r.ultimo as string | null) ?? null,
  }));
}

export async function economiaDe(sb: SupabaseClient, brandId: string): Promise<Economics> {
  const { data } = await sb.from('brands').select('economics').eq('id', brandId).maybeSingle();
  return resolveEconomics(data?.economics);
}

export function veredictoDe(spend: number, revenue: number, eco: Economics): Exclude<Veredicto, 'referencia'> {
  if (spend < signalFloor(eco)) return 'sin_senal';
  const roas = revenue / spend;
  if (roas >= eco.target) return 'ganador';
  if (roas < eco.breakeven) return 'perdedor';
  return 'medio';
}

/** "B09 | SG#11_v3 - Copia 2" y "B09 | SG#11_v3.mp4" son el mismo creativo. */
export function nombreBase(nombre: string): string {
  let n = String(nombre ?? '').toLowerCase().trim();
  for (let prev = ''; prev !== n;) {
    prev = n;
    n = n.replace(/\s*[-–—]\s*(copia|copy)(\s+\d+)?$/i, '').replace(/\.(mp4|mov|webm|m4v|png|jpe?g|webp)$/i, '').trim();
  }
  return n.replace(/\s+/g, ' ');
}

/** Nombres que Meta pone solos: dos anuncios con este nombre no son el mismo. */
export const esNombreGenerico = (base: string) =>
  base.length < 4 || /^(nuevo anuncio|new ad|anuncio|ad|all products|cat[aá]logo|catalogo|instagram post|publicaci[oó]n)\b/i.test(base);

/**
 * Recalcula el veredicto de cada creativo con todo el dinero que ha corrido
 * (suma todas sus copias). Regresa cuántos cambiaron.
 */
export async function refrescarVeredictos(sb: SupabaseClient, brandId: string): Promise<{ total: number; cambiaron: number; conteo: Record<string, number> }> {
  const eco = await economiaDe(sb, brandId);
  const [gasto, creativos, anuncios] = await Promise.all([
    gastoPorAnuncio(sb, brandId, null),
    fetchAll<{ id: string; meta_ad_id: string | null; source: string | null; veredicto: string | null; ingested_at: string | null; ingesta_veredicto: string | null }>(() =>
      sb.from('creatives').select('id,meta_ad_id,source,veredicto,ingested_at,ingesta_veredicto').eq('brand_id', brandId).order('id') as never),
    fetchAll<{ ad_id: string; creative_id: string | null }>(() =>
      sb.from('meta_ads').select('ad_id,creative_id').eq('brand_id', brandId).not('creative_id', 'is', null).order('ad_id') as never),
  ]);
  const porAd = new Map(gasto.map((g) => [g.ad_id, g]));
  const ads = new Map<string, Set<string>>();
  for (const a of anuncios) if (a.creative_id) ads.set(a.creative_id, (ads.get(a.creative_id) ?? new Set()).add(a.ad_id));

  const ahora = new Date().toISOString();
  const conteo: Record<string, number> = {};
  let cambiaron = 0;
  for (const c of creativos) {
    const ids = ads.get(c.id) ?? new Set<string>();
    if (c.meta_ad_id) ids.add(c.meta_ad_id);
    let s = 0, r = 0, p = 0;
    for (const id of ids) { const g = porAd.get(id); if (g) { s += g.spend; r += g.revenue; p += g.purchases; } }
    const v: Veredicto = c.source === 'referencia' ? 'referencia' : veredictoDe(s, r, eco);
    conteo[v] = (conteo[v] ?? 0) + 1;
    if (v === c.veredicto) continue;
    cambiaron++;
    // Primera vez que se mide un creativo que ya se había leído: si sí es
    // ganador, lo que se aprendió de él vale. Si no, se vuelve a leer con la
    // regla correcta y lo viejo se marca como dudoso.
    const primera = c.veredicto == null && c.ingested_at != null;
    const patch: Record<string, unknown> = {
      veredicto: v, veredicto_at: ahora,
      veredicto_datos: { gasto: Math.round(s), roas: s > 0 ? Number((r / s).toFixed(2)) : null, compras: p, anuncios: ids.size },
    };
    if (primera && v === 'ganador') patch.ingesta_veredicto = 'ganador';
    const { error } = await sb.from('creatives').update(patch).eq('id', c.id);
    if (error) throw new Error(`creatives: ${error.message}`);
    if (v !== 'referencia') {
      await sb.from('learnings').update({ signo: v === 'ganador' ? 'funciona' : 'dudoso' })
        .eq('brand_id', brandId).eq('source_creative', c.id).eq('source', 'ia').or('signo.is.null,signo.eq.funciona,signo.eq.dudoso');
    }
  }
  return { total: creativos.length, cambiaron, conteo };
}

/**
 * Un anuncio que es copia de otro ya analizado no se vuelve a analizar: se
 * cuelga del mismo análisis. Compara el nombre sin "- Copia N" ni extensión.
 */
export async function enlazarCopias(sb: SupabaseClient, brandId: string): Promise<number> {
  const [creativos, filas] = await Promise.all([
    fetchAll<{ id: string; ad_name: string | null; name: string | null; source: string | null }>(() =>
      sb.from('creatives').select('id,ad_name,name,source').eq('brand_id', brandId).order('created_at').order('id') as never),
    fetchAll<{ id: string; name: string }>(() =>
      sb.from('meta_ads').select('id,name').eq('brand_id', brandId).is('creative_id', null).in('queue_status', ['pendiente', 'error']).order('id') as never),
  ]);
  const porBase = new Map<string, string>();
  for (const c of creativos) {
    if (c.source === 'referencia') continue;
    const b = nombreBase(c.ad_name || c.name || '');
    if (b && !esNombreGenerico(b)) porBase.set(b, c.id);
  }
  let n = 0;
  const ahora = new Date().toISOString();
  for (const f of filas) {
    const cid = porBase.get(nombreBase(f.name));
    if (!cid) continue;
    const { error } = await sb.from('meta_ads').update({ creative_id: cid, queue_status: 'listo', queue_error: null, analyzed_at: ahora, updated_at: ahora }).eq('id', f.id);
    if (!error) n++;
  }
  return n;
}
