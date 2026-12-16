// =============================================================================
// pedirJson — una llamada a Claude que regresa JSON con forma garantizada.
// Usa una herramienta forzada (tool_choice) con el esquema: el modelo no puede
// contestar texto suelto ni JSON roto.
// =============================================================================

import type Anthropic from '@anthropic-ai/sdk';
import { anthropic, MODEL, cachedSystem } from '@/lib/ai';

export type Bloque = Anthropic.Messages.ContentBlockParam;

/** Imagen por URL pública para el mensaje. */
export function imagen(url: string): Bloque {
  return { type: 'image', source: { type: 'url', url } };
}

export async function pedirJson<T>(o: {
  system: string;
  contenido: Bloque[];
  nombre: string;
  descripcion: string;
  esquema: Record<string, unknown>;
  maxTokens?: number;
}): Promise<T> {
  const res = await anthropic().messages.create({
    model: MODEL,
    max_tokens: o.maxTokens ?? 8000,
    system: cachedSystem(o.system),
    tools: [{ name: o.nombre, description: o.descripcion, input_schema: { type: 'object', ...o.esquema } as Anthropic.Messages.Tool.InputSchema }],
    tool_choice: { type: 'tool', name: o.nombre },
    messages: [{ role: 'user', content: o.contenido }],
  });
  const uso = res.content.find((b) => b.type === 'tool_use');
  if (!uso || uso.type !== 'tool_use') throw new Error('El modelo no regresó el resultado');
  return ajustar({ type: 'object', ...o.esquema }, uso.input) as T;
}

/**
 * El modelo casi siempre respeta el esquema, pero a veces manda una lista como
 * texto, como objeto suelto o la omite. Se endereza aquí, una sola vez, para
 * que ningún `.map` truene más adelante.
 */
export function ajustar(esquema: unknown, v: unknown): unknown {
  const e = (esquema ?? {}) as { type?: string; properties?: Record<string, unknown>; items?: unknown };
  let x = v;
  if ((e.type === 'array' || e.type === 'object') && typeof x === 'string') {
    try { x = JSON.parse(x); } catch { /* era texto de verdad */ }
  }
  if (e.type === 'array') {
    const item = (e.items ?? {}) as { type?: string };
    if (x && typeof x === 'object' && !Array.isArray(x)) {
      const dentro = Object.values(x as object);
      x = dentro.length === 1 && Array.isArray(dentro[0]) ? dentro[0] : [x];
    }
    if (!Array.isArray(x)) x = typeof x === 'string' && item.type === 'string' && x.trim() ? x.split(/\n+/).map((t) => t.replace(/^[\s\-•\d.)]+/, '').trim()).filter(Boolean) : [];
    const lista = (x as unknown[]).map((i) => ajustar(e.items, i));
    return item.type === 'object' ? lista.filter((i) => i && typeof i === 'object' && !Array.isArray(i)) : lista;
  }
  if (e.type === 'object' && x && typeof x === 'object' && !Array.isArray(x)) {
    const o = { ...(x as Record<string, unknown>) };
    for (const [k, s] of Object.entries(e.properties ?? {})) {
      if (o[k] !== undefined || (s as { type?: string })?.type === 'array') o[k] = ajustar(s, o[k]);
    }
    return o;
  }
  return x;
}

// Atajos de esquema.
export const str = (description?: string) => ({ type: 'string', ...(description ? { description } : {}) });
export const strs = (description?: string, min?: number, max?: number) => ({
  type: 'array', items: { type: 'string' }, ...(description ? { description } : {}),
  ...(min != null ? { minItems: min } : {}), ...(max != null ? { maxItems: max } : {}),
});
export const enumDe = (vals: string[], description?: string) => ({ type: 'string', enum: vals, ...(description ? { description } : {}) });
export const obj = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: 'object', properties, required });
export const arr = (items: unknown, min?: number, max?: number) => ({ type: 'array', items, ...(min != null ? { minItems: min } : {}), ...(max != null ? { maxItems: max } : {}) });
