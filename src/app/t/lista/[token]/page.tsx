// /t/lista/<token> — todas las tareas de un editor en un solo link, sin cuenta.
import type { Metadata } from 'next';
import Link from 'next/link';
import { Aviso, Vacio } from '@/components/cerebro-ui';
import { getSupabase } from '@/lib/supabase';
import { leerLista, limpiarToken } from '@/lib/tareas/servidor';
import { entregadas, ESTADOS, type Estado } from '@/lib/tareas/tipos';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mis videos por clonar', robots: { index: false, follow: false }, referrer: 'no-referrer' };
const TONO: Record<Estado, string> = { por_hacer: 'text-ink-3', haciendo: 'text-accent', revision: 'text-warn', cambios: 'text-danger', aprobada: 'text-ok' };
const ORDEN: Estado[] = ['cambios', 'haciendo', 'por_hacer', 'revision', 'aprobada'];
const dia = (x: string) => new Date(`${x}T12:00:00-06:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' });

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const crudo = (await params).token, token = limpiarToken(crudo) ?? crudo;
  const l = await leerLista(getSupabase(), token);
  const tareas = [...(l?.tareas ?? [])].sort((a, b) => ORDEN.indexOf(a.estado) - ORDEN.indexOf(b.estado) || a.titulo.localeCompare(b.titulo, 'es', { numeric: true }));
  const total = tareas.reduce((s, t) => s + t.variantes.length, 0), hechas = tareas.reduce((s, t) => s + entregadas(t), 0);
  return (
    <main className="mx-auto w-full max-w-[860px] flex-1 space-y-5 px-4 py-6 sm:px-6">
      {!l ? <Aviso>Este link ya no está activo. Pide uno nuevo.</Aviso> : <>
        <header>
          <h1 className="font-[family-name:var(--font-serif)] text-lg font-bold tracking-tight text-ink">Videos por clonar{l.editor ? `, ${l.editor}` : ''}</h1>
          <p className="mt-1 text-sm text-ink-3">{hechas} de {total} videos entregados. Abre cada uno para ver sus tomas, copiar el guion y subir tus versiones.</p>
        </header>
        {!tareas.length ? <Vacio>No tienes videos pendientes.</Vacio> : (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{tareas.map((t) => (
            <li key={t.id}><Link href={`/t/${t.token}?lista=${token}`} prefetch={false} className="flex items-center gap-4 px-4 py-3 hover:bg-surface-2">
              {t.referencia_url ? <video src={`${t.referencia_url}#t=0.5`} muted playsInline preload="metadata" className="h-20 w-12 shrink-0 rounded-md bg-surface-2 object-cover" /> : <span className="h-20 w-12 shrink-0 rounded-md bg-surface-2" />}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{t.titulo}</span>
                <span className="block text-xs text-ink-3">{Math.round(t.duracion_s)} s, {t.tomas.length} tomas{t.entrega ? `, entrega ${dia(t.entrega)}` : ''}</span>
              </span>
              <span className="shrink-0 text-right text-xs"><span className={`block font-medium ${TONO[t.estado]}`}>{ESTADOS[t.estado]}</span><span className="block tabular-nums text-ink-3">{entregadas(t)} de {t.variantes.length}</span></span>
            </Link></li>))}</ul>
        )}
      </>}
    </main>
  );
}
