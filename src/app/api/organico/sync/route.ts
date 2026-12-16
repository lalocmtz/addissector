// POST /api/organico/sync { brandId, cuentaId?, profunda? } — entra a las cuentas ahora mismo.
import { NextRequest, NextResponse } from 'next/server';
import { errorClaro, marcaDeSesion } from '@/lib/cerebro/servidor';
import { claveFirecrawl } from '@/lib/cerebro/firecrawl';
import { sincronizarCuenta, sincronizarMarca, type Cuenta } from '@/lib/cerebro/organico';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; cuentaId?: string; profunda?: boolean };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const clave = await claveFirecrawl(m.sb, m.userId);
  if (!clave) return NextResponse.json({ error: 'Falta la clave de Firecrawl.' }, { status: 400 });
  const o = { profunda: b.profunda === true, hasta: Date.now() + 240_000 };
  if (!b.cuentaId) return NextResponse.json({ resultado: await sincronizarMarca(m.sb, clave, m.brandId, o) });
  const { data, error } = await m.sb.from('organico_cuenta').select('*').eq('id', b.cuentaId).eq('brand_id', m.brandId).maybeSingle();
  if (!data) return NextResponse.json({ error: error ? errorClaro(error.message) : 'Cuenta no encontrada' }, { status: 404 });
  return NextResponse.json({ resultado: [await sincronizarCuenta(m.sb, clave, data as Cuenta, o)] });
}
