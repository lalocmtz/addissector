// =============================================================================
// POST /api/clonador/[id]/crear { cambios, n, extra }
//
// Modo simple: escribe N variantes del ganador y las deja en cola para que se
// produzcan solas (persona → voz → video → MP4). Saca primero un cuadro del
// video original: de ahí sale la persona nueva en la misma escena.
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import { buildBrandContext } from '@/lib/brand-context';
import { escribirSimples, revisarSimple } from '@/lib/clonador/simple';
import { sacarCuadro } from '@/lib/clonador/montaje';
import type { Cambios, Pipeline } from '@/lib/clonador/tipos';
import { VARIANT_COLS, cargarTrabajo, err, sesion, subirBytes } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';
export const maxDuration = 300;

function prefijo(titulo: string | null): string {
  const base = (titulo ?? 'CLON').normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'CLON';
  const d = new Date();
  return `${base}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { id } = await params;
  const job = await cargarTrabajo(s.sb, s.userId, id);
  if (!job) return err('No encontrado', 404);
  if (!job.analysis) return err('El video todavía no está analizado');
  const b = (await request.json().catch(() => ({}))) as { cambios?: Partial<Cambios>; n?: number; extra?: string };
  const cambios: Cambios = {
    persona: b.cambios?.persona ?? true,
    lugar: b.cambios?.lugar ?? true,
    hook: b.cambios?.hook ?? true,
    guion: b.cambios?.guion ?? true,
    corto: b.cambios?.corto ?? false,
  };
  const n = Math.min(5, Math.max(1, Math.round(b.n ?? 3)));

  // Cuadro de referencia (una vez por video).
  let frame = job.frame_url;
  if (!frame && job.video_url) {
    try {
      const bytes = await sacarCuadro(job.video_url, job.analysis.segundoCara ?? 1);
      frame = await subirBytes(s.sb, `${s.userId}/clonador/cuadro/${id}.jpg`, bytes, 'image/jpeg');
      await s.sb.from('clon_job').update({ frame_url: frame }).eq('id', id);
    } catch (e) {
      return err(`No se pudo sacar un cuadro del video: ${e instanceof Error ? e.message : e}`, 502);
    }
  }

  let contexto = '';
  if (job.brand_id) {
    try { contexto = await buildBrandContext(s.sb, s.userId, job.brand_id); } catch { contexto = ''; }
  }

  let res;
  try {
    res = await escribirSimples({ analisis: job.analysis, cambios, n, extra: b.extra?.trim() || undefined, contextoMarca: contexto });
  } catch (e) {
    return err(e instanceof Error ? e.message : 'No se pudieron escribir las variantes', 502);
  }

  const { count } = await s.sb.from('clon_variant').select('id', { count: 'exact', head: true }).eq('job_id', id);
  const desde = count ?? 0;
  const pre = prefijo(job.title);
  const filas = res.variantes.map((v, i) => {
    const problemas = revisarSimple(v);
    const pipeline: Pipeline = {
      paso: 'imagen',
      personaPrompt: cambios.persona || cambios.lugar ? v.persona_prompt : '',
      entornoPrompt: cambios.lugar ? v.entorno_prompt : '',
      genero: v.genero,
      intentos: 0,
      costo: {},
    };
    return {
      job_id: id,
      user_id: s.userId,
      code: `${pre}-V${desde + i + 1}`,
      position: desde + i,
      kind: 'hook',
      hook_type: v.titulo,
      avatar: cambios.lugar && v.entorno ? `${v.persona} · ${v.entorno}` : v.persona,
      hook: v.hook,
      headline: v.texto_pantalla,
      script: v.guion,
      overlays: v.texto_pantalla ? [{ t0: 0, t1: 3, texto: v.texto_pantalla, lugar: 'arriba' }] : [],
      shots: [],
      checks: { ok: !problemas.length, problemas },
      pipeline,
      status: 'guion',
    };
  });
  const { data, error } = await s.sb.from('clon_variant').insert(filas).select(VARIANT_COLS);
  if (error) return err(error.message, 500);
  await s.sb.from('clon_job').update({ status: 'con_variantes', notes: res.lectura, updated_at: new Date().toISOString() }).eq('id', id);
  return NextResponse.json({ items: data ?? [], lectura: res.lectura });
}
