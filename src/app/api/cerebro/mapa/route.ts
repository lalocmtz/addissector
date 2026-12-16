// /api/cerebro/mapa — avatar × etapa de conciencia con dinero real.
//   GET ?brand=&dias=30|90|todo · POST { brandId } clasifica lo que falte
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { clasificarMapa, leerMapa } from '@/lib/cerebro/mapa';
import { economiaDe } from '@/lib/cerebro/gasto';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  try {
    const [mapa, eco, { data: personas }] = await Promise.all([
      leerMapa(m.sb, m.userId, m.brandId, Number(q.get('dias')) || null), economiaDe(m.sb, m.brandId),
      m.sb.from('personas').select('id,name').eq('brand_id', m.brandId).eq('user_id', m.userId).eq('review_status', 'accepted').order('created_at'),
    ]);
    return NextResponse.json({ ...mapa, personas: personas ?? [], objetivo: eco.target, equilibrio: eco.breakeven });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'falló' }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  try { return NextResponse.json(await clasificarMapa(m.sb, m.userId, m.brandId, Date.now() + 255_000)); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'falló' }, { status: 502 }); }
}
