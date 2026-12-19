// =============================================================================
// Orgánico — entra a las cuentas propias, de creadores y de competidores, trae
// lo más nuevo y lo más viral, y lee los comentarios de lo que más se vio.
//
// Los comentarios se guardan SIN autor: al cerebro le sirve qué dicen, no quién.
// =============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { errorCorto, FirecrawlError, leerRed } from './firecrawl';

export type Plataforma = 'tiktok' | 'instagram';
export type TipoCuenta = 'propia' | 'creador' | 'competidor';

export interface Cuenta {
  id: string; user_id: string; brand_id: string; plataforma: Plataforma; handle: string; tipo: TipoCuenta;
  clave_anuncio: string | null; seguidores: number | null; activa: boolean; last_synced_at: string | null; last_error: string | null;
}

export interface PostCrudo {
  ext_id: string; url: string; caption: string; thumbnail_url: string | null; publicado_at: string | null;
  vistas: number | null; likes: number | null; comentarios: number | null; compartidos: number | null; guardados: number | null; duracion: number | null;
}

/** Cuántos posts por cuenta leen sus comentarios en cada pasada. */
export const POSTS_CON_COMENTARIOS = 8;
/** No se vuelve a leer el mismo post antes de este tiempo. */
const RELEER_DIAS = 7;

const num = (v: unknown): number | null => { const n = Number(v); return v == null || v === '' || !Number.isFinite(n) ? null : n; };
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const deUnix = (v: unknown): string | null => { const n = num(v); return n ? new Date(n * 1000).toISOString() : null; };

/** Acepta "@handle", "handle" o el link del perfil. */
export function limpiarHandle(entrada: string): { handle: string; plataforma: Plataforma | null } {
  const t = String(entrada ?? '').trim();
  const m = /(tiktok|instagram)\.com\/@?([A-Za-z0-9._]+)/i.exec(t);
  if (m) return { handle: m[2].toLowerCase(), plataforma: m[1].toLowerCase() as Plataforma };
  return { handle: t.replace(/^@/, '').split(/[/?\s]/)[0].toLowerCase(), plataforma: null };
}

/**
 * Los creativos automáticos de TikTok Shop salen publicados en la cuenta con
 * frases genéricas en inglés. No son contenido de la marca: ensucian todo.
 */
export function esAutomatico(caption: string): boolean {
  const c = String(caption ?? '').trim();
  if (!c || /[#@]/.test(c) || c.length > 110 || /[áéíóúñ¿¡]/i.test(c)) return false;
  return /\b(smart deal|budget pick|useful find|practical pick|small upgrade|better offer|value buy|low price picks?|cart worthy|shopper favorite|low prices?|better deal)\b/i.test(c);
}

export function postsTikTok(data: unknown, handle: string): { posts: PostCrudo[]; seguidores: number | null } {
  const filas = lista(rec(data).aweme_list).map(rec);
  const posts = filas.filter((v) => v.aweme_id).map((v) => {
    const st = rec(v.statistics), video = rec(v.video);
    // TikTok da la portada en HEIC, que el navegador no pinta: se busca otra.
    const portadas = [video.cover, video.origin_cover, video.dynamic_cover].flatMap((c) => lista(rec(c).url_list)).map(String);
    const dur = num(video.duration);
    return {
      ext_id: String(v.aweme_id),
      url: `https://www.tiktok.com/@${handle}/video/${String(v.aweme_id)}`,
      caption: String(v.desc ?? ''), thumbnail_url: portadas.find((u) => /\.(jpe?g|webp|png)/i.test(u)) ?? null,
      publicado_at: deUnix(v.create_time), vistas: num(st.play_count), likes: num(st.digg_count), comentarios: num(st.comment_count),
      compartidos: num(st.share_count), guardados: num(st.collect_count), duracion: dur == null ? null : Math.round(dur / 1000),
    };
  });
  return { posts, seguidores: num(rec(filas[0]?.author).follower_count) };
}

export function postsInstagram(data: unknown): { posts: PostCrudo[]; seguidores: number | null } {
  const posts = lista(rec(data).items).map((i) => { const r = rec(i); return Object.keys(rec(r.media)).length ? rec(r.media) : r; }).filter((m) => m.code).map((m) => {
    const img = rec(lista(rec(m.image_versions2).candidates)[0]).url ?? m.display_uri;
    return {
      ext_id: String(m.code), url: `https://www.instagram.com/reel/${String(m.code)}/`,
      caption: typeof m.caption === 'string' ? m.caption : String(rec(m.caption).text ?? ''), thumbnail_url: img ? String(img) : null,
      publicado_at: deUnix(m.taken_at), vistas: num(m.play_count) ?? num(m.ig_play_count), likes: num(m.like_count), comentarios: num(m.comment_count),
      compartidos: num(m.reshare_count), guardados: null, duracion: num(m.video_duration),
    };
  });
  return { posts, seguidores: null };
}

export interface ComentarioCrudo { clave: string; texto: string; likes: number; fecha: string | null }

/** Quita menciones (son personas) y descarta lo que no dice nada: solo emojis o etiquetas. */
export function limpiarComentario(t: string): string | null {
  const s = String(t ?? '').replace(/@[\p{L}\p{N}._]+/gu, '').replace(/\[[^\]]{2,40}\]/g, '').replace(/\s+/g, ' ').trim();
  return s.replace(/[^\p{L}\p{N}]/gu, '').length >= 4 ? s.slice(0, 600) : null;
}

/** Huella corta y estable del texto: sirve de clave cuando la red no da un id. */
export function huella(s: string): string {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) ^ c) | 0; }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

export function comentariosDe(plataforma: Plataforma, data: unknown): ComentarioCrudo[] {
  const vistos = new Set<string>();
  const out: ComentarioCrudo[] = [];
  for (const x of lista(rec(data).comments)) {
    const c = rec(x);
    const texto = limpiarComentario(String(c.text ?? ''));
    if (!texto) continue;
    const fecha = plataforma === 'tiktok' ? deUnix(c.create_time) : (typeof c.created_at === 'string' ? c.created_at : null);
    const id = c.cid ?? c.id;
    const clave = id ? String(id) : huella(`${texto}|${fecha ?? ''}`);
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    out.push({ clave, texto, likes: num(c.digg_count) ?? num(c.comment_like_count) ?? 0, fecha });
  }
  return out;
}

const PROFUNDIDAD = { normal: 1, profunda: 3 } as const;

async function traerPosts(apiKey: string, c: Cuenta, profunda: boolean): Promise<{ posts: PostCrudo[]; seguidores: number | null }> {
  const unicos = new Map<string, PostCrudo>();
  let seguidores: number | null = null;
  const paginas = profunda ? PROFUNDIDAD.profunda : PROFUNDIDAD.normal;
  if (c.plataforma === 'tiktok') {
    for (const sort_by of ['latest', 'popular']) {
      let cursor: string | undefined;
      for (let p = 0; p < paginas; p++) {
        const d = await leerRed<Record<string, unknown>>(apiKey, 'tiktok/user-videos', { handle: c.handle, sort_by, region: 'MX', trim: true, ...(cursor ? { max_cursor: cursor } : {}) });
        const r = postsTikTok(d, c.handle);
        seguidores = r.seguidores ?? seguidores;
        for (const x of r.posts) unicos.set(x.ext_id, x);
        if (!d.has_more || d.max_cursor == null) break;
        cursor = String(d.max_cursor);
      }
    }
  } else {
    let cursor: string | undefined;
    for (let p = 0; p < paginas + 1; p++) {
      const d = await leerRed<Record<string, unknown>>(apiKey, 'instagram/user-reels', { handle: c.handle, ...(cursor ? { max_id: cursor } : {}) });
      for (const x of postsInstagram(d).posts) unicos.set(x.ext_id, x);
      const pg = rec(d.paging_info);
      cursor = String(pg.max_id ?? d.max_id ?? '') || undefined;
      if (!cursor || pg.more_available === false) break;
    }
  }
  return { posts: [...unicos.values()], seguidores };
}

export interface ResumenSync { cuenta: string; posts: number; comentarios: number; error?: string }

/** Una cuenta: posts + comentarios de lo más visto. Nunca truena: deja el error en la fila. */
export async function sincronizarCuenta(sb: SupabaseClient, apiKey: string, c: Cuenta, o: { profunda?: boolean; hasta?: number } = {}): Promise<ResumenSync & { fatal?: boolean }> {
  const ahora = new Date().toISOString();
  const fin = o.hasta ?? Date.now() + 200_000;
  const etiqueta = `${c.plataforma} @${c.handle}`;
  try {
    const { posts, seguidores } = await traerPosts(apiKey, c, o.profunda ?? false);
    if (!posts.length) throw new Error('No encontré publicaciones públicas. Revisa que el usuario esté bien escrito.');
    const propias = { user_id: c.user_id, brand_id: c.brand_id, cuenta_id: c.id, plataforma: c.plataforma };
    const { error: eP } = await sb.from('organico_post').upsert(
      posts.map((p) => ({ ...propias, ...p, automatico: esAutomatico(p.caption), synced_at: ahora })),
      { onConflict: 'brand_id,plataforma,ext_id' });
    if (eP) throw new Error(eP.message);

    // Comentarios: lo más comentado que no se haya leído hace poco.
    const antes = new Date(Date.now() - RELEER_DIAS * 864e5).toISOString();
    const { data: cand } = await sb.from('organico_post').select('id,url,comentarios')
      .eq('cuenta_id', c.id).eq('automatico', false).gt('comentarios', 0)
      .or(`comentarios_leidos_at.is.null,comentarios_leidos_at.lt.${antes}`)
      .order('comentarios', { ascending: false }).limit(o.profunda ? POSTS_CON_COMENTARIOS * 2 : POSTS_CON_COMENTARIOS);
    let total = 0;
    for (const p of cand ?? []) {
      if (Date.now() > fin) break;
      let cursor: string | number | undefined;
      const paginas = (o.profunda ?? false) && Number(p.comentarios) > 50 ? PROFUNDIDAD.profunda : PROFUNDIDAD.normal;
      for (let pg = 0; pg < paginas; pg++) {
        const d = await leerRed<Record<string, unknown>>(apiKey, c.plataforma === 'tiktok' ? 'tiktok/video-comments' : 'instagram/post-comments',
          { url: p.url, ...(c.plataforma === 'tiktok' ? { trim: true } : {}), ...(cursor ? { cursor } : {}) });
        const com = comentariosDe(c.plataforma, d);
        if (com.length) {
          const { error } = await sb.from('voz_texto').upsert(com.map((x) => ({
            user_id: c.user_id, brand_id: c.brand_id, origen: 'comentario', alcance: c.tipo, post_id: p.id,
            clave: `${c.plataforma}:${p.id}:${x.clave}`, texto: x.texto, likes: x.likes, fecha: x.fecha,
          })), { onConflict: 'brand_id,clave' });
          if (error) throw new Error(error.message);
          total += com.length;
        }
        cursor = (d.cursor as string | number | null) ?? undefined;
        if (!cursor || d.has_more === 0 || d.has_more === false) break;
      }
      await sb.from('organico_post').update({ comentarios_leidos_at: ahora }).eq('id', p.id);
    }
    await sb.from('organico_cuenta').update({ last_synced_at: ahora, last_error: null, ...(seguidores != null ? { seguidores } : {}) }).eq('id', c.id);
    return { cuenta: etiqueta, posts: posts.length, comentarios: total };
  } catch (e) {
    const error = errorCorto(e instanceof Error ? e.message : 'falló');
    await sb.from('organico_cuenta').update({ last_error: error.slice(0, 300) }).eq('id', c.id);
    return { cuenta: etiqueta, posts: 0, comentarios: 0, error, fatal: e instanceof FirecrawlError && e.fatal };
  }
}

export async function sincronizarMarca(sb: SupabaseClient, apiKey: string, brandId: string, o: { profunda?: boolean; hasta: number; soloVencidas?: boolean }): Promise<ResumenSync[]> {
  const { data } = await sb.from('organico_cuenta').select('*').eq('brand_id', brandId).eq('activa', true).order('last_synced_at', { ascending: true, nullsFirst: true });
  const limite = Date.now() - 20 * 3600e3;
  const out: ResumenSync[] = [];
  for (const c of (data ?? []) as Cuenta[]) {
    if (Date.now() > o.hasta - 20_000) break;
    if (o.soloVencidas && c.last_synced_at && new Date(c.last_synced_at).getTime() > limite) continue;
    const r = await sincronizarCuenta(sb, apiKey, c, o);
    out.push(r);
    if (r.fatal) break;
  }
  return out;
}
