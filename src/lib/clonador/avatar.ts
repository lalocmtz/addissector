// =============================================================================
// Persona hablando: una foto + la voz → video con los labios sincronizados.
//
// Así el video es "exacto": la persona nueva sale en la misma escena del
// original (la foto se hace editando un cuadro del video) y dice el guion
// palabra por palabra con la voz de ElevenLabs. Corre en Kie.ai (Kling Avatar).
// =============================================================================

import { estadoImagen } from '@/lib/kie';

const BASE = 'https://api.kie.ai/api/v1/jobs';

const MODELOS = ['kling/ai-avatar-standard', 'kling/ai-avatar-pro'] as const;

export async function crearAvatar(key: string, o: { imageUrl: string; audioUrl: string; prompt: string }): Promise<{ taskId: string; model: string }> {
  let ultimo = '';
  for (const model of MODELOS) {
    const r = await fetch(`${BASE}/createTask`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: { image_url: o.imageUrl, audio_url: o.audioUrl, prompt: o.prompt } }),
      cache: 'no-store',
    });
    const j = (await r.json().catch(() => ({ code: r.status }))) as { code?: number; msg?: string; data?: { taskId?: string } };
    if (j.code === 401) throw new Error('Kie.ai rechazó la clave (401). Revísala en Claves.');
    if (j.code === 402) throw new Error('Kie.ai: sin créditos suficientes (402).');
    if (j.code === 200 && j.data?.taskId) return { taskId: j.data.taskId, model };
    ultimo = `${model}: ${j.code ?? '?'} ${j.msg ?? ''}`.trim();
  }
  throw new Error(`Kie.ai no aceptó el video (${ultimo})`);
}

/** Mismo endpoint de estado que las imágenes (jobs/recordInfo). */
export const estadoAvatar = estadoImagen;

export function promptAvatar(persona: string): string {
  return `${persona || 'A person'} talking naturally to a phone camera, casual selfie video, natural facial expressions, subtle head movement and hand gestures, lips perfectly synced to the speech. Keep the background and the product exactly as in the image.`;
}

/**
 * Foto de la persona nueva. Con lugar nuevo, la referencia solo sirve para el
 * producto (y la pose general): cara, ropa, accesorios y fondo salen de cero.
 * Sin lugar nuevo, se edita el cuadro original cambiando solo a la persona.
 */
export function promptPersona(personaPrompt: string, entornoPrompt?: string, productoVisual?: string): string {
  if (entornoPrompt?.trim()) {
    return [
      'Create a brand-new photorealistic vertical 9:16 frame from an authentic smartphone selfie video.',
      `The person: ${personaPrompt}.`,
      `The place: ${entornoPrompt}.`,
      productoVisual?.trim()
        ? `Use the reference photo ONLY to copy the product exactly: ${productoVisual.trim()}. Same design, size, placement and colors.`
        : 'Use the reference photo only to copy the product exactly as it looks.',
      'Everything else must be completely different from the reference: a different face, different hairstyle, different clothes, no necklace, watch or bracelet from the reference, a different room and background.',
      'Only this one person in the frame, no other hands or people. Looking at the camera, face clearly visible, natural pose, mouth relaxed.',
      'Natural skin texture, realistic lighting, slightly imperfect phone camera look. No text, no captions, no logos, no watermark.',
    ].join(' ');
  }
  return [
    'Edit this photo: replace the person with a completely different person:',
    `${personaPrompt}.`,
    'Keep EXACTLY the same scene, background, framing, camera angle, lighting, pose and gestures.',
    'Any product in the image stays identical: same packaging, colors, shape, and any visible design or tattoo stays the same.',
    'Photorealistic, looks like a frame from an authentic smartphone selfie video, natural skin texture. Face clearly visible, mouth closed or relaxed.',
    'No text, no captions, no logos, no watermark.',
  ].join(' ');
}

/** Personas de respaldo para "Otra persona": gente normal de México, variada. */
const PERSONAS: Record<'mujer' | 'hombre', Array<{ es: string; en: string }>> = {
  mujer: [
    { es: 'Mujer 24, morena clara, cabello largo lacio, sudadera gris', en: 'a 24-year-old Mexican woman, light-brown skin, long straight dark hair, grey hoodie, friendly expression' },
    { es: 'Mujer 31, morena, chongo alto, playera blanca', en: 'a 31-year-old Mexican woman, brown skin, high bun, plain white t-shirt, confident expression' },
    { es: 'Mujer 38, tez clara, cabello castaño ondulado, blusa azul', en: 'a 38-year-old Mexican woman, fair skin, wavy chestnut hair, blue blouse, warm expression' },
    { es: 'Mujer 27, morena, cabello rizado corto, top negro', en: 'a 27-year-old Mexican woman, brown skin, short curly hair, black top, playful expression' },
  ],
  hombre: [
    { es: 'Hombre 25, moreno, cabello corto degradado, playera negra', en: 'a 25-year-old Mexican man, brown skin, short fade haircut, black t-shirt, relaxed expression' },
    { es: 'Hombre 32, tez clara, barba corta, camisa de mezclilla', en: 'a 32-year-old Mexican man, fair skin, short beard, denim shirt, confident expression' },
    { es: 'Hombre 28, moreno, cabello rizado, sudadera verde olivo', en: 'a 28-year-old Mexican man, brown skin, curly hair, olive green hoodie, friendly expression' },
    { es: 'Hombre 36, moreno claro, gorra, playera blanca', en: 'a 36-year-old Mexican man, light-brown skin, baseball cap, white t-shirt, easygoing expression' },
  ],
};

export function otraPersona(genero: 'mujer' | 'hombre', actual: string): { es: string; en: string } {
  const lista = PERSONAS[genero].filter((x) => x.en !== actual);
  return lista[Math.floor(Math.random() * lista.length)];
}

const LUGARES: Array<{ es: string; en: string }> = [
  { es: 'Su recámara, luz de ventana', en: 'a small Mexican bedroom, unmade bed, posters on the wall, soft window daylight' },
  { es: 'Cocina de departamento', en: 'a small Mexican apartment kitchen, tiled backsplash, warm late-afternoon window light' },
  { es: 'Dentro de su coche estacionado', en: 'inside a parked car, driver seat, daylight through the windshield' },
  { es: 'Gym de barrio', en: 'a neighborhood gym in Mexico, weight racks in the background, fluorescent light' },
  { es: 'Barbería', en: 'a Mexican barbershop, mirrors and barber chairs in the background, bright warm light' },
  { es: 'Calle de su colonia', en: 'a sunny street in a Mexico City neighborhood, colorful houses behind, natural daylight' },
  { es: 'Terraza en la azotea', en: 'a rooftop terrace in Mexico, water tanks and city in the background, golden hour light' },
];

export function otroLugar(actual?: string): { es: string; en: string } {
  const lista = LUGARES.filter((x) => x.en !== actual);
  return lista[Math.floor(Math.random() * lista.length)];
}

// ---------------------------------------------------------------------------
// Costos (precios de lista de Kie.ai; 1 crédito ≈ 0.005 USD)
// ---------------------------------------------------------------------------

export const USD_POR_CREDITO = 0.005;
export function costoImagen(model?: string | null): number {
  return model === 'google/nano-banana-edit' ? 0.02 : 0.09;
}
/** Kling Avatar se cobra por segundo de video. */
export function costoVideo(model: string | null | undefined, segundos: number): number {
  const porSegundo = model === 'kling/ai-avatar-pro' ? 0.1 : 0.0505;
  return Math.round(segundos * porSegundo * 100) / 100;
}

export async function saldoKie(key: string): Promise<number | null> {
  const r = await fetch('https://api.kie.ai/api/v1/chat/credit', { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store' });
  const j = (await r.json().catch(() => ({}))) as { code?: number; data?: unknown };
  const n = typeof j.data === 'number' ? j.data : Number(j.data);
  return j.code === 200 && Number.isFinite(n) ? n : null;
}
