// /api/multiplicar — de un video que funcionó, o de una historia, varias piezas.
//   GET ?brand= → { lotes } · GET ?brand=&id= → { lote, variantes }
//   POST { brandId, creativeId | historia, estructura, reparto, meta, nota } → crea el lote con sus planes
//   POST { …, soloTexto: true } → { texto } para pegarlo en Claude, sin gastar la clave
//   DELETE ?brand=&id=
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { COL, COL_V, crearLote, leerLote, pedidoParaClaude, variantesDe } from '@/lib/multiplicar/servidor';
import { METAS, type EstiloId, type Lote, type Meta } from '@/lib/multiplicar/tipos';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams, m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const id = q.get('id');
  if (id) {
    const lote = await leerLote(m.sb, m.userId, m.brandId, id);
    if (!lote) return NextResponse.json({ error: 'Ese lote ya no existe.' }, { status: 404 });
    try { return NextResponse.json({ lote, variantes: await variantesDe(m.sb, m.userId, id) }); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500 }); }
  }
  const { data, error } = await m.sb.from('estudio_docs').select('data').eq('user_id', m.userId).eq('col', COL).eq('deleted', false).eq('data->>brand_id', m.brandId).order('updated_at', { ascending: false }).limit(40);
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ lotes: (data ?? []).map((x) => x.data as Lote) });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; creativeId?: string; historia?: string; estructura?: string; reparto?: Partial<Record<EstiloId, number>>; meta?: string; nota?: string; soloTexto?: boolean };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const o = { creativeId: String(b.creativeId ?? ''), historia: String(b.historia ?? '').trim().slice(0, 4000), estructura: String(b.estructura ?? ''), reparto: b.reparto ?? {}, meta: (b.meta && b.meta in METAS ? b.meta : 'venta') as Meta, nota: String(b.nota ?? '').trim().slice(0, 800) };
  try {
    return NextResponse.json(b.soloTexto ? { texto: await pedidoParaClaude(m.sb, m.userId, m.brandId, o) } : await crearLote(m.sb, m.userId, m.brandId, o));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'No se pudo planear.' }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest) {
  const q = req.nextUrl.searchParams, m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const id = q.get('id') ?? '';
  if (!(await leerLote(m.sb, m.userId, m.brandId, id))) return NextResponse.json({ error: 'Ese lote ya no existe.' }, { status: 404 });
  const marca = { deleted: true, updated_at: new Date().toISOString() };
  const a = await m.sb.from('estudio_docs').update(marca).eq('user_id', m.userId).eq('col', COL).eq('id', id);
  const v = await m.sb.from('estudio_docs').update(marca).eq('user_id', m.userId).eq('col', COL_V).eq('data->>lote', id);
  const e = a.error ?? v.error;
  return e ? NextResponse.json({ error: e.message }, { status: 500 }) : NextResponse.json({ ok: true });
}
