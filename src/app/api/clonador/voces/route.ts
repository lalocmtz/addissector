// GET /api/clonador/voces — las voces de la cuenta de ElevenLabs.
import { NextResponse } from 'next/server';
import { getElevenKey, listarVoces } from '@/lib/clonador/voz';
import { err, sesion } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';

export async function GET() {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const key = await getElevenKey(s.sb, s.userId);
  if (!key) return NextResponse.json({ items: [], falta: true });
  try {
    return NextResponse.json({ items: await listarVoces(key) });
  } catch (e) {
    return err(e instanceof Error ? e.message : 'No se pudieron leer las voces', 502);
  }
}
