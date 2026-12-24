// Convierte un video ajeno en una tarea para clonarlo: Gemini lo mira con los
// cortes ya medidos, y Claude escribe la réplica y sus otros hooks para la marca.
import { arr, obj, pedirJson, str, strs } from '@/lib/ai-json';
import { deleteGeminiFile, geminiGenerateJson, mediaPart } from '@/lib/gemini';
import { red, type Letrero, type Toma, type Variante } from './tipos';

interface Visto { transcript: string; tomas: string[]; letreros: Letrero[]; subtitulos: string; audio: string }
const texto = (x: unknown) => (typeof x === 'string' ? x.trim() : '');

export async function mirar(o: { bytes: Uint8Array; mime: string; apiKey: string; nombre: string; tomas: { a: number; b: number }[] }): Promise<Visto> {
  const { part, uploaded } = await mediaPart(o.bytes, o.mime, o.apiKey, { displayName: o.nombre });
  try {
    const n = o.tomas.length;
    const { json } = await geminiGenerateJson<Record<string, unknown>>([part, { text: `Este anuncio se va a replicar toma por toma. Los cortes ya están medidos, en segundos:
${o.tomas.map((t, i) => `${i + 1}. ${t.a} a ${t.b}`).join('\n')}

Regresa SOLO un JSON:
{
  "transcript": "<todo lo que se dice, verbatim y en su idioma. "" si nadie habla. La letra de una canción no cuenta>",
  "tomas": ["<${n} textos, uno por toma y en orden: qué se ve, en español de México, máximo 12 palabras. Encuadre y acción, sin interpretar. Ej.: Antebrazo de cerca; la mano frota el tatuaje>"],
  "letreros": [{ "a": <segundo en que aparece>, "b": <segundo en que se va>, "texto": "<titular, letrero o tarjeta de comentario puesto en edición, verbatim>" }],
  "subtitulos": "<si hay subtítulos de la voz: cuántas palabras a la vez, color y lugar, en máximo 14 palabras de español. "" si no hay>",
  "audio": "<solo voz | voz con música baja | música, sin voz | y en qué segundo entra un golpe, si lo hay. Máximo 14 palabras>"
}
En "letreros" NO pongas los subtítulos de la voz ni textos impresos en objetos. Lo que no se distinga se deja en "". No inventes.` }], o.apiKey);
    const lista = (k: string) => { const l = Array.isArray(json[k]) ? (json[k] as unknown[]) : []; return o.tomas.map((_, i) => texto(l[i])); };
    const fin = o.tomas[n - 1].b;
    return {
      transcript: texto(json.transcript), tomas: lista('tomas'), subtitulos: texto(json.subtitulos).slice(0, 200), audio: texto(json.audio).slice(0, 200),
      letreros: (Array.isArray(json.letreros) ? (json.letreros as Record<string, unknown>[]) : []).map((l) => ({ a: red(Math.max(0, Number(l?.a) || 0)), b: red(Math.min(fin, Number(l?.b) || fin)), texto: texto(l?.texto) })).filter((l) => l.texto && l.b > l.a).slice(0, 40),
    };
  } finally { if (uploaded) await deleteGeminiFile(uploaded.name, o.apiKey).catch(() => undefined); }
}

const SISTEMA = `Eres guionista de anuncios en español de México. Un editor va a replicar un anuncio ajeno para otra marca, igual toma por toma. Tú le das lo que se dice y los letreros.

LA RÉPLICA (V1)
- Di lo mismo que el original, frase por frase y en el mismo orden, como lo diría un mexicano. No agregues argumentos, oferta ni llamado a la acción que el original no tenga.
- Cambia solo lo que es de la otra marca: nombre, cifras, tiempos, ingredientes, oferta y cómo se usa. Todo eso sale de la FICHA. Si la ficha no trae el dato, escribe [CONFIRMAR: qué falta].
- Respeta lo prohibido de la ficha aunque el original lo diga.
- No inventes testimonios, comentarios de clientes ni cifras. Si el original cuenta algo que le pasó a una persona real, dilo como invitación a comprobarlo.
- Debe caber en el tiempo: no pases del tope de palabras.

LAS OTRAS VARIANTES
- El cuerpo es el mismo, palabra por palabra. Solo cambia el hook: la primera frase o el primer letrero.
- Cada hook entra por una razón distinta (duda, situación, objeción, deseo, contraste), dura lo mismo que el original y conecta con la frase que sigue.
- Si el hook es una pregunta y lo que sigue la contesta ("¿te dolió?" y luego "No."), la respuesta también es parte del hook: cámbiala para que conteste de verdad la pregunta nueva, con un dato de la ficha si hace falta. Antes de entregar, lee cada hook seguido de lo que viene: si no tiene sentido, cámbialo.
- "cambia": qué toma se pone al inicio en esa variante, en menos de 15 palabras. Si sirve la misma, escribe "misma toma".

FORMATO
- "hooks[0]" es el hook de la réplica.
- "cuerpo" es todo lo que se dice después del hook. "" si el original no tiene voz.
- Números en letra y emociones entre corchetes en inglés donde ayuden ([casual], [laughs], [short pause]), pocas: el texto se pega en ElevenLabs.
- "letreros": los del original, uno por uno y en el mismo orden, traducidos para la marca. "letreros_hook" de cada variante: esos mismos, con los que cambian por el hook ya cambiados. Si el original no tiene letreros, listas vacías.`;

interface Escrito { titulo: string; hook_hasta: number; cuerpo: string; hooks: { frase: string; cambia: string; letreros_hook: string[] }[] }

export async function escribir(o: { ficha: string | null; marca: string; tomas: { a: number; b: number }[]; visto: Visto; variantes: number; pedido: string; id: () => string }): Promise<{ titulo: string; tomas: Toma[]; variantes: Variante[] }> {
  const fin = o.tomas[o.tomas.length - 1].b, tope = Math.round(fin * 3.3), v = o.visto;
  const original = v.transcript.split(/\s+/).filter(Boolean).length;
  const r = await pedirJson<Escrito>({
    system: SISTEMA,
    contenido: [{ type: 'text', text: `MARCA: ${o.marca}\n\nFICHA DE LA MARCA\n${o.ficha?.slice(0, 16_000) || '(vacía: marca con [CONFIRMAR] todo dato del producto)'}\n\n${o.pedido ? `LO QUE PIDIÓ QUIEN HACE LA TAREA\n${o.pedido}\n\n` : ''}EL ORIGINAL · ${fin} s\nVoz: ${v.transcript || 'no tiene voz'}\nLetreros: ${v.letreros.length ? v.letreros.map((l, i) => `${i + 1}. [${l.a} a ${l.b}] ${l.texto}`).join('\n') : 'no tiene'}\n\nTOMAS\n${o.tomas.map((t, i) => `${i + 1}. [${t.a} a ${t.b}] ${v.tomas[i]}`).join('\n')}\n\nEntrega ${o.variantes} hooks, contando el de la réplica.${original ? ` Tope de hook más cuerpo: ${Math.min(tope, Math.max(12, Math.round(original * 1.1)))} palabras.` : ' No tiene voz: "cuerpo" va vacío y "frase" es el primer letrero.'}` }],
    nombre: 'entregar_replica', descripcion: 'Entrega la réplica del anuncio y sus otros hooks.',
    esquema: obj({
      titulo: str('Cómo reconocer este anuncio, máximo 7 palabras'), hook_hasta: { type: 'number', description: 'Segundo en que termina el hook; coincide con un corte' }, cuerpo: str(),
      hooks: arr(obj({ frase: str(), cambia: str(), letreros_hook: strs(undefined, v.letreros.length, v.letreros.length) }), o.variantes, o.variantes),
    }),
    maxTokens: 8000,
  });
  const cortes = o.tomas.map((t) => t.b);
  const hasta = cortes.reduce((m, c) => (Math.abs(c - r.hook_hasta) < Math.abs(m - r.hook_hasta) ? c : m), cortes[0]);
  const limpio = (x: unknown) => texto(x).replace(/\[(?!CONFIRMAR)[^\]]*\]\s*/g, '');
  return {
    titulo: texto(r.titulo).slice(0, 120) || 'Clon',
    tomas: o.tomas.map((t, i) => ({ id: o.id(), a: t.a, b: t.b, se_ve: v.tomas[i] })),
    variantes: r.hooks.slice(0, o.variantes).map((h, i) => ({
      id: `V${i + 1}`, hook: limpio(h.frase), hasta, cambia: i === 0 || /^misma toma\.?$/i.test(texto(h.cambia)) ? '' : texto(h.cambia).slice(0, 300),
      guion: original ? [texto(h.frase), texto(r.cuerpo)].filter(Boolean).join('\n\n') : '',
      letreros: v.letreros.map((l, k) => ({ ...l, texto: texto(h.letreros_hook[k]) })).filter((l) => l.texto),
    })),
  };
}
