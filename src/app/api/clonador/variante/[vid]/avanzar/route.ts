// =============================================================================
// POST /api/clonador/variante/[vid]/avanzar { reintentar?, otraPersona? }
//
// Da UN paso de la producción automática de la variante y regresa cómo quedó:
//   imagen  → la persona nueva en la escena del original (Kie, Nano Banana)
//   voz     → el guion con voz de ElevenLabs (tiempos por palabra)
//   video   → la persona dice el guion, labios sincronizados (Kie, Kling Avatar)
//   montaje → 9:16 con texto del hook y subtítulos → MP4 en el bucket
// La pantalla lo llama en bucle mientras la variante no esté lista.
// =============================================================================
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { crearImagen, estadoImagen, getKieKey } from '@/lib/kie';
import { costoImagen, costoVideo, crearAvatar, estadoAvatar, otraPersona, otroLugar, promptAvatar, promptPersona } from '@/lib/clonador/avatar';
import { generarVoz, getElevenKey, listarVoces } from '@/lib/clonador/voz';
import { mezclarAudio, montar } from '@/lib/clonador/montaje';
import { USD_MOTION_POR_SEGUNDO, cambiarVoz, crearMotion } from '@/lib/clonador/exacto';
import type { Pipeline, Variante, Voz } from '@/lib/clonador/tipos';
import { VARIANT_COLS, cargarTrabajo, cargarVariante, err, sesion, subirBytes } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';
export const maxDuration = 300;

/** Voz del mismo género que la persona, de preferencia con acento latino; varía entre variantes. */
async function elegirVoz(key: string, genero: 'mujer' | 'hombre', posicion: number): Promise<{ id: string; nombre: string }> {
  const voces = await listarVoces(key);
  if (!voces.length) throw new Error('Tu cuenta de ElevenLabs no tiene voces');
  const quiere = genero === 'mujer' ? /\bfemale\b|mujer|femenin/i : /(^|[^e])\bmale\b|hombre|masculin/i;
  const delGenero = voces.filter((v) => quiere.test(` ${v.etiquetas} `));
  const pool = delGenero.length ? delGenero : voces;
  const latinas = pool.filter((v) => /mexic|latin|spanish|español|castellano/i.test(`${v.etiquetas} ${v.nombre}`));
  const lista = latinas.length ? latinas : pool;
  const v = lista[posicion % lista.length];
  return { id: v.id, nombre: v.nombre };
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ vid: string }> }) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const { vid } = await params;
  const v = await cargarVariante(s.sb, s.userId, vid);
  if (!v || !v.pipeline) return err('Variante no encontrada', 404);
  const job = await cargarTrabajo(s.sb, s.userId, v.job_id);
  if (!job) return err('Video no encontrado', 404);
  const b = (await request.json().catch(() => ({}))) as { reintentar?: boolean; otraPersona?: boolean };

  const p: Pipeline = { ...v.pipeline };
  const cambios: Record<string, unknown> = {};

  if (b.otraPersona) {
    Object.assign(p, { paso: 'imagen', imagenTask: null, imagenUrl: null, videoTask: null, videoUrl: null, error: null });
    const nueva = otraPersona(p.genero, p.personaPrompt);
    const lugar = otroLugar(p.entornoPrompt);
    p.personaPrompt = nueva.en;
    p.entornoPrompt = lugar.en;
    Object.assign(cambios, { avatar: `${nueva.es} · ${lugar.es}`, final_url: null, final_path: null, status: 'guion' });
  } else if (b.reintentar) {
    if (p.paso === 'imagen') p.imagenTask = null;
    if (p.paso === 'video') p.videoTask = null;
    p.error = null;
  }

  const guardar = async (): Promise<Variante> => {
    const { data, error } = await s.sb.from('clon_variant')
      .update({ ...cambios, pipeline: p, updated_at: new Date().toISOString() })
      .eq('id', vid).select(VARIANT_COLS).single();
    if (error) throw new Error(error.message);
    return data as Variante;
  };

  if (p.error || p.paso === 'listo' || p.paso === 'fallo') {
    return NextResponse.json({ item: await guardar() });
  }

  // Clonar exacto: voz cambiada del audio original → movimiento del original con la persona nueva → mezcla.
  async function pasoExacto(): Promise<void> {
    const ex = job!.exacto;
    if (!ex) throw new Error('El video no está preparado para clonar');
    if (p.paso === 'voz') {
      const eleven = await getElevenKey(s!.sb, s!.userId);
      if (!eleven) throw new Error('Falta la clave de ElevenLabs (botón Claves).');
      if (!ex.audioUrl) { p.paso = 'video'; return; }
      const voz = await elegirVoz(eleven, p.genero, v!.position);
      const r = await fetch(ex.audioUrl, { cache: 'no-store' });
      if (!r.ok) throw new Error('No se pudo leer el audio original');
      const audio = await cambiarVoz(eleven, voz.id, new Uint8Array(await r.arrayBuffer()));
      const audioPath = `${s!.userId}/clonador/voz/${vid}-${Date.now()}.mp3`;
      const audioUrl = await subirBytes(s!.sb, audioPath, audio, 'audio/mpeg');
      const nueva: Voz = { voiceId: voz.id, voiceName: voz.nombre, audioUrl, audioPath, duracion: ex.duracion, palabras: [], modelo: 'eleven_multilingual_sts_v2' };
      cambios.voice = nueva;
      p.costo = { ...p.costo, vozCaracteres: (p.costo?.vozCaracteres ?? 0) + Math.round(ex.duracion * 15) };
      p.paso = 'video';
    } else if (p.paso === 'video') {
      const kie = await getKieKey(s!.sb, s!.userId);
      if (!kie) throw new Error('Falta la clave de Kie.ai (botón Claves).');
      if (!p.imagenUrl) throw new Error('Falta la foto de la persona');
      if (!p.videoTask) {
        const t = await crearMotion(kie, { imageUrl: p.imagenUrl, videoUrl: ex.refUrl });
        p.videoTask = t.taskId;
        p.videoModel = t.model;
      } else {
        const e = await estadoAvatar(kie, p.videoTask);
        if (e.estado === 'listo') {
          p.videoUrl = e.urls[0];
          p.costo = { ...p.costo, videoUsd: Math.round(((p.costo?.videoUsd ?? 0) + ex.duracion * USD_MOTION_POR_SEGUNDO) * 100) / 100 };
          p.paso = 'montaje';
        } else if (e.estado === 'fallo') {
          throw new Error(`El clon falló en Kie: ${e.error ?? 'sin detalle'}`);
        }
      }
    } else if (p.paso === 'montaje') {
      if (!p.videoUrl) throw new Error('Falta el video');
      const voz = (cambios.voice as Voz | undefined) ?? v!.voice;
      const bytes = await mezclarAudio(p.videoUrl, voz?.audioUrl ?? null);
      const finalPath = `${s!.userId}/clonador/final/${v!.code ?? vid}-${Date.now()}.mp4`;
      cambios.final_url = await subirBytes(s!.sb, finalPath, bytes, 'video/mp4');
      cambios.final_path = finalPath;
      cambios.status = 'listo';
      p.paso = 'listo';
    } else if (p.paso === 'imagen') {
      p.paso = 'voz';
    }
  }

  try {
    if (p.modo === 'exacto') {
      await pasoExacto();
    } else if (p.paso === 'imagen') {
      if (!p.personaPrompt) {
        p.imagenUrl = job.frame_url;
        p.paso = 'voz';
      } else {
        const kie = await getKieKey(s.sb, s.userId);
        if (!kie) throw new Error('Falta la clave de Kie.ai (botón Claves).');
        if (!job.frame_url) throw new Error('El video no tiene cuadro de referencia; vuelve a crear las variantes.');
        if (!p.imagenTask) {
          const t = await crearImagen(kie, { prompt: promptPersona(p.personaPrompt, p.entornoPrompt, job.analysis?.productoVisual), imagenes: [job.frame_url], aspect: '9:16' });
          p.imagenTask = t.taskId;
          p.imagenModel = t.model;
          p.costo = { ...p.costo, imagenUsd: Math.round(((p.costo?.imagenUsd ?? 0) + costoImagen(t.model)) * 100) / 100 };
        } else {
          const e = await estadoImagen(kie, p.imagenTask);
          if (e.estado === 'listo') {
            const r = await fetch(e.urls[0], { cache: 'no-store' });
            p.imagenUrl = r.ok
              ? await subirBytes(s.sb, `${s.userId}/clonador/persona/${vid}-${Date.now()}.png`, new Uint8Array(await r.arrayBuffer()), 'image/png')
              : e.urls[0];
            p.paso = v.voice ? 'video' : 'voz';
          } else if (e.estado === 'fallo') {
            throw new Error(`La foto de la persona falló: ${e.error ?? 'sin detalle'}`);
          }
        }
      }
    } else if (p.paso === 'voz') {
      const eleven = await getElevenKey(s.sb, s.userId);
      if (!eleven) throw new Error('Falta la clave de ElevenLabs (botón Claves).');
      if (!v.script?.trim()) throw new Error('La variante no tiene guion');
      const voz = await elegirVoz(eleven, p.genero, v.position);
      const g = await generarVoz(eleven, { texto: v.script, voiceId: voz.id, modelo: 'eleven_multilingual_v2', velocidad: 1.05 });
      const audioPath = `${s.userId}/clonador/voz/${vid}-${Date.now()}.mp3`;
      const audioUrl = await subirBytes(s.sb, audioPath, g.audio, 'audio/mpeg');
      const nueva: Voz = { voiceId: voz.id, voiceName: voz.nombre, audioUrl, audioPath, duracion: g.duracion, palabras: g.palabras, modelo: 'eleven_multilingual_v2' };
      cambios.voice = nueva;
      p.costo = { ...p.costo, vozCaracteres: (p.costo?.vozCaracteres ?? 0) + v.script.length };
      p.paso = 'video';
    } else if (p.paso === 'video') {
      const kie = await getKieKey(s.sb, s.userId);
      if (!kie) throw new Error('Falta la clave de Kie.ai (botón Claves).');
      if (!p.imagenUrl || !v.voice) throw new Error('Falta la foto o la voz');
      if (!p.videoTask) {
        const t = await crearAvatar(kie, { imageUrl: p.imagenUrl, audioUrl: v.voice.audioUrl, prompt: promptAvatar(p.personaPrompt || job.analysis?.persona || '') });
        p.videoTask = t.taskId;
        p.videoModel = t.model;
      } else {
        const e = await estadoAvatar(kie, p.videoTask);
        if (e.estado === 'listo') {
          p.videoUrl = e.urls[0];
          p.costo = { ...p.costo, videoUsd: Math.round(((p.costo?.videoUsd ?? 0) + costoVideo(p.videoModel, v.voice.duracion)) * 100) / 100 };
          p.paso = 'montaje';
        } else if (e.estado === 'fallo') {
          throw new Error(`El video de la persona falló: ${e.error ?? 'sin detalle'}`);
        }
      }
    } else if (p.paso === 'montaje') {
      if (!p.videoUrl || !v.voice) throw new Error('Falta el video o la voz');
      const r = await montar({
        tomas: [{ id: 'persona', dur: v.voice.duracion, desc: '', prompt: '', fuente: 'ia', estado: 'listo', clipUrl: p.videoUrl }],
        voz: v.voice,
        overlays: v.overlays ?? [],
        subtitulos: true,
        fontsDir: path.join(process.cwd(), 'assets', 'fonts'),
      });
      const finalPath = `${s.userId}/clonador/final/${v.code ?? vid}-${Date.now()}.mp4`;
      cambios.final_url = await subirBytes(s.sb, finalPath, r.bytes, 'video/mp4');
      cambios.final_path = finalPath;
      cambios.status = 'listo';
      p.paso = 'listo';
    }
  } catch (e) {
    p.error = e instanceof Error ? e.message : 'Falló este paso';
    p.intentos = (p.intentos ?? 0) + 1;
  }

  try {
    return NextResponse.json({ item: await guardar() });
  } catch (e) {
    return err(e instanceof Error ? e.message : 'No se guardó', 500);
  }
}
