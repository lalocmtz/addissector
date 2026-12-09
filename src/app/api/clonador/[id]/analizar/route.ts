// POST /api/clonador/[id]/analizar — Gemini ve y oye el video de referencia y
// lo desarma: hook, beats con segundos, ritmo, palanca, formato.
import { NextRequest, NextResponse } from 'next/server';
import { getGeminiKey } from '@/lib/gemini';
import { analizarReferencia } from '@/lib/clonador/analizar';
import { BUCKET_CLON } from '@/lib/clonador/tipos';
import { JOB_COLS, cargarTrabajo, err, mimeDeRuta, sesion } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { id } = await params;
  const job = await cargarTrabajo(s.sb, s.userId, id);
  if (!job) return err('No encontrado', 404);
  if (!job.storage_path) return err('Este trabajo no tiene video guardado');
  const key = await getGeminiKey(s.sb, s.userId);
  if (!key) return err('Falta la clave de Gemini. Guárdala en Ajustes del clonador.');
  const dl = await s.sb.storage.from(BUCKET_CLON).download(job.storage_path);
  if (dl.error || !dl.data) return err(`No se pudo leer el video: ${dl.error?.message ?? 'vacío'}`, 502);
  try {
    const a = await analizarReferencia({
      bytes: new Uint8Array(await dl.data.arrayBuffer()),
      mime: mimeDeRuta(job.storage_path),
      apiKey: key,
      titulo: job.title ?? 'referencia',
    });
    const { data, error } = await s.sb.from('clon_job').update({
      analysis: a,
      analyzed_at: new Date().toISOString(),
      duration: a.ritmo.duracion ?? job.duration,
      status: job.status === 'nuevo' ? 'analizado' : job.status,
      updated_at: new Date().toISOString(),
    }).eq('id', id).select(JOB_COLS).single();
    if (error) return err(error.message, 500);
    return NextResponse.json({ item: data });
  } catch (e) {
    return err(e instanceof Error ? e.message : 'Falló el análisis', 502);
  }
}
