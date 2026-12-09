// =============================================================================
// Clonar exacto: el mismo video, otra persona.
//
//   1. Personas: se edita el primer cuadro del original para cambiar solo a la
//      persona (misma pose, escena y luz). Instrucción libre ("otro tatuaje en
//      el brazo") e imagen de referencia opcional. O subes tus propias fotos.
//   2. Voz: ElevenLabs Voice Changer convierte el audio original a otra voz:
//      mismas palabras, pausas y entonación → los labios cuadran solos.
//   3. Video: Kling 2.6 Motion Control pasa el movimiento del original a la
//      persona de la foto (hasta 30 s).
//   4. Mezcla: video nuevo + voz nueva → MP4.
// =============================================================================

const JOBS = 'https://api.kie.ai/api/v1/jobs';

/** Variedad de gente para las candidatas: se reparte sin repetir. */
const PERSONAS: Record<'mujer' | 'hombre', string[]> = {
  hombre: [
    'a Mexican man around 24, light-brown skin, short curly hair, clean-shaven',
    'a Mexican man around 30, brown skin, buzz cut, short full beard',
    'a Mexican man around 27, fair skin, medium wavy hair pushed back, light stubble',
    'a Mexican man around 35, dark-brown skin, short fade haircut, goatee',
    'a Mexican man around 22, tan skin, straight black hair with fringe, slim face',
    'a Mexican man around 40, light-brown skin, short salt-and-pepper hair, trimmed beard',
  ],
  mujer: [
    'a Mexican woman around 25, light-brown skin, long straight black hair',
    'a Mexican woman around 30, brown skin, curly shoulder-length hair',
    'a Mexican woman around 28, fair skin, wavy chestnut hair in a ponytail',
    'a Mexican woman around 35, tan skin, short bob haircut, dark hair',
    'a Mexican woman around 22, brown skin, long braided hair',
    'a Mexican woman around 38, light-brown skin, layered medium hair with highlights',
  ],
};

export function repartirPersonas(genero: 'mujer' | 'hombre' | 'mezcla', n: number): Array<{ genero: 'mujer' | 'hombre'; desc: string }> {
  const out: Array<{ genero: 'mujer' | 'hombre'; desc: string }> = [];
  const barajar = (xs: string[]) => [...xs].sort(() => Math.random() - 0.5);
  const h = barajar(PERSONAS.hombre);
  const m = barajar(PERSONAS.mujer);
  let ih = 0;
  let im = 0;
  for (let i = 0; i < n; i++) {
    const g: 'mujer' | 'hombre' = genero === 'mezcla' ? (i % 2 === 0 ? 'hombre' : 'mujer') : genero;
    out.push({ genero: g, desc: g === 'hombre' ? h[ih++ % h.length] : m[im++ % m.length] });
  }
  return out;
}

export function promptCandidato(desc: string, instruccion: string, conReferencia: boolean): string {
  return [
    'Edit this photo: replace the person with a completely different person:',
    `${desc}.`,
    'Different face, different hairstyle. Keep EXACTLY the same pose, body position, gestures, clothing style level, framing, camera angle, background, room and lighting.',
    instruccion.trim() ? `Also: ${instruccion.trim()}.` : 'Keep any tattoo or product visible in the image the same.',
    conReferencia ? 'Use the second image as the exact reference for that design: same design, style and colors, placed naturally on the skin.' : '',
    'Photorealistic, natural skin texture, looks like a frame from an authentic smartphone video. Head, shoulders and torso clearly visible.',
    'No text, no captions, no logos, no watermark.',
  ].filter(Boolean).join(' ');
}

/** Kling 2.6 Motion Control: el movimiento del video original con la persona de la foto. */
export async function crearMotion(key: string, o: { imageUrl: string; videoUrl: string; prompt?: string }): Promise<{ taskId: string; model: string }> {
  let ultimo = '';
  for (const mode of ['720p', 'std']) {
    const r = await fetch(`${JOBS}/createTask`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'kling-2.6/motion-control',
        input: {
          input_urls: [o.imageUrl],
          video_urls: [o.videoUrl],
          character_orientation: 'video',
          mode,
          prompt: o.prompt ?? 'The person performs exactly the same movements, gestures, expressions and lip movements as in the reference video. Same scene and lighting.',
        },
      }),
      cache: 'no-store',
    });
    const j = (await r.json().catch(() => ({ code: r.status }))) as { code?: number; msg?: string; data?: { taskId?: string } };
    if (j.code === 401) throw new Error('Kie.ai rechazó la clave (401). Revísala en Claves.');
    if (j.code === 402) throw new Error('Kie.ai: sin créditos suficientes (402).');
    if (j.code === 200 && j.data?.taskId) return { taskId: j.data.taskId, model: 'kling-2.6/motion-control' };
    ultimo = `${j.code ?? '?'} ${j.msg ?? ''}`.trim();
  }
  throw new Error(`Kie.ai no aceptó el clon (${ultimo})`);
}

/** 720p en Kie: 12.6 créditos por segundo ($0.063). */
export const USD_MOTION_POR_SEGUNDO = 0.063;

/** ElevenLabs Voice Changer: misma interpretación, otra voz. */
export async function cambiarVoz(key: string, voiceId: string, audio: Uint8Array): Promise<Uint8Array> {
  const fd = new FormData();
  fd.append('audio', new Blob([audio as BlobPart], { type: 'audio/mpeg' }), 'audio.mp3');
  fd.append('model_id', 'eleven_multilingual_sts_v2');
  fd.append('remove_background_noise', 'true');
  const r = await fetch(`https://api.elevenlabs.io/v1/speech-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key },
    body: fd,
    cache: 'no-store',
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`ElevenLabs no pudo cambiar la voz (${r.status}): ${t.slice(0, 200)}`);
  }
  return new Uint8Array(await r.arrayBuffer());
}
