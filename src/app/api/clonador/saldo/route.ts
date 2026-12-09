// GET /api/clonador/saldo — créditos que quedan en Kie.ai (1 crédito ≈ 0.005 USD).
import { NextResponse } from 'next/server';
import { getKieKey } from '@/lib/kie';
import { USD_POR_CREDITO, saldoKie } from '@/lib/clonador/avatar';
import { err, sesion } from '@/lib/clonador/servidor';

export const runtime = 'nodejs';

export async function GET() {
  const s = await sesion();
  if (!s) return err('No autenticado', 401);
  const key = await getKieKey(s.sb, s.userId);
  if (!key) return NextResponse.json({ creditos: null, usd: null });
  try {
    const c = await saldoKie(key);
    return NextResponse.json({ creditos: c, usd: c == null ? null : Math.round(c * USD_POR_CREDITO * 100) / 100 });
  } catch {
    return NextResponse.json({ creditos: null, usd: null });
  }
}
