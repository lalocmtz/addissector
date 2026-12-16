'use client';
// Piezas que comparten Resumen, Orgánico y Referencias del Cerebro.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

export const CAMPO = 'w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-4 focus:border-accent outline-none';
export const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-50 whitespace-nowrap';
export const PRIMARIO = `${BTN} gradient-blue text-on-accent`;
export const SECUNDARIO = `${BTN} border border-line bg-surface text-ink-2 hover:border-line-strong`;

export const n0 = (x: number | null | undefined) => (x == null ? '—' : Math.round(x).toLocaleString('es-MX'));
export const compacto = (x: number | null | undefined) => (x == null ? '—' : x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1e4 ? `${Math.round(x / 1e3)}k` : n0(x));
export const fecha = (x: string | number | null | undefined) => (x ? new Date(x).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Mexico_City' }) : '—');

export async function pedir<T>(url: string, init?: { method: string; body?: unknown }): Promise<T> {
  const r = await fetch(url, init ? { method: init.method, headers: { 'Content-Type': 'application/json' }, body: init.body === undefined ? undefined : JSON.stringify(init.body) } : { cache: 'no-store' });
  const t = await r.text();
  let j: Record<string, unknown> = {};
  try { j = JSON.parse(t) as Record<string, unknown>; } catch { /* el servidor contestó otra cosa (tiempo agotado) */ }
  if (!r.ok) throw new Error(String(j.error ?? (r.status === 504 ? 'Se acabó el tiempo. Lo que alcanzó a guardarse ya está: vuelve a intentarlo para seguir.' : `El servidor respondió ${r.status}`)));
  return j as T;
}

/** Carga con estado. `recargar` conserva lo que ya se ve en pantalla. */
export function useCarga<T>(url: string | null) {
  const [estado, setEstado] = useState<{ url: string | null; data: T | null; error: string | null }>({ url: null, data: null, error: null });
  const recargar = useCallback(async () => {
    if (!url) return;
    try { const data = await pedir<T>(url); setEstado({ url, data, error: null }); }
    catch (e) { setEstado({ url, data: null, error: e instanceof Error ? e.message : 'Error' }); }
  }, [url]);
  useEffect(() => { void Promise.resolve().then(recargar); }, [recargar]);
  return { data: estado.url === url ? estado.data : null, error: estado.url === url ? estado.error : null, cargando: Boolean(url) && estado.url !== url, recargar };
}

export function Aviso({ tono = 'danger', children, onClose }: { tono?: 'danger' | 'warn' | 'ok'; children: ReactNode; onClose?: () => void }) {
  const cls = { danger: 'border-danger/30 bg-danger-soft text-danger', warn: 'border-warn/30 bg-warn-soft text-warn', ok: 'border-ok/30 bg-ok-soft text-ok' }[tono];
  return (
    <div role="status" className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${cls}`}>
      {tono !== 'ok' && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {onClose && <button onClick={onClose} aria-label="Cerrar aviso"><X className="h-3.5 w-3.5" /></button>}
    </div>
  );
}

export function Panel({ titulo, pista, accion, children }: { titulo: string; pista?: string; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-line bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink">{titulo}</h2>
          {pista && <p className="mt-0.5 max-w-prose text-xs text-ink-3">{pista}</p>}
        </div>
        {accion}
      </div>
      {children}
    </section>
  );
}

export const Cargando = () => <div className="flex justify-center py-10 text-ink-4"><Loader2 className="h-5 w-5 animate-spin" aria-label="Cargando" /></div>;
export const Vacio = ({ children }: { children: ReactNode }) => <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-xs text-ink-3">{children}</p>;

export function Segmento<T extends string>({ valor, opciones, onChange, etiqueta }: { valor: T; opciones: { id: T; label: string }[]; onChange: (v: T) => void; etiqueta: string }) {
  return (
    <div role="group" aria-label={etiqueta} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-surface p-0.5">
      {opciones.map((o) => (
        <button key={o.id} aria-pressed={valor === o.id} onClick={() => onChange(o.id)} className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs ${valor === o.id ? 'bg-accent-soft font-medium text-accent' : 'text-ink-3 hover:text-ink'}`}>{o.label}</button>
      ))}
    </div>
  );
}
