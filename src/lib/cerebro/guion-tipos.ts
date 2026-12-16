// Forma de un guion adaptado y cómo se copia para cada destino. Sin servidor:
// lo usan la API y los botones de copiar.
export type Modo = 'adaptar' | 'iterar' | 'avatar' | 'conciencia' | 'ia';
export const MODOS: Record<Modo, { nombre: string; que: string }> = {
  adaptar: { nombre: 'Adaptar a mi marca', que: 'Mismo esqueleto, ritmo y duración que el original, con tu producto, tu avatar y tu oferta.' },
  iterar: { nombre: 'Iterar el ganador', que: 'Conserva lo que lo hizo ganar y cambia el hook y la prueba, para pelear contra el cansancio.' },
  avatar: { nombre: 'Hablarle a otro avatar', que: 'El mismo mecanismo contado para otra persona, con sus palabras y su objeción.' },
  conciencia: { nombre: 'Cambiar la etapa de conciencia', que: 'La misma idea para alguien que sabe más o menos del producto.' },
  ia: { nombre: 'Pasarlo a video con IA', que: 'El UGC convertido en tomas que se generan con IA, sin la persona original.' },
};
export const CONCIENCIA: Record<string, string> = {
  unaware: 'No sabe que tiene el problema', problem_aware: 'Conoce el problema', solution_aware: 'Conoce la solución', product_aware: 'Conoce el producto', most_aware: 'Listo para comprar',
};

export interface TomaGuion { tiempo: string; funcion: string; se_ve: string; se_dice: string; texto_pantalla: string; prompt_video: string }
interface Base { id: string; modo: Modo; fecha: string; marca: string; titulo: string; avatar: string; conciencia: string; idea_central: string; que_conserva: string; que_cambia: string; necesitas: string[]; cuidado: string[] }
export interface GuionVideo extends Base { tipo: 'video'; duracion_s: number; quien_sale: string; tomas: TomaGuion[]; hooks_alternos: { se_ve: string; se_dice: string; texto_pantalla: string }[] }
export interface GuionEstatico extends Base { tipo: 'estatico'; formato: string; textos: { lugar: string; texto: string }[]; composicion: string; prompt_imagen: string; variantes: { titular: string; cambio: string }[] }
export type Guion = GuionVideo | GuionEstatico;
export type Destino = 'claude' | 'maxfusion' | 'creador';

export const palabras = (t: string) => (String(t ?? '').match(/[\p{L}\p{N}$%]+/gu) ?? []).length;
export const vozDe = (g: GuionVideo) => g.tomas.map((t) => t.se_dice.trim()).filter(Boolean).join(' ');
const li = (xs: string[]) => xs.map((x) => `- ${x}`).join('\n');

export function copiarGuion(g: Guion, destino: Destino): string {
  const cabeza = `${g.marca} · ${g.titulo}\nAvatar: ${g.avatar}\nEtapa: ${CONCIENCIA[g.conciencia] ?? g.conciencia}\nIdea: ${g.idea_central}`;
  if (g.tipo === 'estatico') {
    const textos = g.textos.map((t) => `${t.lugar}: "${t.texto}"`).join('\n');
    if (destino === 'maxfusion') return `${g.prompt_imagen}\n\nTEXTOS EXACTOS (respeta acentos, signos y números):\n${textos}\n\nSi adjuntas la foto del producto o del diseño, respétala tal cual.`;
    const base = `${cabeza}\nFormato: ${g.formato}\n\nTEXTOS EXACTOS\n${textos}\n\nCOMPOSICIÓN\n${g.composicion}\n\nVARIANTES\n${g.variantes.map((v, i) => `${i + 1}. "${v.titular}" — ${v.cambio}`).join('\n')}\n\nCUIDADO\n${li(g.cuidado)}`;
    return destino === 'creador' ? `BRIEF DE DISEÑO\n${base}\n\nNECESITAS\n${li(g.necesitas)}` : `Eres director de arte de anuncios de respuesta directa en México. Produce este estático en 9:16 y 4:5. Los textos van palabra por palabra.\n\n${base}\n\nPROMPT DE IMAGEN\n${g.prompt_imagen}`;
  }
  if (destino === 'maxfusion') {
    return `VIDEO VERTICAL 9:16 · ${g.duracion_s} s · ${g.tomas.length} tomas\nQuién sale: ${g.quien_sale}\nRegla: la misma persona, ropa y luz en todas las tomas. Sin texto quemado en la imagen: los textos se ponen en edición.\n\n${g.tomas.map((t, i) => `TOMA ${i + 1} · ${t.tiempo}\nPrompt: ${t.prompt_video}\nVoz (español de México): ${t.se_dice ? `"${t.se_dice}"` : 'sin voz'}\nTexto en edición: ${t.texto_pantalla || 'ninguno'}`).join('\n\n')}\n\nVOZ COMPLETA\n${vozDe(g) || 'Sin voz'}`;
  }
  if (destino === 'creador') {
    return `GUION PARA GRABAR · ${g.marca}\n${g.titulo} · ${g.duracion_s} s · vertical\n\nPARA QUIÉN ES\n${g.avatar}\n\nQUÉ NECESITAS\n${li(g.necesitas)}\n\nTOMA POR TOMA\n${g.tomas.map((t, i) => `${i + 1}. [${t.tiempo}]\n   Graba: ${t.se_ve}\n   Di: ${t.se_dice ? `"${t.se_dice}"` : '(sin hablar)'}${t.texto_pantalla ? `\n   Texto que pondremos: ${t.texto_pantalla}` : ''}`).join('\n\n')}\n\nGRABA TAMBIÉN ESTOS 3 INICIOS\n${g.hooks_alternos.map((h, i) => `${i + 1}. Graba: ${h.se_ve}\n   Di: "${h.se_dice}"`).join('\n')}\n\nNO HAGAS\n${li(g.cuidado)}\n\nDilo con tus palabras si suena más natural, pero no cambies precios, tiempos ni promesas.`;
  }
  return `Eres guionista de anuncios de respuesta directa en español de México. Este guion ya está adaptado a ${g.marca}. Trabaja sobre él: no cambies precios, tiempos, promesas ni la estructura sin avisarme. Si algo dice [CONFIRMAR], pregúntame.\n\n${cabeza}\nDuración: ${g.duracion_s} s\nQuién sale: ${g.quien_sale}\nQué conserva del original: ${g.que_conserva}\nQué cambia: ${g.que_cambia}\n\nGUION\n${g.tomas.map((t, i) => `${i + 1}. [${t.tiempo}] ${t.funcion}\n   Se ve: ${t.se_ve}\n   Se dice: ${t.se_dice || '—'}\n   En pantalla: ${t.texto_pantalla || '—'}`).join('\n')}\n\nHOOKS ALTERNOS\n${g.hooks_alternos.map((h, i) => `${i + 1}. "${h.se_dice}" · en pantalla: ${h.texto_pantalla || '—'} · se ve: ${h.se_ve}`).join('\n')}\n\nCUIDADO\n${li(g.cuidado)}`;
}
