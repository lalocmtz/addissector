// Estudio — baja de KIE un archivo del respaldo y lo guarda con su mismo id.
import { NextRequest, NextResponse } from 'next/server';
import { err, sesion } from '@/lib/clonador/servidor';
import { guardarDesdeUrl } from '@/lib/estudio/kie';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const b = (await req.json().catch(() => ({}))) as { id?: string; url?: string; tipo?: string };
  if (!b.id || !/^[a-f0-9]{16,64}$/i.test(b.id) || !b.url?.startsWith('https://')) return err('Datos inválidos');
  try {
    const a = await guardarDesdeUrl(s.sb, s.userId, b.url, b.tipo, b.id);
    return NextResponse.json({ ok: true, sizeBytes: a.sizeBytes });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : 'falló' });
  }
}
