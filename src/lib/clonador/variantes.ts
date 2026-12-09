// =============================================================================
// Guionista del clonador: del desarme a una matriz de variantes.
//
// Siempre una sola variable por prueba. El modelo escribe UN cuerpo, varios
// hooks y uno o dos cierres; las variantes son la combinación. Así, cuando una
// gana, se sabe qué la hizo ganar.
//
//   iterar → el cuerpo del ganador se queda casi igual; cambian los hooks (para
//            otros avatares) y hay una variante "original" con el hook literal.
//   clonar → la estructura del ganador (beats, ritmo, palanca) con otro
//            producto; cuerpo nuevo, misma mecánica.
//
// Después del modelo corre una revisión determinista contra la ficha: claims
// prohibidos, envío gratis que la ficha no respalda, precios inventados,
// primera persona con voz IA, "TikTok" en los prompts. Lo que falla queda
// marcado en la variante, no escondido.
// =============================================================================

import { pedirJson, str, strs, obj, arr, enumDe, type Bloque } from '@/lib/ai-json';
import type { AnalisisRef, FichaProducto, ModoClon, Revision, TextoPantalla, Toma } from './tipos';
import { nuevoId } from './tipos';

const SYSTEM = `Eres el creative strategist y guionista de un equipo que replica anuncios ganadores en video para Meta y TikTok Shop en México. Escribes en español mexicano natural, como habla la gente, nunca como un infomercial.

PRINCIPIOS
- Una sola variable por prueba. Escribes UN cuerpo y varios hooks; el cuerpo no cambia entre hooks.
- El hook se cumple en los siguientes 3 a 5 segundos. Nunca prometas en el hook algo que el cuerpo no prueba.
- Tres capas en los primeros 3 segundos sin repetir la misma frase: lo que se ve detiene el scroll, el texto en pantalla nombra la categoría o el resultado (3 a 7 palabras), la voz mete al espectador en la historia.
- Solo afirmas lo que está en los ATRIBUTOS de la ficha. Si un atributo no está, no existe.
- Sin precios ni descuentos con cifra salvo que la ficha traiga oferta exacta; entonces se dice tal cual. Sin "envío gratis" salvo que la ficha lo diga.
- Sin superlativos absolutos ("el mejor", "100%", "el único", "garantizado") ni claims de salud.
- Si la voz es IA, nunca primera persona de experiencia ("yo lo compré", "a mí me funcionó"): segunda persona ("si se te va la luz…").
- Cada toma es UNA acción simple de 2 a 4 segundos. Algo nuevo cada 2 a 3 segundos.

TIPOS DE HOOK QUE YA VENDIERON EN MÉXICO (úsalos primero)
- evento o miedo ("se va la luz y…"), envidia o comparación social ("tus vecinos…"), costo comparado ("lo que gastas en el autolavado…"), confrontación ("¿sigues lavando a cubetazos?"), objeción invertida ("dicen que es caro, pero…"), resultado primero (se ve el resultado en el segundo 0), pregunta del comprador ("¿y sí se ve real?"), prejuicio del espectador ("si crees que es como esos que…"), escena concreta ("si este fin vas a…"), demostración muda.
- CTA de precio sin cifra: "checa cuánto está hoy".

TOMAS
- "prompt" es SOLO la acción de esa toma, en inglés, 1 o 2 frases concretas: quién (manos, persona de espaldas), qué hace con el producto, dónde, encuadre. El sistema le agrega solo el estilo y la descripción del producto. No escribas marcas, logos, textos, celulares, pantallas ni la palabra TikTok.
- "fuente": "ia" si se puede generar; "real" si la toma es la PRUEBA del producto (piel tatuada, piel tratada, resultado real, empaque) y la ficha pide prueba real.
- "desc" en español, una línea, para el humano.

TEXTOS EN PANTALLA
- Cortos (2 a 7 palabras), sin signos de admiración.
- "lugar": "medio" para un atributo de la ficha, "cta" para el cierre.`;

const TOMA = obj({
  dur: { type: 'number', description: 'segundos, 2 a 4' },
  desc: str('qué se ve, en español, una línea'),
  prompt: str('acción de la toma en inglés, 1-2 frases, sin estilo ni producto'),
  fuente: enumDe(['ia', 'real']),
});

const TEXTO = obj({
  t0: { type: 'number', description: 'segundo de inicio, relativo al inicio del cuerpo' },
  t1: { type: 'number' },
  texto: str(),
  lugar: enumDe(['medio', 'cta']),
});

const ESQUEMA = {
  properties: {
    lectura: str('2-3 frases: qué estructura se conserva y por qué debería funcionar con este producto'),
    cuerpo: obj({
      guion: str('lo que dice la voz en el cuerpo, después del hook y antes del cierre. Vacío si el formato es sin voz'),
      tomas: arr(TOMA, 2, 8),
      textos: arr(TEXTO, 0, 4),
      claims: strs('atributos de la ficha que el cuerpo afirma, copiados tal cual'),
    }),
    hooks: arr(obj({
      tipo: str('tipo de hook de la lista'),
      avatar: str('a quién le habla, una frase'),
      voz: str('primera frase hablada. Vacío si sin voz'),
      texto: str('texto en pantalla de 0 a 3 s, 3 a 7 palabras'),
      tomas: arr(TOMA, 1, 2),
      original: { type: 'boolean', description: 'true SOLO para el hook literal del video de referencia' },
    }), 1, 6),
    ctas: arr(obj({
      voz: str('cierre hablado. Vacío si sin voz'),
      texto: str('texto de la caja de cierre'),
    }), 1, 2),
  },
  required: ['lectura', 'cuerpo', 'hooks', 'ctas'],
};

interface TomaIn { dur: number; desc: string; prompt: string; fuente: 'ia' | 'real' }
interface Respuesta {
  lectura: string;
  cuerpo: { guion: string; tomas: TomaIn[]; textos: Array<{ t0: number; t1: number; texto: string; lugar: 'medio' | 'cta' }>; claims: string[] };
  hooks: Array<{ tipo: string; avatar: string; voz: string; texto: string; tomas: TomaIn[]; original?: boolean }>;
  ctas: Array<{ voz: string; texto: string }>;
}

export interface VarianteNueva {
  code: string;
  position: number;
  kind: 'original' | 'hook' | 'clon';
  hook_type: string;
  avatar: string;
  hook: string;
  headline: string;
  script: string;
  cta: string;
  overlays: TextoPantalla[];
  shots: Toma[];
  checks: Revision;
}

function fichaTexto(f: FichaProducto): string {
  const l: string[] = [];
  l.push(`Producto: ${f.nombre || '(sin nombre)'}`);
  if (f.variante) l.push(`Variante con stock: ${f.variante}`);
  l.push(`ATRIBUTOS que sí se pueden afirmar:\n${(f.atributos ?? []).map((a) => `- ${a}`).join('\n') || '- (ninguno: no afirmes atributos)'}`);
  l.push(`Envío: ${f.envio || '(no mencionarlo)'}`);
  l.push(`Oferta: ${f.oferta || '(sin oferta: no menciones precio ni descuento)'}`);
  if (f.cta) l.push(`Cierre deseado: ${f.cta}`);
  if (f.prohibido?.length) l.push(`PROHIBIDO decir: ${f.prohibido.join(' · ')}`);
  if (f.descripcionFisica) l.push(`Cómo se ve el producto: ${f.descripcionFisica}`);
  l.push(`Prueba del producto: ${f.pruebaReal ? 'SIEMPRE toma real (fuente "real") cuando se ve el producto puesto o su resultado' : 'se puede generar con IA'}`);
  l.push(`Voz: ${f.vozIA === false ? 'humana (puede hablar en primera persona si es verdad)' : 'IA (prohibida la primera persona de experiencia)'}`);
  if (f.notas) l.push(`Notas: ${f.notas}`);
  return l.join('\n');
}

function refTexto(a: AnalisisRef): string {
  const beats = a.beats.map((b) => `  ${b.t0.toFixed(1)}-${b.t1.toFixed(1)}s [${b.rol}] visual: ${b.visual} | voz: ${b.voz || '—'} | texto: ${b.texto || '—'}`).join('\n');
  return [
    `Hook literal: ${a.hook || '(sin voz)'} · Texto inicial: ${a.headline || '—'} · Tipo: ${a.hookTipo}`,
    `Formato: ${a.formato} · Framework: ${a.framework} — ${a.frameworkComo}`,
    `Por qué funciona: ${a.porQueFunciona}`,
    `Avatar: ${a.avatar} · Objeción que tumba: ${a.objecion || '—'} · El producto entra: ${a.productoEntra}`,
    `Ritmo: ${a.ritmo.duracion ?? '?'} s · ${a.ritmo.cortesPor10s ?? '?'} cortes/10 s · ${a.ritmo.palabrasPorSegundo ?? '?'} palabras/s · ${a.ritmo.notas}`,
    `Beats:\n${beats}`,
    a.transcript ? `Transcripción:\n${a.transcript}` : '',
  ].filter(Boolean).join('\n');
}

const toma = (t: TomaIn): Toma => ({
  id: nuevoId(),
  dur: Math.min(5, Math.max(1.5, Number(t.dur) || 3)),
  desc: t.desc,
  prompt: t.prompt,
  fuente: t.fuente === 'real' ? 'real' : 'ia',
  estado: 'pendiente',
});

// ---------------------------------------------------------------------------
// Revisión determinista contra la ficha.
// ---------------------------------------------------------------------------

const ABSOLUTOS = ['100%', 'el mejor', 'la mejor', 'el único', 'la única', 'garantizado', 'garantizada', 'cura', 'milagro', 'no se quita con nada'];
const PRIMERA = /\b(yo (lo|la|los|las) (compré|compre|uso|probé|probe)|a mí me (funcionó|funciono|sirvió|sirvio)|me cambió la vida)\b/i;

export function revisar(textos: { voz: string; pantalla: string[]; prompts: string[] }, f: FichaProducto): Revision {
  const problemas: string[] = [];
  const todo = `${textos.voz}\n${textos.pantalla.join('\n')}`.toLowerCase();
  for (const a of ABSOLUTOS) if (todo.includes(a)) problemas.push(`Claim absoluto: "${a}"`);
  for (const p of f.prohibido ?? []) if (p.trim() && todo.includes(p.trim().toLowerCase())) problemas.push(`Frase prohibida de la ficha: "${p}"`);
  if (/env[ií]o gratis/.test(todo) && !/gratis/i.test(f.envio ?? '')) problemas.push('Dice "envío gratis" y la ficha no lo respalda');
  const oferta = (f.oferta ?? '').toLowerCase();
  const cifras = todo.match(/\$\s?\d[\d,.]*|\d+\s?%/g) ?? [];
  for (const c of cifras) if (!oferta.includes(c.replace(/\s/g, '')) && !oferta.includes(c)) problemas.push(`Cifra que la oferta no respalda: "${c}"`);
  if (f.vozIA !== false && PRIMERA.test(textos.voz)) problemas.push('Primera persona de experiencia con voz IA');
  if (textos.prompts.some((p) => /tik\s?tok/i.test(p))) problemas.push('Un prompt dice "TikTok" (genera marcas de agua falsas)');
  if (/[¡!]/.test(textos.pantalla.join(' '))) problemas.push('Signos de admiración en el texto de pantalla');
  return { ok: problemas.length === 0, problemas };
}

// ---------------------------------------------------------------------------

export async function escribirVariantes(input: {
  modo: ModoClon;
  analisis: AnalisisRef;
  ficha: FichaProducto;
  contextoMarca: string;
  hooks: number;
  ctas: number;
  prefijo: string;
  indicaciones?: string;
}): Promise<{ lectura: string; variantes: VarianteNueva[] }> {
  const { modo, analisis, ficha } = input;
  const encargo = modo === 'iterar'
    ? `MODO ITERAR. Este video es un ganador de la misma marca/producto. Conserva el cuerpo casi literal (mismas tomas, mismo orden, mismo guion con ajustes mínimos para cumplir la ficha). Escribe ${input.hooks} hooks NUEVOS para avatares distintos, cada uno de un tipo distinto, y además un hook con original=true que sea el hook literal del video. Escribe ${input.ctas} cierre(s); si hay oferta, uno de ellos la menciona más temprano y más clara.`
    : `MODO CLONAR. Este video vendió otro producto. Conserva su estructura (orden de beats, ritmo, palanca, formato) y escríbela para el producto de la ficha. El cuerpo es nuevo, la mecánica es la misma. Escribe ${input.hooks} hooks de tipos distintos (el primero adapta el hook del video de referencia) y ${input.ctas} cierre(s). Ningún hook lleva original=true.`;

  const contenido: Bloque[] = [
    { type: 'text', text: `VIDEO DE REFERENCIA\n${refTexto(analisis)}` },
    { type: 'text', text: `FICHA DEL PRODUCTO\n${fichaTexto(ficha)}` },
    ...(input.contextoMarca ? [{ type: 'text' as const, text: `CONTEXTO DE LA MARCA (avatares, ganadores, aprendizajes)\n${input.contextoMarca.slice(0, 24000)}` }] : []),
    { type: 'text', text: `${encargo}${input.indicaciones ? `\n\nIndicaciones extra del usuario: ${input.indicaciones}` : ''}` },
  ];

  const r = await pedirJson<Respuesta>({
    system: SYSTEM,
    contenido,
    nombre: 'matriz_de_variantes',
    descripcion: 'Un cuerpo, varios hooks y uno o dos cierres para armar la matriz de variantes',
    esquema: ESQUEMA,
    maxTokens: 8000,
  });

  const cuerpoTomas = r.cuerpo.tomas ?? [];
  const ctas = (r.ctas ?? []).slice(0, Math.max(1, input.ctas));
  const hooks = (r.hooks ?? []).slice(0, input.hooks + 1);

  const variantes: VarianteNueva[] = [];
  let pos = 0;
  hooks.forEach((h, hi) => {
    const ctasDe = h.original ? ctas.slice(0, 1) : ctas;
    ctasDe.forEach((c, ci) => {
      pos += 1;
      const shots = [...(h.tomas ?? []), ...cuerpoTomas].map((t) => toma(t));
      const hookDur = (h.tomas ?? []).reduce((s, t) => s + (Number(t.dur) || 3), 0);
      const total = shots.reduce((s, t) => s + t.dur, 0);
      const overlays: TextoPantalla[] = [];
      if (h.texto) overlays.push({ t0: 0, t1: Math.min(3, hookDur || 3), texto: h.texto, lugar: 'arriba' });
      for (const t of r.cuerpo.textos ?? []) {
        if (t.lugar === 'cta') continue;
        overlays.push({ t0: hookDur + (Number(t.t0) || 0), t1: hookDur + (Number(t.t1) || 2), texto: t.texto, lugar: 'medio' });
      }
      if (c.texto) overlays.push({ t0: Math.max(0, total - 3), t1: total, texto: c.texto, lugar: 'cta' });
      const script = [h.voz, r.cuerpo.guion, c.voz].map((x) => (x ?? '').trim()).filter(Boolean).join(' ');
      const kind: VarianteNueva['kind'] = h.original ? 'original' : modo === 'clonar' ? 'clon' : 'hook';
      variantes.push({
        code: `${input.prefijo}-H${hi + 1}${ctasDe.length > 1 ? `C${ci + 1}` : ''}`,
        position: pos,
        kind,
        hook_type: h.original ? 'original' : h.tipo,
        avatar: h.avatar,
        hook: h.voz,
        headline: h.texto,
        script,
        cta: c.voz || c.texto,
        overlays,
        shots,
        checks: revisar({ voz: script, pantalla: overlays.map((o) => o.texto), prompts: shots.map((s) => s.prompt) }, ficha),
      });
    });
  });

  return { lectura: r.lectura, variantes };
}
