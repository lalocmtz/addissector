// =============================================================================
// POST /api/clonador/[id]/clonar { ids } — una variante "exacta" por persona
// elegida. Cada una se produce sola: voz nueva → video clonado → MP4.
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import type { Pipeline } from '@/lib/clonador/tipos';
import { VARIANT_COLS, cargarTrabajo, err, sesion } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { id } = await params;
  const job = await cargarTrabajo(s.sb, s.userId, id);
  if (!job?.exacto) return err('Primero genera o sube las personas');
  const b = (await request.json().catch(() => ({}))) as { ids?: string[]; genero?: 'mujer' | 'hombre' };
  const elegidos = job.exacto.candidatos.filter((c) => c.estado === 'listo' && c.url && b.ids?.includes(c.id));
  if (!elegidos.length) return err('Elige al menos una persona');

  const { count } = await s.sb.from('clon_variant').select('id', { count: 'exact', head: true }).eq('job_id', id);
  const desde = count ?? 0;
  const base = (job.title ?? 'CLON').normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'CLON';
  const filas = elegidos.map((c, i) => {
    const pipeline: Pipeline = {
      modo: 'exacto',
      paso: job.exacto?.audioUrl ? 'voz' : 'video',
      personaPrompt: c.desc,
      genero: c.genero ?? b.genero ?? 'hombre',
      imagenUrl: c.url,
      intentos: 0,
      costo: {},
    };
    return {
      job_id: id,
      user_id: s.userId,
      code: `${base}-X${desde + i + 1}`,
      position: desde + i,
      kind: 'clon',
      hook_type: 'Clon exacto',
      avatar: c.origen === 'subida' ? 'Tu imagen' : c.desc.replace(/^an? /, ''),
      hook: job.analysis?.hook ?? '',
      headline: null,
      script: job.analysis?.transcript ?? '',
      overlays: [],
      shots: [],
      checks: { ok: true, problemas: [] },
      pipeline,
      status: 'guion',
    };
  });
  const { data, error } = await s.sb.from('clon_variant').insert(filas).select(VARIANT_COLS);
  if (error) return err(error.message, 500);
  return NextResponse.json({ items: data ?? [] });
}
