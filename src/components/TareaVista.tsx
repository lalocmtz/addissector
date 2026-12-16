'use client';
// =============================================================================
// Una tarea de edición. La misma pantalla para quien la crea y para el editor:
// a un lado el video original, al otro qué poner en cada toma, listo para copiar.
// =============================================================================
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, AudioLines, Download, Loader2, Play, Plus, Send, Trash2, Upload } from 'lucide-react';
import { createBrowserClient } from '@/lib/supabase-browser';
import CopyButton from './CopyButton';
import { Aviso, CAMPO, fecha, Panel, PRIMARIO, SECUNDARIO } from './cerebro-ui';
import { ESTADOS, guionCompleto, segundos, textosPantalla, vozCompleta, type Estado, type Quien, type TareaPublica, type TomaTarea } from '@/lib/tareas/tipos';
import type { Pedido } from '@/lib/tareas/servidor';

export type Enviar = (p: Pedido) => Promise<{ subida?: { path: string; token: string } }>;
const COPIA = '!px-2.5 !py-1.5 !bg-surface !text-accent';
const reloj = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** Se guarda solo al dejar de escribir. Mientras se escribe, lo que llega del servidor no lo pisa. */
function Campo({ valor, etiqueta, placeholder, onGuardar, filas = 2, clase = '' }: { valor: string; etiqueta: string; placeholder?: string; onGuardar: (v: string) => Promise<void>; filas?: number; clase?: string }) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const [estado, setEstado] = useState<'' | 'guardando' | 'error'>('');
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  const v = borrador ?? valor;
  const guardar = async (x: string) => {
    if (reloj.current) clearTimeout(reloj.current);
    if (x === valor) { setBorrador(null); setEstado(''); return; }
    setEstado('guardando');
    try { await onGuardar(x); setBorrador((b) => (b === x ? null : b)); setEstado(''); } catch { setEstado('error'); }
  };
  useEffect(() => () => { if (reloj.current) clearTimeout(reloj.current); }, []);
  return (
    <span className="relative block">
      <textarea aria-label={etiqueta} rows={filas} value={v} placeholder={placeholder}
        onChange={(e) => { const x = e.target.value; setBorrador(x); if (reloj.current) clearTimeout(reloj.current); reloj.current = setTimeout(() => void guardar(x), 1200); }}
        onBlur={() => { if (borrador != null) void guardar(borrador); }}
        className={`${CAMPO} resize-y leading-relaxed [field-sizing:content] ${clase}`} />
      {estado && <span role="status" className={`absolute -bottom-4 right-1 text-[10px] ${estado === 'error' ? 'text-danger' : 'text-ink-4'}`}>{estado === 'error' ? 'No se guardó' : 'Guardando…'}</span>}
    </span>
  );
}

function Toma({ t, i, total, enviar, ver, quien, conVoz }: { t: TomaTarea; i: number; total: number; enviar: Enviar; ver: (s: number) => void; quien: Quien; conVoz: boolean }) {
  const [audio, setAudio] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const g = (k: 'tiempo' | 'se_ve' | 'se_dice' | 'texto_pantalla' | 'nota') => async (v: string) => { await enviar({ op: 'toma', tomaId: t.id, campos: { [k]: v } }); };
  const generar = async () => { setAudio(true); setError(null); try { await enviar({ op: 'audio', tomaId: t.id }); } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setAudio(false); } };
  const mover = (p: Pedido) => void enviar(p).catch((e: Error) => setError(e.message));
  return (
    <li className="space-y-3 py-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-ink">{i + 1}</span>
        <input aria-label={`Tiempo de la toma ${i + 1}`} key={t.tiempo} defaultValue={t.tiempo} onBlur={(e) => { if (e.target.value !== t.tiempo) mover({ op: 'toma', tomaId: t.id, campos: { tiempo: e.target.value } }); }} className="w-28 rounded-md border border-line bg-canvas px-2 py-1 font-mono text-xs tabular-nums text-ink outline-none focus:border-accent" />
        <span className="text-xs text-ink-3">{t.funcion}</span>
        <span className="ml-auto flex">
          <button aria-label="Subir toma" disabled={i === 0} onClick={() => mover({ op: 'mover', tomaId: t.id, a: -1 })} className="rounded p-1.5 text-ink-4 hover:text-ink disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
          <button aria-label="Bajar toma" disabled={i === total - 1} onClick={() => mover({ op: 'mover', tomaId: t.id, a: 1 })} className="rounded p-1.5 text-ink-4 hover:text-ink disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
          <button aria-label="Agregar una toma después" onClick={() => mover({ op: 'agregar', despues: t.id })} className="rounded p-1.5 text-ink-4 hover:text-accent"><Plus className="h-4 w-4" /></button>
          <button aria-label="Quitar toma" onClick={() => { if (confirm('¿Quitar esta toma?')) mover({ op: 'quitar', tomaId: t.id }); }} className="rounded p-1.5 text-ink-4 hover:text-danger"><Trash2 className="h-4 w-4" /></button>
        </span>
      </div>
      {t.original && (
        <div className="flex items-start gap-2 text-xs text-ink-3">
          <button onClick={() => ver(segundos(t.tiempo)[0])} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-accent-soft px-2 py-1 text-accent"><Play className="h-3 w-3" />Ver</button>
          <p className="min-w-0 break-words pt-1"><span className="text-ink-4">En el original: </span>{t.original}</p>
        </div>
      )}
      <div className="grid gap-x-4 gap-y-5 md:grid-cols-2">
        <div><p className="mb-1 text-xs text-ink-4">Qué poner</p><Campo etiqueta="Qué poner" valor={t.se_ve} onGuardar={g('se_ve')} filas={3} /></div>
        <div>
          <div className="mb-1 flex min-h-7 items-center justify-between gap-2"><p className="text-xs text-ink-4">Voz</p>{t.se_dice && <CopyButton text={t.se_dice} className={COPIA} />}</div>
          <Campo etiqueta="Voz" valor={t.se_dice} placeholder="Sin voz" onGuardar={g('se_dice')} filas={3} clase="font-medium" />
        </div>
        <div>
          <div className="mb-1 flex min-h-7 items-center justify-between gap-2"><p className="text-xs text-ink-4">Texto en pantalla</p>{t.texto_pantalla && <CopyButton text={t.texto_pantalla} className={COPIA} />}</div>
          <Campo etiqueta="Texto en pantalla" valor={t.texto_pantalla} placeholder="Ninguno" onGuardar={g('texto_pantalla')} filas={1} />
        </div>
        <div><p className="mb-1 flex min-h-7 items-center text-xs text-ink-4">Nota</p><Campo etiqueta="Nota" valor={t.nota} placeholder={quien === 'dueno' ? 'Indicación para esta toma' : 'Sin nota'} onGuardar={g('nota')} filas={1} /></div>
      </div>
      {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {conVoz && t.se_dice && <button className={SECUNDARIO} disabled={audio} onClick={() => void generar()}>{audio ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AudioLines className="h-3.5 w-3.5" />}{t.audio ? 'Rehacer solo esta voz' : 'Audio solo de esta toma'}</button>}
        {t.audio && <audio src={t.audio.url} controls preload="none" className="h-8 max-w-60" />}
        {t.audio && t.audio.texto !== t.se_dice.trim() && <span className="text-warn">La voz cambió después de este audio.</span>}
        {t.prompt_video && <details className="w-full"><summary className="cursor-pointer text-accent">Prompt para generar esta toma con IA</summary><div className="mt-2 flex items-start gap-2 rounded-lg bg-inset p-3"><p className="min-w-0 flex-1 break-words text-ink-2">{t.prompt_video}</p><CopyButton text={t.prompt_video} className={COPIA} /></div></details>}
      </div>
    </li>
  );
}

export default function TareaVista({ tarea, quien, enviar, arriba, vozPanel }: { tarea: TareaPublica; quien: Quien; enviar: Enviar; arriba?: React.ReactNode; vozPanel?: React.ReactNode }) {
  const video = useRef<HTMLVideoElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [comentario, setComentario] = useState('');
  const [notaEntrega, setNotaEntrega] = useState('');
  const voz = vozCompleta(tarea), textos = textosPantalla(tarea);
  const escala = tarea.duracion_original && tarea.duracion_s ? tarea.duracion_original / tarea.duracion_s : 1;
  const ver = (s: number) => { const v = video.current; if (!v) return; v.currentTime = s * escala; void v.play().catch(() => undefined); v.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  const hacer = async (id: string, f: () => Promise<unknown>) => { setOcupado(id); setError(null); try { await f(); } catch (e) { setError(e instanceof Error ? e.message : 'Error'); } finally { setOcupado(null); } };
  const estado = (e: Estado) => hacer(`e-${e}`, () => enviar({ op: 'estado', estado: e }));
  const entregar = (f: File) => hacer('entrega', async () => {
    if (f.size > 500 * 1024 * 1024) throw new Error('El video pasa de 500 MB.');
    const { subida } = await enviar({ op: 'subida', nombre: f.name });
    if (!subida) throw new Error('No pude preparar la subida.');
    const r = await createBrowserClient().storage.from('creative-videos').uploadToSignedUrl(subida.path, subida.token, f, { contentType: f.type || undefined });
    if (r.error) throw new Error(r.error.message);
    await enviar({ op: 'entregar', path: subida.path, nota: notaEntrega }); setNotaEntrega('');
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words font-[family-name:var(--font-serif)] text-xl font-bold tracking-tight text-ink">{tarea.titulo}</h1>
          <p className="mt-1 text-sm text-ink-3">{tarea.marca} · {tarea.duracion_s} s · {ESTADOS[tarea.estado]}{tarea.editor ? ` · ${tarea.editor}` : ''}{tarea.entrega ? ` · entrega ${fecha(`${tarea.entrega}T12:00:00-06:00`)}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={guionCompleto(tarea)} label="Copiar guion completo" className="!bg-surface !text-accent" />
          {quien === 'editor' && ['por_hacer', 'cambios'].includes(tarea.estado) && <button className={PRIMARIO} disabled={Boolean(ocupado)} onClick={() => void estado('haciendo')}>Empezar a editar</button>}
          {quien === 'dueno' && tarea.estado === 'revision' && <><button className={SECUNDARIO} disabled={Boolean(ocupado)} onClick={() => void estado('cambios')}>Pedir cambios</button><button className={PRIMARIO} disabled={Boolean(ocupado)} onClick={() => void estado('aprobada')}>Aprobar</button></>}
        </div>
      </div>
      {error && <Aviso onClose={() => setError(null)}>{error}</Aviso>}
      {arriba}
      {quien === 'editor' && tarea.instrucciones && <Panel titulo="Instrucciones"><p className="max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-2">{tarea.instrucciones}</p></Panel>}

      <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-4">
          <Panel titulo="Video de referencia" pista="Toca “Ver” en una toma para saltar a ese momento.">
            {tarea.referencia_url ? <><video ref={video} src={tarea.referencia_url} controls playsInline preload="metadata" className="mx-auto max-h-[26rem] w-full rounded-lg bg-surface-2" /><a href={tarea.referencia_url} target="_blank" rel="noreferrer" className={`${SECUNDARIO} mt-3 w-full`}><Download className="h-3.5 w-3.5" />Abrir el original</a></> : <p className="text-xs text-ink-4">Esta tarea no trae video.</p>}
          </Panel>
          {(tarea.necesitas.length > 0 || tarea.cuidado.length > 0) && (
            <Panel titulo="Antes de editar">
              <div className="space-y-3 text-xs leading-relaxed text-ink-2">
                {tarea.necesitas.length > 0 && <div><p className="text-ink-4">Material que necesitas</p><ul className="mt-1 list-disc space-y-1 pl-4">{tarea.necesitas.map((x) => <li key={x}>{x}</li>)}</ul></div>}
                {tarea.cuidado.length > 0 && <div><p className="text-ink-4">No hagas esto</p><ul className="mt-1 list-disc space-y-1 pl-4">{tarea.cuidado.map((x) => <li key={x}>{x}</li>)}</ul></div>}
              </div>
            </Panel>
          )}
        </aside>

        <div className="min-w-0 space-y-5">
          <Panel titulo="La voz" pista={tarea.voz.nombre ? `Voz: ${tarea.voz.nombre}. Si cambias el guion, vuelve a generar el audio.` : 'Todavía no hay voz elegida.'} accion={voz ? <CopyButton text={voz} label="Copiar para ElevenLabs" className="!bg-surface !text-accent" /> : undefined}>
            <div className="space-y-3">
              {vozPanel}
              {tarea.audio && (
                <div className="space-y-2">
                  <audio src={tarea.audio.url} controls preload="metadata" className="h-10 w-full" />
                  <p className="text-xs text-ink-3">{reloj(tarea.audio.duracion)} · {tarea.audio.voz} · {fecha(tarea.audio.fecha)}</p>
                  {tarea.audio.texto !== voz.trim() && <Aviso tono="warn">El guion cambió después de este audio. Genera uno nuevo antes de editar.</Aviso>}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {tarea.voz.id && voz && <button className={tarea.audio ? SECUNDARIO : PRIMARIO} disabled={Boolean(ocupado)} onClick={() => void hacer('audio', () => enviar({ op: 'audio' }))}>{ocupado === 'audio' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AudioLines className="h-3.5 w-3.5" />}{ocupado === 'audio' ? 'Generando…' : tarea.audio ? 'Generar otra vez' : 'Generar audio'}</button>}
                {tarea.audio && <a href={`${tarea.audio.url}?download=voz.mp3`} className={PRIMARIO}><Download className="h-3.5 w-3.5" />Descargar MP3</a>}
              </div>
            </div>
          </Panel>

          <Panel titulo="Toma por toma" pista="Todo se puede editar y se guarda solo." accion={textos ? <CopyButton text={textos} label="Copiar todos los textos" className="!bg-surface !text-accent" /> : undefined}>
            <ol className="divide-y divide-line">{tarea.tomas.map((t, i) => <Toma key={t.id} t={t} i={i} total={tarea.tomas.length} enviar={enviar} ver={ver} quien={quien} conVoz={Boolean(tarea.voz.id)} />)}</ol>
            {!tarea.tomas.length && <button className={SECUNDARIO} onClick={() => void hacer('agregar', () => enviar({ op: 'agregar', despues: null }))}><Plus className="h-3.5 w-3.5" />Agregar toma</button>}
          </Panel>

          {tarea.hooks.length > 0 && (
            <Panel titulo="Otros inicios" pista="Con el mismo cuerpo, cada uno es otra versión del anuncio.">
              <ul className="divide-y divide-line">{tarea.hooks.map((h) => <li key={h.se_dice} className="flex items-start gap-3 py-3"><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium text-ink">“{h.se_dice}”</p><p className="mt-1 break-words text-xs text-ink-3">{h.se_ve}</p></div><CopyButton text={h.se_dice} className={COPIA} /></li>)}</ul>
            </Panel>
          )}

          <Panel titulo="Entrega" pista={quien === 'editor' ? 'Sube el video terminado. La tarea queda como “Por revisar”.' : 'Aquí llega lo que suba tu editor.'}>
            <div className="space-y-4">
              {quien === 'editor' && (
                <div className="space-y-2">
                  <input className={CAMPO} aria-label="Nota de la entrega" placeholder="Nota (opcional)" value={notaEntrega} onChange={(e) => setNotaEntrega(e.target.value)} />
                  <button className={PRIMARIO} disabled={Boolean(ocupado)} onClick={() => archivo.current?.click()}>{ocupado === 'entrega' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{ocupado === 'entrega' ? 'Subiendo…' : 'Subir video terminado'}</button>
                  <input ref={archivo} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void entregar(f); }} />
                </div>
              )}
              {tarea.entregas.length === 0 ? <p className="text-xs text-ink-4">Todavía no hay entregas.</p> : (
                <ul className="grid gap-4 sm:grid-cols-2">{tarea.entregas.map((e, i) => <li key={e.id} className="space-y-1"><video src={e.url} controls playsInline preload="metadata" className="max-h-96 w-full rounded-lg bg-surface-2" /><p className="text-xs text-ink-3">Versión {tarea.entregas.length - i} · {fecha(e.fecha)} · <a className="text-accent" href={`${e.url}?download`}>Descargar</a></p>{e.nota && <p className="break-words text-xs text-ink-2">{e.nota}</p>}</li>)}</ul>
              )}
              <div className="border-t border-line pt-4">
                <h3 className="mb-2 text-xs font-semibold text-ink">Comentarios</h3>
                <ul className="mb-3 space-y-2">{tarea.comentarios.map((c) => <li key={c.id} className="text-sm"><span className="text-xs text-ink-4">{c.de === quien ? 'Tú' : c.de === 'dueno' ? tarea.marca : tarea.editor || 'Editor'} · {fecha(c.fecha)}</span><p className="whitespace-pre-wrap break-words text-ink-2">{c.texto}</p></li>)}</ul>
                <div className="flex gap-2"><input className={CAMPO} aria-label="Comentario" placeholder="Escribe un comentario" value={comentario} onChange={(e) => setComentario(e.target.value)} /><button className={SECUNDARIO} disabled={!comentario.trim() || Boolean(ocupado)} onClick={() => void hacer('comentar', async () => { await enviar({ op: 'comentar', texto: comentario }); setComentario(''); })}><Send className="h-3.5 w-3.5" />Enviar</button></div>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
