// POST /api/clonador/variante/[vid]/voz { voiceId, voiceName?, modelo?, velocidad? }
// Genera la voz del guion completo con ElevenLabs y guarda los tiempos por
// palabra para los subtítulos.
import { NextRequest, NextResponse } from 'next/server';
import { generarVoz, getElevenKey } from '@/lib/clonador/voz';
import type { Voz } from '@/lib/clonador/tipos';
import { VARIANT_COLS, cargarVariante, err, sesion, subirBytes } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';
export const maxDuration = 120;

const MODELOS = ['eleven_multilingual_v2', 'eleven_v3', 'eleven_turbo_v2_5', 'eleven_flash_v2_5'];

export async function POST(request: NextRequest, { params }: { params: Promise<{ vid: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { vid } = await params;
  const v = await cargarVariante(s.sb, s.userId, vid);
  if (!v) return err('No encontrada', 404);
  if (!v.script?.trim()) return err('Esta variante no tiene guion hablado');
  const key = await getElevenKey(s.sb, s.userId);
  if (!key) return err('Falta la clave de ElevenLabs. Guárdala en Ajustes del clonador.');
  const b = (await request.json().catch(() => ({}))) as { voiceId?: string; voiceName?: string; modelo?: string; velocidad?: number };
  if (!b.voiceId) return err('Elige una voz');
  const modelo = MODELOS.includes(b.modelo ?? '') ? (b.modelo as string) : 'eleven_multilingual_v2';
  try {
    const g = await generarVoz(key, { texto: v.script, voiceId: b.voiceId, modelo, velocidad: b.velocidad ?? 1.1 });
    const path = `${s.userId}/clonador/voz/${vid}-${Date.now()}.mp3`;
    const url = await subirBytes(s.sb, path, g.audio, 'audio/mpeg');
    if (v.voice?.audioPath) await s.sb.storage.from('creative-videos').remove([v.voice.audioPath]).catch(() => {});
    const voice: Voz = { voiceId: b.voiceId, voiceName: b.voiceName, audioUrl: url, audioPath: path, duracion: g.duracion, palabras: g.palabras, modelo };
    const { data, error } = await s.sb.from('clon_variant').update({ voice, updated_at: new Date().toISOString() }).eq('id', vid).select(VARIANT_COLS).single();
    if (error) return err(error.message, 500);
    return NextResponse.json({ item: data });
  } catch (e) {
    return err(e instanceof Error ? e.message : 'Falló la voz', 502);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ vid: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { vid } = await params;
  const v = await cargarVariante(s.sb, s.userId, vid);
  if (!v) return err('No encontrada', 404);
  if (v.voice?.audioPath) await s.sb.storage.from('creative-videos').remove([v.voice.audioPath]).catch(() => {});
  const { data } = await s.sb.from('clon_variant').update({ voice: null, updated_at: new Date().toISOString() }).eq('id', vid).select(VARIANT_COLS).single();
  return NextResponse.json({ item: data });
}
