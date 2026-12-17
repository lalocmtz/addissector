// El método del motor, adaptado al español de México y a lo que se ve en la cuenta.
// Fuentes (MIT, texto original en /vendor):
//  - Vyral, content-skills: gancho de tres capas, escalada, pago, formatos y diagnóstico de caída.
//  - Wondel.ai, skills: storybrand-messaging, made-to-stick, influence-psychology, hundred-million-offers.
//  - w-avw, viral-outliers: regla de outliers y fórmula con huecos (método de Ava Yuergens).
import { FORMATOS_GUION, type FormatoId } from './tipos';

/** De viral-outliers: la fórmula con huecos. */
export const FORMULA = `CÓMO SE SACA LA ESTRUCTURA DE UNA REFERENCIA
- La fórmula es el esqueleto con huecos. Solo cambia lo que va en los huecos. Ejemplo: "Si crees que ___ es como ___, nada que ver. Seguro te tocó ___. Con ___ cambia: ___".
- Cada paso de la fórmula tiene que poder señalarse en lo que dice la referencia. Si no está, no lo inventes.
- Mira sus números antes de copiar. Hook bajo (menos de 25%): ganó por la oferta o por el cuerpo, no copies su arranque. Hold bajo: no copies su mitad.
- El molde viaja; el contenido no. Nunca copies frases de otra marca ni le atribuyas sus números a la nuestra.
- Un ganador propio se usa para repetir la mecánica con otra situación, no para reescribir el mismo guion.`;

/** De storybrand-messaging. */
export const HISTORIA = `LA HISTORIA (el cliente es el héroe, la marca lo guía)
- quiere: una sola cosa, concreta.
- problema: lo que pasa por fuera y cómo lo hace sentir por dentro. El villano es específico.
- guia: en qué se nota que la marca lo entiende y por qué puede ayudar, en una frase. La marca nunca es la protagonista.
- plan: de 1 a 3 pasos fáciles.
- gana: cómo se ve su vida después.
- pierde: qué sigue igual si no hace nada. Se sugiere, no se regaña.`;

/** De viral-short-form, viral-hooks y made-to-stick. */
export const RETENCION = `LO QUE HACE QUE SE QUEDEN
- El hook son tres capas con la misma idea: lo que se ve (algo ya pasando, sin presentación), lo que se dice (5 a 10 palabras, una sola afirmación) y lo que se lee (3 a 7 palabras que aprietan la frase, no la repiten). Tapa el texto y debe funcionar; tapa la imagen y también.
- Tipos de hook, para que no se repitan: curiosidad, se guarda el producto, lo que está en juego, va contra lo que todos creen, le habla a alguien muy preciso, confiesa un error, número, empieza a media acción, pregunta filosa, resultado primero.
- Después, escalada: cada bloque se une al anterior con "pero" o "por eso". Cambio de toma o de texto cada 2 a 4 segundos.
- A la mitad, un re-hook: una línea corta que vuelve a abrir la curiosidad.
- El pago cumple lo que prometió el hook, se ve, y llega antes del último cuarto.
- Concreto gana a listo: un objeto, un número, un lugar. Una sola idea, que un niño de 12 años pueda repetir.
DÓNDE SE VA LA GENTE
- En el segundo 1: hook plano, presentación o marca primero. Se arregla empezando por el resultado o lo que está en juego.
- Se desangra en medio: nada sube. Se arregla abriendo una pregunta pronto y quitando lo que no empuja.
- Se atora antes del final: lo bueno llega tarde. Se arregla adelantando una probada.`;

/** De hundred-million-offers e influence-psychology, sin las tácticas que aquí no se pueden usar. */
export const VENTA = `CÓMO SE VENDE
- La oferta de la ficha no se cambia ni se le agrega nada. Se empaca: qué gana, qué tan creíble es que lo logre, qué tan rápido y con qué poco esfuerzo. Elige la palanca más débil para este avatar y refuérzala con un dato de la ficha.
- La garantía quita el riesgo. Úsala cuando la duda es "¿y si no me queda?".
- Compara el precio con lo que le cuesta seguir igual, no con un competidor.
- Admitir un límite de frente da más confianza que una promesa.
- Nunca: escasez o urgencia sin fecha real, testimonios, reseñas, cifras o expertos que no estén en la ficha.
- Una sola acción al final.`;

export const formatosTexto = (ids: FormatoId[]) => FORMATOS_GUION.filter((f) => ids.includes(f.id)).map((f) => `- "${f.id}" (${f.nombre}, ${f.id === 'carrusel' ? `${f.dura[0]} a ${f.dura[1]} láminas` : `${f.dura[0]} a ${f.dura[1]} s`}): ${f.arma} Falla cuando: ${f.falla}`).join('\n');

export const RUBRICA = `CÓMO CALIFICAS (0 a 10, en enteros; 7 es "lo grabaría hoy", 9 es raro)
- hook: ¿algo ya pasa en el cuadro 0?, ¿las tres capas dicen lo mismo?, ¿es concreto?, ¿el video lo cumple?
- retencion: ¿cada bloque obliga al siguiente?, ¿el re-hook abre algo nuevo?, ¿el pago llega a tiempo?, ¿hay relleno?
- marca: ¿se entiende qué es y para quién en una sola vista?, ¿el cliente es el héroe?, ¿suena a la marca?, ¿todo dato está en la ficha?
- venta: en anuncio, ¿contesta la duda real del avatar?, ¿la oferta entra como solución?, ¿la acción es una y clara sin empujar? En orgánico, ¿deja ganas del producto sin vender?, ¿el cierre se gana su acción?
Un dato del producto que no esté en la ficha baja "marca" a 3 o menos. Un testimonio inventado también.
"porque" es una línea: qué frase o bloque sube o baja la nota, y si es menor a 7, qué cambiar.
No eres el autor. Si dudas entre dos notas, pon la menor.`;
