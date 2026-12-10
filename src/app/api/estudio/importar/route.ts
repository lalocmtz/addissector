// Estudio — importa el respaldo exportado desde el artifact de claude.ai.
// POST { path } (JSON subido al bucket): guarda proyectos, marcas y documentos,
// guarda los archivos que vienen dentro y devuelve los que hay que bajar de KIE.
import { NextRequest, NextResponse } from 'next/server';
import { err, sesion } from '@/lib/clonador/servidor';
import { BUCKET_CLON } from '@/lib/clonador/tipos';
import { guardarAsset } from '@/lib/estudio/kie';

export const runtime = 'nodejs';
export const maxDuration = 300;

interface Respaldo {
  docs?: Record<string, Array<{ id: string; data: unknown }>>;
  archivos?: Array<{ id: string; tipo: string; base64: string }>;
  pendientes?: Array<{ id: string; url: string; tipo: string }>;
}

export async function POST(req: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { path } = (await req.json().catch(() => ({}))) as { path?: string };
  if (!path || !path.startsWith('estudio/')) return err('Falta el respaldo');
  const { data: file, error } = await s.sb.storage.from(BUCKET_CLON).download(path);
  if (error || !file) return err(`No se pudo leer el respaldo: ${error?.message ?? ''}`, 500);
  let r: Respaldo;
  try { r = JSON.parse(await file.text()) as Respaldo; } catch { return err('El respaldo no es válido'); }

  let docs = 0;
  for (const col of ['proyectos', 'marcas', 'marcas_docs']) {
    const filas = (r.docs?.[col] ?? []).map((d) => ({ user_id: s.userId, col, id: d.id, data: d.data ?? {}, deleted: false, updated_at: new Date().toISOString() }));
    for (let i = 0; i < filas.length; i += 50) {
      const { error: e } = await s.sb.from('estudio_docs').upsert(filas.slice(i, i + 50));
      if (e) return err(e.message, 500);
    }
    docs += filas.length;
  }
  let archivos = 0;
  for (const a of r.archivos ?? []) {
    try { await guardarAsset(s.sb, s.userId, new Uint8Array(Buffer.from(a.base64, 'base64')), a.tipo, a.id); archivos++; } catch { /* sigue */ }
  }
  await s.sb.storage.from(BUCKET_CLON).remove([path]);
  await s.sb.from('estudio_assets').delete().eq('user_id', s.userId).eq('path', path);
  const { data: ya } = await s.sb.from('estudio_assets').select('id').eq('user_id', s.userId);
  const existentes = new Set((ya ?? []).map((x) => x.id));
  const pendientes = (r.pendientes ?? []).filter((p) => !existentes.has(p.id));
  return NextResponse.json({ docs, archivos, pendientes });
}
