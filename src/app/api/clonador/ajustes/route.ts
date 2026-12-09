// GET/PATCH /api/clonador/ajustes — qué claves están guardadas (solo los
// últimos 4 caracteres, nunca la clave entera) y guardar las de Kie,
// ElevenLabs y Gemini.
import { NextRequest, NextResponse } from 'next/server';
import { KIE_SETTING_KEY } from '@/lib/kie';
import { GEMINI_SETTING_KEY } from '@/lib/gemini';
import { ELEVEN_SETTING_KEY } from '@/lib/clonador/voz';
import { claveGuardada, err, sesion } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';

const CLAVES = { kie: KIE_SETTING_KEY, eleven: ELEVEN_SETTING_KEY, gemini: GEMINI_SETTING_KEY } as const;
const ENV: Record<keyof typeof CLAVES, string> = { kie: 'KIE_API_KEY', eleven: 'ELEVENLABS_API_KEY', gemini: 'GEMINI_API_KEY' };

export async function GET() {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const out: Record<string, { guardada: boolean; ultimos: string | null; entorno: boolean }> = {};
  for (const [k, key] of Object.entries(CLAVES) as Array<[keyof typeof CLAVES, string]>) {
    const v = await claveGuardada(s.sb, s.userId, key);
    out[k] = { guardada: !!v, ultimos: v ? v.slice(-4) : null, entorno: !!(process.env[ENV[k]] ?? '').trim() };
  }
  return NextResponse.json(out);
}

export async function PATCH(request: NextRequest) {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const b = (await request.json().catch(() => ({}))) as Partial<Record<keyof typeof CLAVES, string>>;
  for (const [k, key] of Object.entries(CLAVES) as Array<[keyof typeof CLAVES, string]>) {
    const v = b[k];
    if (typeof v !== 'string') continue;
    if (!v.trim()) {
      await s.sb.from('app_settings').delete().eq('user_id', s.userId).eq('key', key);
      continue;
    }
    const { error } = await s.sb.from('app_settings').upsert({ user_id: s.userId, key, value: v.trim(), updated_at: new Date().toISOString() });
    if (error) return err(error.message, 500);
  }
  return GET();
}
