// POST /api/multiplicar/estudio { brandId, id, variantes: string[] } — manda guiones
// terminados al Estudio IA como proyectos. No genera imágenes ni video: cero créditos.
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { leerLote, mandarAlEstudio } from '@/lib/multiplicar/servidor';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; id?: string; variantes?: unknown };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const lote = await leerLote(m.sb, m.userId, m.brandId, b.id ?? '');
  if (!lote) return NextResponse.json({ error: 'Ese lote ya no existe.' }, { status: 404 });
  const ids = Array.isArray(b.variantes) ? b.variantes.map(String).slice(0, 50) : [];
  try {
    return NextResponse.json({ variantes: await mandarAlEstudio(m.sb, m.userId, lote, ids) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo mandar.' }, { status: 502 });
  }
}
