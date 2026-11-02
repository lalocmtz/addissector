'use client';

// =============================================================================
// /embudo — Diagnóstico de la cuenta. Lo que harían Sam Piliero y Charley
// Tichenor si estuvieran al frente, en el orden en que lo harían:
//   1. ¿Qué le duele a la cuenta?        (dolores, por severidad)
//   2. ¿Cómo está repartido el embudo?    (rol por frecuencia diaria — 4PI)
//   3. ¿Qué anuncios le faltan?           (huecos por rol y formato)
//   4. ¿Qué hay que iterar y en qué paso? (ganador / potencial alto / bajo)
//   5. ¿Qué harían ellos?                 (Sam · Charley · los dos juntos)
// Todo sale de /api/hoy (src/lib/diagnostico.ts). Solo anuncios: nada de
// métricas de negocio mezcladas.
// =============================================================================

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, RefreshCw, ArrowRight, AlertTriangle, CheckCircle2, CircleAlert, Film, ImageIcon } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { useMe } from '@/lib/use-me';
import type { Diagnostico, Fuente, Severidad, Paso } from '@/lib/diagnostico';
import type { Rol } from '@/lib/semaforo';

interface Data {
  empty?: boolean; marca: string; anchor: string; syncError: string | null;
  economics: { breakeven: number; target: number; targetCpa: number | null };
  diagnostico: Diagnostico;
}

const money = (n: number | null | undefined) => (n == null ? '—' : `$${Math.round(n).toLocaleString('es-MX')}`);
const num = (n: number | null | undefined, d = 2) => (n == null ? '—' : n.toFixed(d));
const pct = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n * 100)}%`);
const p1 = (n: number | null | undefined) => (n == null ? '—' : `${n.toFixed(1)}%`);

const SEV: Record<Severidad, { cls: string; label: string }> = {
  alta: { cls: 'border-danger/40 bg-danger-soft/50', label: 'Urgente' },
  media: { cls: 'border-warn/40 bg-warn-soft/40', label: 'Atender' },
  baja: { cls: 'border-surface-2 bg-surface-2/40', label: 'Mejora' },
};
const SEV_DOT: Record<Severidad, string> = { alta: 'bg-danger', media: 'bg-warn', baja: 'bg-ink-4' };
const FUENTE_CLS: Record<Fuente, string> = {
  Sam: 'bg-accent-soft text-accent', Charley: 'bg-ok-soft text-ok', Ambos: 'bg-ink text-surface',
};
const ROL_COLOR: Record<Rol, string> = {
  arriba: 'bg-accent', medio: 'bg-ok', abajo: 'bg-warn', retargeting: 'bg-danger',
};
const PASO: Record<Paso, string> = {
  hook: 'Hook', cuerpo: 'Cuerpo', pagina: 'Página / promesa', oferta: 'Oferta', replicar: 'Replicar', formato: 'Otro formato',
};
const AREA: Record<string, string> = {
  presupuesto: 'Presupuesto', embudo: 'Embudo', creativos: 'Creativos', estructura: 'Estructura', pruebas: 'Pruebas',
};

function Fuentes({ f }: { f: Fuente }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${FUENTE_CLS[f]}`}>{f === 'Ambos' ? 'Sam + Charley' : f}</span>;
}

function Seccion({ n, titulo, sub, children }: { n: number; titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <div className="flex items-baseline gap-3">
        <span className="text-xs font-semibold tabular-nums text-ink-4">0{n}</span>
        <h2 className="text-lg font-semibold">{titulo}</h2>
      </div>
      {sub && <p className="mt-1 max-w-3xl text-xs text-ink-3">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default function EmbudoPage() {
  const { me, activeBrandId, activeBrand, setActiveBrandId } = useMe();
  const [data, setData] = useState<Data | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!activeBrandId) return;
    setCargando(true); setError(null);
    try {
      const r = await fetch(`/api/hoy?brand=${activeBrandId}`, { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `Respondió ${r.status}`);
      setData(j as Data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar');
    } finally {
      setCargando(false);
    }
  }, [activeBrandId]);

  useEffect(() => { void Promise.resolve().then(cargar); }, [cargar]);

  const d = data && !data.empty ? data.diagnostico : null;
  const eco = data?.economics;
  const roasCls = (r: number | null | undefined) => {
    if (r == null || !eco) return '';
    if (r >= eco.target) return 'text-ok font-semibold';
    if (r < eco.breakeven) return 'text-danger font-semibold';
    return 'text-warn';
  };

  return (
    <div className="min-h-screen bg-surface text-ink">
      <AppHeader me={me} activeBrand={activeBrand} onBrandChange={setActiveBrandId} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Diagnóstico</h1>
            <p className="mt-1 text-sm text-ink-3">
              {data && !data.empty
                ? <>Lo que harían Sam Piliero y Charley Tichenor con esta cuenta · datos al {data.anchor} · equilibrio {num(eco?.breakeven)} · King Goal {num(eco?.target)} · CPA objetivo {money(eco?.targetCpa)}</>
                : 'Embudo, huecos, qué iterar y qué harían Sam y Charley.'}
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
        {!data && cargando && <div className="mt-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-ink-3" /></div>}

        {d && eco && (
          <>
            {/* Veredicto */}
            <section className={`mt-6 flex items-start gap-3 rounded-2xl px-5 py-4 ${d.salud.nota === 'critica' ? 'bg-danger-soft text-danger' : d.salud.nota === 'atencion' ? 'bg-warn-soft text-warn' : 'bg-ok-soft text-ok'}`}>
              {d.salud.nota === 'sana' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> : d.salud.nota === 'critica' ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" /> : <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" />}
              <div className="min-w-0">
                <div className="text-xs font-semibold uppercase tracking-wide opacity-80">
                  {d.salud.nota === 'critica' ? 'Cuenta en riesgo' : d.salud.nota === 'atencion' ? 'Necesita atención' : 'Cuenta sana'}
                  {' · '}{d.dolores.filter((x) => x.severidad === 'alta').length} urgentes · {d.dolores.filter((x) => x.severidad === 'media').length} por atender
                </div>
                <div className="mt-1 text-base font-semibold">{d.salud.titular}</div>
                <div className="mt-1 text-sm opacity-90"><span className="font-medium">Presupuesto:</span> {d.presupuesto.porque}</div>
              </div>
            </section>

            {/* 1 · Dolores */}
            <Seccion n={1} titulo="Lo que le duele a la cuenta" sub="Ordenado por urgencia. Cada dolor dice de quién sale la regla y qué hacer.">
              {d.dolores.length === 0 && <div className="rounded-xl bg-surface-2 p-6 text-sm text-ink-3">Sin dolores: la cuenta está dentro de las reglas.</div>}
              <div className="grid gap-3 md:grid-cols-2">
                {d.dolores.map((x) => (
                  <div key={x.id} className={`rounded-xl border p-4 ${SEV[x.severidad].cls}`}>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className={`h-2 w-2 rounded-full ${SEV_DOT[x.severidad]}`} />
                      <span className="font-semibold uppercase tracking-wide text-ink-2">{SEV[x.severidad].label}</span>
                      <span className="text-ink-4">·</span>
                      <span className="text-ink-3">{AREA[x.area]}</span>
                      <span className="ml-auto"><Fuentes f={x.fuente} /></span>
                    </div>
                    <div className="mt-2 text-sm font-semibold">{x.titulo}</div>
                    <div className="mt-1 text-xs text-ink-3">{x.detalle}</div>
                    <div className="mt-2 text-xs text-ink"><span className="text-ink-4">→ </span>{x.accion}</div>
                  </div>
                ))}
              </div>
            </Seccion>

            {/* 2 · Embudo */}
            <Seccion n={2} titulo="El embudo, leído por frecuencia diaria (4PI)"
              sub="Meta decide a quién le muestra cada anuncio y la frecuencia diaria lo delata: menos de 1.15 gente nueva (arriba), 1.15–1.25 medio, 1.25–1.35 abajo, más de 1.35 retargeting. Gasto de 14 días; el rol de cada anuncio sale de sus últimos 7.">
              <div className="rounded-xl border border-surface-2 p-4">
                <div className="flex h-8 w-full overflow-hidden rounded-lg bg-surface-2">
                  {d.embudo.roles.map((r) => r.share > 0 && (
                    <div key={r.rol} className={`${ROL_COLOR[r.rol]} flex items-center justify-center text-[11px] font-semibold text-surface`} style={{ width: `${r.share * 100}%` }} title={`${r.label}: ${pct(r.share)}`}>
                      {r.share >= 0.07 ? pct(r.share) : ''}
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-3">
                  {d.embudo.roles.map((r) => (
                    <span key={r.rol} className="inline-flex items-center gap-1.5">
                      <span className={`h-2.5 w-2.5 rounded-sm ${ROL_COLOR[r.rol]}`} /> {r.label} {pct(r.share)}
                      <span className="text-ink-4">(sano {pct(r.rango[0])}–{pct(r.rango[1])})</span>
                    </span>
                  ))}
                  <span className="ml-auto text-ink-4">CPM de la cuenta {money(d.embudo.cpmCuenta)} · clic {p1(d.embudo.ctrCuenta)} · conversión {p1(d.embudo.cvrCuenta)}</span>
                </div>
              </div>

              <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                {d.embudo.roles.map((r) => (
                  <div key={r.rol} className="flex flex-col rounded-xl border border-surface-2 p-4">
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-sm ${ROL_COLOR[r.rol]}`} />
                      <span className="text-sm font-semibold">{r.label}</span>
                      <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium ${r.estado === 'ok' ? 'bg-ok-soft text-ok' : r.estado === 'bajo' ? 'bg-warn-soft text-warn' : 'bg-danger-soft text-danger'}`}>
                        {r.estado === 'ok' ? 'En rango' : r.estado === 'bajo' ? 'Falta' : 'Sobra'}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-ink-3">{r.trabajo}</div>
                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="text-2xl font-semibold tabular-nums">{pct(r.share)}</span>
                      <span className="text-xs text-ink-4">{money(r.spend)} · {r.anuncios} anuncios</span>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs tabular-nums">
                      <dt className="text-ink-4">ROAS</dt><dd className={`text-right ${roasCls(r.roas)}`}>{num(r.roas)}</dd>
                      <dt className="text-ink-4">CPA</dt><dd className="text-right">{money(r.cpa)}</dd>
                      <dt className="text-ink-4">CPM</dt>
                      <dd className={`text-right ${r.rol === 'arriba' && (r.cpmVsCuenta ?? 0) > 1 ? 'text-danger font-semibold' : ''}`}>
                        {money(r.cpm)}{r.cpmVsCuenta != null && <span className="text-ink-4"> ({r.cpmVsCuenta >= 1 ? '+' : ''}{Math.round((r.cpmVsCuenta - 1) * 100)}%)</span>}
                      </dd>
                      <dt className="text-ink-4" title="CPM × frecuencia diaria: cuánto cuesta llegar a 1,000 personas">Costo / 1,000 alcanzados</dt><dd className="text-right">{money(r.costo1000)}</dd>
                      <dt className="text-ink-4">Clic (CTR)</dt><dd className="text-right">{p1(r.ctr)}</dd>
                      <dt className="text-ink-4">Conversión</dt><dd className="text-right">{p1(r.cvr)}</dd>
                      <dt className="text-ink-4">Hook</dt><dd className="text-right">{p1(r.hook)}</dd>
                      <dt className="text-ink-4">Formatos</dt><dd className="text-right">{r.video} video · {r.estatico} est.</dd>
                      <dt className="text-ink-4">Ganadores</dt><dd className="text-right">{r.ganadores}</dd>
                    </dl>
                    {r.familiaTop && r.anuncios > 1 && (
                      <div className={`mt-2 text-xs ${r.familiaTop.share > 0.6 ? 'text-warn' : 'text-ink-3'}`}>Concepto dominante: {r.familiaTop.nombre} ({pct(r.familiaTop.share)})</div>
                    )}
                    <ul className="mt-3 space-y-1 border-t border-surface-2 pt-3 text-xs">
                      {r.top.map((t) => (
                        <li key={t.ad_id} className="flex gap-2">
                          <span className="min-w-0 flex-1 truncate" title={t.nombre}>{t.nombre}</span>
                          <span className="tabular-nums text-ink-4">{pct(t.share)}</span>
                          <span className={`w-9 text-right tabular-nums ${roasCls(t.roas)}`}>{num(t.roas)}</span>
                        </li>
                      ))}
                      {r.top.length === 0 && <li className="text-ink-4">Sin anuncios en este rol.</li>}
                    </ul>
                    <div className="mt-auto pt-3 text-[11px] leading-relaxed text-ink-4"><span className="font-medium text-ink-3">Se juzga por:</span> {r.seJuzga}</div>
                  </div>
                ))}
              </div>
            </Seccion>

            {/* 3 · Huecos */}
            <Seccion n={3} titulo="Qué anuncios le faltan" sub="Cada anillo del embudo necesita su tipo de anuncio. El formato correcto para cada trabajo sale del modelo de anillos olímpicos de Charley.">
              {d.huecos.length === 0
                ? <div className="rounded-xl bg-surface-2 p-6 text-sm text-ink-3">Sin huecos detectados: cada rol tiene gasto, formatos y respaldo.</div>
                : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {d.huecos.map((h) => (
                      <div key={h.id} className="rounded-xl border border-surface-2 p-4">
                        <div className="flex items-center gap-2">
                          {h.rol && <span className={`h-2.5 w-2.5 rounded-sm ${ROL_COLOR[h.rol]}`} />}
                          <span className="text-sm font-semibold">{h.titulo}</span>
                          <span className="ml-auto"><Fuentes f={h.fuente} /></span>
                        </div>
                        <div className="mt-1 text-xs text-ink-3">{h.porque}</div>
                        <div className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-xs"><span className="font-medium">Crear:</span> {h.queHacer}</div>
                      </div>
                    ))}
                  </div>
                )}
            </Seccion>

            {/* 4 · Qué iterar */}
            <Seccion n={4} titulo="Qué iterar y en qué paso"
              sub="Sam itera lo que Meta ya eligió. Para cada candidato se compara su CPM, clic y conversión contra la cuenta: el primer paso donde pierde es lo que se cambia. Iteraciones moderadas: hook nuevo, cortar los primeros 3 s o cuerpo nuevo.">
              {d.iterar.length === 0 && <div className="rounded-xl bg-surface-2 p-6 text-sm text-ink-3">Nada que iterar todavía: no hay ganadores ni potenciales con gasto suficiente.</div>}
              <div className="space-y-2">
                {d.iterar.map((it) => (
                  <div key={it.ad_id} className="flex flex-wrap gap-3 rounded-xl border border-surface-2 p-3 sm:flex-nowrap">
                    <div className="flex w-6 shrink-0 items-start justify-center pt-0.5 text-xs font-semibold text-ink-4">{it.prioridad}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className={`rounded-full px-2 py-0.5 font-medium ${it.luz === 'escalar' || it.luz === 'iterar' ? 'bg-ok-soft text-ok' : it.luz === 'limitar' ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn'}`}>{it.luzTitulo}</span>
                        <span className="rounded-full bg-ink px-2 py-0.5 font-medium text-surface">Cambiar: {PASO[it.paso]}</span>
                        {it.rol && <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-ink-3"><span className={`h-2 w-2 rounded-sm ${ROL_COLOR[it.rol]}`} />{it.rol === 'retargeting' ? 'Retargeting' : it.rol.charAt(0).toUpperCase() + it.rol.slice(1)}</span>}
                        <span className="inline-flex items-center gap-1 text-ink-4">{it.formato === 'video' ? <Film className="h-3 w-3" /> : <ImageIcon className="h-3 w-3" />}{it.formato === 'video' ? 'Video' : 'Estático'}</span>
                      </div>
                      <div className="mt-1 truncate text-sm font-medium" title={it.nombre}>{it.nombre}</div>
                      <div className="mt-0.5 text-xs text-ink-3">{it.porque}</div>
                      <div className="mt-1 text-xs text-ink"><span className="text-ink-4">→ </span>{it.queHacer}</div>
                    </div>
                    <div className="grid shrink-0 grid-cols-3 gap-x-4 gap-y-0.5 text-right text-xs tabular-nums sm:grid-cols-2">
                      <div className="text-ink-4">ROAS 14 d</div><div className={roasCls(it.roas14)}>{num(it.roas14)}</div>
                      <div className="text-ink-4">Gasto</div><div>{pct(it.share14)}</div>
                      <div className="text-ink-4">CPM</div><div>{money(it.cpm)}</div>
                      <div className="text-ink-4">Clic</div><div>{p1(it.ctr)}</div>
                      <div className="text-ink-4">Conv.</div><div>{p1(it.cvr)}</div>
                      <div className="text-ink-4">Hook</div><div>{p1(it.hook)}</div>
                    </div>
                    <Link href={`/lanzar?iterar=${it.ad_id}`} className="inline-flex items-center gap-1 self-center rounded-lg bg-accent px-3 py-2 text-xs font-medium text-on-accent">
                      Iterar <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                ))}
              </div>

              {(d.injertos.hooks.length > 0 || d.injertos.cuerpos.length > 0) && (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl bg-surface-2 p-4">
                    <div className="text-sm font-semibold">Hooks que más detienen</div>
                    <div className="text-xs text-ink-3">Donantes de apertura para injertar sobre cuerpos que convierten.</div>
                    <ul className="mt-2 space-y-1 text-xs">
                      {d.injertos.hooks.map((h) => (
                        <li key={h.ad_id} className="flex gap-2"><span className="min-w-0 flex-1 truncate" title={h.nombre}>{h.nombre}</span><span className="tabular-nums">hook {p1(h.hook)}</span><span className="w-20 text-right tabular-nums text-ink-4">conv {p1(h.cvr)}</span></li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl bg-surface-2 p-4">
                    <div className="text-sm font-semibold">Cuerpos que más convierten</div>
                    <div className="text-xs text-ink-3">Con 3+ compras en 14 días. Si su hook es débil, aquí está la oportunidad.</div>
                    <ul className="mt-2 space-y-1 text-xs">
                      {d.injertos.cuerpos.map((c) => (
                        <li key={c.ad_id} className="flex gap-2"><span className="min-w-0 flex-1 truncate" title={c.nombre}>{c.nombre}</span><span className="tabular-nums">conv {p1(c.cvr)}</span><span className="w-20 text-right tabular-nums text-ink-4">hook {p1(c.hook)}</span></li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </Seccion>

            {/* 5 · Sam + Charley */}
            <Seccion n={5} titulo="Qué harían Sam y Charley" sub="Cada uno con su método, y en la última columna lo que coincide: eso es lo que se hace.">
              <div className="overflow-x-auto rounded-xl border border-surface-2">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-surface-2 text-xs text-ink-3">
                    <tr>
                      <th className="w-36 px-4 py-2 text-left font-medium">Tema</th>
                      <th className="px-4 py-2 text-left font-medium">Sam Piliero</th>
                      <th className="px-4 py-2 text-left font-medium">Charley Tichenor</th>
                      <th className="px-4 py-2 text-left font-medium text-ink">Lo que se hace</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-2 align-top">
                    {d.consejo.map((c) => (
                      <tr key={c.tema}>
                        <td className="px-4 py-3 text-xs font-semibold">{c.tema}</td>
                        <td className="px-4 py-3 text-xs text-ink-2">{c.sam}</td>
                        <td className="px-4 py-3 text-xs text-ink-2">{c.charley}</td>
                        <td className="bg-accent-soft/40 px-4 py-3 text-xs font-medium text-ink">{c.juntos}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  ['Gasto diario (7 d)', money(d.pruebas.gastoDia), d.pruebas.cbo ? `${d.pruebas.cbo}: ${money(d.pruebas.cboDia)}/día` : ''],
                  ['Mínimo por lote', `${money(d.pruebas.minimoLote)}/día`, '1 × CPA objetivo, 7 días'],
                  ['Lotes que caben a la vez', `${d.pruebas.lotesPosibles}`, 'Suma de mínimos ≤ 20% de la CBO'],
                  ['Gasto en anuncios nuevos', pct(d.pruebas.pctNuevo), 'Últimos 7 d · sano 5–30%'],
                  ['Anuncios nuevos (14 d)', `${d.pruebas.nuevos}`, `${d.pruebas.nuevosConVenta} con venta · ${d.pruebas.nuevosBuenos} prometen`],
                ].map(([t, v, s]) => (
                  <div key={t} className="rounded-xl bg-surface-2 p-4">
                    <div className="text-xs text-ink-4">{t}</div>
                    <div className="mt-1 text-lg font-semibold tabular-nums">{v}</div>
                    {s && <div className="text-xs text-ink-3">{s}</div>}
                  </div>
                ))}
              </div>
            </Seccion>

            <p className="mt-10 text-xs text-ink-4">
              Reglas en src/lib/diagnostico.ts y src/lib/semaforo.ts; los cortes salen de la economía de la marca (Marcas → economía). El formato y el concepto de cada anuncio se leen de su nombre: nombra los estáticos con STATIC y conserva el código del concepto (#102, OSCAR 23) en las iteraciones.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
