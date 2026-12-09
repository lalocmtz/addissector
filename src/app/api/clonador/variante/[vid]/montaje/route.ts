// POST /api/clonador/variante/[vid]/montaje { subtitulos? } — junta las tomas,
// la voz y los textos en un MP4 9:16 y lo guarda en el bucket.
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { montar } from '@/lib/clonador/montaje';
import { VARIANT_COLS, cargarVariante, err, sesion, subirBytes } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(request: NextRequest, { params }: { params: Promise<{ vid: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { vid } = await params;
  const v = await cargarVariante(s.sb, s.userId, vid);
  if (!v) return err('No encontrada', 404);
  const faltan = v.shots.filter((t) => !t.clipUrl);
  if (faltan.length) return err(`Faltan ${faltan.length} toma(s): ${faltan.map((t) => t.desc).slice(0, 3).join(' · ')}`);
  const b = (await request.json().catch(() => ({}))) as { subtitulos?: boolean };
  try {
    const r = await montar({
      tomas: v.shots,
      voz: v.voice,
      overlays: v.overlays,
      subtitulos: b.subtitulos !== false,
      fontsDir: path.join(process.cwd(), 'assets', 'fonts'),
    });
    const nombre = (v.code ?? vid).replace(/[^A-Za-z0-9_-]/g, '');
    const p = `${s.userId}/clonador/final/${nombre}-${Date.now()}.mp4`;
    const url = await subirBytes(s.sb, p, r.bytes, 'video/mp4');
    if (v.final_path) await s.sb.storage.from('creative-videos').remove([v.final_path]).catch(() => {});
    const { data, error } = await s.sb.from('clon_variant')
      .update({ final_path: p, final_url: url, status: v.status === 'publicado' ? 'publicado' : 'listo', updated_at: new Date().toISOString() })
      .eq('id', vid).select(VARIANT_COLS).single();
    if (error) return err(error.message, 500);
    return NextResponse.json({ item: data, log: r.log });
  } catch (e) {
    return err(e instanceof Error ? e.message : 'Falló el montaje', 502);
  }
}
