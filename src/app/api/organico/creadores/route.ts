// GET /api/organico/creadores?brand=&dias=30 — cuánto gasta y qué devuelve cada
// creador en Meta. Se reconoce por el nombre del anuncio: la clave de su cuenta
// (ej. OSCAR) o la convención "CR | NOMBRE1".
import { NextRequest, NextResponse } from 'next/server';
import { errorClaro, marcaDeSesion } from '@/lib/cerebro/servidor';
import { economiaDe, gastoPorAnuncio, veredictoDe } from '@/lib/cerebro/gasto';
import { agruparCreadores } from '@/lib/cerebro/creadores';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  try {
    const dias = Number(q.get('dias')) || 30;
    const [eco, gasto, { data: cuentas }] = await Promise.all([
      economiaDe(m.sb, m.brandId), gastoPorAnuncio(m.sb, m.brandId, dias),
      m.sb.from('organico_cuenta').select('handle,clave_anuncio').eq('brand_id', m.brandId).not('clave_anuncio', 'is', null),
    ]);
    const { data: analizados } = await m.sb.from('meta_ads').select('ad_id').eq('brand_id', m.brandId).not('creative_id', 'is', null).in('ad_id', gasto.slice(0, 400).map((g) => g.ad_id));
    const listo = new Set((analizados ?? []).map((a) => a.ad_id as string));
    const creadores = agruparCreadores(gasto, [...new Set((cuentas ?? []).map((c) => String(c.clave_anuncio)))])
      .map((c) => ({ ...c, anuncios: c.anuncios.map((a) => ({ ...a, analizado: listo.has(a.ad_id) })).slice(0, 8), n: c.anuncios.length, veredicto: veredictoDe(c.gasto, c.ingreso, eco) }));
    return NextResponse.json({ dias, creadores, objetivo: eco.target, equilibrio: eco.breakeven });
  } catch (e) {
    return NextResponse.json({ error: errorClaro(e instanceof Error ? e.message : 'falló') }, { status: 500 });
  }
}
