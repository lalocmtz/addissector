// =============================================================================
// /api/cerebro/referencias — anuncios de otros que Eduardo sube para aprender.
//   GET ?brand= · DELETE ?brand=&id=
//   POST { brandId, path, nombre, tipo, nota? } → lo desarma cuadro por cuadro
//   (español o inglés) y saca qué mecánica se puede traer a la marca.
// Una referencia NUNCA cuenta como ganador nuestro: no tiene números.
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { errorClaro, marcaDeSesion } from '@/lib/cerebro/servidor';
import { fichaMarca } from '@/lib/cerebro/ficha';
import { getGeminiKey } from '@/lib/gemini';
import { analyzeCreativeWithGemini } from '@/lib/gemini-analysis';
import { saveCreative } from '@/lib/creatives-save';
import { obj, pedirJson, str, strs } from '@/lib/ai-json';

export const runtime = 'nodejs';
export const maxDuration = 300;
const MAX = 100 * 1024 * 1024;

const SISTEMA = `Eres director creativo. Te dan el desarme de un anuncio de OTRA marca que se guardó como referencia, y la ficha de la marca propia. Saca la mecánica para poder usarla, no el anuncio.
- Primero lo que se ve y se dice; después la interpretación. No inventes pruebas, cifras ni quién habla.
- "tipo_hook": uno de la lista, según los primeros 3 segundos. "promesa": qué le promete al que mira.
- "veredicto": "usar" si la estructura pasa limpia a la marca; "adaptar" si la mecánica sirve pero la ejecución debe cambiar; "evitar" si depende de una persona, promesa o prueba que la marca no puede sostener. "razon": por qué, en una frase.
- "prueba_necesaria": qué tendría que grabar o demostrar la marca para que sea creíble.
- "formula_hook": el hook como plantilla con huecos, en español (ej. "Si [hábito común], es mejor que [acción contraintuitiva]").
- "estructura": los bloques en orden con su segundo y su función (ej. "0-3 s · acusa el prejuicio").
- "recursos": lo visual y de edición que vale la pena robar.
- "como_traerla": cómo se vería en esta marca, respetando su ficha y lo prohibido.
- "hooks_para_marca": 3 hooks originales con esa fórmula. No traduzcas ni copies frases del anuncio.
- "cuidado": qué no funcionaría aquí o qué choca con las reglas de la marca.
- No digas que el anuncio ganó o vendió: no tenemos sus números.`;

export async function GET(req: NextRequest) {
  const m = await marcaDeSesion(req.nextUrl.searchParams.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const { data, error } = await m.sb.from('creatives').select('id,name,type,video_url,preview_url,duration,nota,transcript,analysis,created_at').eq('brand_id', m.brandId).eq('user_id', m.userId).eq('source', 'referencia').order('created_at', { ascending: false }).limit(100);
  const { data: personas } = await m.sb.from('personas').select('id,name').eq('brand_id', m.brandId).eq('user_id', m.userId).eq('review_status', 'accepted').order('created_at');
  return error ? NextResponse.json({ error: errorClaro(error.message) }, { status: 500 }) : NextResponse.json({ referencias: data, personas: personas ?? [] });
}

export async function DELETE(req: NextRequest) {
  const m = await marcaDeSesion(req.nextUrl.searchParams.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const { error } = await m.sb.from('creatives').delete().eq('id', req.nextUrl.searchParams.get('id') ?? '').eq('brand_id', m.brandId).eq('user_id', m.userId).eq('source', 'referencia');
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; path?: string; nombre?: string; tipo?: string; nota?: string };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const path = b.path ?? '';
  if (!/^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i.test(path)) return NextResponse.json({ error: 'Falta el archivo' }, { status: 400 });
  const apiKey = await getGeminiKey(m.sb, m.userId);
  if (!apiKey) return NextResponse.json({ error: 'Falta la clave de Gemini: guárdala en Meta → Barrido.' }, { status: 400 });
  try {
    const { data: blob, error } = await m.sb.storage.from('creative-videos').download(path);
    if (error || !blob) throw new Error('No encontré el archivo subido.');
    if (blob.size > MAX) throw new Error('El archivo pasa de 100 MB.');
    const kind = b.tipo === 'image' ? 'image' as const : 'video' as const;
    const nombre = (b.nombre ?? 'Referencia').slice(0, 160);
    const a = await analyzeCreativeWithGemini({ bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || (kind === 'image' ? 'image/jpeg' : 'video/mp4'), kind, apiKey, adName: nombre, detalle: true });
    const ficha = await fichaMarca(m.sb, m.userId, m.brandId);
    const aprender = await pedirJson<Record<string, unknown>>({
      system: SISTEMA,
      contenido: [{ type: 'text', text: `${ficha ? `FICHA DE LA MARCA:\n${ficha.slice(0, 9000)}\n\n` : ''}${b.nota ? `POR QUÉ LA GUARDÓ: ${b.nota}\n\n` : ''}DESARME:\n${JSON.stringify(a.analysis).slice(0, 24_000)}` }],
      nombre: 'entregar_mecanica', descripcion: 'Entrega la mecánica de la referencia.',
      esquema: obj({ veredicto: { type: 'string', enum: ['usar', 'adaptar', 'evitar'] }, razon: str(), tipo_hook: { type: 'string', enum: ['confesión', 'afirmación fuerte', 'identificación', 'contraste', 'curiosidad', 'problema', 'deseo', 'demostración'] }, promesa: str(), prueba_necesaria: str(), formula_hook: str(), estructura: strs(undefined, 1, 10), recursos: strs(undefined, 0, 8), por_que_engancha: str(), como_traerla: str(), hooks_para_marca: strs(undefined, 3, 3), avatar: str('A qué avatar de la ficha le queda mejor y por qué.'), cuidado: str() }),
      maxTokens: 3000,
    });
    const url = m.sb.storage.from('creative-videos').getPublicUrl(path).data.publicUrl;
    const s = await saveCreative(m.sb, m.userId, m.brandId, { name: nombre, type: kind, previewUrl: kind === 'image' ? url : null, duration: a.durationSeconds, transcript: a.transcript || null, analysis: { ...a.analysis, aprender }, videoUrlDirect: kind === 'video' ? url : null, source: 'manual' });
    const { error: e2 } = await m.sb.from('creatives').update({ source: 'referencia', veredicto: 'referencia', nota: b.nota?.trim().slice(0, 500) || null, ingested_at: new Date().toISOString(), ingesta_veredicto: 'referencia' }).eq('id', s.id);
    if (e2) { await m.sb.from('creatives').delete().eq('id', s.id); throw new Error(e2.message); }
    return NextResponse.json({ ok: true, id: s.id });
  } catch (e) {
    return NextResponse.json({ error: errorClaro(e instanceof Error ? e.message : 'No pude desarmar la referencia') }, { status: 502 });
  }
}
