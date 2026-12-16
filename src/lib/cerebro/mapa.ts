// =============================================================================
// Mapa de la cuenta: a qué avatar le habló cada anuncio, en qué etapa de
// conciencia y qué le dijo. Solo elige avatares y conceptos que ya existen: no
// inventa. Se guarda en analysis.mapa y en el avatar/concepto del anuncio.
// =============================================================================
import type { SupabaseClient } from '@supabase/supabase-js';
import { arr, enumDe, obj, pedirJson, str } from '@/lib/ai-json';
import { gastoPorAnuncio } from './gasto';
import { CONCIENCIA } from './guion-tipos';

const VERSION = 1;
const POR_LLAMADA = 10;
export interface Mapa { v: number; persona_id: string | null; angle_id: string | null; conciencia: string; mensaje: string; si_no_hay: string; seguridad: 'alta' | 'media' | 'baja'; fecha: string }
interface Fila { id: string; name: string | null; ad_name: string | null; type: string | null; transcript: string | null; analysis: Record<string, unknown> }

const SISTEMA = `Clasificas anuncios ya hechos de una marca. Describes a quién le hablan; no juzgas si vendieron.
- "avatar": el código del avatar al que le habla por lo que dice y muestra, no por quién sale en cámara. Si ninguno encaja de verdad, o si el anuncio busca creadores o empleados, pon "ninguno" y explica en "si_no_hay" a quién le habla, en menos de 12 palabras.
- "concepto": el código del concepto que usa, o "ninguno".
- "conciencia": qué tiene que saber ya la persona para que los PRIMEROS segundos le digan algo. unaware: no se habla de problema ni producto. problem_aware: arranca en el problema o el miedo. solution_aware: compara tipos de solución (calcomanía, henna, permanente; cremas, láser). product_aware: da por hecho que conoces el producto y habla de prueba, uso o diferencias. most_aware: oferta, carrito, urgencia.
- "mensaje": qué le dice, en una frase de máximo 20 palabras, en español de México.
- "seguridad": baja si el análisis no alcanza para saberlo.
Devuelve un renglón por anuncio, con su número.`;

const corto = (x: unknown, n: number) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export async function pendientesDeMapa(sb: SupabaseClient, userId: string, brandId: string): Promise<string[]> {
  const { data, error } = await sb.from('creatives').select('id,mapa:analysis->mapa->>v').eq('brand_id', brandId).eq('user_id', userId).not('analysis', 'is', null).or('source.is.null,source.neq.referencia').order('created_at', { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []).filter((c) => Number((c as { mapa?: string }).mapa ?? 0) !== VERSION).map((c) => c.id as string);
}

export async function clasificarMapa(sb: SupabaseClient, userId: string, brandId: string, hasta: number): Promise<{ hechos: number; faltan: number }> {
  const ids = await pendientesDeMapa(sb, userId, brandId);
  if (!ids.length) return { hechos: 0, faltan: 0 };
  const [{ data: ps }, { data: as }] = await Promise.all([
    sb.from('personas').select('id,name,description,pains').eq('brand_id', brandId).eq('user_id', userId).eq('review_status', 'accepted').order('created_at'),
    sb.from('angles').select('id,code,name,pain').eq('brand_id', brandId).eq('user_id', userId).eq('review_status', 'accepted').order('created_at'),
  ]);
  const personas = ps ?? [], angulos = as ?? [];
  const bancos = `AVATARES\n${personas.map((p, i) => `P${i + 1}: ${corto(p.name, 160)} — ${corto(p.description, 220)} ${corto(p.pains, 180)}`).join('\n') || '(ninguno)'}\n\nCONCEPTOS\n${angulos.map((a, i) => `A${i + 1}: ${corto(a.name, 140)} — ${corto(a.pain, 160)}`).join('\n') || '(ninguno)'}`;
  let hechos = 0;
  for (let i = 0; i < ids.length && hasta - Date.now() > 50_000; i += POR_LLAMADA) {
    const lote = ids.slice(i, i + POR_LLAMADA);
    const { data } = await sb.from('creatives').select('id,name,ad_name,type,transcript,analysis').in('id', lote);
    const filas = (data ?? []) as Fila[];
    const texto = filas.map((c, n) => {
      const a = c.analysis as { summary?: string; dashboard?: { hook?: { text_overlay?: string } }; structural_analysis?: { winning_structure?: { hook?: string } } };
      return `#${n + 1} ${corto(c.ad_name || c.name, 90)} (${c.type})\nHook: ${corto(a.structural_analysis?.winning_structure?.hook, 200)} | en pantalla: ${corto(a.dashboard?.hook?.text_overlay, 160)}\nResumen: ${corto(a.summary, 420)}\nDice: ${corto(c.transcript, 700)}`;
    }).join('\n\n');
    const r = await pedirJson<{ anuncios: { n: number; avatar: string; concepto: string; conciencia: string; mensaje: string; si_no_hay: string; seguridad: Mapa['seguridad'] }[] }>({
      system: SISTEMA, contenido: [{ type: 'text', text: `${bancos}\n\nANUNCIOS\n${texto}` }], nombre: 'entregar_mapa', descripcion: 'Un renglón por anuncio.',
      esquema: obj({ anuncios: arr(obj({ n: { type: 'integer' }, avatar: enumDe([...personas.map((_, k) => `P${k + 1}`), 'ninguno']), concepto: enumDe([...angulos.map((_, k) => `A${k + 1}`), 'ninguno']), conciencia: enumDe(Object.keys(CONCIENCIA)), mensaje: str(), si_no_hay: str('Vacío si sí hay avatar.'), seguridad: enumDe(['alta', 'media', 'baja']) })) }),
      maxTokens: 3500,
    });
    const ahora = new Date().toISOString();
    for (const x of r.anuncios) {
      const c = filas[x.n - 1];
      if (!c || !(x.conciencia in CONCIENCIA)) continue;
      const mapa: Mapa = { v: VERSION, persona_id: personas[Number(x.avatar?.slice(1)) - 1]?.id ?? null, angle_id: angulos[Number(x.concepto?.slice(1)) - 1]?.id ?? null, conciencia: x.conciencia, mensaje: corto(x.mensaje, 240), si_no_hay: corto(x.si_no_hay, 160), seguridad: x.seguridad, fecha: ahora };
      const { error } = await sb.from('creatives').update({ analysis: { ...c.analysis, mapa } }).eq('id', c.id);
      if (error) throw new Error(error.message);
      hechos++;
      // Lo que una persona asignó a mano no se toca: solo se llenan huecos.
      const marca = { taxonomy_source: 'cerebro', classified_at: ahora };
      if (mapa.persona_id) await sb.from('meta_ads').update({ persona_id: mapa.persona_id, ...marca }).eq('brand_id', brandId).eq('creative_id', c.id).is('persona_id', null);
      if (mapa.angle_id) await sb.from('meta_ads').update({ angle_id: mapa.angle_id, ...marca }).eq('brand_id', brandId).eq('creative_id', c.id).is('angle_id', null);
    }
  }
  return { hechos, faltan: Math.max(0, ids.length - hechos) };
}

export interface AnuncioMapa { creative_id: string; nombre: string; gasto: number; ingreso: number; persona_id: string | null; conciencia: string; mensaje: string; si_no_hay: string; seguridad: string }

export async function leerMapa(sb: SupabaseClient, userId: string, brandId: string, dias: number | null) {
  const gasto = await gastoPorAnuncio(sb, brandId, dias);
  const de = new Map<string, string>();
  for (let d = 0; ; d += 1000) {
    const { data } = await sb.from('meta_ads').select('ad_id,creative_id').eq('brand_id', brandId).not('creative_id', 'is', null).order('ad_id').range(d, d + 999);
    for (const x of data ?? []) de.set(x.ad_id as string, x.creative_id as string);
    if ((data ?? []).length < 1000) break;
  }
  const { data: cs, error } = await sb.from('creatives').select('id,name,ad_name,meta_ad_id,mapa:analysis->mapa').eq('brand_id', brandId).eq('user_id', userId).not('analysis', 'is', null).or('source.is.null,source.neq.referencia').limit(1000);
  if (error) throw new Error(error.message);
  for (const c of cs ?? []) if (c.meta_ad_id && !de.has(c.meta_ad_id as string)) de.set(c.meta_ad_id as string, c.id as string);
  const suma = new Map<string, { g: number; i: number }>();
  let total = 0;
  for (const g of gasto) { total += g.spend; const c = de.get(g.ad_id); if (!c) continue; const s = suma.get(c) ?? { g: 0, i: 0 }; s.g += g.spend; s.i += g.revenue; suma.set(c, s); }
  const anuncios: AnuncioMapa[] = [];
  let sinMapa = 0;
  for (const c of cs ?? []) {
    const m = (c as { mapa?: Mapa | null }).mapa, s = suma.get(c.id as string);
    if (!m) { sinMapa++; continue; }
    if (s) anuncios.push({ creative_id: c.id as string, nombre: String(c.ad_name || c.name || ''), gasto: s.g, ingreso: s.i, persona_id: m.persona_id, conciencia: m.conciencia, mensaje: m.mensaje, si_no_hay: m.si_no_hay, seguridad: m.seguridad });
  }
  return { anuncios: anuncios.sort((a, b) => b.gasto - a.gasto), sinMapa, gastoTotal: total };
}
