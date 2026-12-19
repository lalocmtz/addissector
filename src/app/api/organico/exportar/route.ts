// GET /api/organico/exportar?brand=&alcance=nosotros|competidor|cliente|todo&dias=
// Baja TODOS los comentarios y textos guardados en un CSV (abre en Excel o Sheets),
// con la cuenta, la publicación, sus vistas y el link, para trabajarlos fuera.
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { ALCANCES, type AlcanceVoz } from '@/lib/cerebro/voz';

export const runtime = 'nodejs';
export const maxDuration = 60;
const celda = (v: unknown) => { const s = String(v ?? '').replace(/\r?\n/g, ' '); return /[",;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const a = (q.get('alcance') ?? 'todo') as AlcanceVoz;
  const alcances = ALCANCES[a in ALCANCES ? a : 'todo'];
  const dias = Number(q.get('dias')) || null;
  const filas: Record<string, unknown>[] = [];
  for (let desde = 0; desde < 50_000; desde += 1000) {
    let x = m.sb.from('voz_texto').select('texto,likes,fecha,origen,alcance,post_id').eq('brand_id', m.brandId).in('alcance', alcances);
    if (dias) x = x.gte('fecha', new Date(Date.now() - dias * 864e5).toISOString());
    const { data, error } = await x.order('likes', { ascending: false }).order('id').range(desde, desde + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    filas.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const ids = [...new Set(filas.map((f) => f.post_id).filter(Boolean))] as string[];
  const posts = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await m.sb.from('organico_post').select('id,url,caption,vistas,publicado_at,organico_cuenta(handle)').in('id', ids.slice(i, i + 300));
    for (const p of data ?? []) posts.set(p.id as string, p as Record<string, unknown>);
  }
  const cab = ['likes', 'comentario', 'fecha', 'de', 'cuenta', 'publicacion', 'vistas_publicacion', 'link'];
  const lineas = filas.map((f) => {
    const p = posts.get(String(f.post_id ?? ''));
    const cuenta = (p?.organico_cuenta as { handle?: string } | null)?.handle;
    return [f.likes, f.texto, String(f.fecha ?? '').slice(0, 10), f.alcance, cuenta ? `@${cuenta}` : f.origen, String(p?.caption ?? '').slice(0, 140), p?.vistas ?? '', p?.url ?? ''].map(celda).join(',');
  });
  const csv = '\uFEFF' + [cab.join(','), ...lineas].join('\n');
  return new NextResponse(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="comentarios-${a}${dias ? `-${dias}d` : ''}.csv"`, 'Cache-Control': 'no-store' } });
}
