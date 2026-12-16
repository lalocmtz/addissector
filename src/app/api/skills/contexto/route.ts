// GET /api/skills/contexto?brand=&creative=&persona= — lo que el cerebro sabe, en
// texto, para pegarlo junto con una skill en Claude.
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { fichaMarca } from '@/lib/cerebro/ficha';
import { cerebroVivo, textoVivo } from '@/lib/cerebro/vivo';
import { avatarTexto } from '@/lib/cerebro/guion';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const cid = q.get('creative');
  const [ficha, vivo, avatar, { data: c }] = await Promise.all([
    fichaMarca(m.sb, m.userId, m.brandId), cerebroVivo(m.sb, m.userId, m.brandId).then((v) => textoVivo({ ...v, funciona: v.funciona.slice(0, 12), evitar: v.evitar.slice(0, 10), referencias: v.referencias.slice(0, 3) })).catch(() => ''),
    avatarTexto(m.sb, m.userId, m.brandId, q.get('persona')),
    cid ? m.sb.from('creatives').select('name,ad_name,type,source,transcript,duration,analysis,veredicto_datos').eq('id', cid).eq('brand_id', m.brandId).eq('user_id', m.userId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  let anuncio: string | null = null;
  if (c) {
    const a = (c.analysis ?? {}) as Record<string, unknown>, d = (a.dashboard ?? {}) as Record<string, unknown>, v = c.veredicto_datos as { gasto?: number; roas?: number } | null;
    const tomas = (Array.isArray(d.visual_frames) ? d.visual_frames : []) as Record<string, string | null>[];
    anuncio = [
      `${c.ad_name || c.name} · ${c.type === 'image' ? 'imagen' : `video de ${Math.round(Number(c.duration) || 0)} s`} · ${c.source === 'referencia' ? 'de otra marca, sin números' : `nuestro · gasto $${v?.gasto ?? '—'} · ROAS ${v?.roas ?? '—'}`}`,
      a.summary ? `Resumen: ${String(a.summary)}` : '', c.transcript ? `Lo que dice, completo:\n${c.transcript}` : '',
      tomas.length ? `Toma por toma:\n${tomas.map((t) => `- ${t.timestamp ?? ''} ${t.funcion ? `[${t.funcion}] ` : ''}${t.description ?? ''}${t.text_on_screen ? ` · texto: "${t.text_on_screen}"` : ''}`).join('\n')}` : '',
    ].filter(Boolean).join('\n\n').slice(0, 14_000);
  }
  return NextResponse.json({ ficha: ficha ?? '', vivo, avatar, anuncio });
}
