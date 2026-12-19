// =============================================================================
// Firecrawl — lectura pública de TikTok e Instagram (1 crédito por consulta).
// La clave vive en app_settings (key='firecrawl_api_key') o en FIRECRAWL_API_KEY.
// Solo servidor: la clave nunca viaja al navegador.
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';

export const FIRECRAWL_SETTING_KEY = 'firecrawl_api_key';

export async function claveFirecrawl(sb: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await sb.from('app_settings').select('value').eq('user_id', userId).eq('key', FIRECRAWL_SETTING_KEY).maybeSingle();
  const v = typeof data?.value === 'string' ? data.value.trim() : '';
  return v || (process.env.FIRECRAWL_API_KEY ?? '').trim() || null;
}

export class FirecrawlError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = 'FirecrawlError'; }
  /** Sin saldo o clave mala: no tiene caso seguir con las demás cuentas. */
  get fatal() { return this.status === 401 || this.status === 402 || this.status === 403; }
}

// El plan de Firecrawl acepta pocas consultas por minuto. Se espacian aquí y,
// si aun así pide esperar, se espera lo que dice y se reintenta.
const ESPACIO_MS = 6_500;
let siguiente = 0;
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function turno() {
  const t = Math.max(siguiente, Date.now());
  siguiente = t + ESPACIO_MS;
  if (t > Date.now()) await dormir(t - Date.now());
}
export const esLimite = (m: string) => /rate limit|too many requests|retry after/i.test(m);
/** Mensaje corto para la pantalla. */
export function errorCorto(m: string): string {
  if (esLimite(m)) return 'Firecrawl pidió esperar (límite por minuto). Vuelve a intentar en un minuto.';
  if (/insufficient|credits|payment/i.test(m)) return 'Se acabaron los créditos de Firecrawl.';
  return m.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
}

/** Corre una capacidad de ScrapeCreators a través de Firecrawl y regresa sus datos. */
export async function leerRed<T>(apiKey: string, capability: string, options: Record<string, unknown>, intento = 0): Promise<T> {
  await turno();
  const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ alexandria: { provider: 'scrapecreators', capability, options } }),
    signal: AbortSignal.timeout(90_000),
    cache: 'no-store',
  });
  const j = (await res.json().catch(() => null)) as { success?: boolean; error?: unknown; data?: { alexandria?: Array<{ data?: T; error?: unknown }> } } | null;
  const texto = (e: unknown) => (typeof e === 'string' ? e : e && typeof e === 'object' ? String((e as { message?: string; code?: string }).message ?? (e as { code?: string }).code ?? '') : '');
  if (!res.ok) {
    const msg = texto(j?.error) || `Firecrawl respondió ${res.status}`;
    if ((res.status === 429 || esLimite(msg)) && intento < 3) {
      const s = Number(msg.match(/after (\d+)\s*s/i)?.[1] ?? res.headers.get('retry-after') ?? 30);
      await dormir(Math.min(Math.max(s, 5), 60) * 1000 + 1500);
      return leerRed<T>(apiKey, capability, options, intento + 1);
    }
    throw new FirecrawlError(msg, res.status);
  }
  const r = j?.data?.alexandria?.[0];
  if (!r || r.error || r.data == null) throw new FirecrawlError(texto(r?.error) || texto(j?.error) || 'Firecrawl no regresó datos', 502);
  return r.data;
}
