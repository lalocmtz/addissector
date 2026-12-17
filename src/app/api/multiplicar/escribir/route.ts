// POST /api/multiplicar/escribir { brandId, id, estilo } — escribe los guiones de
// un estilo. Solo toca los que faltan: repetirlo no reescribe lo que ya quedó.
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { escribirEstilo, leerLote } from '@/lib/multiplicar/servidor';
import { estilo, type EstiloId } from '@/lib/multiplicar/tipos';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; id?: string; estilo?: string };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const lote = await leerLote(m.sb, m.userId, m.brandId, b.id ?? '');
  if (!lote) return NextResponse.json({ error: 'Ese lote ya no existe.' }, { status: 404 });
  if (!estilo(b.estilo ?? '')) return NextResponse.json({ error: 'Ese estilo no existe.' }, { status: 400 });
  try {
    return NextResponse.json({ variantes: await escribirEstilo(m.sb, m.userId, lote, b.estilo as EstiloId) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo escribir.' }, { status: 502 });
  }
}
