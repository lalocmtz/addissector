// /api/organico/voz — qué dice la gente.
//   GET ?brand=&alcance=nosotros|competidor|cliente|todo → última lectura + comentarios más votados
//   GET ?brand=&post=<id> → comentarios de una publicación
//   POST { brandId, alcance, dias? } → lectura nueva
import { NextRequest, NextResponse } from 'next/server';
import { errorClaro, marcaDeSesion } from '@/lib/cerebro/servidor';
import { ALCANCES, leerVoz, type AlcanceVoz } from '@/lib/cerebro/voz';

export const runtime = 'nodejs';
export const maxDuration = 300;
const alc = (x: unknown): AlcanceVoz => (typeof x === 'string' && x in ALCANCES ? (x as AlcanceVoz) : 'nosotros');

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const post = q.get('post');
  if (post) {
    const { data, error } = await m.sb.from('voz_texto').select('id,texto,likes,fecha').eq('brand_id', m.brandId).eq('post_id', post).order('likes', { ascending: false }).limit(100);
    return error ? NextResponse.json({ error: errorClaro(error.message) }, { status: 500 }) : NextResponse.json({ textos: data });
  }
  const { data, error } = await m.sb.from('voz_lectura').select('id,alcance,dias,n_textos,n_posts,data,created_at').eq('brand_id', m.brandId).eq('alcance', alc(q.get('alcance'))).order('created_at', { ascending: false }).limit(1).maybeSingle();
  return error ? NextResponse.json({ error: errorClaro(error.message) }, { status: 500 }) : NextResponse.json({ lectura: data });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; alcance?: string; dias?: number | null };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  try {
    return NextResponse.json({ lectura: await leerVoz(m.sb, m.userId, m.brandId, alc(b.alcance), Number(b.dias) || null) });
  } catch (e) {
    return NextResponse.json({ error: errorClaro(e instanceof Error ? e.message : 'No pude leer los comentarios') }, { status: 422 });
  }
}
