// =============================================================================
// El trabajador del cerebro. Corre solo cada día, sin ninguna pestaña abierta:
//   1. cuelga las copias del análisis que ya existe (gratis)
//   2. analiza los anuncios que MÁS gastaron en 30 días, con tope diario
//   3. mide cada creativo con dinero real y lee lo que falta: de los ganadores
//      aprende qué copiar, de los perdedores qué evitar
//   4. entra a las cuentas orgánicas y lee los comentarios
//   5. una vez por semana saca qué está diciendo la gente
//   6. deja el resumen en la ficha que lee el Estudio
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { analizarAnuncio } from '@/lib/meta-analyze';
import { ingestCreative, pendientesDeLeer } from '@/lib/brain-ingest-run';
import { getGeminiKey } from '@/lib/gemini';
import { signalFloor } from '@/lib/verdict';
import { economiaDe, enlazarCopias, gastoPorAnuncio, refrescarVeredictos } from './gasto';
import { clasificarMapa, pendientesDeMapa } from './mapa';
import { claveFirecrawl } from './firecrawl';
import { sincronizarMarca, type ResumenSync } from './organico';
import { leerVoz, type AlcanceVoz } from './voz';
import { publicarEnEstudio } from './vivo';

/** Límites claros: cuánto se analiza y cuánto se lee como máximo por marca al día. */
export const LIMITES = { topPorGasto: 30, ventanaDias: 30, analisisPorDia: 12, lecturasPorDia: 25, vozCadaDias: 7 } as const;

export interface ResumenTrabajo {
  copias: number; analizados: number; fallaron: number; leidos: number; mapa: number; organico: ResumenSync[]; voz: string[];
  faltan: number; avisos: string[];
}

/** Los pendientes que sí valen la pena: gastaron arriba del piso de señal y están en el top de la ventana. */
export async function colaConSentido(sb: SupabaseClient, brandId: string): Promise<{ id: string; name: string; spend: number }[]> {
  const eco = await economiaDe(sb, brandId);
  const top = (await gastoPorAnuncio(sb, brandId, LIMITES.ventanaDias)).filter((g) => g.spend >= signalFloor(eco)).slice(0, LIMITES.topPorGasto);
  if (!top.length) return [];
  const { data } = await sb.from('meta_ads').select('id,ad_id,name,queue_attempts')
    .eq('brand_id', brandId).is('creative_id', null).in('queue_status', ['pendiente', 'error']).in('ad_id', top.map((t) => t.ad_id));
  const orden = new Map(top.map((t, i) => [t.ad_id, i]));
  return (data ?? []).filter((m) => (m.queue_attempts ?? 0) < 3)
    .sort((a, b) => orden.get(a.ad_id as string)! - orden.get(b.ad_id as string)!)
    .map((m) => ({ id: m.id as string, name: m.name as string, spend: top[orden.get(m.ad_id as string)!].spend }));
}

const hoyUtc = () => `${new Date().toISOString().slice(0, 10)}T00:00:00Z`;

export async function trabajarMarca(sb: SupabaseClient, userId: string, brandId: string, hasta: number): Promise<ResumenTrabajo> {
  const r: ResumenTrabajo = { copias: 0, analizados: 0, fallaron: 0, leidos: 0, mapa: 0, organico: [], voz: [], faltan: 0, avisos: [] };
  const queda = () => hasta - Date.now();
  const paso = async (nombre: string, f: () => Promise<void>) => {
    try { await f(); } catch (e) { r.avisos.push(`${nombre}: ${e instanceof Error ? e.message : 'falló'}`); }
  };

  await paso('Copias', async () => { r.copias = await enlazarCopias(sb, brandId); });

  await paso('Análisis', async () => {
    if (!(await getGeminiKey(sb, userId))) { r.avisos.push('Falta la clave de Gemini.'); return; }
    const { count } = await sb.from('creatives').select('id', { count: 'exact', head: true }).eq('brand_id', brandId).eq('source', 'auto').gte('created_at', hoyUtc());
    const cola = await colaConSentido(sb, brandId);
    let cupo = Math.max(0, LIMITES.analisisPorDia - (count ?? 0));
    let parar = false;
    // De 2 en 2: el video entero viaja a Gemini y más satura la memoria.
    for (let i = 0; i < cola.length && cupo > 0 && !parar && queda() > 110_000; i += 2) {
      const par = cola.slice(i, i + Math.min(2, cupo));
      cupo -= par.length;
      for (const x of await Promise.all(par.map((a) => analizarAnuncio(sb, userId, a.id)))) {
        if (x.sinSaldo) { parar = true; r.avisos.push('Gemini se quedó sin saldo: los anuncios siguen en la cola.'); }
        else if (x.status < 400) r.analizados++; else r.fallaron++;
      }
    }
    if (cupo > 0 && !parar) r.faltan += (await colaConSentido(sb, brandId)).length;
  });

  await paso('Veredictos', async () => { await refrescarVeredictos(sb, brandId); });

  await paso('Lectura', async () => {
    const { count } = await sb.from('creatives').select('id', { count: 'exact', head: true }).eq('brand_id', brandId).in('ingesta_veredicto', ['ganador', 'perdedor']).gte('ingested_at', hoyUtc());
    const ids = (await pendientesDeLeer(sb, userId, brandId)).slice(0, Math.max(0, LIMITES.lecturasPorDia - (count ?? 0)));
    let i = 0, seguidos = 0;
    for (; i < ids.length && queda() > 45_000; i++) {
      const s = await ingestCreative({ sb, userId, creativeId: ids[i], brandId });
      // Uno que falla no detiene a los demás; tres seguidos ya es otro problema.
      if (s.error) { seguidos++; if (seguidos >= 3) { r.avisos.push(`Lectura: ${s.error}`); break; } continue; }
      seguidos = 0;
      r.leidos++;
    }
    if (i >= ids.length) return;
    if (!r.avisos.some((a) => a.startsWith('Lectura'))) r.faltan += ids.length - i;
  });

  await paso('Mapa', async () => {
    if (queda() < 90_000) { r.faltan += (await pendientesDeMapa(sb, userId, brandId)).length ? 1 : 0; return; }
    const m = await clasificarMapa(sb, userId, brandId, hasta - 30_000);
    r.mapa = m.hechos; if (m.faltan) r.faltan += m.hechos ? m.faltan : 0;
  });

  await paso('Orgánico', async () => {
    const { count } = await sb.from('organico_cuenta').select('id', { count: 'exact', head: true }).eq('brand_id', brandId).eq('activa', true);
    if (!count) return;
    const clave = await claveFirecrawl(sb, userId);
    if (!clave) { r.avisos.push('Falta la clave de Firecrawl para leer el orgánico.'); return; }
    if (queda() < 60_000) { r.faltan++; return; }
    r.organico = await sincronizarMarca(sb, clave, brandId, { hasta: hasta - 45_000, soloVencidas: true });
  });

  await paso('Voz', async () => {
    for (const alcance of ['nosotros', 'competidor'] as AlcanceVoz[]) {
      if (queda() < 40_000) { break; }
      const { data: ult } = await sb.from('voz_lectura').select('created_at').eq('brand_id', brandId).eq('alcance', alcance).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (ult && Date.now() - new Date(ult.created_at as string).getTime() < LIMITES.vozCadaDias * 864e5) continue;
      const { count } = await sb.from('voz_texto').select('id', { count: 'exact', head: true }).eq('brand_id', brandId).in('alcance', alcance === 'nosotros' ? ['propia', 'creador'] : ['competidor']);
      if ((count ?? 0) < 20) continue;
      await leerVoz(sb, userId, brandId, alcance, null);
      r.voz.push(alcance);
    }
  });

  await paso('Estudio', async () => { await publicarEnEstudio(sb, userId, brandId); });
  return r;
}
