// =============================================================================
// /api/organico — cuentas que se vigilan y sus publicaciones.
//   GET ?brand=&dias=7|30|60|todo&tipo=propia|creador|competidor|todo
//   POST { brandId, handle, plataforma, tipo, clave_anuncio? } · PATCH { brandId, id, ... } · DELETE ?brand=&id=
//   PUT { brandId, firecrawlKey } guarda la clave (nunca se regresa completa)
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { errorClaro, marcaDeSesion } from '@/lib/cerebro/servidor';
import { limpiarHandle } from '@/lib/cerebro/organico';
import { claveFirecrawl, FIRECRAWL_SETTING_KEY } from '@/lib/cerebro/firecrawl';

export const runtime = 'nodejs';
const TIPOS = ['propia', 'creador', 'competidor'];
const mal = (error: string, status = 400) => NextResponse.json({ error: errorClaro(error) }, { status });

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const m = await marcaDeSesion(q.get('brand'));
  if ('error' in m) return mal(m.error, m.status);
  const dias = Number(q.get('dias')) || null;
  const tipo = q.get('tipo') ?? 'todo';
  const { data: cuentas, error } = await m.sb.from('organico_cuenta').select('id,plataforma,handle,tipo,clave_anuncio,seguidores,activa,last_synced_at,last_error').eq('brand_id', m.brandId).order('tipo').order('handle');
  if (error) return mal(error.message, 500);
  const ids = (cuentas ?? []).filter((c) => tipo === 'todo' || c.tipo === tipo).map((c) => c.id as string);
  const desde = dias ? new Date(Date.now() - dias * 864e5).toISOString() : null;
  const filtrar = (cols: string, head = false) => {
    let x = m.sb.from('organico_post').select(cols, head ? { count: 'exact', head: true } : undefined).eq('brand_id', m.brandId).in('cuenta_id', ids);
    if (desde) x = x.gte('publicado_at', desde);
    return x;
  };
  const [posts, total, auto, textos, clave] = await Promise.all([
    ids.length ? filtrar('id,cuenta_id,plataforma,url,caption,thumbnail_url,publicado_at,vistas,likes,comentarios,compartidos,guardados,duracion,comentarios_leidos_at').eq('automatico', false).order('vistas', { ascending: false, nullsFirst: false }).limit(60) : { data: [], error: null },
    ids.length ? filtrar('id', true) : { count: 0 },
    ids.length ? filtrar('id', true).eq('automatico', true) : { count: 0 },
    m.sb.from('voz_texto').select('id', { count: 'exact', head: true }).eq('brand_id', m.brandId),
    claveFirecrawl(m.sb, m.userId),
  ]);
  if (posts.error) return mal(posts.error.message, 500);
  return NextResponse.json({ cuentas, posts: posts.data ?? [], total: total.count ?? 0, automaticos: auto.count ?? 0, textos: textos.count ?? 0, conClave: Boolean(clave), colaClave: clave ? clave.slice(-4) : null });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, string>;
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return mal(m.error, m.status);
  const h = limpiarHandle(b.handle ?? '');
  const plataforma = h.plataforma ?? b.plataforma;
  if (!h.handle || !/^[a-z0-9._]{2,40}$/.test(h.handle)) return mal('Escribe el usuario (ej. feelink.tatuajes) o pega el link del perfil.');
  if (plataforma !== 'tiktok' && plataforma !== 'instagram') return mal('Elige TikTok o Instagram.');
  if (!TIPOS.includes(b.tipo)) return mal('Elige si la cuenta es propia, de un creador o de un competidor.');
  const { data, error } = await m.sb.from('organico_cuenta').upsert(
    { user_id: m.userId, brand_id: m.brandId, plataforma, handle: h.handle, tipo: b.tipo, clave_anuncio: b.clave_anuncio?.trim() || null, activa: true },
    { onConflict: 'brand_id,plataforma,handle' }).select('id').single();
  return error ? mal(error.message, 500) : NextResponse.json({ ok: true, id: data.id });
}

export async function PATCH(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const m = await marcaDeSesion(b.brandId as string);
  if ('error' in m) return mal(m.error, m.status);
  const p: Record<string, unknown> = {};
  if (typeof b.activa === 'boolean') p.activa = b.activa;
  if (typeof b.tipo === 'string' && TIPOS.includes(b.tipo)) p.tipo = b.tipo;
  if (typeof b.clave_anuncio === 'string') p.clave_anuncio = b.clave_anuncio.trim() || null;
  if (!b.id || !Object.keys(p).length) return mal('Nada que guardar');
  const { error } = await m.sb.from('organico_cuenta').update(p).eq('id', b.id as string).eq('brand_id', m.brandId);
  return error ? mal(error.message, 500) : NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const m = await marcaDeSesion(req.nextUrl.searchParams.get('brand'));
  if ('error' in m) return mal(m.error, m.status);
  const { error } = await m.sb.from('organico_cuenta').delete().eq('id', req.nextUrl.searchParams.get('id') ?? '').eq('brand_id', m.brandId);
  return error ? mal(error.message, 500) : NextResponse.json({ ok: true });
}

export async function PUT(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; firecrawlKey?: string };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return mal(m.error, m.status);
  const v = (b.firecrawlKey ?? '').trim();
  if (!/^fc-[A-Za-z0-9_-]{16,}$/.test(v)) return mal('La clave de Firecrawl empieza con "fc-".');
  const { error } = await m.sb.from('app_settings').upsert({ user_id: m.userId, key: FIRECRAWL_SETTING_KEY, value: v, updated_at: new Date().toISOString() }, { onConflict: 'user_id,key' });
  return error ? mal(error.message, 500) : NextResponse.json({ ok: true, cola: v.slice(-4) });
}
