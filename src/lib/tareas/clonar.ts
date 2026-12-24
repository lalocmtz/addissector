// Convierte un video ajeno en una tarea para clonarlo: Gemini lo mira con los
// cortes ya medidos, y Claude escribe la réplica y sus otros hooks para la marca.
import { arr, obj, pedirJson, str, strs } from '@/lib/ai-json';
import { deleteGeminiFile, geminiGenerateJson, mediaPart } from '@/lib/gemini';
import { textoGanadores, type Ganador } from '@/lib/cerebro/ganadores';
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

FORMATO
- "frase" es el hook: la primera idea, la que detiene.
- "cuerpo" es todo lo que se dice después del hook. "" si el original no tiene voz.
- Números en letra y emociones entre corchetes en inglés donde ayuden ([casual], [laughs], [short pause]), pocas: el texto se pega en ElevenLabs.
- "letreros": los del original, uno por uno y en el mismo orden, traducidos para la marca. Lista vacía si no tiene.`;

const METODO = `Eres el mejor guionista de respuesta directa en español de México. Un anuncio ya está replicado y su cuerpo no se toca. Escribes otros hooks para ese mismo cuerpo, con lo que ya le vendió a esta marca.

DE DÓNDE SALE UN HOOK
1. De los GANADORES: anuncios con compras reales. Copia el mecanismo, no solo el tema: qué duda nombra, qué situación pinta, qué dice al revés de lo esperado. Quédate cerca del ganador; no explores por explorar.
2. De las FRASES TEXTUALES de clientes: usa sus palabras.
3. Pesa más quien tiene más compras. Con menos de 20 es solo buena señal. Lo que está en "cansó", en LO QUE PERDIÓ o en prohibido no se usa.

QUÉ HACE BUENO A UN HOOK
- Le habla a UN avatar de la ficha y a UNA duda que trae hoy. Si le queda a dos avatares, está genérico.
- Se entiende en tres segundos, sin contexto y sin conocer la marca.
- Es concreto: un lugar del cuerpo, un momento, algo que alguien dijo, un número. Nada abstracto.
- Suena a persona hablando. Fuera las frases de folleto, "no es X, es Y", "descubre", "imagina" y las preguntas que se contestan con "sí, ¿y?".
- Abre algo que la frase siguiente continúa. Si el hook es una pregunta y lo que sigue la contesta, la respuesta es parte del hook y contesta de verdad la pregunta nueva.
- No contradice ni adelanta el cuerpo, y no cuenta una experiencia inventada como si fuera testimonio.
- Dura lo mismo que el hook original, con dos o tres palabras de margen.
- Si el hook es el comentario de un cliente, usa uno real de las FRASES TEXTUALES, que el cuerpo sí conteste. No inventes comentarios.
- Cumple las reglas y lo prohibido de la ficha. Si falta un dato, [CONFIRMAR: qué falta].

CÓMO TRABAJAS
1. "candidatos": escribe tres veces los hooks que te piden, con mecanismos distintos entre sí.
2. A cada uno léelo pegado a la frase que sigue y ponle calificación de 1 a 10 y su punto débil. Sé duro: un 8 es algo que un comprador real no se saltaría.
3. "elegidos": los mejores, ya corregidos. Mecanismos distintos y al menos dos avatares cuando el cuerpo lo permita. Máximo uno sin evidencia.
   - "frase": el hook. Si el anuncio no tiene voz, el primer letrero.
   - "cambia": con qué toma real abre para probar lo que dice, en menos de 15 palabras. "misma toma" si sirve la del original. Nunca piel, tatuaje o empaque hechos con IA.
   - "letreros": la lista completa de letreros de la réplica, con los del hook ya cambiados. Vacía si no tiene.
   - "avatar": a quién le habla.
   - "base": el nombre exacto del ganador, o la frase del cliente, en que se apoya. "apuesta" si no hay.
Números en letra en lo que se dice en voz. Emociones entre corchetes en inglés solo si ayudan, máximo una.`;

/** "Diego. FI-033-A5: 55 compras, ROAS 2.55". Los números salen de la cuenta, no del modelo. */
const porque = (h: { avatar: string; base: string }, gs: Ganador[]) => {
  const b = texto(h.base), g = b.length > 3 ? gs.find((x) => b.toLowerCase().includes(x.nombre.toLowerCase()) || x.nombre.toLowerCase().includes(b.toLowerCase())) : undefined;
  return [texto(h.avatar), g ? `${g.nombre}: ${g.compras} compras, ROAS ${g.roas.toFixed(2)}` : b].filter(Boolean).join('. ').slice(0, 300);
};

interface Replica { titulo: string; hook_hasta: number; frase: string; cuerpo: string; letreros: string[] }
interface Hook { frase: string; cambia: string; letreros: string[]; avatar: string; base: string }
const cuenta = (x: string) => x.replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter(Boolean).length;

export async function escribir(o: { ficha: string | null; marca: string; tomas: { a: number; b: number }[]; visto: Visto; variantes: number; pedido: string; ganadores: Ganador[]; evitar: string; id: () => string }): Promise<{ titulo: string; tomas: Toma[]; variantes: Variante[] }> {
  const fin = o.tomas[o.tomas.length - 1].b, tope = Math.round(fin * 3.3), v = o.visto, n = v.letreros.length;
  const original = cuenta(v.transcript);
  const ficha = `MARCA: ${o.marca}\n\nFICHA DE LA MARCA\n${o.ficha?.slice(0, 40_000) || '(vacía: marca con [CONFIRMAR] todo dato del producto)'}`;
  const pedido = o.pedido ? `\n\nLO QUE PIDIÓ QUIEN HACE LA TAREA\n${o.pedido}` : '';
  const tomas = o.tomas.map((t, i) => `${i + 1}. [${t.a} a ${t.b}] ${v.tomas[i]}`).join('\n');
  const r = await pedirJson<Replica>({
    system: SISTEMA,
    contenido: [{ type: 'text', text: `${ficha}${pedido}\n\nEL ORIGINAL · ${fin} s\nVoz: ${v.transcript || 'no tiene voz'}\nLetreros: ${n ? v.letreros.map((l, i) => `${i + 1}. [${l.a} a ${l.b}] ${l.texto}`).join('\n') : 'no tiene'}\n\nTOMAS\n${tomas}\n\n${original ? `Tope de hook más cuerpo: ${Math.min(tope, Math.max(12, Math.round(original * 1.1)))} palabras.` : 'No tiene voz: "cuerpo" va vacío y "frase" es el primer letrero.'}` }],
    nombre: 'entregar_replica', descripcion: 'Entrega la réplica del anuncio.',
    esquema: obj({ titulo: str('Cómo reconocer este anuncio, máximo 7 palabras'), hook_hasta: { type: 'number', description: 'Segundo en que termina el hook; coincide con un corte' }, frase: str(), cuerpo: str(), letreros: strs(undefined, n, n) }),
    maxTokens: 5000,
  });
  const otros = o.variantes - 1;
  const hooks = otros < 1 ? [] : (await pedirJson<{ elegidos: Hook[] }>({
    system: METODO,
    contenido: [{ type: 'text', text: `${ficha}${pedido}\n\nGANADORES, ÚLTIMOS 90 DÍAS (de más a menos compras)\n${textoGanadores(o.ganadores) || 'Todavía no hay anuncios con ventas suficientes: apóyate en la ficha y dilo en "base".'}\n\nLO QUE PERDIÓ\n${o.evitar || 'sin datos'}\n\nEL ANUNCIO YA REPLICADO\nHook (${cuenta(r.frase)} palabras, termina en el segundo ${r.hook_hasta}): ${r.frase}\n${original ? `Lo que sigue, igual en todas: ${r.cuerpo}` : 'No tiene voz.'}\nLetreros: ${n ? v.letreros.map((l, i) => `${i + 1}. [${l.a} a ${l.b}] ${texto(r.letreros[i])}`).join('\n') : 'no tiene'}\n\nTOMAS\n${tomas}\n\nEntrega ${otros * 3} candidatos y ${otros} elegidos.` }],
    nombre: 'entregar_hooks', descripcion: 'Entrega los candidatos calificados y los hooks elegidos.',
    esquema: obj({
      candidatos: arr(obj({ frase: str(), mecanismo: str('En qué ganador o frase se apoya y qué hace'), calificacion: { type: 'number' }, debil: str('Su punto débil, leído junto a la frase que sigue') })),
      elegidos: arr(obj({ frase: str(), cambia: str(), letreros: strs(undefined, n, n), avatar: str(), base: str() }), otros, otros),
    }),
    maxTokens: 9000,
  })).elegidos;
  const cortes = o.tomas.map((t) => t.b);
  const hasta = cortes.reduce((m, c) => (Math.abs(c - r.hook_hasta) < Math.abs(m - r.hook_hasta) ? c : m), cortes[0]);
  const limpio = (x: unknown) => texto(x).replace(/\[(?!CONFIRMAR)[^\]]*\]\s*/g, '');
  return {
    titulo: texto(r.titulo).slice(0, 120) || 'Clon',
    tomas: o.tomas.map((t, i) => ({ id: o.id(), a: t.a, b: t.b, se_ve: v.tomas[i] })),
    variantes: [{ frase: r.frase, cambia: '', letreros: r.letreros, avatar: '', base: '' }, ...hooks].slice(0, o.variantes).map((h, i) => ({
      id: `V${i + 1}`, hook: limpio(h.frase), hasta, cambia: i === 0 || /^misma toma\.?$/i.test(texto(h.cambia)) ? '' : texto(h.cambia).slice(0, 300),
      guion: original ? [texto(h.frase), texto(r.cuerpo)].filter(Boolean).join('\n\n') : '',
      porque: porque(h, o.ganadores),
      letreros: v.letreros.map((l, k) => ({ ...l, texto: texto(h.letreros[k]) })).filter((l) => l.texto),
    })),
  };
}
