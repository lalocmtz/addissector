// =============================================================================
// Desarme del video de referencia (Gemini ve y oye el video completo).
//
// La pregunta no es "¿es bueno?" — ya funcionó. La pregunta es qué hace, toma
// por toma, con qué ritmo, y qué parte es la que se puede repetir con otro
// producto. Lo que el modelo no vea se queda vacío: un beat inventado se clona
// igual que uno real.
// =============================================================================

import { geminiGenerateJson, mediaPart, deleteGeminiFile, type GeminiPart } from '@/lib/gemini';
import type { AnalisisRef, BeatRef } from './tipos';

const PROMPT = `Eres un creative strategist que desarma anuncios en video que ya vendieron, para poder replicar su estructura con otro producto. Te doy UN video. Devuelve SOLO un objeto JSON con estas llaves:

{
  "transcript": "todo lo hablado, literal. Vacío si no hay voz.",
  "hook": "la primera frase hablada, literal. Vacío si no hay voz.",
  "headline": "el primer texto en pantalla, literal. Vacío si no hay.",
  "hook_tipo": "uno de: evento o miedo | envidia o comparación social | costo comparado | confrontación | objeción invertida | resultado primero | pregunta del comprador | prejuicio del espectador | escena concreta | curiosidad | demostración | otro",
  "framework": "nombre corto y reusable de la estructura, 2 a 5 palabras",
  "framework_como": "cómo se repite esa estructura con otro producto, en 2 o 3 frases",
  "por_que_funciona": "la palanca concreta que hace comprar y qué momento del video la activa",
  "formato": "uno de: voz en off sobre tomas | persona a cámara | sin voz con textos | demostración muda | mixto",
  "beats": [
    { "t0": 0, "t1": 2.5, "visual": "qué se ve: encuadre, acción, objeto", "voz": "lo que se dice en ese tramo, literal", "texto": "texto en pantalla, literal", "rol": "enganchar | problema | demostrar | probar | tumbar objeción | oferta | cerrar" }
  ],
  "ritmo": { "duracion": 0, "cortes_por_10s": 0, "palabras_por_segundo": 0, "notas": "dónde acelera, dónde deja respirar, música o silencio" },
  "objecion": "qué duda del comprador neutraliza. Vacío si ninguna.",
  "avatar": "a quién le habla, en una frase concreta",
  "producto_entra": "en qué segundo aparece el producto por primera vez y cómo",
  "persona": "quién sale hablando o actuando: sexo, edad aproximada, complexión, cabello, ropa, dónde está. Vacío si no sale nadie.",
  "segundo_cara": 0,
  "producto_visual": "in ENGLISH: exactly how the product looks in the video and where it is (e.g. 'a large black-ink realistic sleeve tattoo with roses and a clock on the right forearm'). Empty if not visible."
}

Reglas:
- "beats" cubre el video completo, en orden, sin huecos, con los segundos reales. Un beat por toma o por idea, entre 3 y 12.
- Todo en español, salvo citas literales.
- NUNCA inventes lo que no ves ni oyes: déjalo vacío.
- "segundo_cara": el segundo en que la cara de la persona se ve mejor, de frente, nítida y con el producto a la vista si se puede. null si no sale nadie.
- Sin texto fuera del JSON.`;

const s = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const n = (v: unknown): number | null => {
  const x = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(x) ? x : null;
};

function beats(v: unknown): BeatRef[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((b) => {
      const o = (b ?? {}) as Record<string, unknown>;
      return {
        t0: n(o.t0) ?? 0,
        t1: n(o.t1) ?? 0,
        visual: s(o.visual),
        voz: s(o.voz),
        texto: s(o.texto),
        rol: s(o.rol),
      };
    })
    .filter((b) => b.visual || b.voz || b.texto)
    .slice(0, 14);
}

export async function analizarReferencia(input: {
  bytes: Uint8Array;
  mime: string;
  apiKey: string;
  titulo: string;
}): Promise<AnalisisRef> {
  const { part, uploaded } = await mediaPart(input.bytes, input.mime, input.apiKey, { displayName: input.titulo });
  const parts: GeminiPart[] = [part, { text: PROMPT }];
  let json: Record<string, unknown>;
  let model: string;
  try {
    ({ json, model } = await geminiGenerateJson<Record<string, unknown>>(parts, input.apiKey));
  } finally {
    if (uploaded) void deleteGeminiFile(uploaded.name, input.apiKey);
  }
  const r = (json.ritmo ?? {}) as Record<string, unknown>;
  return {
    transcript: s(json.transcript),
    hook: s(json.hook),
    headline: s(json.headline),
    hookTipo: s(json.hook_tipo),
    framework: s(json.framework),
    frameworkComo: s(json.framework_como),
    porQueFunciona: s(json.por_que_funciona),
    formato: s(json.formato),
    beats: beats(json.beats),
    ritmo: {
      duracion: n(r.duracion),
      cortesPor10s: n(r.cortes_por_10s),
      palabrasPorSegundo: n(r.palabras_por_segundo),
      notas: s(r.notas),
    },
    objecion: s(json.objecion),
    avatar: s(json.avatar),
    productoEntra: s(json.producto_entra),
    persona: s(json.persona),
    segundoCara: n(json.segundo_cara),
    productoVisual: s(json.producto_visual),
    model,
  };
}
