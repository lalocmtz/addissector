// =============================================================================
// GET  /api/clonador?brand=  — los trabajos del usuario (de la marca, si llega)
// POST /api/clonador          — crea un trabajo con el video de referencia
//
// El video llega de dos formas: ya subido al bucket (storagePath) o como link
// directo a un MP4 (sourceUrl), que el servidor baja y guarda. Un link de la
// página de TikTok no es un MP4: para esos, descarga el video (Kalodata, la
// app) y súbelo.
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import { JOB_COLS, err, sesion, subirBytes, urlPublica } from '@/lib/clonador/servidor';
import type { FichaProducto, ModoClon } from '@/lib/clonador/tipos';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(request: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const brand = request.nextUrl.searchParams.get('brand');
  let q = s.sb.from('clon_job').select(JOB_COLS).eq('user_id', s.userId).order('created_at', { ascending: false }).limit(100);
  if (brand) q = q.eq('brand_id', brand);
  const { data, error } = await q;
  if (error) return err(error.message, 500);
  const ids = (data ?? []).map((j) => (j as { id: string }).id);
  const conteo: Record<string, { total: number; listos: number }> = {};
  if (ids.length) {
    const { data: vs } = await s.sb.from('clon_variant').select('job_id,status').in('job_id', ids);
    for (const v of (vs ?? []) as Array<{ job_id: string; status: string }>) {
      conteo[v.job_id] ??= { total: 0, listos: 0 };
      conteo[v.job_id].total += 1;
      if (v.status === 'listo' || v.status === 'publicado') conteo[v.job_id].listos += 1;
    }
  }
  return NextResponse.json({ items: data ?? [], conteo });
}

export async function POST(request: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const b = (await request.json().catch(() => ({}))) as {
    brandId?: string | null; title?: string; storagePath?: string; sourceUrl?: string;
    mode?: ModoClon; product?: FichaProducto;
  };
  let storagePath = b.storagePath?.trim() || null;
  let source = 'upload';
  if (!storagePath && b.sourceUrl?.trim()) {
    const url = b.sourceUrl.trim();
    let r: Response;
    try { r = await fetch(url, { cache: 'no-store' }); } catch { return err('No se pudo abrir el link'); }
    const tipo = r.headers.get('content-type') ?? '';
    if (!r.ok || !/video|octet-stream/.test(tipo)) {
      return err('Ese link no es un archivo de video directo (una página de TikTok no sirve). Descarga el video y súbelo.');
    }
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.byteLength > 200 * 1024 * 1024) return err('El video pesa más de 200 MB');
    storagePath = `${s.userId}/clonador/ref/${crypto.randomUUID()}.mp4`;
    await subirBytes(s.sb, storagePath, bytes, 'video/mp4');
    source = 'url';
  }
  if (!storagePath) return err('Falta el video de referencia');
  const { data, error } = await s.sb.from('clon_job').insert({
    user_id: s.userId,
    brand_id: b.brandId || null,
    title: b.title?.trim() || 'Video ganador',
    source,
    source_url: b.sourceUrl?.trim() || null,
    storage_path: storagePath,
    video_url: urlPublica(s.sb, storagePath),
    mode: b.mode === 'clonar' ? 'clonar' : 'iterar',
    product: b.product ?? {},
  }).select(JOB_COLS).single();
  if (error) return err(error.message, 500);
  return NextResponse.json({ item: data });
}
