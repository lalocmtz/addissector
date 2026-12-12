// =============================================================================
// Montaje del clonador (FFmpeg en el servidor).
//
// Junta las tomas en orden, las ajusta a 1080x1920, les da la duración que pide
// el guion (o la de la voz, si hay voz), quema los textos y los subtítulos
// palabra por palabra, normaliza la voz a -14 LUFS y entrega UN MP4 listo para
// subir. Sin streaming hacia el navegador: el archivo se escribe en el bucket
// y el usuario lo descarga de ahí, así nunca choca con el límite de 20 MB que
// tumbaba la exportación del Estudio.
// =============================================================================

import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm, readdir, stat, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import type { TextoPantalla, Toma, Voz } from './tipos';

const W = 1080;
const H = 1920;
const FPS = 30;
const FUENTE = 'Montserrat ExtraBold';

function ffmpeg(args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const bin = ffmpegPath as unknown as string | null;
    if (!bin) return reject(new Error('FFmpeg no está disponible en el servidor'));
    const p = spawn(bin, ['-hide_banner', '-y', ...args], { cwd });
    let err = '';
    p.stderr.on('data', (d) => { err += d.toString(); if (err.length > 200_000) err = err.slice(-100_000); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(err) : reject(new Error(`FFmpeg falló (${code}): ${err.slice(-1200)}`))));
  });
}

/** Duración de un archivo leyendo la cabecera que imprime ffmpeg -i. */
async function duracionDe(archivo: string, cwd: string): Promise<number> {
  const out = await new Promise<string>((resolve) => {
    const p = spawn(ffmpegPath as unknown as string, ['-hide_banner', '-i', archivo], { cwd });
    let e = '';
    p.stderr.on('data', (d) => { e += d.toString(); });
    p.on('close', () => resolve(e));
    p.on('error', () => resolve(e));
  });
  const m = out.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

// ---------------------------------------------------------------------------
// Disco temporal. En Vercel /tmp mide ~512 MB y sobrevive entre invocaciones de
// la misma instancia: si una llamada se corta por tiempo (300 s), su carpeta
// nunca se borra y la siguiente se queda sin espacio ("No space left on
// device"). Antes de cada montaje se borran las carpetas nuestras de más de
// 6 min (ninguna invocación viva dura tanto) y se libera cada archivo en cuanto
// deja de servir.
// ---------------------------------------------------------------------------

const PREFIJOS = /^(clon|cuadro|exacto|mezcla|jpg|unir)-/;

async function limpiarTmpViejo(): Promise<void> {
  const raiz = tmpdir();
  const ahora = Date.now();
  const nombres = await readdir(raiz).catch(() => [] as string[]);
  await Promise.all(nombres.filter((n) => PREFIJOS.test(n)).map(async (n) => {
    const ruta = path.join(raiz, n);
    const st = await stat(ruta).catch(() => null);
    if (st && ahora - st.mtimeMs > 6 * 60_000) await rm(ruta, { recursive: true, force: true }).catch(() => {});
  }));
}

/** MB libres en /tmp (o null si no se puede saber). */
async function mbLibres(): Promise<number | null> {
  try { const s = await statfs(tmpdir()); return Math.round((s.bavail * s.bsize) / 1048576); } catch { return null; }
}

async function carpetaTemporal(prefijo: string): Promise<string> {
  await limpiarTmpViejo();
  return mkdtemp(path.join(tmpdir(), prefijo));
}

const borrar = (dir: string, ...archivos: string[]) => Promise.all(archivos.map((a) => rm(path.join(dir, a), { force: true }).catch(() => {})));

/** Corre tareas con un máximo de n a la vez. */
async function enPool(tareas: (() => Promise<unknown>)[], n: number): Promise<void> {
  let i = 0;
  const trabajador = async () => { while (i < tareas.length) { const k = i++; await tareas[k](); } };
  await Promise.all(Array.from({ length: Math.min(n, tareas.length) }, trabajador));
}

async function bajar(url: string, destino: string): Promise<void> {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`No se pudo descargar ${url.slice(0, 80)}… (${r.status})`);
  await writeFile(destino, new Uint8Array(await r.arrayBuffer()));
}

// ---------------------------------------------------------------------------
// Subtítulos y textos (ASS)
// ---------------------------------------------------------------------------

const tiempo = (s: number): string => {
  const t = Math.max(0, s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = (t % 60).toFixed(2).padStart(5, '0');
  return `${h}:${String(m).padStart(2, '0')}:${sec}`;
};
const limpiar = (s: string) => s.replace(/[{}\\]/g, '').replace(/\n/g, ' ').trim();

/** Grupos de hasta 3 palabras; corta en puntuación para que se lean como frase. */
export function bloquesSubtitulo(palabras: Voz['palabras']): Array<{ t0: number; t1: number; texto: string }> {
  const out: Array<{ t0: number; t1: number; texto: string }> = [];
  let grupo: Voz['palabras'] = [];
  const cerrar = () => {
    if (!grupo.length) return;
    out.push({ t0: grupo[0].t0, t1: grupo[grupo.length - 1].t1, texto: grupo.map((p) => p.w).join(' ') });
    grupo = [];
  };
  for (const p of palabras) {
    grupo.push(p);
    if (grupo.length >= 3 || /[.,;:?¿!¡…]$/.test(p.w)) cerrar();
  }
  cerrar();
  // Que cada bloque dure hasta que entra el siguiente: sin parpadeos.
  return out.map((b, i) => ({ ...b, t1: Math.max(b.t1, Math.min(out[i + 1]?.t0 ?? b.t1 + 0.3, b.t1 + 0.6)) }));
}

export function armarAss(o: { overlays: TextoPantalla[]; subtitulos: Array<{ t0: number; t1: number; texto: string }> }): string {
  // Colores ASS: &HAABBGGRR. Naranja #FF6A00 → &H00006AFF.
  const cab = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Arriba,${FUENTE},84,&H00000000,&H00000000,&H00FFFFFF,&H00FFFFFF,1,0,0,0,100,100,0,0,3,18,0,8,90,90,250,1
Style: Medio,${FUENTE},68,&H00000000,&H00000000,&H00FFFFFF,&H00FFFFFF,1,0,0,0,100,100,0,0,3,14,0,8,90,90,560,1
Style: Cta,${FUENTE},70,&H00FFFFFF,&H00FFFFFF,&H00006AFF,&H00006AFF,1,0,0,0,100,100,0,0,3,20,0,2,90,90,640,1
Style: Sub,${FUENTE},80,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,7,0,2,90,90,500,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const estilo = (l: TextoPantalla['lugar']) => (l === 'arriba' ? 'Arriba' : l === 'cta' ? 'Cta' : 'Medio');
  const lineas: string[] = [];
  for (const o2 of o.overlays) {
    if (!o2.texto?.trim()) continue;
    lineas.push(`Dialogue: 1,${tiempo(o2.t0)},${tiempo(o2.t1)},${estilo(o2.lugar)},,0,0,0,,${limpiar(o2.texto)}`);
  }
  for (const s of o.subtitulos) {
    // Entra con un pequeño "pop" (100 → 108 → 100 % en 0.1 s).
    lineas.push(`Dialogue: 0,${tiempo(s.t0)},${tiempo(s.t1)},Sub,,0,0,0,,{\\fscx92\\fscy92\\t(0,90,\\fscx100\\fscy100)}${limpiar(s.texto)}`);
  }
  return cab + lineas.join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// Montaje
// ---------------------------------------------------------------------------

export interface ResultadoMontaje { bytes: Uint8Array; duracion: number; log: string[] }

// Un solo montaje a la vez por instancia: con Fluid Compute varias llamadas
// comparten la misma memoria, y 2-3 montajes 1080x1920 en paralelo la agotaban
// ("instance was killed because it ran out of available memory").
let turno: Promise<unknown> = Promise.resolve();
function enFila<T>(fn: () => Promise<T>): Promise<T> {
  const r = turno.then(fn, fn);
  turno = r.catch(() => {});
  return r;
}

export function montar(o: Parameters<typeof montarAhora>[0]): Promise<ResultadoMontaje> {
  return enFila(() => montarAhora(o));
}

async function montarAhora(o: {
  tomas: Toma[];
  voz: Voz | null;
  overlays: TextoPantalla[];
  subtitulos: boolean;
  fontsDir: string;
}): Promise<ResultadoMontaje> {
  const tomas = o.tomas.filter((t) => t.clipUrl);
  if (!tomas.length) throw new Error('No hay tomas listas para montar');
  const dir = await carpetaTemporal('clon-');
  const log: string[] = [];
  try {
    const libres = await mbLibres();
    if (libres !== null) log.push(`Disco libre ${libres} MB`);
    if (libres !== null && libres < 150) throw new Error(`El servidor tiene solo ${libres} MB libres en disco; vuelve a intentar en un minuto.`);
    // Duraciones: las del guion, estiradas o encogidas para cubrir la voz.
    const base = tomas.reduce((s, t) => s + t.dur, 0);
    const meta = o.voz?.duracion ? o.voz.duracion + 0.4 : base;
    const factor = meta / base;
    const durs = tomas.map((t) => Math.max(0.8, t.dur * factor));
    if (Math.abs(factor - 1) > 0.02) log.push(`Duraciones ajustadas ×${factor.toFixed(2)} para cubrir ${meta.toFixed(1)} s`);

    // Bajar todo en paralelo y codificar los segmentos de 3 en 3: en serie, un
    // reel de 27 tomas pasaba de los 300 s que da Vercel.
    const t0 = Date.now();
    await enPool(tomas.map((t, i) => () => bajar(t.clipUrl as string, path.join(dir, `in${i}.mp4`))), 8);
    log.push(`Descarga ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    const segmentos: string[] = tomas.map((_, i) => `seg${i}.mp4`);
    const t1 = Date.now();
    await enPool(tomas.map((t, i) => async () => {
      const src = `in${i}.mp4`;
      const desde = Math.max(0, t.desde ?? 0);
      const largo = Math.max(0, (await duracionDe(src, dir)) - desde);
      const d = durs[i];
      const filtros = [`scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`, `fps=${FPS}`, 'setsar=1'];
      if (largo > 0 && largo < d) {
        const lento = Math.min(d / largo, 1.25);
        filtros.push(`setpts=${lento.toFixed(3)}*PTS`);
        if (largo * lento < d) filtros.push(`tpad=stop_mode=clone:stop_duration=${(d - largo * lento + 0.1).toFixed(2)}`);
      }
      // Segmento intermedio: rápido y calidad alta. ultrafast/crf 17 pesaba ~10 Mbps y llenaba /tmp.
      await ffmpeg([...(desde > 0 ? ['-ss', desde.toFixed(2)] : []), '-i', src, '-an', '-vf', filtros.join(','), '-t', d.toFixed(3), '-c:v', 'libx264', '-preset', 'superfast', '-crf', '19', '-threads', '2', '-pix_fmt', 'yuv420p', segmentos[i]], dir);
      await borrar(dir, src);
    }), 3);
    log.push(`Segmentos ${((Date.now() - t1) / 1000).toFixed(0)} s`);

    await writeFile(path.join(dir, 'lista.txt'), segmentos.map((s) => `file '${s}'`).join('\n'));
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', 'lista.txt', '-c', 'copy', 'cuerpo.mp4'], dir);
    await borrar(dir, ...segmentos);
    const total = durs.reduce((s, d) => s + d, 0);

    const subs = o.subtitulos && o.voz?.palabras?.length ? bloquesSubtitulo(o.voz.palabras) : [];
    await writeFile(path.join(dir, 'textos.ass'), armarAss({ overlays: o.overlays, subtitulos: subs }));

    const args = ['-i', 'cuerpo.mp4'];
    if (o.voz?.audioUrl) {
      await bajar(o.voz.audioUrl, path.join(dir, 'voz.mp3'));
      args.push('-i', 'voz.mp3');
    } else {
      args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
    }
    const fonts = o.fontsDir.replace(/\\/g, '/').replace(/:/g, '\\:');
    args.push(
      '-filter_complex', `[0:v]ass=textos.ass:fontsdir=${fonts}[v];[1:a]${o.voz ? 'loudnorm=I=-14:TP=-2:LRA=11,' : ''}apad[a]`,
      '-map', '[v]', '-map', '[a]',
      '-t', total.toFixed(3),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-threads', '4', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '44100',
      '-movflags', '+faststart',
      'final.mp4',
    );
    const t2 = Date.now();
    await ffmpeg(args, dir);
    log.push(`Render final ${((Date.now() - t2) / 1000).toFixed(0)} s`);
    const bytes = new Uint8Array(await readFile(path.join(dir, 'final.mp4')));
    log.push(`${tomas.length} tomas · ${total.toFixed(1)} s · ${(bytes.byteLength / 1048576).toFixed(1)} MB`);
    return { bytes, duracion: total, log };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Cuadro de referencia: la foto del video original de la que sale la persona
// nueva (misma escena, mismo encuadre, mismo producto en mano).
// ---------------------------------------------------------------------------

export async function sacarCuadro(videoUrl: string, segundo: number): Promise<Uint8Array> {
  const dir = await carpetaTemporal('cuadro-');
  try {
    await bajar(videoUrl, path.join(dir, 'ref'));
    const largo = await duracionDe('ref', dir);
    const t = Math.max(0, Math.min(segundo, largo > 0.5 ? largo - 0.3 : 0));
    await ffmpeg(['-ss', t.toFixed(2), '-i', 'ref', '-frames:v', '1', '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-q:v', '2', 'cuadro.jpg'], dir);
    return new Uint8Array(await readFile(path.join(dir, 'cuadro.jpg')));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Clonar exacto
// ---------------------------------------------------------------------------

/**
 * Deja el video original listo para clonar: MP4 de máximo 30 s (lo que acepta
 * Kling Motion Control), su audio en MP3 (para cambiarle la voz) y el primer
 * cuadro (de ahí salen las personas nuevas, en la misma pose y escena).
 */
export async function prepararReferencia(videoUrl: string): Promise<{ mp4: Uint8Array; mp3: Uint8Array | null; frame0: Uint8Array; duracion: number }> {
  const dir = await carpetaTemporal('exacto-');
  try {
    await bajar(videoUrl, path.join(dir, 'ref'));
    const largo = await duracionDe('ref', dir);
    const dur = Math.max(3, Math.min(30, largo || 30));
    await ffmpeg(['-i', 'ref', '-t', dur.toFixed(2), '-vf', 'scale=-2:min(1920\\,ih)', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', 'ref.mp4'], dir);
    await ffmpeg(['-ss', '0.10', '-i', 'ref.mp4', '-frames:v', '1', '-q:v', '2', 'frame0.jpg'], dir);
    let mp3: Uint8Array | null = null;
    try {
      await ffmpeg(['-i', 'ref.mp4', '-vn', '-ac', '1', '-ar', '44100', '-b:a', '128k', 'audio.mp3'], dir);
      mp3 = new Uint8Array(await readFile(path.join(dir, 'audio.mp3')));
    } catch { mp3 = null; /* video sin audio */ }
    return {
      mp4: new Uint8Array(await readFile(path.join(dir, 'ref.mp4'))),
      mp3,
      frame0: new Uint8Array(await readFile(path.join(dir, 'frame0.jpg'))),
      duracion: await duracionDe('ref.mp4', dir),
    };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Video clonado + voz nueva → MP4 9:16 final. Sin audio nuevo, deja el del video. */
export async function mezclarAudio(videoUrl: string, audioUrl: string | null): Promise<Uint8Array> {
  const dir = await carpetaTemporal('mezcla-');
  try {
    await bajar(videoUrl, path.join(dir, 'v'));
    const vf = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS},format=yuv420p`;
    if (audioUrl) {
      await bajar(audioUrl, path.join(dir, 'a'));
      await ffmpeg(['-i', 'v', '-i', 'a', '-map', '0:v:0', '-map', '1:a:0', '-vf', vf, '-af', 'loudnorm=I=-14:TP=-2:LRA=11',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', 'final.mp4'], dir);
    } else {
      await ffmpeg(['-i', 'v', '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-movflags', '+faststart', 'final.mp4'], dir);
    }
    return new Uint8Array(await readFile(path.join(dir, 'final.mp4')));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Estudio de Anuncios IA (en AdDissector)
// ---------------------------------------------------------------------------

/** PNG/WebP pesados de KIE → JPEG de alta calidad (≈10× más ligero). */
export async function aJpeg(bytes: Uint8Array, max = 2048): Promise<Uint8Array> {
  const dir = await carpetaTemporal('jpg-');
  try {
    await writeFile(path.join(dir, 'in'), bytes);
    await ffmpeg(['-i', 'in', '-vf', `scale='min(${max},iw)':'min(${max},ih)':force_original_aspect_ratio=decrease`, '-q:v', '2', 'out.jpg'], dir);
    return new Uint8Array(await readFile(path.join(dir, 'out.jpg')));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Une tomas con sus cortes en un solo MP4 vertical (el "unir_clips" del Estudio). */
export async function unirClips(o: {
  urls: string[]; cortes: Array<{ desde?: number; hasta?: number }>; ancho: number; alto: number; fps: number; audio: 'mantener' | 'quitar' | string;
}): Promise<{ bytes: Uint8Array; duracion: number }> {
  const dir = await carpetaTemporal('unir-');
  try {
    const vf = `scale=${o.ancho}:${o.alto}:force_original_aspect_ratio=increase,crop=${o.ancho}:${o.alto},fps=${o.fps},setsar=1,format=yuv420p`;
    const lista: string[] = [];
    for (let i = 0; i < o.urls.length; i++) {
      await bajar(o.urls[i], path.join(dir, `c${i}`));
      const c = o.cortes[i] ?? {};
      const desde = Math.max(0, Number(c.desde) || 0);
      const hasta = Number(c.hasta) || 0;
      const corte = ['-ss', desde.toFixed(2)];
      const largo = hasta > desde ? ['-t', (hasta - desde).toFixed(2)] : [];
      const conAudio = o.audio !== 'quitar' && /Audio:/.test(await new Promise<string>((res) => {
        const p = spawn(ffmpegPath as unknown as string, ['-hide_banner', '-i', `c${i}`], { cwd: dir });
        let e = ''; p.stderr.on('data', (d) => { e += d.toString(); }); p.on('close', () => res(e)); p.on('error', () => res(e));
      }));
      const audio = conAudio
        ? ['-map', '0:v:0', '-map', '0:a:0', '-c:a', 'aac', '-ar', '44100', '-ac', '2']
        : ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-map', '0:v:0', '-map', '1:a:0', '-shortest', '-c:a', 'aac'];
      await ffmpeg([...corte, '-i', `c${i}`, ...audio, ...largo, '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', `s${i}.mp4`], dir);
      lista.push(`file 's${i}.mp4'`);
    }
    await writeFile(path.join(dir, 'lista.txt'), lista.join('\n'));
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', 'lista.txt', '-c', 'copy', '-movflags', '+faststart', 'final.mp4'], dir);
    return { bytes: new Uint8Array(await readFile(path.join(dir, 'final.mp4'))), duracion: Math.round((await duracionDe('final.mp4', dir)) * 10) / 10 };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
