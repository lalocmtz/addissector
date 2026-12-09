// =============================================================================
// ElevenLabs — voz del guion con tiempos por palabra.
//
// Se usa el endpoint "with-timestamps": regresa el audio Y el segundo exacto de
// cada carácter. De ahí salen los subtítulos palabra por palabra sin adivinar
// con silencios, que era lo que desfasaba los textos.
//
// La clave vive en app_settings (elevenlabs_api_key) o en ELEVENLABS_API_KEY.
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';

export const ELEVEN_SETTING_KEY = 'elevenlabs_api_key';
const BASE = 'https://api.elevenlabs.io/v1';

export async function getElevenKey(sb: SupabaseClient, userId: string): Promise<string | null> {
  try {
    const { data } = await sb.from('app_settings').select('value').eq('user_id', userId).eq('key', ELEVEN_SETTING_KEY).maybeSingle();
    const v = typeof data?.value === 'string' ? data.value.trim() : '';
    if (v) return v;
  } catch { /* respaldo de entorno */ }
  return (process.env.ELEVENLABS_API_KEY ?? '').trim() || null;
}

export interface VozDisponible { id: string; nombre: string; etiquetas: string }

export async function listarVoces(key: string): Promise<VozDisponible[]> {
  const r = await fetch(`${BASE}/voices`, { headers: { 'xi-api-key': key }, cache: 'no-store' });
  if (!r.ok) throw new Error(`ElevenLabs respondió ${r.status} al listar voces`);
  const j = (await r.json()) as { voices?: Array<{ voice_id: string; name: string; labels?: Record<string, string> }> };
  return (j.voices ?? []).map((v) => ({
    id: v.voice_id,
    nombre: v.name,
    etiquetas: Object.values(v.labels ?? {}).filter(Boolean).join(' · '),
  }));
}

export interface VozGenerada {
  audio: Uint8Array;
  duracion: number;
  palabras: Array<{ w: string; t0: number; t1: number }>;
}

/** Junta la alineación por carácter en palabras con su inicio y fin. */
export function palabrasDeAlineacion(a: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] }): Array<{ w: string; t0: number; t1: number }> {
  const out: Array<{ w: string; t0: number; t1: number }> = [];
  let w = '';
  let t0 = 0;
  let t1 = 0;
  a.characters.forEach((c, i) => {
    if (/\s/.test(c)) {
      if (w) out.push({ w, t0, t1 });
      w = '';
      return;
    }
    if (!w) t0 = a.character_start_times_seconds[i] ?? t1;
    w += c;
    t1 = a.character_end_times_seconds[i] ?? t0;
  });
  if (w) out.push({ w, t0, t1 });
  // Las etiquetas de v3 ([sighs], [short pause]) no van en pantalla.
  return out.filter((p) => !/^\[.*\]$/.test(p.w));
}

export async function generarVoz(key: string, o: { texto: string; voiceId: string; modelo: string; velocidad: number }): Promise<VozGenerada> {
  const r = await fetch(`${BASE}/text-to-speech/${encodeURIComponent(o.voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: o.texto,
      model_id: o.modelo,
      language_code: o.modelo.includes('multilingual') || o.modelo.includes('v3') ? undefined : 'es',
      voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.2, use_speaker_boost: true, speed: Math.min(1.2, Math.max(0.7, o.velocidad)) },
    }),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`ElevenLabs respondió ${r.status}: ${t.slice(0, 300)}`);
  }
  const j = (await r.json()) as {
    audio_base64: string;
    alignment?: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } | null;
    normalized_alignment?: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } | null;
  };
  const audio = new Uint8Array(Buffer.from(j.audio_base64, 'base64'));
  const al = j.alignment ?? j.normalized_alignment;
  const palabras = al ? palabrasDeAlineacion(al) : [];
  const duracion = al?.character_end_times_seconds?.length ? al.character_end_times_seconds[al.character_end_times_seconds.length - 1] : 0;
  return { audio, duracion, palabras };
}
