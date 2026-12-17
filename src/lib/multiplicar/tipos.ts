// Multiplicar un video: de uno que ya funcionó (o que se hizo viral) salen varias
// piezas en estilos distintos. Sin servidor: lo usan la API y la pantalla.
import { guionTexto, nombrePieza, promptClaudeCode, REGLAS_TEXTO, SIN_COSTO, type Bloque, type Pedido, type Previa } from '@/lib/previa/tipos';

export type EstiloId = 'caricatura' | 'monito' | 'piel' | 'chat' | 'real';
export interface Estilo { id: EstiloId; nombre: string; que: string; /** Va en el nombre de la pieza: así los reportes comparan estilos. */ formato: string; porDefecto: number; soloFeelInk?: boolean; escribir: string; dibujo: string; produccion: string }

const LOCAL = `Se arma con HyperFrames (HTML y código, render en mi Mac). Voz: la que yo grabe, o la de la Mac ("say -v Paulina") como borrador. Subtítulos palabra por palabra con la transcripción local en español. Música propia hecha con ffmpeg o un archivo que yo te dé.`;
export const ESTILOS: Estilo[] = [
  {
    id: 'caricatura', nombre: 'Caricatura', que: 'Un personaje vive la historia y se toma cada frase al pie de la letra.', formato: 'CARTOON', porDefecto: 3,
    escribir: 'Dibujos animados 2D con un personaje original y un mundo a color. Cada frase tiene un gag físico y literal: si dice "para siempre", se ve una cadena. Historia con principio, problema, giro y remate. El personaje quiere algo concreto y algo se lo impide.',
    dibujo: 'caricatura 2D a color, personaje original de formas redondas, contorno grueso y fondo con un lugar reconocible.',
    produccion: `Usa la skill explicativos-virales en modo anuncio, pero con voz gratis: sáltate sus pasos de Higgsfield y ElevenLabs. ${LOCAL}`,
  },
  {
    id: 'monito', nombre: 'Monito de palitos', que: 'Un monito simple vive una serie de situaciones hasta toparse con el producto.', formato: 'MONITO', porDefecto: 3,
    escribir: 'Monito de palitos (cabeza redonda, cuerpo de líneas) en fondo claro casi vacío, un solo objeto por escena. Funciona por repetición: 3 o 4 situaciones rápidas con el mismo patrón, cada una más absurda, y la última rompe el patrón con el producto. Se entiende sin sonido.',
    dibujo: 'monito de palitos: cabeza circular sin relleno y cuerpo de líneas negras gruesas sobre fondo claro, un solo objeto a color por cuadro.',
    produccion: `${LOCAL} El monito es un SVG con articulaciones (cabeza, torso, brazos y piernas en dos tramos) que se mueve con una sola línea de tiempo. Cada situación cambia de objeto, no de personaje. Antes de animar todo, enséñame 4 cuadros quietos.`,
  },
  {
    id: 'piel', nombre: 'Piel por dentro 3D', que: 'La cámara entra a la piel y explica el mecanismo.', formato: 'MECH', porDefecto: 2, soloFeelInk: true,
    escribir: 'Corte de piel en 3D (epidermis, dermis, hipodermis, folículos, poros). La cámara entra despacio y cada capa contesta una duda. Lo que el producto le hace a la piel va SOLO con lo que escribió la marca; si no lo escribió, pon [CONFIRMAR: en qué capa se queda] o [CONFIRMAR: cuánto dura].',
    dibujo: 'corte de piel en 3D con luz cálida.',
    produccion: 'Usa la skill feelink-piel-por-dentro.',
  },
  {
    id: 'chat', nombre: 'Conversación en pantalla', que: 'La historia contada en mensajes, notas o una búsqueda.', formato: 'CHAT', porDefecto: 2,
    escribir: 'Todo pasa en una pantalla de celular genérica: un chat entre amigos, una nota o una búsqueda. Cada mensaje dura lo que tarda en leerse (máximo 9 palabras) y abre una duda que contesta el siguiente. Es ficción evidente: nunca lo presentes como reseña, captura real ni testimonio de un cliente.',
    dibujo: 'pantalla de celular genérica con burbujas de mensajes vacías, sin copiar la interfaz de ninguna app.',
    produccion: `${LOCAL} La interfaz es inventada: no copies la de ninguna app. Los mensajes entran uno por uno con sonido corto.`,
  },
  {
    id: 'real', nombre: 'Reedición con tomas reales', que: 'El mismo video con otro inicio y otro orden, usando lo que ya está grabado.', formato: 'REEDIT', porDefecto: 0,
    escribir: 'Se edita con el video original y B-roll propio, sin volver a grabar. Cada bloque dice qué toma usar. La voz solo usa líneas que ya se dicen en el original, en otro orden; lo nuevo va como texto en pantalla.',
    dibujo: 'personas adultas en escenas cotidianas, plano vectorial.',
    produccion: 'Usa la skill iterar-video con el video original, que te voy a adjuntar. No generes voz ni caras: solo cortes, orden y textos.',
  },
];
export const estilo = (id: string) => ESTILOS.find((e) => e.id === id);

export type Meta = 'venta' | 'viral' | 'adaptar';
export const METAS: Record<Meta, { nombre: string; que: string; escribir: string }> = {
  venta: { nombre: 'Vender', que: 'Para Meta: prueba temprano y la oferta antes del segundo 20.', escribir: 'ANUNCIO DE VENTA: prueba visible antes del segundo 8, oferta antes del segundo 20 y otra vez al final. De 20 a 40 segundos.' },
  viral: { nombre: 'Orgánico viral', que: 'Para TikTok y Reels: que lo vean completo y lo manden.', escribir: 'ORGÁNICO: de 15 a 20 segundos, el remate al final y una razón para mandárselo a alguien. El producto es parte del chiste, no un corte comercial. CTA abierto, sin nombrar plataformas, para poder pautarlo después.' },
  adaptar: { nombre: 'Adaptar un viral ajeno', que: 'Toma la mecánica de un video de otra cuenta y tráela a la marca.', escribir: 'EL ORIGINAL ES DE OTRA CUENTA: se toma su mecánica (cómo engancha, cómo escala, cómo remata) y se escribe de cero. Ni sus frases, ni su personaje, ni su nombre. De 15 a 30 segundos.' },
};

export interface Receta { porque: string; mecanismo: string; conservar: string[]; frases: string[] }
export interface Plan { estilo: EstiloId; titulo: string; angulo: string; conciencia: string; avatar: string; hook: string; idea: string; cambia: string }
export interface Variante {
  id: string; lote: string; brand_id: string; n: number; version: number; estilo: EstiloId; plan: Plan; estado: 'plan' | 'lista' | 'error'; error?: string;
  duracion: number; bloques: Bloque[]; hooks: string[]; oferta: string; cta: string; necesitas: string[]; avisos: string[]; previa: Previa | null;
}
export interface Lote { id: string; brand_id: string; marca: string; creative_id: string; origen: string; gasto: number | null; roas: number | null; veredicto: string | null; meta: Meta; nota: string; tanda: number; receta: Receta; creado: string; total: number }

export const pedidoDe = (v: Variante, l: Pick<Lote, 'tanda' | 'nota'>): Pedido => ({
  angulo: v.plan.angulo, tanda: l.tanda, conciencia: v.plan.conciencia, formato: estilo(v.estilo)?.formato ?? 'VIDEO', hook: v.plan.hook, version: v.version, avatar: v.plan.avatar, idea: v.plan.idea,
  beneficio: '', oferta: v.oferta, cta: v.cta, duracion: v.duracion, capa: '', dura: '', notas: l.nota,
});
export const nombreVariante = (v: Variante, l: Pick<Lote, 'tanda' | 'nota'>) => nombrePieza(pedidoDe(v, l));

export function copiarVariante(v: Variante, l: Lote): string {
  const e = estilo(v.estilo)!;
  if (v.estilo === 'piel') return promptClaudeCode({ slug: 'feelink-piel-por-dentro', marca: l.marca, previa: v.previa ?? { nombre: nombreVariante(v, l), bloques: v.bloques, cuadros: [], avisos: [], fecha: '', pedido: pedidoDe(v, l) } });
  return `Produce este video vertical para ${l.marca}. El guion ya está aprobado: no lo reescribas. Si algo no se puede hacer, dímelo antes de cambiarlo.

NOMBRE DE LA PIEZA (y del archivo final)
${nombreVariante(v, l)}

DE DÓNDE SALE
Del video "${l.origen}". Mecanismo que se conserva: ${l.receta.mecanismo}
Qué cambia en esta: ${v.plan.cambia}

ESTILO: ${e.nombre}
${e.escribir}

CÓMO SE PRODUCE
${e.produccion}

PARA QUIÉN
${v.plan.avatar}

GUION (${v.duracion} s)
${guionTexto(v.bloques)}

OTROS DOS INICIOS PARA EL MISMO CUERPO
${v.hooks.map((h, i) => `${i + 1}. ${h}`).join('\n') || '(ninguno)'}
${v.necesitas.length ? `\nHACE FALTA\n${v.necesitas.map((x) => `- ${x}`).join('\n')}\n` : ''}
REGLAS
${REGLAS_TEXTO}
- El tatuaje puesto en piel, la aplicación y el empaque son tomas reales que te doy yo. No los dibujes como si fueran prueba.
- ${SIN_COSTO}

ENTREGA
MP4 1080x1920 a 30 cuadros por segundo, llamado ${nombreVariante(v, l)}.mp4. Antes del render final, enséñame una hoja con un cuadro por segundo.`;
}
/** Reparte el total pedido entre los estilos. */
export const repartoInicial = (feelInk: boolean): Record<EstiloId, number> => Object.fromEntries(ESTILOS.map((e) => [e.id, e.soloFeelInk && !feelInk ? 0 : e.porDefecto])) as Record<EstiloId, number>;
