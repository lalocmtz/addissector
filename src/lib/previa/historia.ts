// El molde de los videos con historia: 1 minuto, un personaje y nada que caduque.
// Sin servidor: lo usan Multiplicar y la vista previa de la piel.
import { REGLAS_TEXTO, type Bloque } from './tipos';

export const HISTORIA_DURA: [number, number] = [55, 65], PALABRAS: [number, number] = [150, 170], MIN_ESCENAS = 12;
export const CIERRE_ANUNCIO = 'Dale clic aquí abajo y elige el tuyo.';
/** Los 9 momentos. `desde` y `hasta` son los segundos de un video de 65 s. */
export const MOMENTOS = [
  { id: 'GOLPE', desde: 0, hasta: 4, que: 'la peor escena de la historia, ya empezada' },
  { id: 'DESEO', desde: 4, hasta: 8, que: 'lo que siempre quiso' },
  { id: 'MIEDO', desde: 8, hasta: 12, que: 'por qué no lo ha hecho' },
  { id: 'INTENTOS', desde: 12, hasta: 19, que: '2 o 3 fallos, cada uno peor que el anterior' },
  { id: 'COSTO', desde: 19, hasta: 25, que: 'la vergüenza, frente a quién, y lo que dejó de hacer por eso' },
  { id: 'HALLAZGO', desde: 25, hasta: 32, que: 'se entera del producto. Entra aquí, no antes' },
  { id: 'DUDA', desde: 32, hasta: 37, que: 'parece que falló otra vez' },
  { id: 'CAMBIO', desde: 37, hasta: 53, que: 'funciona, y regresa al lugar donde pasó vergüenza' },
  { id: 'CIERRE', desde: 53, hasta: 65, que: 'qué decide ahora que antes no se atrevía, y una sola acción' },
] as const;

export const EVERGREEN = `EVERGREEN: ni la voz ni la pantalla mencionan promociones, precios, regalos, envío gratis, "hoy", fechas, temporadas, programas de TV ni noticias. Si el material de origen trae algo de eso, esa parte no pasa al guion.`;

const CIERRES: Record<'venta' | 'viral', string> = {
  venta: `CIERRE ÚNICO, dicho tal cual y con calma: "${CIERRE_ANUNCIO}" No se agrega otra acción.`,
  viral: 'CIERRE: es orgánico, no hay botón que tocar. El final contesta el golpe o da una razón para mandárselo a alguien concreto. Nunca "sígueme" ni "comenta SÍ".',
};
export const cierreDeVideo = (organico: boolean) => CIERRES[organico ? 'viral' : 'venta'];

export const estructuraHistoria = (organico: boolean) => `CÓMO SE ARMA (${HISTORIA_DURA[0]} a ${HISTORIA_DURA[1]} s, de ${PALABRAS[0]} a ${PALABRAS[1]} palabras dichas)
Es la historia de una persona, no la explicación de un producto.
${MOMENTOS.map((m) => `- ${m.desde}-${m.hasta} s · ${m.id}: ${m.que}.`).join('\n')}

REGLAS DE RETENCIÓN
- Cada parte se une a la anterior con "pero" o "por eso", nunca con "y luego".
- Siempre queda una pregunta abierta. La del golpe se contesta hasta el CAMBIO.
- Un personaje del principio regresa al final y reacciona distinto.
- Mínimo ${MIN_ESCENAS} escenas, con algo nuevo que ver cada 3 a 5 segundos.
- El mecanismo del producto ocupa máximo 7 segundos.
- La emoción se ve en el cuerpo del personaje; la voz no la explica.
- Los segundos salen de la historia: no rellenes para llegar al minuto ni quites el COSTO o la DUDA para acortar.
- Prueba: cuéntala sin el personaje. Si se entiende igual, reescríbela.
- El personaje es inventado y se nota: nunca un testimonio ni un cliente real.

${EVERGREEN}
${cierreDeVideo(organico)}`;

/** Las reglas de siempre, sin el renglón que da permiso de decir precios. */
export const REGLAS_VIDEO = `${REGLAS_TEXTO.split('\n').filter((l) => !/^- Precios y ofertas/.test(l)).join('\n')}\n- ${EVERGREEN}`;

/** Solo Feel Ink. No tiene personaje: no aguanta un minuto, pero explica el mecanismo mejor que nada. */
export const ESCENA_PIEL = `ESCENA DE PIEL POR DENTRO (opcional, una por video)
Dentro del HALLAZGO o al empezar el CAMBIO, de 5 a 7 segundos: corte de piel en 3D que compara dónde queda cada uno. La calcomanía pegada encima, Feel Ink adentro de la epidermis, la aguja más abajo. Sin explicar "las tres capas". Se produce con la skill feelink-piel-por-dentro y se monta dentro de la historia; nunca es el video completo. En "se_ve" escribe PIEL 3D.`;

// --- Lo que caduca --------------------------------------------------------------------
const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const CADUCA: [RegExp, string][] = [
  [/\$\s*\d|\b\d[\d,.]*\s*(pesos|varos|mxn)\b|\b(precios?|cuestan?\s+(solo\s+)?(\d|cien|ciento|doscientos|menos|mas|lo\s+mismo))\b/, 'habla de precio'],
  [/\b(oferta\w*|promo\w*|descuento\w*|rebaja\w*|cupon\w*|gratis|de\s+regalo|regal(amos|ando)|paga[sn]?\s+(solo\s+)?(uno|dos|tres|\d)|(compra|lleva)(te|s)?\s+(dos|tres|cuatro|\d)\b(?!\s*(ano|mes|dia|semana|hora|noche|vece?|vez|intento))|[2-9]\s?x\s?[1-9])/, 'menciona una promoción'],
  [/\b(hoy|esta\s+semana|este\s+(mes|ano|fin)|por\s+tiempo\s+limitado|ultim[oa]s?\s+(dias?|horas?)|20[2-9]\d)\b/, 'amarra el video a una fecha'],
  [/\b(navidad\w*|navide\w*|buen\s+fin|black\s+friday|hot\s+sale|halloween|san\s+valentin|dia\s+de\s+(muertos|las\s+madres|la\s+madre|reyes)|ano\s+nuevo|reyes\s+magos|posadas?)\b/, 'menciona una temporada'],
  [/\b(en\s+la\s+tele|television|programa\s+de\s+tv|en\s+las\s+noticias|noticiero|shark)\b/, 'menciona tele o noticias'],
];
export const avisosEvergreen = (textos: string[]): string[] => [...new Set(textos.flatMap((t) => CADUCA.filter(([re]) => re.test(plano(t ?? ''))).map(([, que]) => `“${t.trim().slice(0, 90)}” ${que}, y este video es evergreen.`)))];

/** Quita de la ficha o del cerebro cada frase que empuja a decir oferta, precio o temporada. Lo demás queda igual. */
const EMPUJA = /\b(oferta\w*|promo\w*|descuento\w*|precios?|gratis|regal[oa]s?|envio\w*|navidad\w*|navide\w*|halloween|buen\s+fin|black\s+friday|tiempo\s+limitado|paga\s+(solo\s+)?\d)\b|\$\s*\d|segundo\s+20|\bs20\b|shark|cortos\s+ganan|fecha\s+fija/;
export const sinPromos = (texto: string) => texto.split('\n').map((l) => {
  if (!EMPUJA.test(plano(l)) || l.startsWith('#')) return l;
  const queda = l.split(/(?<=[.;·])\s+/).filter((f) => !EMPUJA.test(plano(f))).join(' ').trim();
  return /[a-záéíóúñ]{3,}.*\s.*[a-záéíóúñ]{3,}/i.test(queda) ? queda : null;
}).filter((l): l is string => l !== null).join('\n');

// --- Lo que se puede medir del guion ---------------------------------------------------
export const palabras = (bloques: Pick<Bloque, 'voz' | 'texto'>[]) => bloques.reduce((s, b) => s + ((b.voz.trim() || b.texto).replace(/\[[^\]]*\]/g, '').match(/[\p{L}\p{N}]+/gu) ?? []).length, 0);
/** Qué le falta para ser una historia de 1 minuto. Vacío = cumple lo medible; si emociona o no, lo dice quien la lee. */
export function fallasHistoria(bloques: Bloque[], marca: string, organico: boolean): string[] {
  const f: string[] = [], n = palabras(bloques), D = bloques.at(-1)?.hasta ?? 0;
  const de = (id: string) => bloques.filter((b) => plano(b.funcion).includes(id.toLowerCase()));
  const faltan = MOMENTOS.filter((m) => !de(m.id).length).map((m) => m.id);
  if (D < HISTORIA_DURA[0] || D > HISTORIA_DURA[1]) f.push(`Dura ${D} s: va de ${HISTORIA_DURA[0]} a ${HISTORIA_DURA[1]}.`);
  if (n < PALABRAS[0] || n > PALABRAS[1]) f.push(`Tiene ${n} palabras dichas: van de ${PALABRAS[0]} a ${PALABRAS[1]}. ${n > PALABRAS[1] ? `Sobran ${n - PALABRAS[1]}` : `Faltan ${PALABRAS[0] - n}`}.`);
  if (bloques.length < MIN_ESCENAS) f.push(`Tiene ${bloques.length} escenas: son ${MIN_ESCENAS} como mínimo.`);
  if (faltan.length) f.push(`Falta ${faltan.join(', ')}.`);
  else { const orden = MOMENTOS.map((m) => bloques.indexOf(de(m.id)[0])); if (orden.some((x, i) => i && x < orden[i - 1])) f.push('Los momentos no van en su orden.'); }
  const largos = bloques.filter((b) => b.hasta - b.desde > 6.5);
  if (largos.length) f.push(`Hay ${largos.length === 1 ? 'una escena' : `${largos.length} escenas`} de más de 6 segundos sin nada nuevo.`);
  const hallazgo = bloques.indexOf(de('HALLAZGO')[0]), nombre = plano(marca).replace(/[^a-z0-9]/g, '');
  if (hallazgo > 0 && nombre && bloques.slice(0, hallazgo).some((b) => plano(`${b.voz} ${b.texto}`).replace(/[^a-z0-9]/g, '').includes(nombre))) f.push('La marca aparece antes del HALLAZGO.');
  if (bloques.some((b) => /\by\s+luego\b/.test(plano(b.voz)))) f.push('Une escenas con "y luego": usa "pero" o "por eso".');
  if (!organico && !plano(bloques.at(-1)?.voz ?? '').includes(plano(CIERRE_ANUNCIO).replace(/\.$/, ''))) f.push(`No cierra con "${CIERRE_ANUNCIO}"`);
  return [...f, ...avisosEvergreen(bloques.flatMap((b) => [b.voz, b.texto]))];
}
