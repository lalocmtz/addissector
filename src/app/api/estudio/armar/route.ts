// =============================================================================
// Estudio — "Armar con voz": la voz de ElevenLabs cuenta la historia encima de
// las tomas (en silencio), cada toma dura lo que dura su parte de la voz, y
// opcionalmente lleva subtítulos y los textos en pantalla del guion.
//
// POST { proyectoId, voiceId, velocidad?, modelo?, subtitulos?, textos? }
//   → { id (MP4), duracion, vozId, tramos: [{id, t0, t1}], log }
// =============================================================================
import path from 'node:path';
import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { err, sesion } from '@/lib/clonador/servidor';
import { generarVoz, getElevenKey } from '@/lib/clonador/voz';
import { montar } from '@/lib/clonador/montaje';
import type { TextoPantalla, Toma, Voz } from '@/lib/clonador/tipos';
import { guardarAsset, urlAsset } from '@/lib/estudio/kie';

export const runtime = 'nodejs';
export const maxDuration = 300;

interface Beat { id: string; vo?: string; texto?: string; escena?: string }
interface Escena { id: string; beat_id?: string; titulo?: string; dur?: number; clip?: { assetId?: string; dur?: number; estado?: string } | null }
interface ClipMontaje { id: string; on?: boolean; desde?: number; hasta?: number }
interface Proyecto {
  nombre?: string;
  guion?: { beats?: Beat[]; vo?: string };
  escenas?: Escena[];
  montaje?: { clips?: ClipMontaje[] };
  voz?: { texto?: string };
}

/** Quita "Óscar:", "VO Óscar:" y las barras de diálogo para que la voz lo lea limpio. */
const limpiarVo = (t: string) => t.split('/').map((x) => x.replace(/^\s*[\p{L} .()]{1,30}:\s*/u, '').trim()).filter(Boolean).join(' ');
const palabras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));

export async function POST(req: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const b = (await req.json().catch(() => ({}))) as { proyectoId?: string; voiceId?: string; velocidad?: number; modelo?: string; subtitulos?: boolean; textos?: boolean };
  if (!b.proyectoId || !b.voiceId) return err('Falta el proyecto o la voz');
  const eleven = await getElevenKey(s.sb, s.userId);
  if (!eleven) return err('Falta la clave de ElevenLabs (Clonador → Claves).');
  const { data: fila } = await s.sb.from('estudio_docs').select('data').eq('user_id', s.userId).eq('col', 'proyectos').eq('id', b.proyectoId).maybeSingle();
  const p = (fila?.data ?? null) as Proyecto | null;
  if (!p) return err('Proyecto no encontrado', 404);

  // Tomas en el orden del montaje (o del storyboard), solo las que tienen clip.
  const escenas = new Map((p.escenas ?? []).map((e) => [e.id, e]));
  const orden: ClipMontaje[] = p.montaje?.clips?.length ? p.montaje.clips.filter((c) => c.on !== false) : (p.escenas ?? []).map((e) => ({ id: e.id }));
  const beats = new Map((p.guion?.beats ?? []).map((x) => [x.id, x]));
  const items = orden.map((c) => {
    const e = escenas.get(c.id);
    if (!e?.clip?.assetId || e.clip.estado === 'error') return null;
    const beat = e.beat_id ? beats.get(e.beat_id) : undefined;
    const largo = Number(e.clip.dur || e.dur || 4);
    const desde = Math.max(0, Number(c.desde) || 0);
    const hasta = Number(c.hasta) > desde ? Number(c.hasta) : largo;
    return { id: c.id, assetId: e.clip.assetId, desde, dur: Math.max(0.8, hasta - desde), vo: limpiarVo(beat?.vo ?? ''), texto: (beat?.texto ?? '').trim() };
  }).filter((x): x is NonNullable<typeof x> => !!x);
  if (!items.length) return err('No hay tomas animadas en el montaje');

  // Texto de la voz: el que escribiste en la pestaña de voz, o lo que dice cada toma en orden.
  const porToma = items.map((x) => x.vo).filter(Boolean).join(' ');
  const textoVoz = (p.voz?.texto ?? '').trim() || porToma || limpiarVo(p.guion?.vo ?? '');
  if (!textoVoz) return err('El guion no tiene texto de voz');

  // La voz se guarda por texto+voz+velocidad: si el montaje falla y se reintenta,
  // no se vuelve a pagar ElevenLabs.
  const modelo = b.modelo || 'eleven_multilingual_v2';
  const velocidad = Number(b.velocidad) || 1;
  const clave = createHash('sha1').update([textoVoz, b.voiceId, modelo, velocidad].join('|')).digest('hex').slice(0, 24);
  const { data: cache } = await s.sb.from('estudio_docs').select('data').eq('user_id', s.userId).eq('col', 'voz_cache').eq('id', clave).maybeSingle();
  let g: { duracion: number; palabras: Voz['palabras'] };
  let vozAssetId: string;
  const c = cache?.data as { assetId?: string; duracion?: number; palabras?: Voz['palabras'] } | null;
  if (c?.assetId && c.palabras?.length) {
    g = { duracion: Number(c.duracion) || 0, palabras: c.palabras };
    vozAssetId = c.assetId;
  } else {
    let gen;
    try {
      gen = await generarVoz(eleven, { texto: textoVoz, voiceId: b.voiceId, modelo, velocidad });
    } catch (e) {
      return err(e instanceof Error ? e.message : 'ElevenLabs falló', 502);
    }
    const vozAsset = await guardarAsset(s.sb, s.userId, gen.audio, 'audio/mpeg');
    g = { duracion: gen.duracion, palabras: gen.palabras };
    vozAssetId = vozAsset.id;
    await s.sb.from('estudio_docs').upsert({ user_id: s.userId, col: 'voz_cache', id: clave, data: { assetId: vozAssetId, duracion: gen.duracion, palabras: gen.palabras, fecha: Date.now() }, deleted: false, updated_at: new Date().toISOString() }).then(() => null, () => null);
  }

  // Cada toma dura lo que dura su parte de la voz (si la voz salió de las tomas).
  const usaTomas = !(p.voz?.texto ?? '').trim() && !!porToma;
  let cursor = 0;
  const tomas: Toma[] = items.map((x) => {
    let dur = x.dur;
    if (usaTomas && x.vo) {
      const n = palabras(x.vo).length;
      const a = g.palabras[cursor];
      const z = g.palabras[Math.min(g.palabras.length - 1, cursor + n - 1)];
      const sig = g.palabras[cursor + n];
      if (a && z) dur = Math.max(0.8, (sig ? sig.t0 : z.t1 + 0.3) - a.t0);
      cursor += n;
    }
    return { id: x.id, dur, desc: '', prompt: '', fuente: 'ia', estado: 'listo', clipUrl: urlAsset(s.sb, x.assetId), desde: x.desde };
  });
  const voz: Voz = { voiceId: b.voiceId, voiceName: undefined, audioUrl: urlAsset(s.sb, vozAssetId), audioPath: '', duracion: g.duracion, palabras: g.palabras, modelo };

  // Tiempos finales (montar estira todo para cubrir la voz).
  const base = tomas.reduce((t, x) => t + x.dur, 0);
  const factor = g.duracion ? (g.duracion + 0.4) / base : 1;
  let t = 0;
  const tramos = tomas.map((x) => { const d = Math.max(0.8, x.dur * factor); const r = { id: x.id, t0: t, t1: t + d }; t += d; return r; });
  const overlays: TextoPantalla[] = b.textos
    ? items.flatMap((x, i): TextoPantalla[] => (x.texto ? [{ t0: tramos[i].t0, t1: tramos[i].t1, texto: x.texto, lugar: 'arriba' }] : []))
    : [];

  try {
    const r = await montar({ tomas, voz, overlays, subtitulos: b.subtitulos !== false, fontsDir: path.join(process.cwd(), 'assets', 'fonts') });
    const final = await guardarAsset(s.sb, s.userId, r.bytes, 'video/mp4');
    return NextResponse.json({ id: final.id, duracion: Math.round(r.duracion * 10) / 10, vozId: vozAssetId, tramos, log: r.log });
  } catch (e) {
    return err(e instanceof Error ? e.message : 'No se pudo armar el video', 500);
  }
}
