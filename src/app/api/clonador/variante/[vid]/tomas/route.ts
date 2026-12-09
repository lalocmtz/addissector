// =============================================================================
// POST /api/clonador/variante/[vid]/tomas { ids?, modelo? } — manda a Kie las
//      tomas "ia" pendientes o fallidas (o solo las que lleguen en ids).
// GET  /api/clonador/variante/[vid]/tomas — revisa las que se están generando;
//      las terminadas se copian al bucket (los archivos de Kie caducan).
//
// Las tomas "real" no pasan por aquí: se suben desde la pantalla.
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import { getKieKey } from '@/lib/kie';
import { crearToma, estadoToma, promptFinal, MODELOS_VEO, type ModeloVeo } from '@/lib/clonador/kie-video';
import type { Toma } from '@/lib/clonador/tipos';
import { VARIANT_COLS, cargarTrabajo, cargarVariante, err, sesion, subirBytes } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';
export const maxDuration = 300;

function estadoVariante(shots: Toma[], actual: string): string {
  if (actual === 'listo' || actual === 'publicado') return actual;
  return shots.length && shots.every((t) => t.estado === 'listo' && t.clipUrl) ? 'tomas' : 'guion';
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ vid: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { vid } = await params;
  const v = await cargarVariante(s.sb, s.userId, vid);
  if (!v) return err('No encontrada', 404);
  const job = await cargarTrabajo(s.sb, s.userId, v.job_id);
  const key = await getKieKey(s.sb, s.userId);
  if (!key) return err('Falta la clave de Kie.ai. Guárdala en Ajustes del clonador.');
  const b = (await request.json().catch(() => ({}))) as { ids?: string[]; modelo?: string };
  const modelo: ModeloVeo = (MODELOS_VEO as readonly string[]).includes(b.modelo ?? '') ? (b.modelo as ModeloVeo) : 'veo3_fast';
  const ficha = job?.product ?? {};

  const shots = v.shots.map((t) => ({ ...t }));
  const errores: string[] = [];
  let enviadas = 0;
  for (const t of shots) {
    if (t.fuente !== 'ia') continue;
    const pedida = b.ids?.length ? b.ids.includes(t.id) : t.estado === 'pendiente' || t.estado === 'fallo';
    if (!pedida) continue;
    try {
      const r = await crearToma(key, { prompt: promptFinal(t.prompt, ficha), fotos: ficha.fotos ?? [], modelo });
      Object.assign(t, { taskId: r.taskId, model: r.model, estado: 'generando', error: null, clipUrl: null, clipPath: null });
      enviadas += 1;
    } catch (e) {
      t.estado = 'fallo';
      t.error = e instanceof Error ? e.message : 'Kie rechazó la toma';
      errores.push(t.error);
      if (/401|402/.test(t.error)) break;
    }
  }
  const { data, error } = await s.sb.from('clon_variant')
    .update({ shots, status: estadoVariante(shots, v.status), updated_at: new Date().toISOString() })
    .eq('id', vid).select(VARIANT_COLS).single();
  if (error) return err(error.message, 500);
  return NextResponse.json({ item: data, enviadas, errores });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ vid: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { vid } = await params;
  const v = await cargarVariante(s.sb, s.userId, vid);
  if (!v) return err('No encontrada', 404);
  const pendientes = v.shots.filter((t) => t.estado === 'generando' && t.taskId);
  if (!pendientes.length) return NextResponse.json({ item: v, cambios: 0 });
  const key = await getKieKey(s.sb, s.userId);
  if (!key) return err('Falta la clave de Kie.ai');

  const shots = v.shots.map((t) => ({ ...t }));
  let cambios = 0;
  for (const t of shots) {
    if (t.estado !== 'generando' || !t.taskId) continue;
    const e = await estadoToma(key, t.taskId);
    if (e.estado === 'generando') continue;
    cambios += 1;
    if (e.estado === 'fallo' || !e.url) { t.estado = 'fallo'; t.error = e.error; continue; }
    try {
      const r = await fetch(e.url, { cache: 'no-store' });
      if (!r.ok) throw new Error(`descarga ${r.status}`);
      const path = `${s.userId}/clonador/tomas/${vid}-${t.id}.mp4`;
      t.clipUrl = await subirBytes(s.sb, path, new Uint8Array(await r.arrayBuffer()), 'video/mp4');
      t.clipPath = path;
      t.estado = 'listo';
      t.error = null;
    } catch (x) {
      // Si no se pudo copiar, se usa el link de Kie (dura 14 días).
      t.clipUrl = e.url;
      t.estado = 'listo';
      t.error = `Sin copia en el bucket: ${x instanceof Error ? x.message : 'error'}`;
    }
  }
  if (!cambios) return NextResponse.json({ item: v, cambios: 0 });
  const { data, error } = await s.sb.from('clon_variant')
    .update({ shots, status: estadoVariante(shots, v.status), updated_at: new Date().toISOString() })
    .eq('id', vid).select(VARIANT_COLS).single();
  if (error) return err(error.message, 500);
  return NextResponse.json({ item: data, cambios });
}
