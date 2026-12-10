// Estudio — herramientas de KIE (antes el conector MCP). POST { tool, input } → { payload }
import { NextRequest, NextResponse } from 'next/server';
import { sesion } from '@/lib/clonador/servidor';
import { ErrorEstudio, herramienta } from '@/lib/estudio/kie';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const s = await sesion();
  if (!s) return NextResponse.json({ code: 'not_granted', message: 'Inicia sesión en AdDissector.' }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { tool?: string; input?: Record<string, unknown> };
  try {
    const payload = await herramienta(s.sb, s.userId, String(b.tool ?? ''), b.input ?? {});
    return NextResponse.json({ payload });
  } catch (e) {
    const code = e instanceof ErrorEstudio ? e.code : 'upstream_error';
    return NextResponse.json({ code, message: e instanceof Error ? e.message : 'Falló' }, { status: 400 });
  }
}
