// POST { brandId, id } → escribe, califica o reescribe la siguiente tanda. La pantalla lo llama hasta que quedan = 0.
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { avanzar, leerLoteMotor } from '@/lib/motor/servidor';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; id?: string };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const lote = await leerLoteMotor(m.sb, m.userId, m.brandId, String(b.id ?? ''));
  if (!lote) return NextResponse.json({ error: 'Ese lote ya no existe.' }, { status: 404 });
  try { return NextResponse.json(await avanzar(m.sb, m.userId, lote)); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo escribir.' }, { status: 502 }); }
}
