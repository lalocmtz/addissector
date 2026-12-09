// =============================================================================
// Personas candidatas para "Clonar exacto".
//   POST  { genero, n, instruccion, refUrl? } → genera n fotos (primer cuadro, otra persona)
//   GET                                       → revisa las que se están generando
//   PATCH { agregar?: string[], quitar?: string } → tus propias fotos / quitar una
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import { crearImagen, estadoImagen, getKieKey } from '@/lib/kie';
import { prepararReferencia } from '@/lib/clonador/montaje';
import { promptCandidato, repartirPersonas } from '@/lib/clonador/exacto';
import { costoImagen } from '@/lib/clonador/avatar';
import type { Candidato, Exacto, Trabajo } from '@/lib/clonador/tipos';
import { JOB_COLS, cargarTrabajo, err, sesion, subirBytes } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';
export const maxDuration = 300;

type Sb = NonNullable<Awaited<ReturnType<typeof sesion>>>['sb'];

async function guardar(sb: Sb, id: string, exacto: Exacto): Promise<Trabajo> {
  const { data, error } = await sb.from('clon_job').update({ exacto, updated_at: new Date().toISOString() }).eq('id', id).select(JOB_COLS).single();
  if (error) throw new Error(error.message);
  return data as Trabajo;
}

/** Prepara la referencia una sola vez por video. */
async function asegurarReferencia(sb: Sb, userId: string, job: Trabajo): Promise<Exacto> {
  if (job.exacto?.refUrl) return job.exacto;
  if (!job.video_url) throw new Error('El video no tiene archivo');
  const r = await prepararReferencia(job.video_url);
  const base = `${userId}/clonador/exacto/${job.id}`;
  const [refUrl, frame0Url, audioUrl] = await Promise.all([
    subirBytes(sb, `${base}/ref.mp4`, r.mp4, 'video/mp4'),
    subirBytes(sb, `${base}/frame0.jpg`, r.frame0, 'image/jpeg'),
    r.mp3 ? subirBytes(sb, `${base}/audio.mp3`, r.mp3, 'audio/mpeg') : Promise.resolve(null),
  ]);
  return { refUrl, frame0Url, audioUrl, duracion: r.duracion, candidatos: [], costoFotos: 0 };
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { id } = await params;
  const job = await cargarTrabajo(s.sb, s.userId, id);
  if (!job) return err('No encontrado', 404);
  const b = (await request.json().catch(() => ({}))) as { genero?: 'mujer' | 'hombre' | 'mezcla'; n?: number; instruccion?: string; refUrl?: string | null };
  const kie = await getKieKey(s.sb, s.userId);
  if (!kie) return err('Falta la clave de Kie.ai (botón Claves en el Clonador).');

  let ex: Exacto;
  try { ex = await asegurarReferencia(s.sb, s.userId, job); } catch (e) {
    return err(`No se pudo preparar el video: ${e instanceof Error ? e.message : e}`, 502);
  }

  const n = Math.min(4, Math.max(1, Math.round(b.n ?? 3)));
  const nuevos: Candidato[] = [];
  let costo = 0;
  for (const p of repartirPersonas(b.genero ?? 'mezcla', n)) {
    const c: Candidato = { id: crypto.randomUUID(), origen: 'ia', genero: p.genero, desc: p.desc, estado: 'generando' };
    try {
      const imagenes = [ex.frame0Url, ...(b.refUrl ? [b.refUrl] : [])];
      const t = await crearImagen(kie, { prompt: promptCandidato(p.desc, b.instruccion ?? '', !!b.refUrl), imagenes, aspect: '9:16' });
      c.taskId = t.taskId;
      costo += costoImagen(t.model);
    } catch (e) {
      c.estado = 'fallo';
      c.error = e instanceof Error ? e.message : 'No se pudo crear';
      if (/402|401/.test(c.error)) { nuevos.push(c); break; }
    }
    nuevos.push(c);
  }
  ex = { ...ex, candidatos: [...nuevos, ...ex.candidatos], costoFotos: Math.round(((ex.costoFotos ?? 0) + costo) * 100) / 100 };
  try { return NextResponse.json({ item: await guardar(s.sb, id, ex) }); } catch (e) {
    return err(e instanceof Error ? e.message : 'No se guardó', 500);
  }
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { id } = await params;
  const job = await cargarTrabajo(s.sb, s.userId, id);
  if (!job) return err('No encontrado', 404);
  const ex = job.exacto;
  if (!ex || !ex.candidatos.some((c) => c.estado === 'generando')) return NextResponse.json({ item: job });
  const kie = await getKieKey(s.sb, s.userId);
  if (!kie) return NextResponse.json({ item: job });
  const candidatos = await Promise.all(ex.candidatos.map(async (c): Promise<Candidato> => {
    if (c.estado !== 'generando' || !c.taskId) return c;
    try {
      const e = await estadoImagen(kie, c.taskId);
      if (e.estado === 'fallo') return { ...c, estado: 'fallo', error: e.error ?? 'Falló' };
      if (e.estado !== 'listo') return c;
      const r = await fetch(e.urls[0], { cache: 'no-store' });
      const url = r.ok ? await subirBytes(s.sb, `${s.userId}/clonador/exacto/${id}/${c.id}.png`, new Uint8Array(await r.arrayBuffer()), 'image/png') : e.urls[0];
      return { ...c, estado: 'listo', url };
    } catch { return c; }
  }));
  try { return NextResponse.json({ item: await guardar(s.sb, id, { ...ex, candidatos }) }); } catch (e) {
    return err(e instanceof Error ? e.message : 'No se guardó', 500);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { id } = await params;
  const job = await cargarTrabajo(s.sb, s.userId, id);
  if (!job) return err('No encontrado', 404);
  const b = (await request.json().catch(() => ({}))) as { agregar?: string[]; quitar?: string };
  let ex: Exacto;
  try { ex = await asegurarReferencia(s.sb, s.userId, job); } catch (e) {
    return err(`No se pudo preparar el video: ${e instanceof Error ? e.message : e}`, 502);
  }
  if (b.agregar?.length) {
    const subidas: Candidato[] = b.agregar.slice(0, 8).map((url) => ({ id: crypto.randomUUID(), origen: 'subida', genero: null, desc: 'Tu imagen', estado: 'listo', url }));
    ex = { ...ex, candidatos: [...subidas, ...ex.candidatos] };
  }
  if (b.quitar) ex = { ...ex, candidatos: ex.candidatos.filter((c) => c.id !== b.quitar) };
  try { return NextResponse.json({ item: await guardar(s.sb, id, ex) }); } catch (e) {
    return err(e instanceof Error ? e.message : 'No se guardó', 500);
  }
}
