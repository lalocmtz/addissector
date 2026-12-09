// =============================================================================
// Clonador simple: del video ganador a N variantes listas para producir.
//
// Cada variante es la misma idea que ya vendió, dicha por otra persona, con
// un hook distinto y el guion pulido (o más corto). El modelo devuelve el
// guion completo tal como se va a decir y la persona nueva descrita para la
// imagen. Todo lo demás (foto, voz, video, subtítulos) es automático.
// =============================================================================

import { pedirJson, str, obj, arr, enumDe } from '@/lib/ai-json';
import type { AnalisisRef, Cambios } from './tipos';

const SYSTEM = `Eres el creative strategist que itera anuncios ganadores en video (persona a cámara, estilo UGC) para Meta y TikTok en México. Escribes en español mexicano natural, como habla la gente en la calle, nunca como infomercial.

Te doy el desarme de un video que YA vendió. Tu trabajo: sacar variantes que conserven lo que lo hizo vender (la palanca, el orden de las ideas, el ritmo) y cambien solo lo que se pide.

REGLAS DEL GUION
- "guion" es TODO lo que dice la persona, de principio a fin, empezando por el hook. Sin acotaciones, sin emojis, sin nombres de quien habla. Frases cortas, para decirse en voz alta.
- El hook se cumple en los siguientes segundos. Nunca prometas algo que el resto no prueba.
- Solo afirmas lo que el video original afirma. Nada de cifras, precios, descuentos o "envío gratis" que el original no diga.
- Sin absolutos ("el mejor", "100%", "el único", "garantizado") ni claims de salud.
- Sin signos de admiración de apertura en el texto en pantalla.
- Nunca menciones TikTok.

HOOKS QUE YA VENDIERON EN MÉXICO (varía entre ellos)
evento o miedo, envidia o comparación social ("todos me preguntan…"), costo comparado, confrontación, objeción invertida ("dicen que se ve falso, pero…"), resultado primero, pregunta del comprador ("¿y sí se ve real?"), prejuicio del espectador, escena concreta ("si este fin vas a…").

PERSONA NUEVA
- Cada variante la dice una persona distinta, creíble para el comprador de este producto en México: varía edad, sexo cuando tenga sentido, complexión, cabello y ropa. Gente normal, no modelos.
- "persona" en español, una línea para el humano ("Hombre 28, moreno, barba corta, playera negra").
- "persona_prompt" en inglés, para la foto: edad, sexo, rasgos mexicanos/latinos, complexión, forma de cara, cabello, ropa, expresión. Tiene que ser OTRA cara, otro peinado y otra ropa que la del video original. Sin nombres de marcas.

LUGAR NUEVO
- Cada variante pasa en un lugar distinto, real y cotidiano en México, que cuadre con la persona: su recámara, la cocina, el coche estacionado, un gym, la barbería, la calle de su colonia, la oficina, la terraza, un parque. Nunca el mismo cuarto del video original ni dos variantes en el mismo lugar.
- "entorno" en español, una línea. "entorno_prompt" en inglés: el lugar con detalles concretos y la luz (ej. "a small Mexican apartment kitchen, tiled backsplash, warm late-afternoon window light").`;

const ESQUEMA = {
  properties: {
    lectura: str('1-2 frases: qué hace vender al original y qué conservan las variantes'),
    variantes: arr(obj({
      titulo: str('3 a 6 palabras: qué cambia en esta variante, ej. "Hook de envidia · mujer 32"'),
      hook_tipo: str('tipo de hook usado'),
      hook: str('primera frase hablada'),
      guion: str('todo lo que dice la persona, empezando por el hook'),
      texto_pantalla: str('texto de 0 a 3 s, 3 a 7 palabras, nombra el resultado o la categoría'),
      persona: str('quién lo dice, en español, una línea'),
      persona_prompt: str('la misma persona en inglés para generar la foto'),
      genero: enumDe(['mujer', 'hombre']),
      entorno: str('dónde está, en español, una línea'),
      entorno_prompt: str('el mismo lugar en inglés, concreto, con la luz'),
    }), 1, 6),
  },
  required: ['lectura', 'variantes'],
};

export interface VarianteSimple {
  titulo: string;
  hook_tipo: string;
  hook: string;
  guion: string;
  texto_pantalla: string;
  persona: string;
  persona_prompt: string;
  genero: 'mujer' | 'hombre';
  entorno: string;
  entorno_prompt: string;
}

export async function escribirSimples(o: {
  analisis: AnalisisRef;
  cambios: Cambios;
  n: number;
  extra?: string;
  contextoMarca?: string;
}): Promise<{ lectura: string; variantes: VarianteSimple[] }> {
  const a = o.analisis;
  const palabras = a.transcript.split(/\s+/).filter(Boolean).length;
  const pide: string[] = [];
  pide.push(o.cambios.hook ? '- HOOK: cada variante con un hook distinto y de un tipo distinto.' : `- HOOK: se queda igual al original: "${a.hook}".`);
  pide.push(o.cambios.guion
    ? '- GUION: mejóralo y poténcialo: más concreto, más ritmo, quita relleno, misma idea y mismo orden.'
    : '- GUION: después del hook, el resto se queda casi literal al original (solo ajusta lo mínimo para que cuadre con el hook).');
  pide.push(o.cambios.corto
    ? '- LARGO: versión corta, máximo 35 palabras (unos 12-15 segundos). Quédate con lo que vende.'
    : `- LARGO: parecido al original (${palabras} palabras), nunca más de 90.`);
  pide.push(o.cambios.lugar
    ? '- LUGAR: cada variante en un lugar nuevo y distinto.'
    : '- LUGAR: el mismo lugar del video original; deja "entorno" y "entorno_prompt" vacíos.');
  pide.push(o.cambios.persona
    ? '- PERSONA: cada variante la dice una persona distinta.'
    : `- PERSONA: la misma persona del video original en todas (${a.persona || 'la que sale'}); copia su descripción en "persona" y "persona_prompt".`);

  const texto = [
    o.contextoMarca ? `CONTEXTO DE LA MARCA\n${o.contextoMarca.slice(0, 6000)}\n` : '',
    'VIDEO GANADOR',
    `Transcripción: ${a.transcript || '(sin voz)'}`,
    `Hook: ${a.hook}`,
    `Texto en pantalla inicial: ${a.headline || '—'}`,
    `Tipo de hook: ${a.hookTipo} · Framework: ${a.framework} — ${a.frameworkComo}`,
    `Por qué vende: ${a.porQueFunciona}`,
    `Objeción que tumba: ${a.objecion || '—'}`,
    `A quién le habla: ${a.avatar}`,
    `Quién sale: ${a.persona || '—'}`,
    `Duración: ${a.ritmo.duracion ?? '?'} s`,
    '',
    `HAZ ${o.n} VARIANTES.`,
    ...pide,
    o.extra ? `- INDICACIÓN DEL DIRECTOR: ${o.extra}` : '',
  ].filter(Boolean).join('\n');

  const r = await pedirJson<{ lectura: string; variantes: VarianteSimple[] }>({
    system: SYSTEM,
    contenido: [{ type: 'text', text: texto }],
    nombre: 'variantes',
    descripcion: 'Las variantes del video ganador',
    esquema: ESQUEMA,
  });
  return { lectura: r.lectura, variantes: r.variantes.slice(0, o.n) };
}

const ABSOLUTOS = /\b(el mejor|la mejor|100 ?%|el único|la única|garantizad[oa]|cura|milagro)\b/i;

/** Revisión rápida: lo que no debería salir al aire sin que lo veas. */
export function revisarSimple(v: VarianteSimple): string[] {
  const p: string[] = [];
  const todo = `${v.guion} ${v.texto_pantalla}`;
  if (ABSOLUTOS.test(todo)) p.push(`Tiene un absoluto: "${todo.match(ABSOLUTOS)?.[0]}"`);
  if (/tiktok/i.test(todo)) p.push('Menciona TikTok');
  if (/env[ií]o gratis/i.test(todo)) p.push('Dice "envío gratis": confirma que aplica');
  if (/\$\s?\d|\d+\s?%/.test(todo)) p.push('Trae una cifra o precio: confirma que es correcta');
  return p;
}
