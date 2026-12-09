// GET/PATCH/DELETE /api/clonador/[id] — un trabajo con sus variantes.
import { NextRequest, NextResponse } from 'next/server';
import { BUCKET_CLON } from '@/lib/clonador/tipos';
import { JOB_COLS, VARIANT_COLS, cargarTrabajo, err, sesion } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { id } = await params;
  const job = await cargarTrabajo(s.sb, s.userId, id);
  if (!job) return err('No encontrado', 404);
  const { data: vs } = await s.sb.from('clon_variant').select(VARIANT_COLS).eq('job_id', id).order('position');
  return NextResponse.json({ item: job, variantes: vs ?? [] });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { id } = await params;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const k of ['title', 'mode', 'product', 'notes', 'brand_id'] as const) if (k in b) patch[k] = b[k];
  if (patch.mode && patch.mode !== 'clonar') patch.mode = 'iterar';
  const { data, error } = await s.sb.from('clon_job').update(patch).eq('id', id).eq('user_id', s.userId).select(JOB_COLS).single();
  if (error) return err(error.message, 500);
  return NextResponse.json({ item: data });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { id } = await params;
  const job = await cargarTrabajo(s.sb, s.userId, id);
  if (!job) return err('No encontrado', 404);
  const { data: vs } = await s.sb.from('clon_variant').select('final_path,voice').eq('job_id', id);
  const paths = [job.storage_path, ...((vs ?? []) as Array<{ final_path: string | null; voice: { audioPath?: string } | null }>).flatMap((v) => [v.final_path, v.voice?.audioPath])]
    .filter((p): p is string => !!p);
  if (paths.length) await s.sb.storage.from(BUCKET_CLON).remove(paths).catch(() => {});
  const { error } = await s.sb.from('clon_job').delete().eq('id', id).eq('user_id', s.userId);
  if (error) return err(error.message, 500);
  return NextResponse.json({ ok: true });
}
