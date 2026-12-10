// Estudio — archivos en Supabase (bucket creative-videos, carpeta estudio/).
//   POST { type, size }  → URL firmada para subir directo desde el navegador
//   GET                  → lista + uso
//   DELETE ?id=
import { NextRequest, NextResponse } from 'next/server';
import { err, sesion } from '@/lib/clonador/servidor';
import { BUCKET_CLON } from '@/lib/clonador/tipos';
import { nuevoAssetId, rutaAsset } from '@/lib/estudio/kie';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const b = (await req.json().catch(() => ({}))) as { type?: string; size?: number };
  const id = nuevoAssetId();
  const { data, error } = await s.sb.storage.from(BUCKET_CLON).createSignedUploadUrl(rutaAsset(id));
  if (error || !data) return err(error?.message ?? 'No se pudo preparar la subida', 500);
  await s.sb.from('estudio_assets').insert({ id, user_id: s.userId, path: rutaAsset(id), content_type: b.type ?? null, size_bytes: Number(b.size) || null });
  return NextResponse.json({ id, signedUrl: data.signedUrl, token: data.token });
}

export async function GET() {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { data, error } = await s.sb.from('estudio_assets').select('id,content_type,size_bytes,created_at').eq('user_id', s.userId).order('created_at', { ascending: true });
  if (error) return err(error.message, 500);
  const assets = (data ?? []).map((a) => ({ id: a.id, url: `/_blob/${a.id}`, contentType: a.content_type, sizeBytes: Number(a.size_bytes) || 0, createdAt: a.created_at }));
  const bytes = assets.reduce((t, a) => t + a.sizeBytes, 0);
  return NextResponse.json({ assets, usage: { files: assets.length, bytes, maxFiles: 1e9, maxBytes: 100 * 1024 ** 3 } });
}

export async function DELETE(req: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const id = req.nextUrl.searchParams.get('id') ?? '';
  const { data } = await s.sb.from('estudio_assets').select('path').eq('id', id).eq('user_id', s.userId).maybeSingle();
  if (!data) return NextResponse.json({ deleted: false });
  await s.sb.storage.from(BUCKET_CLON).remove([data.path]);
  await s.sb.from('estudio_assets').delete().eq('id', id).eq('user_id', s.userId);
  return NextResponse.json({ deleted: true });
}
