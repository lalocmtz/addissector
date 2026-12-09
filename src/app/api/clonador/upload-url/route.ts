// POST /api/clonador/upload-url { kind: 'ref'|'toma'|'foto', filename } — URL
// firmada para subir directo del navegador al bucket, sin pasar por el límite
// de body de Vercel.
import { NextRequest, NextResponse } from 'next/server';
import { BUCKET_CLON } from '@/lib/clonador/tipos';
import { err, sesion, urlPublica } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';

const OK: Record<string, string[]> = {
  ref: ['mp4', 'mov', 'webm', 'm4v'],
  toma: ['mp4', 'mov', 'webm', 'm4v'],
  foto: ['png', 'jpg', 'jpeg', 'webp'],
};

export async function POST(request: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { kind = 'ref', filename } = (await request.json().catch(() => ({}))) as { kind?: string; filename?: string };
  const tipos = OK[kind] ?? OK.ref;
  const raw = (filename?.split('.').pop() || tipos[0]).toLowerCase().replace(/[^a-z0-9]/g, '');
  const ext = tipos.includes(raw) ? raw : tipos[0];
  const path = `${s.userId}/clonador/${kind}/${crypto.randomUUID()}.${ext}`;
  const { data, error } = await s.sb.storage.from(BUCKET_CLON).createSignedUploadUrl(path);
  if (error) return err(error.message, 500);
  return NextResponse.json({ path, token: data.token, bucket: BUCKET_CLON, url: urlPublica(s.sb, path) });
}
