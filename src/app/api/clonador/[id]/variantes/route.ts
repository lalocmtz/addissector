// =============================================================================
// POST /api/clonador/[id]/variantes { hooks?, ctas?, indicaciones?, reemplazar? }
//
// El guionista arma la matriz: un cuerpo × N hooks × 1-2 cierres. Cada
// variante sale con su código, sus tomas y la revisión contra la ficha.
// Con reemplazar=true borra las variantes que aún no se produjeron.
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import { buildBrandContext } from '@/lib/brand-context';
import { escribirVariantes } from '@/lib/clonador/variantes';
import { VARIANT_COLS, cargarTrabajo, err, sesion } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';
export const maxDuration = 300;

function prefijo(titulo: string | null, n: number): string {
  const base = (titulo ?? 'CLON').normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'CLON';
  const d = new Date();
  return `${base}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}${n > 0 ? `-${n + 1}` : ''}`;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { id } = await params;
  const job = await cargarTrabajo(s.sb, s.userId, id);
  if (!job) return err('No encontrado', 404);
  if (!job.analysis) return err('Primero desarma el video (paso 2)');
  const b = (await request.json().catch(() => ({}))) as { hooks?: number; ctas?: number; indicaciones?: string; reemplazar?: boolean };
  const hooks = Math.min(5, Math.max(1, Math.round(b.hooks ?? 3)));
  const ctas = Math.min(2, Math.max(1, Math.round(b.ctas ?? 2)));

  if (b.reemplazar) {
    await s.sb.from('clon_variant').delete().eq('job_id', id).eq('user_id', s.userId).eq('status', 'guion');
  }
  const { count } = await s.sb.from('clon_variant').select('id', { count: 'exact', head: true }).eq('job_id', id);
  const codigos = ((await s.sb.from('clon_variant').select('code').eq('job_id', id)).data ?? []) as Array<{ code: string | null }>;
  const rondas = new Set(codigos.map((c) => (c.code ?? '').split('-H')[0]).filter(Boolean)).size;

  let contexto = '';
  if (job.brand_id) {
    try { contexto = await buildBrandContext(s.sb, s.userId, job.brand_id); } catch { contexto = ''; }
  }

  let res;
  try {
    res = await escribirVariantes({
      modo: job.mode,
      analisis: job.analysis,
      ficha: job.product ?? {},
      contextoMarca: contexto,
      hooks,
      ctas,
      prefijo: prefijo(job.title, rondas),
      indicaciones: b.indicaciones?.trim() || undefined,
    });
  } catch (e) {
    return err(e instanceof Error ? e.message : 'No se pudieron escribir las variantes', 502);
  }

  const desde = count ?? 0;
  const filas = res.variantes.map((v) => ({ ...v, position: desde + v.position, job_id: id, user_id: s.userId, status: 'guion' }));
  const { data, error } = await s.sb.from('clon_variant').insert(filas).select(VARIANT_COLS);
  if (error) return err(error.message, 500);
  await s.sb.from('clon_job').update({ status: 'con_variantes', notes: job.notes ?? res.lectura, updated_at: new Date().toISOString() }).eq('id', id);
  return NextResponse.json({ items: data ?? [], lectura: res.lectura });
}
