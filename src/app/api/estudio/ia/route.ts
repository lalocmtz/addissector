// Estudio — los agentes (estratega, creativo, guionista, director…). POST { prompt, images? } → JSON
// Reemplaza el "sample.json" del artifact con Claude desde el servidor.
import { NextRequest, NextResponse } from 'next/server';
import type Anthropic from '@anthropic-ai/sdk';
import { anthropic, MODEL } from '@/lib/ai';
import { sesion } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';
export const maxDuration = 300;

function extraerJson(t: string): unknown {
  const limpio = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return JSON.parse(limpio); } catch { /* sigue */ }
  const i = Math.min(...['{', '['].map((c) => { const k = limpio.indexOf(c); return k < 0 ? Infinity : k; }));
  const j = Math.max(limpio.lastIndexOf('}'), limpio.lastIndexOf(']'));
  if (Number.isFinite(i) && j > i) return JSON.parse(limpio.slice(i, j + 1));
  throw new Error('La respuesta no fue JSON');
}

export async function POST(req: NextRequest) {
  const s = await sesion();
  if (!s) return NextResponse.json({ code: 'not_granted', message: 'Inicia sesión en AdDissector.' }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { prompt?: string; images?: string[] };
  const contenido: Anthropic.Messages.ContentBlockParam[] = [];
  for (const img of (b.images ?? []).slice(0, 8)) {
    const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(img);
    if (m) contenido.push({ type: 'image', source: { type: 'base64', media_type: m[1] as 'image/jpeg', data: m[2] } });
  }
  contenido.push({ type: 'text', text: `${b.prompt ?? ''}\n\nResponde SOLO con un objeto JSON válido, sin texto antes ni después y sin bloques de código.` });
  try {
    const stream = anthropic().messages.stream({ model: MODEL, max_tokens: 16000, messages: [{ role: 'user', content: contenido }] });
    const msg = await stream.finalMessage();
    const texto = msg.content.filter((c): c is Anthropic.Messages.TextBlock => c.type === 'text').map((c) => c.text).join('');
    return NextResponse.json({ result: extraerJson(texto) });
  } catch (e) {
    return NextResponse.json({ code: 'upstream_error', message: e instanceof Error ? e.message : 'El agente falló' }, { status: 502 });
  }
}
