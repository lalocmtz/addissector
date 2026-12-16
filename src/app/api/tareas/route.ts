// /api/tareas — las tareas de quien tiene la cuenta.
//   GET ?brand= (lista) · GET ?brand=&id= (una)
//   POST { brandId, creativeId, guionId?, editor?, entrega?, instrucciones? } crea desde un guion
//   PATCH { brandId, id, pedido } · DELETE ?brand=&id=
import { NextRequest, NextResponse } from 'next/server';
import { marcaDeSesion } from '@/lib/cerebro/servidor';
import { guionesDe } from '@/lib/cerebro/guion';
import { crearTarea, ejecutar, leerTarea, nuevoToken, type Pedido } from '@/lib/tareas/servidor';
import { tomasDeGuion, type Tarea } from '@/lib/tareas/tipos';

export const runtime = 'nodejs';
export const maxDuration = 120;
const mal = (e: unknown, status = 400) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return mal(m.error, m.status);
  const id = q.get('id');
  if (id) {
    const f = await leerTarea(m.sb, m.userId, id);
    return f && f.tarea.brand_id === m.brandId ? NextResponse.json({ tarea: f.tarea }) : mal('No encontré esa tarea', 404);
  }
  const { data, error } = await m.sb.from('estudio_docs').select('data,updated_at').eq('user_id', m.userId).eq('col', 'tareas').eq('deleted', false).eq('data->>brand_id', m.brandId).order('updated_at', { ascending: false }).limit(200);
  if (error) return mal(error.message, 500);
  return NextResponse.json({ tareas: (data ?? []).map((x) => { const t = x.data as Tarea; return { id: t.id, titulo: t.titulo, estado: t.estado, editor: t.editor, entrega: t.entrega, duracion_s: t.duracion_s, tomas: t.tomas.length, entregas: t.entregas.length, referencia_url: t.referencia_url, updated_at: x.updated_at }; }) });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, string>;
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return mal(m.error, m.status);
  const [{ data: c }, { data: marca }, { data: ultima }] = await Promise.all([
    m.sb.from('creatives').select('id,name,ad_name,type,duration,video_url,analysis').eq('id', b.creativeId ?? '').eq('brand_id', m.brandId).eq('user_id', m.userId).maybeSingle(),
    m.sb.from('brands').select('name').eq('id', m.brandId).maybeSingle(),
    m.sb.from('estudio_docs').select('data').eq('user_id', m.userId).eq('col', 'tareas').eq('data->>brand_id', m.brandId).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!c) return mal('No encontré ese anuncio', 404);
  const guiones = guionesDe(c.analysis);
  const g = b.guionId ? guiones.find((x) => x.id === b.guionId) : guiones[0];
  if (!g) return mal('Ese anuncio todavía no tiene guion.');
  if (g.tipo !== 'video') return mal('Las tareas para el editor son de video. Este es un estático.');
  const cuadros = ((c.analysis as { dashboard?: { visual_frames?: unknown } }).dashboard?.visual_frames ?? []) as Parameters<typeof tomasDeGuion>[1];
  const t: Tarea = {
    id: crypto.randomUUID(), brand_id: m.brandId, marca: String(marca?.name ?? ''), creative_id: c.id, titulo: g.titulo, estado: 'por_hacer',
    editor: (b.editor ?? '').trim().slice(0, 80), entrega: /^\d{4}-\d\d-\d\d$/.test(b.entrega ?? '') ? b.entrega : '', instrucciones: (b.instrucciones ?? '').trim().slice(0, 4000), avatar: g.avatar,
    duracion_s: g.duracion_s, duracion_original: c.duration == null ? null : Number(c.duration), referencia_url: String(c.video_url ?? ''), referencia_nombre: String(c.ad_name || c.name || ''),
    tomas: tomasDeGuion(g, Array.isArray(cuadros) ? cuadros : [], c.duration == null ? null : Number(c.duration), () => crypto.randomUUID()),
    hooks: g.hooks_alternos, necesitas: g.necesitas, cuidado: g.cuidado,
    // La voz de la última tarea de la marca es la que casi siempre se vuelve a usar.
    voz: (ultima?.data as Tarea | undefined)?.voz ?? { id: '', nombre: '', velocidad: 1 }, audio: null, audios_editor: 0, entregas: [], comentarios: [],
    token: nuevoToken(), link_activo: true, creada: new Date().toISOString(),
  };
  try { await crearTarea(m.sb, m.userId, t); return NextResponse.json({ tarea: t }); } catch (e) { return mal(e, 500); }
}

export async function PATCH(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; id?: string; pedido?: Pedido };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return mal(m.error, m.status);
  if (!b.id || !b.pedido) return mal('Faltan datos');
  try { return NextResponse.json(await ejecutar(m.sb, m.userId, b.id, b.pedido, 'dueno')); } catch (e) { return mal(e); }
}

export async function DELETE(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return mal(m.error, m.status);
  const { error } = await m.sb.from('estudio_docs').update({ deleted: true, updated_at: new Date().toISOString() }).eq('user_id', m.userId).eq('col', 'tareas').eq('id', q.get('id') ?? '');
  return error ? mal(error.message, 500) : NextResponse.json({ ok: true });
}
