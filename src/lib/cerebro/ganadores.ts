// Los anuncios que sí han vendido en los últimos 90 días, con lo que dicen al
// abrir. Es la evidencia con la que se escriben hooks nuevos.
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from '@/lib/fetch-all';
import { economiaDe, esNombreGenerico, gastoPorAnuncio, nombreBase } from './gasto';

export interface Ganador { nombre: string; compras: number; roas: number; gasto: number; inicio: string }

/** Días en que Meta registró cerca del doble de compras que la tienda: no cuentan como evidencia. */
const DIAS_INFLADOS: Record<string, [string, string]> = { '9094b9be-d9a8-4ea0-aa97-ebb951419468': ['2026-12-11', '2026-12-15'] };
const MIN_COMPRAS = 8, MIN_GASTO = 1000;

export async function ganadoresDe(sb: SupabaseClient, brandId: string, tope = 20): Promise<Ganador[]> {
  const inflados = DIAS_INFLADOS[brandId];
  const [eco, gasto, malos] = await Promise.all([
    economiaDe(sb, brandId), gastoPorAnuncio(sb, brandId, 90),
    inflados ? fetchAll<{ ad_id: string; spend: number; revenue: number; purchases: number }>(() => sb.from('ad_daily').select('ad_id,spend,revenue,purchases').eq('brand_id', brandId).gte('date', inflados[0]).lte('date', inflados[1]).gt('spend', 0).order('id') as never) : [],
  ]);
  const quitar = new Map<string, [number, number, number]>();
  for (const x of malos) { const a = quitar.get(String(x.ad_id)) ?? [0, 0, 0]; quitar.set(String(x.ad_id), [a[0] + (Number(x.spend) || 0), a[1] + (Number(x.revenue) || 0), a[2] + (Number(x.purchases) || 0)]); }
  // Todas las copias de un anuncio se juzgan juntas: una copia con suerte no es un ganador.
  const porNombre = new Map<string, { nombre: string; s: number; r: number; p: number; ids: string[] }>();
  for (const g of gasto) {
    const base = nombreBase(g.ad_name);
    if (esNombreGenerico(base)) continue;
    const q = quitar.get(g.ad_id) ?? [0, 0, 0], a = porNombre.get(base) ?? { nombre: g.ad_name, s: 0, r: 0, p: 0, ids: [] };
    porNombre.set(base, { nombre: a.nombre, s: a.s + g.spend - q[0], r: a.r + g.revenue - q[1], p: a.p + g.purchases - q[2], ids: [...a.ids, g.ad_id] });
  }
  const buenos = [...porNombre.values()].filter((x) => x.s >= MIN_GASTO && x.p >= MIN_COMPRAS && x.r / x.s >= eco.target * 0.92).sort((a, b) => b.p - a.p).slice(0, tope * 3);
  if (!buenos.length) return [];
  const { data: ads } = await sb.from('meta_ads').select('ad_id,creative_id').eq('brand_id', brandId).in('ad_id', buenos.flatMap((x) => x.ids).slice(0, 400)).not('creative_id', 'is', null);
  const { data: cs } = await sb.from('creatives').select('id,transcript').in('id', [...new Set((ads ?? []).map((a) => a.creative_id as string))].slice(0, 200));
  const texto = new Map((cs ?? []).map((c) => [c.id as string, String(c.transcript ?? '').trim()])), deAd = new Map((ads ?? []).map((a) => [String(a.ad_id), texto.get(a.creative_id as string) ?? '']));
  return buenos.map((x) => ({ nombre: x.nombre, compras: Math.round(x.p), roas: x.r / x.s, gasto: Math.round(x.s), inicio: (x.ids.map((i) => deAd.get(i)).find(Boolean) ?? '').slice(0, 320) })).filter((x, i, l) => x.inicio && l.findIndex((y) => y.inicio.slice(0, 60) === x.inicio.slice(0, 60)) === i).slice(0, tope);
}
export const textoGanadores = (g: Ganador[]) => g.map((x) => `- ${x.nombre} · ${x.compras} compras · ROAS ${x.roas.toFixed(2)}${x.compras < 20 ? ' · solo buena señal' : ''}\n  Abre así: "${x.inicio}"`).join('\n');
