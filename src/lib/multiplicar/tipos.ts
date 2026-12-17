// Multiplicar un video: de uno que ya funcionó (o que se hizo viral) salen varias
// piezas en estilos distintos. Sin servidor: lo usan la API y la pantalla.
import { ESCENA_PIEL, HISTORIA_DURA as UN_MINUTO, REGLAS_VIDEO } from '@/lib/previa/historia';
import { DATOS_FEEL_INK, esFeelInk, guionTexto, nombrePieza, promptClaudeCode, SIN_COSTO, type Bloque, type Pedido, type Previa } from '@/lib/previa/tipos';

export type EstiloId = 'caricatura' | 'monito' | 'piel' | 'chat' | 'pizarron' | 'papel' | 'retro' | 'objetos' | 'azul3d' | 'exagerado' | 'foco' | 'neon' | 'lowpoly' | 'nocompres' | 'real' | 'hook' | 'angulo' | 'cara' | 'final';
export interface Estilo { id: EstiloId; nombre: string; que: string; /** Va en el nombre de la pieza: así los reportes comparan estilos. */ formato: string; porDefecto: number; /** Ya no se elige. Se conserva para abrir los lotes viejos. */ retirado?: boolean; /** 'cambio' = trabaja sobre el mismo video: solo sirve con un original. */ tipo?: 'cambio'; tope?: number; /** Necesita créditos de algún servicio. */ cuesta?: boolean; /** Formato equivalente en el Estudio IA. */ estudio: string; /** Segundos que aguanta este formato. */ dura: [number, number]; /** Cómo se dice aquí la misma idea: quién la cuenta, cómo se ve el problema y cómo entra el producto. */ traduce: string; escribir: string; dibujo: string; produccion: string }

const LOCAL = `Se arma con HyperFrames (HTML y código, render en mi Mac).
  VOZ PRIMERO: ElevenLabs, modelo eleven_v4, voz "Alex - Young Mexican Commercial" (voice_id s0IaPJLzx1mLn6aEq5fu) salvo que la marca tenga otra. La respuesta ya trae los tiempos por palabra: no transcribas, arma todo sobre ellos. Escribe para que suene: frases cortas, pausas, una palabra en mayúsculas para el golpe y una etiqueta de intención al cambiar de tono ([curious], [casual], [warmly]). Saca dos tomas y quédate con la más expresiva: dos tomas de 1 minuto son unos 1,600 créditos. Está autorizado: al entregar dime cuántos gastaste.
  TEXTO: uno solo en pantalla. La línea que se está diciendo, arriba, chica (64 px en 1080 de ancho), en Figtree 600, sin caja ni fondo. Sobre fondo oscuro: blanco, las palabras ya dichas se apagan y el color de marca queda para una palabra por frase. Sobre fondo claro: negro la palabra que suena, gris las ya dichas y el azul de marca para el acento (si la marca no tiene azul, su color más oscuro). Sin títulos aparte: lo que el guion marca como "En pantalla" solo se usa en los momentos sin voz.
  IMAGEN: un solo color de fondo y pocas piezas. Lo que dice la voz se ve en ese momento. Render final en calidad completa, nunca un borrador ampliado.
  SONIDO: música propia muy baja y un efecto corto por acción. Debe sentirse orgánico y elegante, no comercial: sin placas, sin logo fijo, sin transiciones de plantilla.`;
export const ESTILOS: Estilo[] = [
  {
    id: 'caricatura', nombre: 'Caricatura', que: 'Un personaje vive la historia y se toma cada frase al pie de la letra.', formato: 'CARTOON', porDefecto: 3,
    estudio: 'hibrido',
    dura: UN_MINUTO, traduce: 'La vive un personaje. Cada momento es un gag físico que le pasa a él. El mundo se toma sus palabras al pie de la letra.',
    escribir: 'Dibujos animados 2D con un personaje original y un mundo a color. Cada frase tiene un gag físico y literal: si dice "para siempre", se ve una cadena. El personaje quiere algo concreto, algo se lo impide y eso se le nota en la cara y en el cuerpo.',
    dibujo: 'caricatura 2D a color, personaje original de formas redondas, contorno grueso y fondo con un lugar reconocible.',
    produccion: `Usa la skill explicativos-virales en modo Historia, pero genera la voz directo en ElevenLabs: sáltate sus pasos de Higgsfield. En textos manda lo que sigue, no la skill. ${LOCAL}`,
  },
  {
    id: 'monito', nombre: 'Monito de palitos', que: 'Un mismo monito vive la historia completa, de la peor escena al regreso.', formato: 'MONITO', porDefecto: 3,
    estudio: 'hibrido',
    dura: UN_MINUTO, traduce: 'La cuenta un narrador y la vive un solo monito. Cada momento es un gesto y un objeto: lo que siente se ve en su postura.',
    escribir: 'Monito de palitos (cabeza redonda, cuerpo de líneas) en fondo claro casi vacío, un solo objeto por escena. El mismo monito vive la historia completa. Un segundo monito lo ve pasar vergüenza al principio y regresa al final. Los intentos fallidos repiten el mismo gesto, cada vez peor, y el cambio rompe esa repetición.',
    dibujo: 'monito de palitos: cabeza circular sin relleno y cuerpo de líneas negras gruesas sobre fondo claro, un solo objeto a color por cuadro.',
    produccion: `${LOCAL} El monito es un SVG con articulaciones (cabeza, torso, brazos y piernas en dos tramos) que se mueve con una sola línea de tiempo. Cada escena cambia de objeto o de lugar, no de personaje. Antes de animar todo, enséñame 4 cuadros quietos.`,
  },
  {
    id: 'piel', nombre: 'Piel por dentro 3D', que: 'La cámara entra a la piel y explica el mecanismo.', formato: 'MECH', porDefecto: 0, retirado: true,
    estudio: 'azul3d',
    dura: [18, 30], traduce: 'La cuenta un narrador y la cámara es quien descubre. El problema y la solución se ven adentro, como lugar y no como frase.',
    escribir: 'Corte de piel en 3D (epidermis, dermis, hipodermis, folículos, poros). La historia es una comparación de dónde queda cada uno: la calcomanía pegada encima, Feel Ink adentro de la epidermis, el tatuaje de aguja hasta la dermis. No expliques "las tres capas": contesta una sola duda (por qué aguanta el agua, por qué se va solo, por qué no se ve pegado). Usa lo que dice la ficha en "Cómo funciona el producto".',
    dibujo: 'corte de piel en 3D con luz cálida.',
    produccion: 'Usa la skill feelink-piel-por-dentro.',
  },
  {
    id: 'chat', nombre: 'Conversación en pantalla', que: 'La historia contada en mensajes, notas o una búsqueda.', formato: 'CHAT', porDefecto: 2,
    estudio: 'hibrido',
    dura: UN_MINUTO, traduce: 'La cuentan dos personas escribiéndose, y a una le está pasando. Cada momento es un mensaje que obliga a leer el siguiente. El producto aparece porque uno se lo manda al otro.',
    escribir: 'Todo pasa en una pantalla de celular genérica: un chat entre amigos, una nota o una búsqueda. Cada mensaje dura lo que tarda en leerse (máximo 9 palabras) y abre una duda que contesta el siguiente. Es ficción evidente: nunca lo presentes como reseña, captura real ni testimonio de un cliente.',
    dibujo: 'pantalla de celular genérica con burbujas de mensajes vacías, sin copiar la interfaz de ninguna app.',
    produccion: `${LOCAL} La interfaz es inventada: no copies la de ninguna app. Los mensajes entran uno por uno con sonido corto.`,
  },
  {
    id: 'pizarron', nombre: 'Pizarrón que se dibuja solo', que: 'Una mano invisible dibuja a una persona y lo que le pasa mientras la voz lo cuenta.', formato: 'PIZARRON', porDefecto: 0, estudio: 'hibrido',
    dura: UN_MINUTO, traduce: 'El narrador dibuja a una persona y la sigue. Cada momento agrega un trazo al mismo dibujo, y el cambio lo completa.',
    escribir: 'Fondo claro de pizarrón o cuaderno. Todo aparece trazándose en vivo, con línea negra y un solo color de acento. Cada frase agrega un trazo al mismo dibujo, y al final el dibujo completo da el remate. Nada se borra hasta el giro.',
    dibujo: 'trazo a mano en plumón negro sobre blanco, con un solo acento de color.',
    produccion: `${LOCAL} Cada dibujo es un SVG cuyos trazos se revelan con stroke-dashoffset al ritmo de la voz.`,
  },
  {
    id: 'papel', nombre: 'Recortes de papel', que: 'Collage con recortes que brincan, estilo stop motion.', formato: 'PAPEL', porDefecto: 2, estudio: 'hibrido',
    dura: UN_MINUTO, traduce: 'La vive un personaje recortado. Cada momento es una pieza nueva del collage; los intentos fallidos se rompen o se arrancan.',
    escribir: 'Collage de papel recortado: figuras con borde blanco irregular, sombras cortas, cinta adhesiva y garabatos. Se mueve a saltos, 8 a 12 cuadros por segundo. Cada escena se arma pieza por pieza y se desarma para dar paso a la siguiente.',
    dibujo: 'collage de papel recortado con bordes blancos irregulares, sombras cortas y garabatos.',
    produccion: `${LOCAL} Movimiento a 12 cuadros por segundo dentro de un video a 30. Las piezas son SVG originales o fotos que yo te dé.`,
  },
  {
    id: 'retro', nombre: 'Videojuego retro', que: 'La historia contada como un juego de los 90, con niveles y vidas.', formato: 'PIXEL', porDefecto: 0, estudio: 'hibrido',
    dura: UN_MINUTO, traduce: 'La vive el personaje del juego y la cuentan letreros y marcadores. Cada momento es un nivel; en el costo pierde una vida. El producto es el objeto que desbloquea el final.',
    escribir: 'Videojuego de pixeles inventado, visto de lado. El personaje pasa niveles; cada nivel es una situación o una objeción, y el enemigo final es la duda más grande. Marcadores, vidas y "nivel superado" cuentan la historia. Nada que recuerde a un juego real.',
    dibujo: 'escena de videojuego de pixeles original, vista lateral, con bloques grandes y pocos colores.',
    produccion: `${LOCAL} Dibuja en un canvas de 180x320 y amplíalo sin suavizar. Sonidos de 8 bits hechos con ffmpeg. Personaje y mundo originales.`,
  },
  {
    id: 'objetos', nombre: 'Objetos que hablan', que: 'Las cosas discuten entre ellas: la calcomanía, la aguja, la toalla.', formato: 'OBJETOS', porDefecto: 0, estudio: 'hibrido',
    dura: UN_MINUTO, traduce: 'La vive un objeto que quiere pertenecer y los demás lo juzgan. Cada momento es un turno de la pelea. El producto gana con un hecho, no con elogios.',
    escribir: 'Los personajes son objetos con ojos y boca simples, y cada uno tiene una sola manía. Discuten en un lugar cotidiano. El conflicto es de ego: cada uno presume algo y otro lo desmiente con un hecho. Diálogos de máximo 9 palabras.',
    dibujo: 'objetos cotidianos con ojos y boca simples, caricatura 2D a color.',
    produccion: `${LOCAL} Boca con 4 formas sincronizadas al volumen de la voz. Una voz distinta por objeto.`,
  },
  {
    id: 'azul3d', nombre: 'Explicativo 3D, fondo azul', que: 'Una sola cámara recorre objetos 3D en fondo azul, con narrador calmado.', formato: 'AZUL3D', porDefecto: 0, cuesta: true, estudio: 'azul3d',
    dura: UN_MINUTO, traduce: 'Un narrador calmado sigue a un muñeco 3D sin soltarlo. Cada momento es un objeto enorme que se le atraviesa o lo ayuda.',
    escribir: 'Narrador calmado que explica algo curioso. Escenario 3D de un solo color azul, objetos realistas a escala absurda y una cámara que nunca corta. Cada frase corresponde a un objeto que se transforma en el siguiente.',
    dibujo: 'objetos 3D limpios sobre fondo azul liso, luz suave.',
    produccion: 'Este estilo necesita generar clips con créditos. Antes de generar, dime cuántos clips son y cuánto cuesta, y espera mi sí. Puede producirse en el Estudio IA con el formato "3D fondo azul" o con la skill zack-d-films.',
  },
  {
    id: 'exagerado', nombre: 'El problema hecho cuerpo', que: 'El problema se vuelve un personaje exagerado y un narrador chiquito lo explica.', formato: 'EXAGERADO', porDefecto: 0, estudio: 'azul3d', dura: UN_MINUTO, traduce: 'El protagonista vive y un narrador chico en la esquina lo cuenta. Cada momento empeora o mejora el cuerpo del personaje. El cambio se ve en un solo cuadro.',
    escribir: 'Un personaje hecho del problema: un brazo cubierto de calcomanías despegadas, un hombre encadenado a un "para siempre". Lugares cotidianos donde le estorba y lo avergüenza un poco. Narrador pequeño en una esquina, siempre en el mismo lugar. Exagera la situación, nunca el cuerpo de una persona real.',
    dibujo: 'personaje exagerado a color sobre fondo liso y un narrador pequeño en la esquina inferior.',
    produccion: `${LOCAL} Personaje y narrador en SVG con articulaciones, o en Blender con contorno negro (toon).`,
  },
  {
    id: 'foco', nombre: 'Escenario oscuro con reflector', que: 'Fondo negro, una luz, líneas simples y una palabra a la vez.', formato: 'FOCO', porDefecto: 0, estudio: 'explicativo', dura: UN_MINUTO, traduce: 'Una voz íntima cuenta lo que le pasa a una figura bajo la luz. El miedo y la vergüenza quedan en la sombra; en el cambio la figura entra a la luz.',
    escribir: 'Escenario negro con un cono de luz y dibujos de línea blanca, mínimos. Una sola cosa iluminada por escena. La palabra clave aparece sola y grande. Tono de reflexión, para temas de identidad, arrepentimiento o decisión.',
    dibujo: 'escenario negro, un cono de luz y figuras de línea blanca muy simples.',
    produccion: `${LOCAL} Todo en SVG y CSS. La luz se mueve y lleva la mirada.`,
  },
  {
    id: 'neon', nombre: 'Líneas de neón', que: 'Rayos X de líneas brillantes sobre fondo oscuro que muestran lo escondido.', formato: 'NEON', porDefecto: 0, estudio: 'wireframe', dura: UN_MINUTO, traduce: 'Un narrador sigue a una silueta de línea. Cada momento enciende una parte: el problema brilla en rojo y la solución en el color de acento.',
    escribir: 'Plano de líneas brillantes sobre azul muy oscuro, como rayos X: un brazo, una casa, una mochila. La cámara atraviesa el objeto y enciende una parte por escena. Sirve para enseñar lo que no se ve a simple vista.',
    dibujo: 'dibujo de líneas finas brillantes turquesa sobre azul muy oscuro, con una parte encendida en rojo.',
    produccion: `${LOCAL} Líneas SVG con brillo, reveladas al ritmo de la voz.`,
  },
  {
    id: 'lowpoly', nombre: 'Mundo 3D de bloques', que: 'Muñecos simples en una ciudad 3D viven una historia de principio a fin.', formato: 'LOWPOLY', porDefecto: 0, estudio: 'hibrido', dura: UN_MINUTO, traduce: 'La cuenta un narrador de historias. Cada momento es un lugar del recorrido. El problema lo persigue y el producto le abre camino.',
    escribir: 'Mundo 3D de formas simples y pocos colores, con una cámara que sigue al personaje sin soltarlo. Una sola pregunta abierta desde el segundo 0 que se contesta al final.',
    dibujo: 'mundo 3D de formas simples con pocos polígonos, muñeco sin rasgos y colores planos.',
    produccion: `Blender con Python para la escena y la animación. ${LOCAL} Antes del render completo, enséñame 4 cuadros.`,
  },
  {
    id: 'nocompres', nombre: 'No compres esto', que: 'Alguien se queja a cámara de algo que en realidad es una ventaja.', formato: 'NOCOMPRES', porDefecto: 0, estudio: 'ugc', dura: [20, 40], traduce: 'La cuenta una persona a cámara, quejándose. Cada momento es una queja que esconde un beneficio. La prueba se ve en el primer segundo.',
    escribir: 'Abre con "no compres…" y la prueba a la vista. Cada línea es una queja que en el fondo presume algo cierto: "ya nadie me cree que se quita". Cambia de ropa o de lugar en cada línea. Solo quejas apoyadas en hechos de la ficha. Es un actor que presenta la marca: no inventa su historia de cliente ni semanas de uso.',
    dibujo: 'persona adulta a cámara en un cuarto cotidiano, plano vectorial.',
    produccion: 'Lo graba una persona real con su teléfono: entrégame el guion línea por línea, con ropa y lugar, y después edita lo que yo te dé con ffmpeg. Un solo texto: la línea que se dice, chica, blanca y sin fondo, con una palabra en el color de marca.',
  },
  {
    id: 'real', nombre: 'Reedición con tomas reales', que: 'El mismo video con otro inicio y otro orden, usando lo que ya está grabado.', formato: 'REEDIT', porDefecto: 0, tipo: 'cambio',
    estudio: 'hibrido',
    dura: [20, 45], traduce: 'La cuenta la persona que ya salió en el original. Cambian el orden y las tomas, no los momentos.',
    escribir: 'Se edita con el video original y B-roll propio, sin volver a grabar. Cada bloque dice qué toma usar. La voz solo usa líneas que ya se dicen en el original, en otro orden; lo nuevo va como texto en pantalla.',
    dibujo: 'personas adultas en escenas cotidianas, plano vectorial.',
    produccion: 'Usa la skill iterar-video con el video original, que te voy a adjuntar. No generes voz ni caras: solo cortes, orden y textos.',
  },
  {
    id: 'hook', nombre: 'Hooks nuevos', que: 'El mismo cuerpo con otros 3 segundos al inicio.', formato: 'HOOK', porDefecto: 0, tipo: 'cambio', tope: 20, estudio: 'hibrido',
    dura: [2, 4], traduce: 'Solo se traduce el primer momento.',
    escribir: 'Cambia SOLO el inicio, de 0 a 3 segundos. El cuerpo y el final son los del original. Reparte parejo entre estos tipos, sin repetir idea: llamado a un grupo, pregunta, afirmación fuerte, historia personal, número, enemigo, visual sin palabras, dato curioso, polémica y resultado. El hook habla del problema en general: nunca le dice a quien mira que tiene un defecto. Debe conectar con la primera frase del cuerpo sin que se note el pegue. "se_ve" dice cómo se hace: inicio animado de 3 segundos, toma que ya existe en el original, o texto sobre una toma.',
    dibujo: 'el primer cuadro del hook.', produccion: 'Edita con ffmpeg el video original, que te voy a adjuntar: conserva cuerpo y final, y cambia solo los primeros 3 segundos. Los inicios animados van con HyperFrames. No clones la voz de nadie: si el hook lleva voz nueva, dame la lista de líneas para grabarlas y déjalo con texto en pantalla mientras tanto.',
  },
  {
    id: 'angulo', nombre: 'Otros ángulos', que: 'La misma estructura, con otra razón para comprar.', formato: 'VIDEO', porDefecto: 0, tipo: 'cambio', tope: 10, estudio: 'hibrido',
    dura: [20, 60], traduce: 'Los momentos van en el mismo orden y con el mismo ritmo del original; cambia la razón de compra.',
    escribir: 'Conserva la estructura y el ritmo del original, bloque por bloque, y cambia la razón de compra. Cada variante vende un solo beneficio distinto, sacado de la ficha, de las objeciones o de frases reales de clientes. El cuerpo enseña algo: cómo funciona, de dónde viene o para qué sirve.',
    dibujo: 'personas adultas en situaciones cotidianas, plano vectorial.', produccion: 'Se graba con la misma persona del original o se produce como animación. Dime cuál conviene para cada uno antes de empezar.',
  },
  {
    id: 'cara', nombre: 'Otras caras', que: 'El mismo guion, dicho por otra persona o personaje.', formato: 'UGC', porDefecto: 0, tipo: 'cambio', tope: 8, estudio: 'ugc',
    dura: [10, 60], traduce: 'Los momentos son los mismos; cambia quién los dice y con qué palabras.',
    escribir: 'El guion es el del original. Cambia quién lo dice: edad (siempre adulto), oficio, ciudad, lugar donde graba y forma de hablar. "se_ve" describe a la persona y el lugar. "voz" trae las 2 o 3 líneas que se ajustan a su forma de hablar; lo demás queda igual. Es un actor que presenta la marca: nunca dice que ya lo compró ni da testimonio.',
    dibujo: 'retrato de medio cuerpo de una persona adulta en su lugar, plano vectorial.', produccion: 'Lo graba una persona real con este guion. Con actores generados por IA cuesta créditos: dime cuánto y espera mi sí.',
  },
  {
    id: 'final', nombre: 'Otros finales', que: 'El mismo video con otra última escena y otra última frase.', formato: 'FINAL', porDefecto: 0, tipo: 'cambio', tope: 5, estudio: 'hibrido',
    dura: [3, 8], traduce: 'Solo se traduce el último momento.',
    escribir: 'Cambia SOLO los últimos 4 a 6 segundos. El hook y el cuerpo son los del original. Cada final mueve una sola cosa: qué decide la persona, qué se ve al último o la frase de antes del cierre.',
    dibujo: 'el cuadro final.', produccion: 'Edita con ffmpeg el video original, que te voy a adjuntar: conserva hook y cuerpo, y cambia solo el final con HyperFrames o con tomas que ya existen.',
  },
];
export const estilo = (id: string) => ESTILOS.find((e) => e.id === id);
/** Los que se cuentan en 1 minuto con los 9 momentos. Los demás cambian un video que ya existe o se graban con una persona. */
export const esHistoria = (e?: Pick<Estilo, 'dura'>) => e?.dura === UN_MINUTO;

/** Desde dónde se entra a la historia. No cambia los 9 momentos, y solo aplica al empezar desde cero. */
export const ESTRUCTURAS = [
  { id: 'libre', nombre: 'Que Claude elija', escribir: 'Elige para cada video la entrada que mejor cuente la idea, y que no se repitan.' },
  { id: 'quepasaria', nombre: '¿Qué pasaría si…?', escribir: 'Pregunta absurda en el segundo 0 y consecuencias que escalan paso a paso hasta el remate.' },
  { id: 'todomenos', nombre: 'Todo menos esto', escribir: 'Los intentos fallidos siguen el mismo patrón, cada uno peor; el producto es el que lo rompe.' },
  { id: 'comparacion', nombre: 'Este contra este otro', escribir: 'Dos o tres opciones en la misma prueba, en la misma pantalla. Gana la que resuelve la duda, con un hecho.' },
  { id: 'dias', nombre: 'Día 1, día 7, día 15', escribir: 'El mismo personaje y lugar en distintos días. Solo cambia una cosa y esa cosa cuenta la historia.' },
  { id: 'mito', nombre: 'Mito y verdad', escribir: 'Se dice en voz alta lo que todos creen, se desmiente con un hecho visible y se explica en una frase.' },
  { id: 'novela', nombre: 'Novela', escribir: 'Conflicto entre personas con un secreto. Cada escena termina en una duda. El producto resuelve o complica el enredo.' },
] as const;
export type EstructuraId = (typeof ESTRUCTURAS)[number]['id'];

/** Repartos listos. El de 50 sigue la idea de cambiar una sola cosa por grupo. */
export const PAQUETES: { id: string; nombre: string; que: string; reparto: Partial<Record<EstiloId, number>> }[] = [
  { id: 'formatos', nombre: '1 idea, 3 formatos', que: 'Empieza aquí: el mismo mensaje en tres formatos opuestos, para ver cuál gana.', reparto: { caricatura: 1, monito: 1, nocompres: 1 } },
  { id: 'estilos', nombre: '10 en estilos animados', que: 'La misma idea en cuatro estilos, con varias situaciones de cada uno.', reparto: { caricatura: 3, monito: 3, papel: 2, chat: 2 } },
  { id: 'hooks', nombre: '10 hooks', que: 'Para el formato que ya ganó: mismo cuerpo, otro inicio.', reparto: { hook: 10 } },
  { id: 'completo', nombre: 'Paquete 50', que: '20 hooks, 10 ángulos, 8 caras, 7 estilos y 5 finales.', reparto: { hook: 20, angulo: 10, cara: 8, final: 5, caricatura: 2, monito: 1, papel: 1, chat: 1, pizarron: 1, objetos: 1 } },
];
export const TOPE = 50;
/** Cambia un pedazo corto del original; los demás son guion completo. */
export const esPieza = (id: EstiloId) => id === 'hook' || id === 'cara' || id === 'final';
export const topeDe = (e: Estilo) => e.tope ?? 5;
/** Aproximado en dólares con la clave de la app. La historia de 1 minuto cuesta más: es larga y a veces se corrige una vez. */
export const costoLote = (reparto: Partial<Record<EstiloId, number>>) => ESTILOS.reduce((s, e) => s + (Number(reparto[e.id]) || 0) * (esPieza(e.id) ? 0.012 : esHistoria(e) ? 0.11 : 0.045), 0.1);

export type Meta = 'venta' | 'viral' | 'adaptar';
export const METAS: Record<Meta, { nombre: string; que: string; escribir: string }> = {
  venta: { nombre: 'Vender', que: 'Para Meta: la historia vende sola, sin precios ni promociones, y cierra con una acción.', escribir: 'ANUNCIO EVERGREEN: tiene que servir igual dentro de seis meses. Vende por lo que le pasa al personaje, no por una condición de compra.' },
  viral: { nombre: 'Orgánico viral', que: 'Para TikTok y Reels: que lo vean completo y lo manden.', escribir: 'ORGÁNICO: cero venta en la voz. Engancha, explica o escala, un solo dato, algo que la persona se lleva gratis, y un final que conecta con el principio o da una razón para mandárselo a alguien. El producto es parte de la historia, no un corte comercial. No nombres plataformas, para poder pautarlo después.' },
  adaptar: { nombre: 'Adaptar un viral ajeno', que: 'Toma la mecánica de un video de otra cuenta y tráela a la marca.', escribir: 'EL ORIGINAL ES DE OTRA CUENTA: se toma su mecánica (cómo engancha, cómo escala, cómo remata) y se escribe de cero. Ni sus frases, ni su personaje, ni su nombre.' },
};

export interface Receta { porque: string; mecanismo: string; /** El camino de la historia en orden: lo que todos los formatos repiten. Los lotes viejos traen aquí las jugadas del producto, o nada. */ jugadas?: string[]; conservar: string[]; frases: string[] }
export interface Plan { estilo: EstiloId; titulo: string; angulo: string; conciencia: string; avatar: string; hook: string; idea: string; cambia: string; /** Lo que vive el personaje. Solo en los estilos con historia. */ historia?: string }
export interface Variante {
  id: string; lote: string; brand_id: string; n: number; version: number; estilo: EstiloId; plan: Plan; estado: 'plan' | 'lista' | 'error'; error?: string;
  duracion: number; bloques: Bloque[]; hooks: string[]; oferta: string; cta: string; necesitas: string[]; avisos: string[]; previa: Previa | null; /** Id del proyecto en el Estudio IA, si ya se mandó. */ estudio?: string;
}
export interface Lote { id: string; brand_id: string; marca: string; /** Vacío = se empezó desde cero. */ creative_id: string; historia?: string; estructura?: string; origen: string; gasto: number | null; roas: number | null; veredicto: string | null; meta: Meta; nota: string; tanda: number; receta: Receta; creado: string; total: number }

export const pedidoDe = (v: Variante, l: Pick<Lote, 'tanda' | 'nota'>): Pedido => ({
  angulo: v.plan.angulo, tanda: l.tanda, conciencia: v.plan.conciencia, formato: estilo(v.estilo)?.formato ?? 'VIDEO', hook: v.plan.hook, version: v.version, avatar: v.plan.avatar, idea: v.plan.idea,
  beneficio: '', oferta: v.oferta, cta: v.cta, duracion: v.duracion, ...(v.estilo === 'piel' ? DATOS_FEEL_INK : { capa: '', dura: '' }), notas: l.nota,
});
export const nombreVariante = (v: Variante, l: Pick<Lote, 'tanda' | 'nota'>) => nombrePieza(pedidoDe(v, l));

export function copiarVariante(v: Variante, l: Lote): string {
  const e = estilo(v.estilo)!;
  if (v.estilo === 'piel') return promptClaudeCode({ slug: 'feelink-piel-por-dentro', marca: l.marca, previa: v.previa ?? { nombre: nombreVariante(v, l), bloques: v.bloques, cuadros: [], avisos: [], fecha: '', pedido: pedidoDe(v, l) } });
  return `Produce este video vertical para ${l.marca}. El guion ya está aprobado: no lo reescribas. Si algo no se puede hacer, dímelo antes de cambiarlo.

NOMBRE DE LA PIEZA (y del archivo final)
${nombreVariante(v, l)}

DE DÓNDE SALE
${l.creative_id ? `Del video "${l.origen}". Mecanismo que se conserva: ${l.receta.mecanismo}\nQué cambia en esta: ${v.plan.cambia}` : `De esta historia: ${l.historia}\nIdea central: ${l.receta.mecanismo}`}

${l.receta.jugadas?.length ? `EL CAMINO DE LA HISTORIA (el orden no se cambia)\n${l.receta.jugadas.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n` : ''}ESTILO: ${e.nombre}
${e.escribir}
Cómo se dice la idea aquí: ${e.traduce}

${v.plan.historia ? `LO QUE VIVE EL PERSONAJE\n${v.plan.historia}\n\n` : ''}CÓMO SE PRODUCE
${e.produccion}
${esHistoria(e) && esFeelInk(l.marca) && /piel 3d/i.test(JSON.stringify(v.bloques)) ? `\n${ESCENA_PIEL}\n` : ''}
PARA QUIÉN
${v.plan.avatar}

${esPieza(v.estilo) ? 'LO QUE CAMBIA (lo demás queda como en el original)' : `GUION (${v.duracion} s)`}
${guionTexto(v.bloques)}

${v.hooks.length ? `OTROS INICIOS PARA EL MISMO CUERPO\n${v.hooks.map((h, i) => `${i + 1}. ${h}`).join('\n')}\n` : ''}${v.necesitas.length ? `\nHACE FALTA\n${v.necesitas.map((x) => `- ${x}`).join('\n')}\n` : ''}
REGLAS
${REGLAS_VIDEO}
- El tatuaje puesto en piel, la aplicación y el empaque son tomas reales que te doy yo. No los dibujes como si fueran prueba.
- ${SIN_COSTO}

ENTREGA
MP4 1080x1920 a 30 cuadros por segundo, llamado ${nombreVariante(v, l)}.mp4. Antes del render final, enséñame una hoja con un cuadro por segundo.`;
}
/** Todas las de un estilo en un solo pedido, para que Claude Code las produzca en fila. */
export function copiarGrupo(vs: Variante[], l: Lote): string {
  if (vs.length === 1) return copiarVariante(vs[0], l);
  return `Vas a producir ${vs.length} videos verticales de ${l.marca}, uno por uno. Al terminar cada uno corre su revisión antes de empezar el siguiente. Primero enséñame 4 cuadros quietos del video 1 y espera mi sí; con ese estilo aprobado haces los demás sin preguntar, salvo que algo cueste dinero.

${vs.map((v, i) => `================ VIDEO ${i + 1} DE ${vs.length} ================\n${copiarVariante(v, l)}`).join('\n\n')}`;
}
/** Reparte el total pedido entre los estilos. */
export const repartoInicial = (): Record<EstiloId, number> => Object.fromEntries(ESTILOS.map((e) => [e.id, e.porDefecto])) as Record<EstiloId, number>;

/** El guion con la forma de un proyecto del Estudio IA (ver normalizarAnuncio en public/estudio-app.html). */
export function guionParaEstudio(v: Variante, l: Lote, marca: string, original: string) {
  const e = estilo(v.estilo)!, t = Date.now(), pieza = esPieza(v.estilo);
  const beats = v.bloques.map((b, i) => ({ id: `${v.id.slice(0, 8)}b${i}`, grupo: '', t0: b.desde, t1: b.hasta, momento: b.funcion, escena: b.se_ve, vo: b.voz, texto: b.texto, tipo: /toma real/i.test(b.se_ve) ? 'real' : 'ia' }));
  const notas = [pieza && `Solo cambia una pieza (${e.nombre.toLowerCase()}); lo demás queda como en "${l.origen}".`, v.hooks.length && `Hooks para probar: ${v.hooks.map((h, i) => `(${i + 1}) ${h}`).join(' ')}`, v.necesitas.length && `Hace falta: ${v.necesitas.join('; ')}`, pieza && original && `Guion original: ${original.slice(0, 4000)}`].filter(Boolean).join('\n');
  return {
    id: `mx-${v.id}`, nombre: nombreVariante(v, l), marca, idea: v.plan.idea, formato: e.estudio, estructura: 'libre', modo: 'completo', nHooks: 1, duracion: v.duracion, avatar: v.plan.avatar, notas, objetivo: v.plan.cambia, conceptos: [],
    concepto: { id: `${v.id.slice(0, 8)}c`, titulo: v.plan.titulo, angulo: v.plan.angulo, avatar: v.plan.avatar, dolor: '', hook_texto: v.bloques[0]?.texto || v.bloques[0]?.voz || '', hook_visual: v.bloques[0]?.se_ve ?? '', historia: v.plan.idea, por_que: l.receta.mecanismo },
    guion: { beats, vo: beats.map((b) => b.vo).filter(Boolean).join(' ') }, refs: [], personajes: [], escenas: [],
    voz: { texto: '', voice: 'cjVigY5qzO86Huf0OWal', speed: 1 }, entrega: { orden: [], audio: 'mantener' }, creado: t, actualizado: t, importado: true,
  };
}
