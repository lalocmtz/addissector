'use client';
// Lo que dice la gente: temas con su conteo real, citas y qué hacer con cada uno.
import type { LecturaVoz } from '@/lib/cerebro/voz';
import { fecha, n0 } from './cerebro-ui';

export interface LecturaGuardada { alcance: string; dias?: number | null; n_textos: number; n_posts?: number; data: LecturaVoz; created_at: string }
const TIPO: Record<string, string> = { duda: 'Duda', objecion: 'Objeción', deseo: 'Deseo', pedido: 'Pedido', elogio: 'Elogio', queja: 'Queja', ruido: 'Ruido' };

export default function CerebroVoz({ lectura, corta = false }: { lectura: LecturaGuardada; corta?: boolean }) {
  const d = lectura.data;
  const max = Math.max(1, ...d.temas.map((t) => t.n));
  return (
    <div className="space-y-4 text-sm">
      <p className="max-w-prose leading-relaxed text-ink-2">{d.resumen}</p>
      <p className="text-[11px] text-ink-4">
        {n0(lectura.n_textos)} textos{lectura.n_posts ? ` de ${lectura.n_posts} publicaciones` : ''} · leído el {fecha(lectura.created_at)}{d.ruido ? ` · ${d.ruido} no hablan del producto y quedaron fuera` : ''}
      </p>
      <ul className="divide-y divide-line">
        {d.temas.slice(0, corta ? 4 : 10).map((t) => (
          <li key={t.tema} className="grid gap-x-5 gap-y-1 py-3 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            <div className="min-w-0">
              <p className="font-medium text-ink">{t.tema}</p>
              <div className="mt-1.5 h-1.5 rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(4, (100 * t.n) / max)}%` }} /></div>
              <p className="mt-1 text-[11px] text-ink-4">{TIPO[t.tipo] ?? t.tipo} · <span className="font-mono tabular-nums">{t.n}</span> textos · <span className="font-mono tabular-nums">{n0(t.likes)}</span> likes</p>
            </div>
            <div className="min-w-0 space-y-1.5 text-xs leading-relaxed">
              <p className="text-ink"><span className="text-ink-4">Qué hacer: </span>{t.que_hacer}</p>
              {!corta && <p className="text-ink-3">{t.que_significa}</p>}
              {!corta && <p className="text-ink-3">{t.citas.map((c) => `“${c.texto}”`).join('  ')}</p>}
            </div>
          </li>
        ))}
      </ul>
      {!corta && d.ideas.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold text-ink">Hooks que salen de aquí</h3>
          <ul className="grid gap-3 lg:grid-cols-2">
            {d.ideas.map((i) => (
              <li key={i.hook} className="rounded-lg bg-inset p-3 text-xs leading-relaxed">
                <p className="text-sm font-medium text-ink">“{i.hook}”</p>
                <p className="mt-1 text-ink-3">{i.formato} · {i.avatar}</p>
                <p className="mt-1 text-ink-2">{i.por_que}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!corta && d.avatares_posibles.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold text-ink">Quién asoma en los comentarios</h3>
          <ul className="space-y-2 text-xs text-ink-2">
            {d.avatares_posibles.map((a) => <li key={a.quien}><span className="font-medium text-ink">{a.quien}</span> ({a.n} textos). {a.que_lo_delata}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
