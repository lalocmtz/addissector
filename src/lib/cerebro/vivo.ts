// =============================================================================
// Lo que el cerebro sabe HOY, además de la ficha: qué copiar, qué evitar, qué
// dice la gente y qué referencias guardó Eduardo. Lo leen el chat (dentro de
// buildBrandContext) y el Estudio (campo `vivo` de su ficha).
// Todo es opcional: si una tabla no existe todavía, esa parte simplemente falta.
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import type { LecturaVoz } from './voz';
import { fichaCruda } from './ficha';

const corto = (x: unknown, n: number) => { const s = String(x ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n)}…` : s; };

export interface Vivo { funciona: string[]; evitar: string[]; voz: { alcance: string; fecha: string; n: number; lectura: LecturaVoz }[]; referencias: string[] }

export async function cerebroVivo(sb: SupabaseClient, userId: string, brandId: string): Promise<Vivo> {
  const own = { brand_id: brandId, user_id: userId };
  const [fun, evi, voz, refs] = await Promise.all([
    sb.from('learnings').select('text,evidence,status,signo').match(own).eq('active', true).eq('signo', 'funciona').neq('status', 'rejected').order('created_at', { ascending: false }).limit(60),
    sb.from('learnings').select('text,evidence,status,signo').match(own).eq('active', true).eq('signo', 'evitar').neq('status', 'rejected').order('created_at', { ascending: false }).limit(20),
    sb.from('voz_lectura').select('alcance,n_textos,data,created_at').match(own).order('created_at', { ascending: false }).limit(12),
    sb.from('creatives').select('name,nota,analysis,transcript').match(own).eq('source', 'referencia').order('created_at', { ascending: false }).limit(20),
  ]);
  const linea = (l: { text: string; evidence: string | null }) => `${corto(l.text, 320)}${l.evidence ? ` (${corto(l.evidence, 140)})` : ''}`;
  // Lo confirmado por una persona va primero.
  const orden = (xs: { status: string | null }[] | null) => [...(xs ?? [])].sort((a, b) => Number(b.status === 'confirmed') - Number(a.status === 'confirmed'));
  const vistos = new Set<string>();
  const lecturas = (voz.data ?? []).filter((v) => !vistos.has(v.alcance as string) && vistos.add(v.alcance as string)).slice(0, 3);
  return {
    funciona: (orden(fun.data) as never as { text: string; evidence: string | null }[]).slice(0, 25).map(linea),
    evitar: (orden(evi.data) as never as { text: string; evidence: string | null }[]).slice(0, 15).map(linea),
    voz: lecturas.map((v) => ({ alcance: v.alcance as string, fecha: String(v.created_at).slice(0, 10), n: v.n_textos as number, lectura: v.data as LecturaVoz })),
    // Las que salieron en "evitar" se guardan para consulta, pero no guían guiones.
    referencias: (refs.data ?? []).filter((r) => ((r.analysis ?? {}) as { aprender?: { veredicto?: string } }).aprender?.veredicto !== 'evitar').slice(0, 8).map((r) => {
      const a = (r.analysis ?? {}) as Record<string, unknown>;
      const p = (a.aprender ?? {}) as Record<string, unknown>;
      return `"${corto(r.name, 80)}"${r.nota ? ` — por qué la guardó: ${corto(r.nota, 160)}` : ''} · fórmula del hook: ${corto(p.formula_hook ?? '—', 200)} · estructura: ${corto(Array.isArray(p.estructura) ? p.estructura.join(' → ') : p.estructura, 400)} · cómo traerla: ${corto(p.como_traerla, 260)}`;
    }),
  };
}

export function textoVivo(v: Vivo): string {
  const l: string[] = [];
  if (v.funciona.length) l.push('# QUÉ FUNCIONA (aprendido de anuncios que llegaron al ROAS objetivo con gasto real)', ...v.funciona.map((x) => `- ${x}`));
  if (v.evitar.length) l.push('\n# QUÉ EVITAR (aprendido de anuncios que gastaron y perdieron dinero: no repetir)', ...v.evitar.map((x) => `- ${x}`));
  for (const z of v.voz) {
    const de = z.alcance === 'competidor' ? 'EN CUENTAS DE COMPETIDORES' : z.alcance === 'cliente' ? 'EN RESEÑAS Y ENCUESTAS' : 'EN NUESTRO ORGÁNICO';
    l.push(`\n# QUÉ DICE LA GENTE ${de} (${z.n} textos, leído el ${z.fecha})`, z.lectura.resumen ?? '');
    for (const t of (z.lectura.temas ?? []).slice(0, 7)) l.push(`- ${t.tema} [${t.tipo}, ${t.n} textos, ${t.likes} likes] → ${corto(t.que_hacer, 220)}${t.citas?.[0] ? ` · "${corto(t.citas[0].texto, 110)}"` : ''}`);
  }
  if (v.referencias.length) l.push('\n# REFERENCIAS GUARDADAS (de otras marcas: se aprende la mecánica, nunca se copia el texto ni se les atribuyen resultados)', ...v.referencias.map((x) => `- ${x}`));
  return l.join('\n').trim();
}

/** Deja el resumen vivo en la ficha del Estudio, para que sus agentes lean lo mismo que el chat. */
export async function publicarEnEstudio(sb: SupabaseClient, userId: string, brandId: string): Promise<boolean> {
  const [f, v] = await Promise.all([fichaCruda(sb, userId, brandId), cerebroVivo(sb, userId, brandId)]);
  const texto = textoVivo({ ...v, funciona: v.funciona.slice(0, 10), evitar: v.evitar.slice(0, 8), referencias: v.referencias.slice(0, 3) }).slice(0, 5500);
  if (!f || !texto || f.data.vivo === texto) return false;
  // Se relee justo antes de escribir y solo cambia `vivo`: lo demás es de Eduardo.
  const { data: fresca } = await sb.from('estudio_docs').select('data').eq('user_id', userId).eq('col', 'marcas').eq('id', f.id).maybeSingle();
  const { error } = await sb.from('estudio_docs').update({ data: { ...((fresca?.data ?? f.data) as Record<string, unknown>), vivo: texto, vivoFecha: Date.now() } }).eq('user_id', userId).eq('col', 'marcas').eq('id', f.id);
  return !error;
}
