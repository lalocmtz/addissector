'use client';

// =============================================================================
// /hoy — lo primero que se ve al entrar. Tres preguntas, en este orden:
//   1. ¿Cómo va la cuenta? (hoy · ayer · 3 · 7 · 14 días, con margen real)
//   2. ¿Puedo subir presupuesto? (sí / no y por qué)
//   3. ¿Qué hago con cada creativo? (semáforo con una sola acción por luz)
// Las reglas viven en src/lib/semaforo.ts y salen de la economía de la marca.
// =============================================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Loader2, RefreshCw, TrendingUp, TrendingDown, Sparkles, Film, ImageIcon, Stethoscope, ArrowRight, Minus } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { useMe } from '@/lib/use-me';
import type { Luz, Rol } from '@/lib/semaforo';
import type { Diagnostico } from '@/lib/diagnostico';

interface Ventana {
  id: string; label: string; desde: string; hasta: string;
  spend: number; revenue: number | null; purchases: number | null; roas: number | null; cpa: number | null;
  cpm: number | null; freq: number | null; aov: number | null; gpt: number | null; margen: number | null; margenPct: number | null;
  roasIncr: number | null; comprasIncr: number | null; cpaIncr: number | null; margenIncr: number | null; vistaPct: number | null; cobertura: number;
}
interface Mini { spend: number; purchases: number | null; roas: number | null; cpa?: number | null; cpm?: number | null; freq?: number | null; hook?: number | null; roasIncr?: number | null; vistaPct?: number | null }
interface Anuncio {
  ad_id: string; nombre: string; campana: string | null; conjunto: string | null; thumbnail_url: string | null; kind: string | null;
  analizado: boolean; luz: Luz; color: 'verde' | 'ambar' | 'rojo' | 'gris'; titulo: string; porque: string; accion: string; cayendo: boolean;
  share14: number; gastaHoy: boolean; sinGasto3d: boolean; hoy: Mini | null; d3: Mini | null; d7: Mini | null; d14: Mini | null;
  gpt14: number | null; vidaGasto: number; vidaCompras: number | null; rol: Rol | null;
  formato: 'video' | 'estatico'; familia: string; nuevo: boolean;
}
interface HoyData {
  empty?: boolean; marca: string; anchor: string; currency: string | null; lastSyncedAt: string | null; syncError: string | null;
  economics: { breakeven: number; target: number; targetCpa: number | null; contribucion: number | null; aov: number | null; unitCost: number | null };
  umbrales: { cpa: number; juicio: number; corte: number; killRoas: number; corteLargo: number; killRoasLargo: number; limitRoas: number };
  cuenta: Ventana[]; presupuesto: { subir: boolean; bajar: boolean; porque: string };
  anuncios: Anuncio[]; conteo: Record<Luz, number>;
  estructura: { anuncios7: number; anunciosConVenta7: number; conjuntos7: number; campanas7: number; porConjunto: number | null; topNombre: string | null; topShare: number | null };
  roles: Record<Rol, number>;
  diagnostico: Diagnostico;
}

const ORDEN: Luz[] = ['escalar', 'potencial', 'iterar', 'apagar', 'limitar', 'debajo', 'mantener', 'sin_juicio'];
const LUZ_TXT: Record<Luz, string> = {
  escalar: 'Ganador', potencial: 'Potencial alto', iterar: 'Potencial bajo', apagar: 'Apagar', limitar: 'Limitar',
  debajo: 'Debajo del equilibrio', mantener: 'Mantener', sin_juicio: 'Sin juicio',
};
const COLOR_CLS: Record<string, string> = {
  verde: 'bg-ok-soft text-ok', ambar: 'bg-warn-soft text-warn', rojo: 'bg-danger-soft text-danger', gris: 'bg-surface-2 text-ink-3',
};
const DOT: Record<string, string> = { verde: 'bg-ok', ambar: 'bg-warn', rojo: 'bg-danger', gris: 'bg-ink-4' };
const ROL_TXT: Record<Rol, string> = { arriba: 'Arriba', medio: 'Medio', abajo: 'Abajo', retargeting: 'Retargeting' };

const money = (n: number | null | undefined) => (n == null ? '—' : `$${Math.round(n).toLocaleString('es-MX')}`);
const num = (n: number | null | undefined, d = 2) => (n == null ? '—' : n.toFixed(d));
const pct = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n * 100)}%`);

export default function HoyPage() {
  const { me, activeBrandId, activeBrand, setActiveBrandId } = useMe();
  const [data, setData] = useState<HoyData | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Luz | 'todos'>('todos');

  const cargar = useCallback(async () => {
    if (!activeBrandId) return;
    setCargando(true); setError(null);
    try {
      const r = await fetch(`/api/hoy?brand=${activeBrandId}`, { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `Respondió ${r.status}`);
      setData(j as HoyData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar');
    } finally {
      setCargando(false);
    }
  }, [activeBrandId]);

  useEffect(() => { void Promise.resolve().then(cargar); }, [cargar]);

  const lista = useMemo(() => {
    const xs = data?.anuncios ?? [];
    return filtro === 'todos' ? xs.filter((x) => x.luz !== 'sin_juicio') : xs.filter((x) => x.luz === filtro);
  }, [data, filtro]);

  const eco = data?.economics;
  const roasCls = (r: number | null | undefined) => {
    if (r == null || !eco) return 'text-ink';
    if (r >= eco.target) return 'text-ok font-semibold';
    if (r < eco.breakeven) return 'text-danger font-semibold';
    return 'text-warn';
  };

  return (
    <div className="min-h-screen bg-surface text-ink">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={setActiveBrandId} />
      <main className="mx-auto max-w-6xl px-5 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Hoy</h1>
            <p className="mt-1 text-sm text-ink-3">
              {data && !data.empty
                ? <>Datos al {data.anchor} (hoy es parcial). Equilibrio ROAS {num(eco?.breakeven)} · King Goal {num(eco?.target)} · CPA objetivo {money(eco?.targetCpa)}.</>
                : 'La cuenta, el presupuesto y qué hacer con cada creativo.'}
            </p>
          </div>
          <button onClick={() => void cargar()} disabled={cargando}
            className="inline-flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm text-ink-2 hover:text-ink disabled:opacity-50">
            {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Actualizar
          </button>
        </div>

        {error && <div className="mt-4 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">{error}</div>}
        {data?.syncError && <div className="mt-4 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">La sincronización con Meta falló: {data.syncError}</div>}
        {data?.empty && <div className="mt-6 rounded-xl bg-surface-2 p-6 text-sm text-ink-3">Esta marca todavía no tiene datos de Meta.</div>}

        {data && !data.empty && eco && (
          <>
            {/* 1 · La cuenta */}
            <section className="mt-6 overflow-x-auto rounded-xl border border-surface-2">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-surface-2 text-xs text-ink-3">
                  <tr>
                    <th className="px-4 py-2 text-left font-medium">Cuenta</th>
                    {data.cuenta.map((c) => <th key={c.id} className="px-4 py-2 text-right font-medium">{c.label}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-2">
                  {([
                    ['Gasto', (c: Ventana) => money(c.spend), null],
                    ['Compras', (c: Ventana) => (c.purchases ?? 0).toLocaleString('es-MX'), null],
                    ['ROAS reportado', (c: Ventana) => num(c.roas), (c: Ventana) => roasCls(c.roas)],
                    ['ROAS incremental', (c: Ventana) => num(c.roasIncr), (c: Ventana) => `${roasCls(c.roasIncr)} bg-accent-soft/40`],
                    ['CPA', (c: Ventana) => money(c.cpa), null],
                    ['CPA incremental', (c: Ventana) => money(c.cpaIncr), null],
                    ['Ticket (AOV)', (c: Ventana) => money(c.aov), null],
                    ['GPT (AOV − CPA)', (c: Ventana) => money(c.gpt), null],
                    ['Margen antes de fijos', (c: Ventana) => c.margen == null ? '—' : `${money(c.margen)} · ${pct(c.margenPct)}`, (c: Ventana) => (c.margen ?? 0) < 0 ? 'text-danger' : ''],
                    ['Margen si cuentas solo lo incremental', (c: Ventana) => money(c.margenIncr), (c: Ventana) => (c.margenIncr ?? 0) < 0 ? 'text-danger' : ''],
                    ['Compras por vista (sin clic)', (c: Ventana) => pct(c.vistaPct), null],
                    ['CPM', (c: Ventana) => money(c.cpm), null],
                    ['Frecuencia diaria', (c: Ventana) => num(c.freq), null],
                  ] as const).map(([label, f, cls]) => (
                    <tr key={label}>
                      <td className="px-4 py-2 text-ink-3">{label}</td>
                      {data.cuenta.map((c) => <td key={c.id} className={`px-4 py-2 text-right tabular-nums ${cls ? cls(c) : ''}`}>{f(c)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <p className="mt-2 text-xs text-ink-3">
              <span className="font-medium text-ink-2">Reportado</span> = lo que ve Ads Manager (cualquier compra que el anuncio tocó).{' '}
              <span className="font-medium text-ink-2">Incremental</span> = las compras que Meta estima que tus anuncios causaron; es lo que regresa el siguiente peso y manda para subir presupuesto.{' '}
              <span className="font-medium text-ink-2">Frecuencia diaria</span> = a quién le está mostrando Meta: debajo de 1.15 gente nueva, arriba de 1.35 gente que ya te conoce.
              {data.cuenta.some((c) => c.roasIncr == null && c.spend > 0) && ' Las ventanas en "—" todavía no tienen el incremental completo (se está rellenando).'}
            </p>

            {/* 2 · Presupuesto + diagnóstico */}
            <section className={`mt-4 flex items-start gap-3 rounded-xl px-4 py-3 text-sm ${data.presupuesto.subir ? 'bg-ok-soft text-ok' : data.presupuesto.bajar ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn'}`}>
              {data.presupuesto.subir ? <TrendingUp className="mt-0.5 h-4 w-4 shrink-0" /> : data.presupuesto.bajar ? <TrendingDown className="mt-0.5 h-4 w-4 shrink-0" /> : <Minus className="mt-0.5 h-4 w-4 shrink-0" />}
              <div><span className="font-semibold">¿Subo presupuesto? {data.presupuesto.subir ? 'Sí.' : data.presupuesto.bajar ? 'No: bajar.' : 'No.'}</span> {data.presupuesto.porque}</div>
            </section>

            {data.diagnostico && (
              <Link href="/embudo" className="mt-3 block rounded-xl border border-surface-2 p-4 hover:border-accent/40">
                <div className="flex items-center gap-2 text-sm">
                  <Stethoscope className="h-4 w-4 text-accent" />
                  <span className="font-semibold">Lo que le duele a la cuenta</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${data.diagnostico.salud.nota === 'critica' ? 'bg-danger-soft text-danger' : data.diagnostico.salud.nota === 'atencion' ? 'bg-warn-soft text-warn' : 'bg-ok-soft text-ok'}`}>
                    {data.diagnostico.salud.nota === 'critica' ? 'En riesgo' : data.diagnostico.salud.nota === 'atencion' ? 'Atención' : 'Sana'}
                  </span>
                  <span className="ml-auto inline-flex items-center gap-1 text-xs text-accent">Diagnóstico completo <ArrowRight className="h-3 w-3" /></span>
                </div>
                <ul className="mt-2 space-y-1 text-xs">
                  {data.diagnostico.dolores.slice(0, 4).map((x) => (
                    <li key={x.id} className="flex gap-2">
                      <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${x.severidad === 'alta' ? 'bg-danger' : x.severidad === 'media' ? 'bg-warn' : 'bg-ink-4'}`} />
                      <span><span className="font-medium text-ink">{x.titulo}</span> <span className="text-ink-3">→ {x.accion}</span></span>
                    </li>
                  ))}
                </ul>
              </Link>
            )}

            {/* 3 · Estructura */}
            <section className="mt-4 grid gap-3 sm:grid-cols-4">
              {[
                ['Anuncios con gasto (7 d)', `${data.estructura.anuncios7}`, `${data.estructura.anunciosConVenta7} con venta`],
                ['Anuncios por conjunto', num(data.estructura.porConjunto, 1), 'Meta: 4 a 8', (data.estructura.porConjunto ?? 0) > 8],
                ['El anuncio más grande', pct(data.estructura.topShare), data.estructura.topNombre ?? '', (data.estructura.topShare ?? 0) > 0.15],
                ['Reparto por rol (14 d)', `${pct(data.roles.arriba)} arriba`, `${pct(data.roles.medio)} medio · ${pct(data.roles.abajo)} abajo · ${pct(data.roles.retargeting)} RTG`],
              ].map(([t, v, s, alerta]) => (
                <div key={t as string} className="rounded-xl bg-surface-2 p-4">
                  <div className="text-xs text-ink-4">{t as string}</div>
                  <div className={`mt-1 text-lg font-semibold ${alerta ? 'text-danger' : ''}`}>{v as string}</div>
                  <div className="truncate text-xs text-ink-3" title={s as string}>{s as string}</div>
                </div>
              ))}
            </section>

            {/* 4 · Semáforo */}
            <section className="mt-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Semáforo de creativos</h2>
                <Link href="/lanzar" className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-on-accent">
                  <Sparkles className="h-4 w-4" /> Ir a Lanzar
                </Link>
              </div>
              <p className="mt-1 text-xs text-ink-3">
                Anuncios con gasto en los últimos 7 días. Se juzga desde {money(data.umbrales.juicio)} en 14 días. Apagar: {money(data.umbrales.juicio)} sin compras, {money(data.umbrales.corte)} con ROAS menor a {num(data.umbrales.killRoas)} o {money(data.umbrales.corteLargo)} con menos de {num(data.umbrales.killRoasLargo)}. Limitar: 10% o más del gasto debajo de {num(data.umbrales.limitRoas)}. Ganador (Sam): 5% o más del gasto arriba de {num(eco.target)}; potencial alto: 5% o más entre {num(eco.breakeven)} y {num(eco.target)}; potencial bajo: arriba de {num(eco.target)} con menos de 5%.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={() => setFiltro('todos')}
                  className={`rounded-full px-3 py-1 text-xs ${filtro === 'todos' ? 'bg-ink text-surface' : 'bg-surface-2 text-ink-2'}`}>
                  Con juicio ({data.anuncios.filter((a) => a.luz !== 'sin_juicio').length})
                </button>
                {ORDEN.map((l) => (
                  <button key={l} onClick={() => setFiltro(l)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${filtro === l ? 'bg-ink text-surface' : 'bg-surface-2 text-ink-2'}`}>
                    <span className={`h-2 w-2 rounded-full ${DOT[l === 'escalar' || l === 'iterar' ? 'verde' : l === 'mantener' || l === 'potencial' ? 'ambar' : l === 'sin_juicio' ? 'gris' : 'rojo']}`} />
                    {LUZ_TXT[l]} ({data.conteo[l] ?? 0})
                  </button>
                ))}
              </div>

              <div className="mt-4 space-y-2">
                {lista.length === 0 && <div className="rounded-xl bg-surface-2 p-6 text-sm text-ink-3">Nada en esta luz.</div>}
                {lista.map((a) => (
                  <div key={a.ad_id} className="flex gap-3 rounded-xl border border-surface-2 p-3">
                    <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                      {a.thumbnail_url
                        ? <img src={a.thumbnail_url} alt="" className="h-full w-full object-cover" loading="lazy" />
                        : <div className="flex h-full items-center justify-center text-ink-4">{a.kind === 'image' ? <ImageIcon className="h-5 w-5" /> : <Film className="h-5 w-5" />}</div>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COLOR_CLS[a.color]}`}>{a.titulo}</span>
                        {a.cayendo && <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs text-warn">Cayendo en 7 d</span>}
                        {a.rol && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-3" title="Rol por frecuencia diaria de 7 días">{ROL_TXT[a.rol]} · {a.formato === 'video' ? 'video' : 'estático'}</span>}
                        {a.nuevo && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">Nuevo</span>}
                        {a.sinGasto3d && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-4">Sin gasto en 3 d</span>}
                        {(a.d14?.vistaPct ?? 0) >= 0.4 && <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs text-warn" title="40% o más de sus compras vienen de 1 día de vista, sin clic">Mucha compra por vista</span>}
                        {a.d14?.roasIncr != null && eco && a.d14.roasIncr < eco.breakeven && (a.d14.roas ?? 0) >= eco.breakeven && <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs text-warn">Incremental debajo del equilibrio</span>}
                        {!a.analizado && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink-4">Sin analizar</span>}
                      </div>
                      <div className="mt-1 truncate text-sm font-medium" title={a.nombre}>{a.nombre}</div>
                      <div className="truncate text-xs text-ink-4">{a.campana}{a.conjunto ? ` · ${a.conjunto}` : ''}</div>
                      <div className="mt-1 text-xs text-ink-2">{a.porque} <span className="text-ink-3">→ {a.accion}</span></div>
                    </div>
                    <div className="hidden shrink-0 grid-cols-4 gap-x-4 gap-y-1 text-right text-xs tabular-nums sm:grid">
                      <div className="text-ink-4">Hoy</div><div className="text-ink-4">3 d</div><div className="text-ink-4">7 d</div><div className="text-ink-4">14 d</div>
                      {[a.hoy, a.d3, a.d7, a.d14].map((w, i) => <div key={`r${i}`} className={roasCls(w?.roas)} title="ROAS reportado">{num(w?.roas)}</div>)}
                      {[null, null, a.d7, a.d14].map((w, i) => <div key={`i${i}`} className={w ? roasCls(w.roasIncr) : 'text-ink-4'} title="ROAS incremental">{w ? `inc ${num(w.roasIncr)}` : ''}</div>)}
                      {[a.hoy, a.d3, a.d7, a.d14].map((w, i) => <div key={`s${i}`} className="text-ink-3">{money(w?.spend)}</div>)}
                      {[a.hoy, a.d3, a.d7, a.d14].map((w, i) => <div key={`p${i}`} className="text-ink-3">{w?.purchases ?? 0} c</div>)}
                      {[null, null, a.d7, a.d14].map((w, i) => <div key={`f${i}`} className="text-ink-3" title="Frecuencia diaria">{w ? `frec ${num(w.freq)}` : ''}</div>)}
                    </div>
                    <div className="hidden w-28 shrink-0 text-right text-xs tabular-nums md:block">
                      <div className="text-ink-4">CPA 14 d</div><div>{money(a.d14?.cpa)}</div>
                      <div className="mt-1 text-ink-4">GPT · gasto</div><div>{money(a.gpt14)} · {pct(a.share14)}</div>
                      <div className="mt-1 text-ink-4">Hook · CPM</div><div>{a.d14?.hook != null ? `${num(a.d14.hook, 0)}%` : '—'} · {money(a.d14?.cpm)}</div>
                    </div>
                    {(a.luz === 'iterar' || a.luz === 'escalar' || a.luz === 'potencial') && (
                      <Link href={`/lanzar?iterar=${a.ad_id}`} className="self-center rounded-lg bg-ok-soft px-3 py-2 text-xs font-medium text-ok">Iterar</Link>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {!data && cargando && <div className="mt-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-ink-3" /></div>}
      </main>
    </div>
  );
}
