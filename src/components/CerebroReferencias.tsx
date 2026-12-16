'use client';
// =============================================================================
// Cerebro → Referencias. Sube un anuncio que te gustó (español o inglés): lo
// desarma toma por toma y saca la mecánica que se puede traer a la marca.
// =============================================================================
import { useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, Trash2, Upload } from 'lucide-react';
import { createBrowserClient } from '@/lib/supabase-browser';
import { Aviso, CAMPO, Cargando, fecha, Panel, pedir, PRIMARIO, useCarga, Vacio } from './cerebro-ui';

interface Toma { timestamp?: string; description?: string; composition?: string; text_on_screen?: string | null; said?: string | null; funcion?: string | null }
interface Ref {
  id: string; name: string; type: string; video_url: string | null; preview_url: string | null; duration: number | null; nota: string | null; transcript: string | null; created_at: string;
  analysis: { summary?: string; dashboard?: { visual_frames?: Toma[] }; aprender?: { veredicto?: string; razon?: string; tipo_hook?: string; promesa?: string; prueba_necesaria?: string; formula_hook?: string; estructura?: string[]; recursos?: string[]; por_que_engancha?: string; como_traerla?: string; hooks_para_marca?: string[]; avatar?: string; cuidado?: string } } | null;
}
const MAX = 100 * 1024 * 1024;
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

const TONO: Record<string, string> = { usar: 'bg-ok-soft text-ok', adaptar: 'bg-warn-soft text-warn', evitar: 'bg-danger-soft text-danger' };
const tomasDe = (r: Ref): Toma[] => (Array.isArray(r.analysis?.dashboard?.visual_frames) ? r.analysis.dashboard.visual_frames : []);

/** Qué se repite entre las referencias. Cuenta el código, no la IA. */
function Patrones({ refs }: { refs: Ref[] }) {
  const tipos = new Map<string, number>();
  for (const r of refs) { const t = r.analysis?.aprender?.tipo_hook; if (t) tipos.set(t, (tipos.get(t) ?? 0) + 1); }
  const videos = refs.filter((r) => (r.duration ?? 0) > 0);
  const seg = videos.reduce((s, r) => s + (r.duration ?? 0), 0);
  const conTomas = videos.filter((r) => tomasDe(r).length > 0);
  const tomas = conTomas.reduce((s, r) => s + tomasDe(r).length, 0), segT = conTomas.reduce((s, r) => s + (r.duration ?? 0), 0);
  return (
    <Panel titulo="Qué se repite en tus referencias" pista={`Sale de ${refs.length} anuncios guardados.`}>
      <p className="text-sm leading-relaxed text-ink-2">
        Hooks: {[...tipos].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} (${n})`).join(', ') || 'sin clasificar'}.
        {videos.length > 0 && ` Duración promedio: ${Math.round(seg / videos.length)} s.`}
        {segT > 0 && ` Ritmo: ${((10 * tomas) / segT).toFixed(1)} tomas cada 10 s.`}
      </p>
    </Panel>
  );
}

function Ficha({ r, onQuitar }: { r: Ref; onQuitar: () => void }) {
  const [ver, setVer] = useState(false);
  const a = r.analysis?.aprender ?? {};
  const tomas = tomasDe(r);
  return (
    <article className="grid gap-5 rounded-xl border border-line bg-surface p-4 md:grid-cols-[12rem_minmax(0,1fr)]">
      <div className="min-w-0">
        {r.video_url ? <video src={r.video_url} controls preload="metadata" className="max-h-80 w-full rounded-lg bg-surface-2" />
          // eslint-disable-next-line @next/next/no-img-element
          : r.preview_url && <img src={r.preview_url} alt={r.name} className="max-h-80 w-full rounded-lg object-contain" />}
      </div>
      <div className="min-w-0 space-y-3 text-sm leading-relaxed">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><h3 className="break-words font-semibold text-ink">{r.name}</h3><p className="text-[11px] text-ink-4">{fecha(r.created_at)}{r.duration ? ` · ${Math.round(r.duration)} s` : ''}{r.nota ? ` · ${r.nota}` : ''}</p></div>
          <button onClick={onQuitar} aria-label={`Quitar ${r.name}`} className="rounded p-2 text-ink-4 hover:text-danger"><Trash2 className="h-4 w-4" /></button>
        </div>
        {a.veredicto && <p><span className={`mr-2 rounded px-2 py-0.5 text-xs font-medium ${TONO[a.veredicto] ?? TONO.adaptar}`}>{a.veredicto === 'usar' ? 'Usar' : a.veredicto === 'evitar' ? 'Evitar' : 'Adaptar'}</span><span className="text-ink-2">{a.razon}</span></p>}
        {a.formula_hook && <p><span className="text-ink-4">Fórmula del hook: </span><span className="font-medium text-ink">{a.formula_hook}</span></p>}
        {a.por_que_engancha && <p className="text-ink-2">{a.por_que_engancha}</p>}
        {lista(a.estructura).length > 0 && <ol className="list-decimal space-y-0.5 pl-5 text-ink-2">{lista(a.estructura).map((x, i) => <li key={i}>{x}</li>)}</ol>}
        {a.como_traerla && <p><span className="text-ink-4">Cómo traerla: </span>{a.como_traerla}</p>}
        {lista(a.hooks_para_marca).length > 0 && <ul className="space-y-1 rounded-lg bg-inset p-3">{lista(a.hooks_para_marca).map((h) => <li key={h} className="text-ink">“{h}”</li>)}</ul>}
        {a.prueba_necesaria && <p><span className="text-ink-4">Prueba que necesitas: </span>{a.prueba_necesaria}</p>}
        {a.avatar && <p className="text-xs text-ink-3">{a.avatar}</p>}
        {a.cuidado && <p className="text-xs text-warn">Cuidado: {a.cuidado}</p>}
        {(tomas.length > 0 || r.transcript) && (
          <div>
            <button aria-expanded={ver} onClick={() => setVer((x) => !x)} className="inline-flex items-center gap-1 text-xs text-accent">{ver ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}Toma por toma ({tomas.length})</button>
            {ver && (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[36rem] text-xs">
                  <thead><tr className="text-left text-ink-4"><th className="py-1.5 pr-3 font-normal">Segundo</th><th className="px-3 font-normal">Función</th><th className="px-3 font-normal">Qué se ve</th><th className="px-3 font-normal">Qué se dice</th><th className="pl-3 font-normal">Texto en pantalla</th></tr></thead>
                  <tbody>{tomas.map((t, i) => <tr key={i} className="border-t border-line align-top"><td className="py-2 pr-3 font-mono tabular-nums text-ink-3">{t.timestamp}</td><td className="px-3 py-2 text-ink">{t.funcion || '—'}</td><td className="px-3 py-2 text-ink-2">{t.description}</td><td className="px-3 py-2 text-ink-2">{t.said || '—'}</td><td className="py-2 pl-3 text-ink-2">{t.text_on_screen || '—'}</td></tr>)}</tbody>
                </table>
                {r.transcript && <p className="mt-3 whitespace-pre-wrap text-xs text-ink-3">{r.transcript}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default function CerebroReferencias({ brandId }: { brandId: string | null }) {
  const { data, error, cargando, recargar } = useCarga<{ referencias: Ref[] }>(brandId ? `/api/cerebro/referencias?brand=${brandId}` : null);
  const [nota, setNota] = useState('');
  const [paso, setPaso] = useState<string | null>(null);
  const [mal, setMal] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  if (!brandId) return <Vacio>Elige una marca para guardar referencias.</Vacio>;

  const subir = async (archivos: File[]) => {
    setMal(null);
    const fallos: string[] = [];
    for (const [i, f] of archivos.entries()) {
      const va = archivos.length > 1 ? ` (${i + 1} de ${archivos.length})` : '';
      try {
        if (f.size > MAX) throw new Error('pasa de 100 MB');
        setPaso(`Subiendo ${f.name}${va}`);
        const u = await pedir<{ path: string; token: string }>('/api/creatives/upload-url', { method: 'POST', body: { filename: f.name } });
        const up = await createBrowserClient().storage.from('creative-videos').uploadToSignedUrl(u.path, u.token, f, { contentType: f.type || undefined });
        if (up.error) throw new Error(up.error.message);
        setPaso(`Desarmando ${f.name}${va}. Tarda de 1 a 3 minutos`);
        await pedir('/api/cerebro/referencias', { method: 'POST', body: { brandId, path: u.path, nombre: f.name.replace(/\.[^.]+$/, ''), tipo: f.type.startsWith('image/') ? 'image' : 'video', nota } });
        await recargar();
      } catch (e) { fallos.push(`${f.name}: ${e instanceof Error ? e.message : 'falló'}`); }
    }
    setPaso(null); setNota('');
    if (fallos.length) setMal(fallos.join(' · '));
  };

  return (
    <div className="space-y-5">
      <Panel titulo="Sube un anuncio que te gustó" pista="Video o imagen, en español o inglés, hasta 100 MB. El cerebro aprende la mecánica; nunca lo cuenta como ganador tuyo porque no tenemos sus números.">
        <div className="flex flex-wrap gap-2">
          <input className={`${CAMPO} max-w-md`} aria-label="Por qué te gustó" placeholder="Por qué te gustó (opcional, ayuda mucho)" value={nota} onChange={(e) => setNota(e.target.value)} disabled={Boolean(paso)} />
          <button className={PRIMARIO} disabled={Boolean(paso)} onClick={() => input.current?.click()}>{paso ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{paso ?? 'Elegir archivos'}</button>
          <input ref={input} type="file" accept="video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/webp" multiple className="hidden" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void subir(f); }} />
        </div>
        {mal && <div className="mt-3"><Aviso onClose={() => setMal(null)}>{mal}</Aviso></div>}
      </Panel>
      {(data?.referencias.length ?? 0) >= 3 && <Patrones refs={data!.referencias} />}
      {cargando ? <Cargando /> : error ? <Aviso>{error}</Aviso> : !data?.referencias.length ? <Vacio>Todavía no hay referencias. Sube la primera.</Vacio>
        : data.referencias.map((r) => <Ficha key={r.id} r={r} onQuitar={() => { if (confirm(`¿Quitar "${r.name}" de las referencias?`)) void pedir(`/api/cerebro/referencias?brand=${brandId}&id=${r.id}`, { method: 'DELETE' }).then(recargar).catch((e: Error) => setMal(e.message)); }} />)}
    </div>
  );
}
