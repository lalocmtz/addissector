// PATCH/DELETE /api/clonador/variante/[vid] — editar o borrar una variante.
// Al editar guion o textos se vuelve a correr la revisión contra la ficha.
import { NextRequest, NextResponse } from 'next/server';
import { revisar } from '@/lib/clonador/variantes';
import { BUCKET_CLON, type TextoPantalla, type Toma } from '@/lib/clonador/tipos';
import { VARIANT_COLS, cargarTrabajo, cargarVariante, err, sesion } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';

const EDITABLES = ['hook', 'headline', 'script', 'cta', 'overlays', 'shots', 'status', 'published_url', 'results', 'avatar', 'hook_type', 'code'] as const;

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ vid: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { vid } = await params;
  const v = await cargarVariante(s.sb, s.userId, vid);
  if (!v) return err('No encontrada', 404);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const k of EDITABLES) if (k in b) patch[k] = b[k];
  if (b.published_url && v.status !== 'publicado' && !('status' in b)) patch.status = 'publicado';
  if ('script' in b || 'overlays' in b || 'shots' in b) {
    const job = await cargarTrabajo(s.sb, s.userId, v.job_id);
    const script = (patch.script as string | undefined) ?? v.script ?? '';
    const overlays = (patch.overlays as TextoPantalla[] | undefined) ?? v.overlays;
    const shots = (patch.shots as Toma[] | undefined) ?? v.shots;
    patch.checks = revisar({ voz: script, pantalla: overlays.map((o) => o.texto), prompts: shots.map((t) => t.prompt) }, job?.product ?? {});
  }
  const { data, error } = await s.sb.from('clon_variant').update(patch).eq('id', vid).eq('user_id', s.userId).select(VARIANT_COLS).single();
  if (error) return err(error.message, 500);
  return NextResponse.json({ item: data });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ vid: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { vid } = await params;
  const v = await cargarVariante(s.sb, s.userId, vid);
  if (!v) return err('No encontrada', 404);
  const paths = [v.final_path, v.voice?.audioPath, ...v.shots.map((t) => t.clipPath)].filter((p): p is string => !!p);
  if (paths.length) await s.sb.storage.from(BUCKET_CLON).remove(paths).catch(() => {});
  await s.sb.from('clon_variant').delete().eq('id', vid).eq('user_id', s.userId);
  return NextResponse.json({ ok: true });
}
