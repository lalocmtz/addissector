// POST /api/tareas/clonar { brandId, path, nombre, duracion, tomas:[{a,b}], variantes?, pedido?, editor?, entrega?, nota? }
// El navegador ya subió el video y midió los cortes. Regresa la tarea lista.
import { NextRequest, NextResponse } from 'next/server';
import { fichaMarca } from '@/lib/cerebro/ficha';
import { ganadoresDe } from '@/lib/cerebro/ganadores';
import { leccionesDe } from '@/lib/cerebro/lecciones';
import { errorClaro, marcaDeSesion } from '@/lib/cerebro/servidor';
import { getGeminiKey } from '@/lib/gemini';
import { escribir, mirar } from '@/lib/tareas/clonar';
import { crearTarea, nuevoToken } from '@/lib/tareas/servidor';
import { red, type Tarea } from '@/lib/tareas/tipos';

export const runtime = 'nodejs';
export const maxDuration = 300;
const mal = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; path?: string; nombre?: string; duracion?: number; tomas?: { a: number; b: number }[]; variantes?: number; pedido?: string; editor?: string; entrega?: string; nota?: string };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return mal(m.error, m.status);
  if (!/^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i.test(b.path ?? '')) return mal('Falta el video.');
  const tomas = (Array.isArray(b.tomas) ? b.tomas : []).map((t) => ({ a: red(Number(t?.a)), b: red(Number(t?.b)) }));
  if (!tomas.length || tomas.length > 120 || tomas.some((t, i) => !(t.b > t.a) || (i > 0 && t.a < tomas[i - 1].b - 0.05))) return mal('No pude medir los cortes de este video.');
  const apiKey = await getGeminiKey(m.sb, m.userId);
  if (!apiKey) return mal('Falta la clave de Gemini: guárdala en Meta → Barrido.');
  try {
    const [{ data: blob, error }, ficha, { data: marca }, ganadores, perdio] = await Promise.all([
      m.sb.storage.from('creative-videos').download(b.path!), fichaMarca(m.sb, m.userId, m.brandId, ['miedos']),
      m.sb.from('brands').select('name').eq('id', m.brandId).maybeSingle(),
      ganadoresDe(m.sb, m.brandId), leccionesDe(m.sb, m.userId, m.brandId, 'evitar', 8),
    ]);
    if (error || !blob) throw new Error('No encontré el video subido.');
    if (blob.size > 100 * 1024 * 1024) throw new Error('El video pasa de 100 MB.');
    const nombre = String(b.nombre ?? 'Video').slice(0, 160);
    const visto = await mirar({ bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || 'video/mp4', apiKey, nombre, tomas });
    const e = await escribir({ ficha, ganadores, evitar: perdio.map((l) => `- ${l.text.slice(0, 260)}${l.evidence ? ` (${l.evidence})` : ''}`).join('\n'), marca: String(marca?.name ?? ''), tomas, visto, variantes: Math.min(8, Math.max(1, Math.round(Number(b.variantes) || 5))), pedido: String(b.pedido ?? '').slice(0, 1000), id: () => crypto.randomUUID() });
    const t: Tarea = {
      id: crypto.randomUUID(), brand_id: m.brandId, marca: String(marca?.name ?? ''), creative_id: '', titulo: e.titulo, estado: 'por_hacer',
      editor: String(b.editor ?? '').trim().slice(0, 80), entrega: /^\d{4}-\d\d-\d\d$/.test(b.entrega ?? '') ? b.entrega! : '', nota: String(b.nota ?? '').trim().slice(0, 2000),
      duracion_s: tomas[tomas.length - 1].b, referencia_url: m.sb.storage.from('creative-videos').getPublicUrl(b.path!).data.publicUrl, referencia_nombre: nombre,
      subtitulos: visto.subtitulos, audio: visto.audio, tomas: e.tomas, variantes: e.variantes, hechas: [], entregas: [], comentarios: [],
      token: nuevoToken(), link_activo: true, creada: new Date().toISOString(),
    };
    await crearTarea(m.sb, m.userId, t);
    return NextResponse.json({ id: t.id });
  } catch (e) { return mal(errorClaro(e instanceof Error ? e.message : 'No pude armar la tarea'), 502); }
}
