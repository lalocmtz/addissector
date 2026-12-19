'use client';
// =============================================================================
// Cerebro → Orgánico. Cuentas propias, de creadores y de competidores: lo más
// visto, qué dicen los comentarios, y cuánto gasta cada creador en Meta.
// =============================================================================
import { useRef, useState } from 'react';
import { Download, ExternalLink, KeyRound, Loader2, MessageCircle, Plus, RefreshCw, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { Aviso, BTN, CAMPO, Cargando, compacto, fecha, n0, Panel, pedir, PRIMARIO, SECUNDARIO, Segmento, useCarga, Vacio } from './cerebro-ui';
import CerebroVoz, { type LecturaGuardada } from './CerebroVoz';

type Tipo = 'propia' | 'creador' | 'competidor';
interface Cuenta { id: string; plataforma: 'tiktok' | 'instagram'; handle: string; tipo: Tipo; clave_anuncio: string | null; seguidores: number | null; activa: boolean; last_synced_at: string | null; last_error: string | null }
interface Post { id: string; cuenta_id: string; plataforma: string; url: string; caption: string | null; thumbnail_url: string | null; publicado_at: string | null; vistas: number | null; likes: number | null; comentarios: number | null; compartidos: number | null; guardados: number | null; comentarios_leidos_at: string | null }
interface Datos { cuentas: Cuenta[]; posts: Post[]; total: number; automaticos: number; textos: number; conClave: boolean }
interface Creador { creador: string; gasto: number; compras: number; roas: number | null; n: number; veredicto: string; anuncios: { ad_id: string; nombre: string; gasto: number; roas: number | null; analizado: boolean }[] }
interface Sync { resultado: { cuenta: string; posts: number; comentarios: number; error?: string }[] }

const TIPO: Record<Tipo, string> = { propia: 'Propia', creador: 'Creador', competidor: 'Competidor' };
const RED = { tiktok: 'TikTok', instagram: 'Instagram' } as const;

function Comentarios({ brandId, post }: { brandId: string; post: string }) {
  const { data, error, cargando } = useCarga<{ textos: { id: string; texto: string; likes: number }[] }>(`/api/organico/voz?brand=${brandId}&post=${post}`);
  if (cargando) return <Cargando />;
  if (error) return <Aviso>{error}</Aviso>;
  if (!data?.textos.length) return <p className="text-xs text-ink-4">Sus comentarios todavía no se leen.</p>;
  return (
    <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-2 text-xs">
      {data.textos.map((t) => <li key={t.id} className="flex gap-3"><span className="w-14 shrink-0 text-right font-mono tabular-nums text-ink-4">{compacto(t.likes)}</span><span className="min-w-0 break-words text-ink-2">{t.texto}</span></li>)}
    </ul>
  );
}

export default function CerebroOrganico({ brandId }: { brandId: string | null }) {
  const [dias, setDias] = useState<'7' | '30' | '60' | 'todo'>('30');
  const [tipo, setTipo] = useState<Tipo | 'todo'>('todo');
  const [alcance, setAlcance] = useState<'nosotros' | 'competidor' | 'cliente'>('nosotros');
  const { data, error, cargando, recargar } = useCarga<Datos>(brandId ? `/api/organico?brand=${brandId}&dias=${dias}&tipo=${tipo}` : null);
  const voz = useCarga<{ lectura: LecturaGuardada | null }>(brandId ? `/api/organico/voz?brand=${brandId}&alcance=${alcance}` : null);
  const cre = useCarga<{ creadores: Creador[]; objetivo: number }>(brandId ? `/api/organico/creadores?brand=${brandId}&dias=${dias === 'todo' ? 365 : dias}` : null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tono: 'ok' | 'warn' | 'danger'; texto: string } | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [nueva, setNueva] = useState<{ handle: string; plataforma: 'tiktok' | 'instagram'; tipo: Tipo; clave_anuncio: string }>({ handle: '', plataforma: 'tiktok', tipo: 'propia', clave_anuncio: '' });
  const [clave, setClave] = useState('');
  const [origen, setOrigen] = useState<'resena' | 'encuesta' | 'pregunta'>('resena');
  const [pegado, setPegado] = useState('');
  const archivo = useRef<HTMLInputElement>(null);

  if (!brandId) return <Vacio>Elige una marca para ver su orgánico.</Vacio>;
  if (error) return <Aviso>{error}</Aviso>;

  const hacer = async (id: string, f: () => Promise<string | null>) => {
    setOcupado(id); setMsg(null);
    try { const t = await f(); if (t) setMsg({ tono: 'ok', texto: t }); } catch (e) { setMsg({ tono: 'danger', texto: e instanceof Error ? e.message : 'Error' }); } finally { setOcupado(null); }
  };
  // Una cuenta por llamada: cada una tiene su propio tiempo y una que falle no tumba a las demás.
  const sincronizar = (cuentaId?: string, profunda = false) => hacer(cuentaId ?? (profunda ? 'profunda' : 'sync'), async () => {
    const ids = cuentaId ? [cuentaId] : (data?.cuentas ?? []).filter((x) => x.activa).map((x) => x.id);
    const res: Sync['resultado'] = [];
    for (const [i, id] of ids.entries()) {
      const c = data?.cuentas.find((x) => x.id === id);
      if (ids.length > 1) setMsg({ tono: 'warn', texto: `Leyendo ${i + 1} de ${ids.length}: @${c?.handle ?? ''}. Tarda 1 a 2 minutos por cuenta; no cierres la pestaña.` });
      try { res.push(...(await pedir<Sync>('/api/organico/sync', { method: 'POST', body: { brandId, cuentaId: id, profunda } })).resultado); }
      catch (e) { res.push({ cuenta: `@${c?.handle ?? id}`, posts: 0, comentarios: 0, error: e instanceof Error ? e.message : 'falló' }); }
    }
    await recargar();
    const mal = res.filter((x) => x.error);
    const p = res.reduce((s, x) => s + x.posts, 0), c = res.reduce((s, x) => s + x.comentarios, 0);
    if (mal.length) throw new Error(`${p} publicaciones y ${c} comentarios guardados. ${mal.length === 1 ? 'Falló' : 'Fallaron'}: ${mal.map((x) => `${x.cuenta}: ${x.error}`).join(' · ')}`);
    return `${p} publicaciones y ${c} comentarios leídos de ${res.length} cuenta${res.length === 1 ? '' : 's'}. Ahora dale a "Leer ahora".`;
  });
  const agregar = () => hacer('agregar', async () => {
    await pedir('/api/organico', { method: 'POST', body: { brandId, ...nueva } });
    setNueva({ ...nueva, handle: '', clave_anuncio: '' }); await recargar(); return 'Cuenta agregada. Dale a "Traer ahora" para leerla.';
  });
  const subirTextos = (texto: string, nombre?: string) => hacer('textos', async () => {
    const r = await pedir<{ leidos: number; guardados: number }>('/api/cerebro/textos', { method: 'POST', body: { brandId, origen, texto, nombre } });
    setPegado(''); setAlcance('cliente'); return `${r.leidos} textos leídos, ${r.guardados} nuevos. Dale a "Leer ahora" para sacar los temas.`;
  });
  const cuentaDe = new Map((data?.cuentas ?? []).map((c) => [c.id, c]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Segmento etiqueta="Periodo" valor={dias} onChange={setDias} opciones={[{ id: '7', label: '7 días' }, { id: '30', label: '30 días' }, { id: '60', label: '60 días' }, { id: 'todo', label: 'Siempre' }]} />
          <Segmento etiqueta="Cuentas" valor={tipo} onChange={setTipo} opciones={[{ id: 'todo', label: 'Todas' }, { id: 'propia', label: 'Propias' }, { id: 'creador', label: 'Creadores' }, { id: 'competidor', label: 'Competidores' }]} />
        </div>
        <div className="flex gap-2">
          <button className={SECUNDARIO} disabled={Boolean(ocupado) || !data?.conClave || !data?.cuentas.length} onClick={() => void sincronizar(undefined, true)} title="Más páginas de posts y comentarios. Usa más créditos.">{ocupado === 'profunda' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}Búsqueda profunda</button>
          <button className={PRIMARIO} disabled={Boolean(ocupado) || !data?.conClave || !data?.cuentas.length} onClick={() => void sincronizar()}>{ocupado === 'sync' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}Traer ahora</button>
        </div>
      </div>
      {msg && <Aviso tono={msg.tono} onClose={() => setMsg(null)}>{msg.texto}</Aviso>}
      {data && !data.conClave && (
        <Panel titulo="Conecta Firecrawl" pista="Con esa cuenta el cerebro lee TikTok e Instagram públicos: 1 crédito por consulta. La clave se guarda en el servidor y no se vuelve a mostrar.">
          <div className="flex flex-wrap gap-2">
            <input className={`${CAMPO} max-w-sm`} type="password" autoComplete="off" aria-label="Clave de Firecrawl" placeholder="fc-…" value={clave} onChange={(e) => setClave(e.target.value)} />
            <button className={PRIMARIO} disabled={!clave.trim() || Boolean(ocupado)} onClick={() => void hacer('clave', async () => { await pedir('/api/organico', { method: 'PUT', body: { brandId, firecrawlKey: clave } }); setClave(''); await recargar(); return 'Clave guardada.'; })}><KeyRound className="h-3.5 w-3.5" />Guardar</button>
            <a className={`${BTN} text-accent`} href="https://www.firecrawl.dev/app/api-keys" target="_blank" rel="noreferrer">Ver mi clave<ExternalLink className="h-3.5 w-3.5" /></a>
          </div>
        </Panel>
      )}

      <Panel titulo="Qué dice la gente" pista="Agrupa los comentarios por tema y dice qué hacer. Deja fuera lo que no habla del producto, aunque tenga muchos likes."
        accion={<div className="flex min-w-0 max-w-full flex-wrap gap-2">
          <Segmento etiqueta="De quién" valor={alcance} onChange={setAlcance} opciones={[{ id: 'nosotros', label: 'Nuestras cuentas' }, { id: 'competidor', label: 'Competidores' }, { id: 'cliente', label: 'Reseñas y encuestas' }]} />
          <button className={SECUNDARIO} disabled={Boolean(ocupado)} onClick={() => void hacer('voz', async () => { await pedir('/api/organico/voz', { method: 'POST', body: { brandId, alcance, dias: alcance === 'cliente' || dias === 'todo' ? null : Number(dias) } }); await voz.recargar(); return null; })}>{ocupado === 'voz' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}Leer ahora</button>
          <a className={SECUNDARIO} href={`/api/organico/exportar?brand=${brandId}&alcance=${alcance}${alcance === 'cliente' || dias === 'todo' ? '' : `&dias=${dias}`}`} download title="Todos los comentarios de esta vista en un archivo para Excel o Sheets"><Download className="h-3.5 w-3.5" />Descargar todo</a>
        </div>}>
        {voz.cargando ? <Cargando /> : voz.error ? <Aviso>{voz.error}</Aviso> : voz.data?.lectura ? <CerebroVoz lectura={voz.data.lectura} /> : <Vacio>{alcance === 'cliente' ? 'Sube abajo tus reseñas o preguntas poscompra.' : 'Trae las cuentas y luego dale a "Leer ahora".'}</Vacio>}
      </Panel>

      <Panel titulo="Lo más visto" pista={data ? `${n0(data.total - data.automaticos)} publicaciones en el periodo${data.automaticos ? `. Dejé fuera ${n0(data.automaticos)} con texto genérico en inglés, que parecen creativos automáticos de TikTok Shop` : ''}.` : undefined}>
        {cargando ? <Cargando /> : !data?.posts.length ? <Vacio>{data?.cuentas.length ? 'No hay publicaciones en este periodo. Prueba con "Siempre" o trae las cuentas.' : 'Agrega una cuenta abajo para empezar.'}</Vacio> : (
          <ul className="divide-y divide-line">
            {data.posts.map((p) => { const c = cuentaDe.get(p.cuenta_id); const on = abierto === p.id; return (
              <li key={p.id} className="py-3">
                <div className="flex gap-3">
                  <div className="h-20 w-14 shrink-0 overflow-hidden rounded-md bg-surface-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p.thumbnail_url && <img src={p.thumbnail_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 break-words text-sm text-ink">{p.caption || 'Sin texto'}</p>
                    <p className="mt-1 text-[11px] text-ink-4">@{c?.handle} · {RED[p.plataforma as 'tiktok']} · {c ? TIPO[c.tipo] : ''} · {fecha(p.publicado_at)}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
                      <span><b className="font-mono tabular-nums text-ink">{compacto(p.vistas)}</b> vistas</span>
                      <span><span className="font-mono tabular-nums">{compacto(p.likes)}</span> likes</span>
                      {p.guardados != null && <span><span className="font-mono tabular-nums">{compacto(p.guardados)}</span> guardados</span>}
                      <button aria-expanded={on} onClick={() => setAbierto(on ? null : p.id)} className="inline-flex items-center gap-1 text-accent"><MessageCircle className="h-3.5 w-3.5" /><span className="font-mono tabular-nums">{compacto(p.comentarios)}</span> comentarios</button>
                      <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent">Abrir<ExternalLink className="h-3 w-3" /></a>
                    </div>
                  </div>
                </div>
                {on && <div className="mt-3 rounded-lg bg-inset p-3 sm:ml-[68px]"><Comentarios brandId={brandId} post={p.id} /></div>}
              </li>); })}
          </ul>
        )}
      </Panel>

      <Panel titulo="Creadores por gasto en Meta" pista="Los reconoce por el nombre del anuncio: “CR | NOMBRE”, o la palabra que pongas en su cuenta (por ejemplo OSCAR).">
        {cre.cargando ? <Cargando /> : cre.error ? <Aviso>{cre.error}</Aviso> : !cre.data?.creadores.length ? <Vacio>Ningún anuncio de este periodo trae el nombre de un creador.</Vacio> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead><tr className="text-left text-[11px] text-ink-4"><th className="py-2 pr-4 font-normal">Creador</th><th className="px-4 text-right font-normal">Gasto</th><th className="px-4 text-right font-normal">Compras</th><th className="px-4 text-right font-normal">ROAS</th><th className="pl-4 font-normal">Su anuncio con más gasto</th></tr></thead>
              <tbody>{cre.data.creadores.slice(0, 20).map((c) => (
                <tr key={c.creador} className="border-t border-line align-top">
                  <td className="py-2.5 pr-4 font-medium text-ink">{c.creador}<span className="block text-[11px] font-normal text-ink-4">{c.n} {c.n === 1 ? 'anuncio' : 'anuncios'}</span></td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">${n0(c.gasto)}</td><td className="px-4 py-2.5 text-right font-mono tabular-nums">{n0(c.compras)}</td>
                  <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${c.veredicto === 'ganador' ? 'text-ok' : c.veredicto === 'perdedor' ? 'text-danger' : 'text-ink'}`}>{c.roas?.toFixed(2) ?? '—'}</td>
                  <td className="max-w-xs py-2.5 pl-4 text-xs text-ink-3"><span className="line-clamp-1 break-words">{c.anuncios[0]?.nombre}</span>{!c.anuncios[0]?.analizado && <span className="text-warn">Sin analizar</span>}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel titulo="Cuentas que vigila" pista="Se leen solas una vez al día.">
          <div className="mb-3 grid gap-2 sm:grid-cols-2">
            <input className={CAMPO} aria-label="Usuario o link del perfil" placeholder="Usuario o link del perfil" value={nueva.handle} onChange={(e) => setNueva({ ...nueva, handle: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <select className={CAMPO} aria-label="Red" value={nueva.plataforma} onChange={(e) => setNueva({ ...nueva, plataforma: e.target.value as 'tiktok' })}><option value="tiktok">TikTok</option><option value="instagram">Instagram</option></select>
              <select className={CAMPO} aria-label="Tipo de cuenta" value={nueva.tipo} onChange={(e) => setNueva({ ...nueva, tipo: e.target.value as Tipo })}>{(Object.keys(TIPO) as Tipo[]).map((t) => <option key={t} value={t}>{TIPO[t]}</option>)}</select>
            </div>
            {nueva.tipo === 'creador' && <input className={CAMPO} aria-label="Cómo aparece en el nombre de los anuncios" placeholder="Cómo aparece en los anuncios (ej. OSCAR)" value={nueva.clave_anuncio} onChange={(e) => setNueva({ ...nueva, clave_anuncio: e.target.value })} />}
            <button className={SECUNDARIO} disabled={!nueva.handle.trim() || Boolean(ocupado)} onClick={() => void agregar()}><Plus className="h-3.5 w-3.5" />Agregar cuenta</button>
          </div>
          <ul className="divide-y divide-line">
            {(data?.cuentas ?? []).map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-ink">@{c.handle}</p>
                  <p className={`break-words text-[11px] ${c.last_error ? 'text-danger' : 'text-ink-4'}`}>{c.last_error ?? `${RED[c.plataforma]} · ${TIPO[c.tipo]}${c.clave_anuncio ? ` · ${c.clave_anuncio}` : ''}${c.seguidores ? ` · ${compacto(c.seguidores)} seguidores` : ''} · ${c.last_synced_at ? `leída el ${fecha(c.last_synced_at)}` : 'sin leer'}`}</p>
                </div>
                <button className="rounded p-2 text-ink-4 hover:text-accent disabled:opacity-40" aria-label={`Traer @${c.handle}`} disabled={Boolean(ocupado) || !data?.conClave} onClick={() => void sincronizar(c.id)}>{ocupado === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}</button>
                <button className="rounded p-2 text-ink-4 hover:text-danger" aria-label={`Quitar @${c.handle}`} disabled={Boolean(ocupado)} onClick={() => { if (confirm(`¿Quitar @${c.handle}? Se borran también sus publicaciones y comentarios guardados.`)) void hacer('quitar', async () => { await pedir(`/api/organico?brand=${brandId}&id=${c.id}`, { method: 'DELETE' }); await recargar(); return null; }); }}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel titulo="Reseñas y preguntas poscompra" pista="Pega un texto por línea o sube un .csv o .txt. Se quitan correos y teléfonos antes de guardar.">
          <div className="space-y-2">
            <Segmento etiqueta="Qué son" valor={origen} onChange={setOrigen} opciones={[{ id: 'resena', label: 'Reseñas' }, { id: 'encuesta', label: 'Encuesta' }, { id: 'pregunta', label: 'Preguntas' }]} />
            <textarea className={CAMPO} rows={6} aria-label="Textos de clientes" placeholder="Uno por línea" value={pegado} onChange={(e) => setPegado(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <button className={PRIMARIO} disabled={!pegado.trim() || Boolean(ocupado)} onClick={() => void subirTextos(pegado)}>{ocupado === 'textos' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}Guardar textos</button>
              <button className={SECUNDARIO} disabled={Boolean(ocupado)} onClick={() => archivo.current?.click()}><Upload className="h-3.5 w-3.5" />Subir archivo</button>
              <input ref={archivo} type="file" accept=".csv,.txt" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void subirTextos(await f.text(), f.name); }} />
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
