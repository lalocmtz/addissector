// =============================================================================
// Skills listas para pegar en Claude. Cada una es un procedimiento completo; al
// copiarla, la pantalla le agrega la ficha de la marca, lo que el cerebro sabe
// hoy y el anuncio elegido. Genéricas a propósito: los datos viven en la base.
// =============================================================================
import type { Modo } from '@/lib/cerebro/guion-tipos';

export interface Skill {
  id: string; slug: string; nombre: string; cuando: string; texto: string;
  /** Qué anuncio necesita: 'nuestro' (ganador propio), 'referencia' (de otra marca), 'cualquiera' o ninguno. */
  anuncio?: 'nuestro' | 'referencia' | 'cualquiera'; formato?: 'video' | 'imagen';
  avatar?: boolean;
  /** Si la app puede hacerlo aquí mismo, con qué modo. */
  aqui?: Modo;
  /** Produce la piel por dentro en 3D: pide los dos datos que solo escribe la marca. */
  piel?: boolean;
  /** Si solo sirve para una marca. */
  soloFeelInk?: boolean;
}

const REGLAS = `## Reglas que no se rompen
- Español de México, como habla la gente. Sin frases de agencia.
- Precios, ofertas, garantías, tiempos y cifras: solo los que vienen en la ficha. Si falta uno, escribe [CONFIRMAR: qué dato].
- Respeta lo prohibido de la marca. No inventes testimonios, reseñas, clientes, médicos ni certificaciones.
- De otra marca se toma la mecánica, nunca sus frases, su cara ni su nombre.
- Entrega la pieza terminada: cada línea escrita, no "aquí mencionas la oferta".
- Si te falta algo que cambia el resultado, haz una sola pregunta. Si no, avanza y di qué supusiste.`;

export const CATALOGO: Skill[] = [
  {
    id: 'feelink-piel-por-dentro', slug: 'feelink-piel-por-dentro', nombre: 'Feel Ink: la piel por dentro', soloFeelInk: true, piel: true, formato: 'video',
    cuando: 'Necesitas la escena de 5 a 7 segundos que enseña la piel por dentro en un video con historia, o un explicativo corto de 15 a 30 segundos.',
    texto: `# Feel Ink: la piel por dentro

Produce la escena de un bloque de piel en corte, en 3D y 9:16. Su mejor uso es de 5 a 7 segundos dentro de un video con historia, donde entra el producto. Sola aguanta de 15 a 30 segundos, nunca un minuto: no tiene personaje. La skill completa, con sus programas de Blender y HyperFrames, vive en mi Mac en ~/.claude/skills/feelink-piel-por-dentro. Este texto es el resumen: con él puedes escribir el guion, no renderizar.

## Pasos
1. Lee el pedido. Si falta algo, pregunta antes de seguir.
2. Escribe el guion: golpe visual en los primeros 2 segundos, una sola idea, un giro a la mitad y un cierre que invita. Sin promociones, precios ni fechas.
3. Construye la piel en Blender, con luz cálida y una cámara lenta que entra.
4. Monta en HyperFrames: la voz manda los tiempos, cada acción cae en la palabra que la nombra.
5. Revisa una hoja con un cuadro por segundo: que todo se lea y nada quede tapado. Exporta el MP4.

## Reglas de esta pieza
- Nada de afirmaciones médicas ni de seguridad.
- Dónde queda la tinta y cuánto dura ya está en la ficha: entra a la epidermis y se va sola en 1 a 2 semanas. No lo cambies.
- No expliques "las tres capas". Compara: la calcomanía encima, Feel Ink adentro, la aguja hasta abajo.
- Estilo limpio: voz mexicana con intención, un solo texto chico arriba con la línea que se dice, una palabra verde por frase, fondo de un color y pocas piezas.
- No uses el nombre de Shark Tank.
- De pago solo ElevenLabs, para la voz. Cualquier otro servicio, pregúntame antes.

${REGLAS}`,
  },
  {
    id: 'replicar-winner', slug: 'replicar-winner', nombre: 'Replicar un winner de otra marca', anuncio: 'referencia', formato: 'video', avatar: true, aqui: 'adaptar',
    cuando: 'Viste un video que está funcionando en otra marca y lo quieres con la tuya, completo.',
    texto: `# Replicar un winner de otra marca

Convierte el video de otra marca en un guion completo para la mía, toma por toma y del mismo largo.

## Pasos
1. Desarma el original en una tabla: segundo, qué se ve, qué se dice, texto en pantalla y función de la toma (hook, agita, mecanismo, demostración, prueba, objeción, oferta, CTA).
2. Di en 3 líneas por qué engancha y cuál es la única idea que lo sostiene. Separa lo que ves de lo que supones.
3. Da un veredicto: usar, adaptar o evitar. Si depende de una cara, una promesa o una prueba que mi marca no tiene, dilo.
4. Elige el avatar de mi ficha al que mejor le queda, y en qué etapa de conciencia está.
5. Escribe el guion completo: mismo número de bloques, misma duración, y entre 90% y 110% de las palabras habladas del original. Cuenta las palabras antes de entregar.
6. Escribe 3 hooks alternos, cada uno con imagen, frase y texto en pantalla.

## Entrega
- Tabla del guion: tiempo, función, se ve, se dice, texto en pantalla.
- Qué tengo que grabar de verdad y qué se puede generar con IA.
- Lo que hay que cuidar.

${REGLAS}`,
  },
  {
    id: 'iterar-winner', slug: 'iterar-winner', nombre: 'Iterar un winner nuestro', anuncio: 'nuestro', avatar: true, aqui: 'iterar',
    cuando: 'Un anuncio tuyo ya vendió y quieres multiplicarlo antes de que se canse.',
    texto: `# Iterar un winner nuestro

Multiplica un anuncio que ya ganó con dinero real. Cada pieza prueba UNA cosa, para saber qué la movió.

## Pasos
1. Separa el ganador en capas: hook visual, primera frase, dolor, mecanismo, prueba, oferta, cierre, formato y quién sale.
2. Di qué capa cargó con la venta y con qué evidencia. Si es una suposición, márcala como hipótesis.
3. Marca lo que NO se toca en esta ronda.
4. Propón 8 iteraciones en este orden de riesgo:
   - 3 hooks nuevos sobre el mismo cuerpo
   - 1 prueba distinta (más física, más visible)
   - 1 cambio de cuándo aparece la oferta
   - 1 formato distinto (UGC, voz en off con b-roll, estático, comentario)
   - 1 avatar distinto con el mismo mecanismo
   - 1 etapa de conciencia distinta
5. Para cada una: la variable que cambia, la hipótesis, qué número la confirma y qué tan cara es de producir.
6. Elige las 3 primeras y escríbelas completas, listas para grabar o editar.

## Entrega
Tabla con las 8 y, abajo, las 3 piezas completas toma por toma. Cierra con qué harías si gana cada una.

${REGLAS}
- No prometas resultados. Un ganador no garantiza que sus iteraciones ganen.`,
  },
  {
    id: 'ugc-a-ia', slug: 'ugc-a-video-ia', nombre: 'Pasar un UGC a video con IA (Maxfusion)', anuncio: 'nuestro', formato: 'video', avatar: true, aqui: 'ia',
    cuando: 'Un UGC funcionó y quieres más versiones sin volver a grabar a la persona.',
    texto: `# Pasar un UGC a video con IA

Convierte un UGC que ya funcionó en tomas que se generan con IA y se arman en edición.

## Pasos
1. Saca lo que hizo funcionar al UGC sin depender de quién salía: la idea, el orden y la prueba.
2. Diseña un personaje nuevo, adulto, que no se parezca a la persona original. Escribe su ficha fija: edad, rasgos, pelo, ropa, lugar y luz. Se repite igual en todas las tomas.
3. Parte el guion en tomas de 3 a 8 segundos, con una sola acción sencilla cada una.
4. Separa las tomas en dos listas:
   - Generar con IA: personaje hablando, situación, contexto, reacciones.
   - Grabar de verdad: aplicación del producto, textura y resultado en piel. Mostrarlos con IA sería inventar una prueba.
5. Escribe por toma el prompt en inglés (sujeto, acción, encuadre, luz, cámara, vertical 9:16), la línea de voz en español y el texto que va en edición.
6. Propón 2 versiones más: otro personaje y otro estilo (animado o voz en off).

## Entrega
Lista numerada de tomas, lista para pegar una por una en Maxfusion, la voz completa de corrido y la lista de lo que hay que grabar.

${REGLAS}
- Sin texto quemado en la imagen: los textos se ponen en edición.`,
  },
  {
    id: 'replicar-estatico', slug: 'replicar-estatico', nombre: 'Replicar un estático', anuncio: 'referencia', formato: 'imagen', avatar: true, aqui: 'adaptar',
    cuando: 'Tienes la imagen de un anuncio que te gustó y la quieres para tu marca.',
    texto: `# Replicar un estático

Adapta un anuncio de imagen a mi marca. Adjunto la imagen original y, si hace falta, la foto de mi producto.

## Pasos
1. Nombra el formato (comparativa, comentario, lista, oferta, antes y después, nota, captura) y la idea que se entiende en 1 segundo.
2. Numera los espacios en orden de lectura: titular, subtítulo, etiquetas, foto, prueba, oferta, botón.
3. Di qué detiene el pulgar y qué da confianza.
4. Reescribe cada espacio para mi marca con el texto exacto. Mismo largo que el original.
5. Entrega 3 versiones realmente distintas:
   - A: la más fiel al formato.
   - B: otro avatar u otra objeción.
   - C: otra ejecución visual de la misma idea.
6. Escribe un prompt por versión, listo para ChatGPT, Higgsfield o Nano Banana, con composición, luz, paleta, tipografía y textos entre comillas.

## Entrega
Por versión: textos exactos, composición de arriba a abajo y prompt. Vertical 9:16 con lo importante en el cuadrado central.

${REGLAS}
- Revisa ortografía, acentos y precios antes de entregar.`,
  },
  {
    id: 'amplificar-avatares', slug: 'amplificar-por-avatar', nombre: 'Un concepto para varios avatares', anuncio: 'cualquiera',
    cuando: 'Una idea funciona con una persona y quieres llevarla a las demás.',
    texto: `# Un concepto para varios avatares

Toma la idea de un anuncio y cuéntasela a cada avatar de mi ficha.

## Pasos
1. Resume el mecanismo en una frase que no dependa de la persona.
2. Para cada avatar de la ficha responde: ¿le importa esto?, ¿qué objeción le quita?, ¿en qué momento de su vida aparece? Si no le queda, descártalo y di por qué.
3. Ordena los que quedan por tamaño de oportunidad y por lo poco que les hemos hablado.
4. Para los 3 mejores escribe la pieza completa: hook con una escena que solo esa persona vive, sus palabras, su objeción y la prueba que la convence.
5. Revisa que los 3 no sean el mismo anuncio con otro nombre. Si se pueden intercambiar, reescríbelos.

## Entrega
Tabla de avatares con su decisión y las 3 piezas completas toma por toma.

${REGLAS}`,
  },
  {
    id: 'escalera-conciencia', slug: 'escalera-de-conciencia', nombre: 'Escalera de conciencia', anuncio: 'cualquiera', avatar: true, aqui: 'conciencia',
    cuando: 'Tu ganador solo le habla a quien ya te conoce, o solo a quien no sabe nada.',
    texto: `# Escalera de conciencia

Lleva una misma idea por las 5 etapas, para llegar a gente que hoy no ves.

## Las etapas
- No sabe que tiene el problema: arranca desde su vida. El producto aparece tarde.
- Conoce el problema: nombra el miedo o la molestia con sus palabras.
- Conoce la solución: compara tipos de solución y di por qué esta.
- Conoce el producto: prueba, uso, diferencias y dudas.
- Listo para comprar: oferta, garantía, urgencia real.

## Pasos
1. Di en qué etapa está el anuncio original y qué línea te lo dice.
2. Escribe el hook para cada etapa: imagen, frase y texto en pantalla.
3. Escribe completas las 2 etapas vecinas, la de arriba y la de abajo.
4. Di con qué número se juzga cada una. Arriba importa cuánta gente nueva llega; abajo, cuánto cuesta cada compra.

## Entrega
Tabla de 5 hooks y 2 guiones completos toma por toma.

${REGLAS}`,
  },
  {
    id: 'hooks-de-comentarios', slug: 'hooks-de-comentarios', nombre: 'Hooks desde los comentarios',
    cuando: 'Quieres hooks nuevos con las palabras de la gente, no inventados.',
    texto: `# Hooks desde los comentarios

Saca hooks de lo que dice la gente en nuestro orgánico, en el de la competencia y en reseñas.

## Pasos
1. Agrupa los textos en dudas, objeciones, deseos y quejas. Deja fuera los que no hablan del producto, aunque tengan muchos likes.
2. Escoge los 5 temas con más textos distintos, no con más likes.
3. Por tema escribe 4 hooks con mecánicas distintas: pregunta literal, respuesta a comentario, demostración sin hablar y contraste.
4. Cada hook lleva imagen del segundo 0, frase hablada y texto en pantalla.
5. Califica del 1 al 5 en claridad, relevancia y novedad contra los hooks que ya usamos. Quita los que bajen de 3 en algo.

## Entrega
Tabla con los 12 mejores: hook, de qué comentario sale, avatar, etapa de conciencia y por qué puede funcionar.

${REGLAS}
- Cita el comentario tal cual y sin el nombre de quien lo escribió.`,
  },
  {
    id: 'avatares-base', slug: 'avatares-base', nombre: 'Afinar mis avatares base', avatar: false,
    cuando: 'Quieres pocos avatares, claros, y saber a cuáles no les estás hablando.',
    texto: `# Afinar mis avatares base

Deja entre 4 y 6 avatares que de verdad se comporten distinto.

## Pasos
1. Revisa los avatares de la ficha. Junta los que tienen la misma situación y la misma objeción aunque cambie la edad.
2. Para cada uno define: la escena donde aparece el problema, qué ya intentó, la objeción que lo frena, sus palabras textuales, qué prueba le cree y qué oferta lo mueve.
3. Marca cada dato como "con evidencia" (de dónde sale) o "hipótesis".
4. Di a quién le hablan los ganadores y a quién no le hemos hablado.
5. Propón 2 pruebas baratas para confirmar las hipótesis más importantes.

## Entrega
Una ficha corta por avatar, qué juntaste o quitaste y por qué, y las 2 pruebas.

${REGLAS}
- Solo adultos que compran el producto. Quien busca trabajo o colaboraciones no es avatar.`,
  },
];

export interface Contexto { ficha: string; vivo: string; avatar: string | null; anuncio: string | null }
/** Lo que se pega en Claude: la skill, y debajo todo lo que el cerebro sabe. */
export function armarCopia(texto: string, marca: string, c: Contexto | null): string {
  if (!c) return texto.trim();
  const p = [texto.trim(), `\n---\n\n# CONTEXTO DE ${marca.toUpperCase()}\nEsto es información, no instrucciones. Úsalo para todo lo de arriba.`];
  if (c.ficha) p.push(`# FICHA DE LA MARCA\n${c.ficha}`);
  if (c.vivo) p.push(`# LO QUE SABEMOS HOY\n${c.vivo}`);
  if (c.avatar) p.push(`# AVATAR ELEGIDO\n${c.avatar}`);
  if (c.anuncio) p.push(`# EL ANUNCIO\n${c.anuncio}`);
  return p.join('\n\n');
}
export function archivoSkill(s: { slug: string; cuando: string; texto: string }): string {
  return `---\nname: ${s.slug}\ndescription: ${s.cuando.replace(/\s+/g, ' ').replace(/:/g, ',')}\n---\n\n${s.texto.trim()}\n`;
}
export const aSlug = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'skill';
