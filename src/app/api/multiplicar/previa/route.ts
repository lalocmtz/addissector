// POST /api/multiplicar/previa { brandId, id, varianteId, capa?, dura? } — dibuja
// el storyboard de una variante. La piel por dentro necesita además dónde queda
// la tinta y cuánto dura (vienen ya puestos y se pueden cambiar).
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { COL_V, guardarDoc, leerLote, variantesDe } from '@/lib/multiplicar/servidor';
import { estilo, pedidoDe, type Variante } from '@/lib/multiplicar/tipos';
import { dibujar } from '@/lib/previa/servidor';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; id?: string; varianteId?: string; capa?: string; dura?: string };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const lote = await leerLote(m.sb, m.userId, m.brandId, b.id ?? '');
  if (!lote) return NextResponse.json({ error: 'Ese lote ya no existe.' }, { status: 404 });
  try {
    const v = (await variantesDe(m.sb, m.userId, lote.id)).find((x) => x.id === b.varianteId);
    if (!v || v.estado !== 'lista') return NextResponse.json({ error: 'Primero hay que escribir el guion.' }, { status: 400 });
    const piel = v.estilo === 'piel', capa = String(b.capa ?? '').trim().slice(0, 240), dura = String(b.dura ?? '').trim().slice(0, 240);
    if (piel && (!capa || !dura)) return NextResponse.json({ error: 'Escribe dónde queda la tinta y cuánto dura.' }, { status: 400 });
    const previa = await dibujar({ pedido: { ...pedidoDe(v, lote), ...(piel ? { capa, dura } : {}) }, bloques: v.bloques, piel, estilo: estilo(v.estilo)!.dibujo, marca: lote.marca });
    const nueva: Variante = { ...v, previa };
    await guardarDoc(m.sb, m.userId, COL_V, v.id, nueva);
    return NextResponse.json({ variante: nueva });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo dibujar.' }, { status: 502 });
  }
}
