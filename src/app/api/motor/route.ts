// /api/motor — motor de guion para cualquier marca.
//   GET ?brand= → { lotes } · GET ?brand=&id= → { lote, guiones, resultados }
//   GET ?brand=&prep=1 → { falta, referencias, evitar, nota } · GET ?brand=&ficha=1 → la ficha en .md
//   POST { brandId, pedido } → planea el lote · POST { …, soloTexto: true } → { texto } para pegar en Claude
//   DELETE ?brand=&id=
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { COL, COL_G, crearLoteMotor, fichaMd, fichaMotor, guionesDe, leerLoteMotor, pedidoMotor, referencias, resultadosDe } from '@/lib/motor/servidor';
import { faltaEnFicha, limpiarPedidoMotor, type Lote } from '@/lib/motor/tipos';

export const runtime = 'nodejs';
export const maxDuration = 300;
const mal = (e: unknown, s = 500) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: s });

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams, m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  try {
    if (q.get('ficha')) {
      const t = await fichaMd(m.sb, m.userId, m.brandId);
      return t ? new NextResponse(t, { headers: { 'content-type': 'text/markdown; charset=utf-8', 'content-disposition': 'attachment; filename="ficha.md"' } }) : mal('Esta marca no tiene ficha.', 404);
    }
    if (q.get('prep')) {
      const [f, r] = await Promise.all([fichaMotor(m.sb, m.userId, m.brandId), referencias(m.sb, m.userId, m.brandId)]);
      return NextResponse.json({ falta: faltaEnFicha(f), avatares: f?.avatares ?? [], oferta: f?.campos.oferta ?? '', referencias: r.usar, evitar: r.evitar, nota: r.nota ?? null });
    }
    const id = q.get('id');
    if (id) {
      const lote = await leerLoteMotor(m.sb, m.userId, m.brandId, id);
      if (!lote) return mal('Ese lote ya no existe.', 404);
      const guiones = await guionesDe(m.sb, m.userId, id);
      return NextResponse.json({ lote, guiones, resultados: await resultadosDe(m.sb, m.userId, lote, guiones).catch(() => ({})) });
    }
    const { data, error } = await m.sb.from('estudio_docs').select('data').eq('user_id', m.userId).eq('col', COL).eq('deleted', false).eq('data->>brand_id', m.brandId).order('updated_at', { ascending: false }).limit(40);
    return error ? mal(error.message) : NextResponse.json({ lotes: (data ?? []).map((x) => x.data as Lote) });
  } catch (e) { return mal(e); }
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; pedido?: unknown; soloTexto?: boolean };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const p = limpiarPedidoMotor(b.pedido);
  try { return NextResponse.json(b.soloTexto ? { texto: await pedidoMotor(m.sb, m.userId, m.brandId, p) } : await crearLoteMotor(m.sb, m.userId, m.brandId, p)); } catch (e) { return mal(e, 502); }
}

export async function DELETE(req: NextRequest) {
  const q = req.nextUrl.searchParams, m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const id = q.get('id') ?? '';
  if (!(await leerLoteMotor(m.sb, m.userId, m.brandId, id))) return mal('Ese lote ya no existe.', 404);
  const marca = { deleted: true, updated_at: new Date().toISOString() };
  const a = await m.sb.from('estudio_docs').update(marca).eq('user_id', m.userId).eq('col', COL).eq('id', id);
  const g = await m.sb.from('estudio_docs').update(marca).eq('user_id', m.userId).eq('col', COL_G).eq('data->>lote', id);
  const e = a.error ?? g.error;
  return e ? mal(e.message) : NextResponse.json({ ok: true });
}
