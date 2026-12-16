// POST /api/cerebro/textos { brandId, origen: 'resena'|'encuesta'|'pregunta', texto, nombre? }
// Reseñas y preguntas poscompra: un texto por línea, o un CSV (toma la columna con más texto).
// El cliente manda el contenido ya leído; aquí se parte, se limpia y se guarda sin nombres.
import { NextRequest, NextResponse } from 'next/server';
import { errorClaro, marcaDeSesion } from '@/lib/cerebro/servidor';
import { parseCsv } from '@/lib/meta';
import { partirTextos } from '@/lib/cerebro/voz';
import { huella } from '@/lib/cerebro/organico';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; origen?: string; texto?: string; nombre?: string };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  if (!['resena', 'encuesta', 'pregunta'].includes(b.origen ?? '')) return NextResponse.json({ error: 'Elige si son reseñas, encuesta o preguntas.' }, { status: 400 });
  const crudo = String(b.texto ?? '').slice(0, 3_000_000);
  const textos = partirTextos(crudo, /\.csv$/i.test(b.nombre ?? '') ? parseCsv(crudo) : null).slice(0, 5000);
  if (!textos.length) return NextResponse.json({ error: 'No encontré textos que leer. Pon uno por línea o sube un CSV.' }, { status: 400 });
  const sinDatos = (t: string) => t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[correo]').replace(/\+?\d[\d\s().-]{8,}\d/g, '[teléfono]');
  let guardados = 0;
  for (let i = 0; i < textos.length; i += 500) {
    const { data, error } = await m.sb.from('voz_texto').upsert(textos.slice(i, i + 500).map((t) => ({
      user_id: m.userId, brand_id: m.brandId, origen: b.origen, alcance: 'cliente', clave: `cliente:${huella(t)}`, texto: sinDatos(t), lote: b.nombre?.slice(0, 120) ?? null, fecha: new Date().toISOString(),
    })), { onConflict: 'brand_id,clave', ignoreDuplicates: true }).select('id');
    if (error) return NextResponse.json({ error: errorClaro(error.message) }, { status: 500 });
    guardados += (data ?? []).length;
  }
  return NextResponse.json({ ok: true, leidos: textos.length, guardados });
}
