// =============================================================================
// Clonador — utilidades de servidor: sesión, carga de filas y bucket.
// =============================================================================

import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase';
import { getSessionUser } from '@/lib/supabase-server';
import { BUCKET_CLON, type Trabajo, type Variante } from './tipos';

export const VARIANT_COLS = 'id,job_id,code,position,kind,hook_type,avatar,hook,headline,script,cta,overlays,shots,voice,checks,final_path,final_url,status,published_url,results,pipeline,created_at,updated_at';
export const JOB_COLS = 'id,brand_id,title,source,source_url,storage_path,video_url,duration,mode,product,analysis,analyzed_at,status,notes,frame_url,exacto,created_at,updated_at';

export const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

export async function sesion(): Promise<{ userId: string; sb: SupabaseClient } | null> {
  const user = await getSessionUser();
  if (!user) return null;
  return { userId: user.id, sb: getSupabase() };
}

export async function cargarTrabajo(sb: SupabaseClient, userId: string, id: string): Promise<Trabajo | null> {
  const { data } = await sb.from('clon_job').select(JOB_COLS).eq('id', id).eq('user_id', userId).maybeSingle();
  return (data as Trabajo | null) ?? null;
}

export async function cargarVariante(sb: SupabaseClient, userId: string, id: string): Promise<Variante | null> {
  const { data } = await sb.from('clon_variant').select(VARIANT_COLS).eq('id', id).eq('user_id', userId).maybeSingle();
  return (data as Variante | null) ?? null;
}

export function urlPublica(sb: SupabaseClient, path: string): string {
  return sb.storage.from(BUCKET_CLON).getPublicUrl(path).data.publicUrl;
}

export async function subirBytes(sb: SupabaseClient, path: string, bytes: Uint8Array, contentType: string): Promise<string> {
  const { error } = await sb.storage.from(BUCKET_CLON).upload(path, bytes, { contentType, upsert: true });
  if (error) throw new Error(`No se pudo guardar en el bucket: ${error.message}`);
  return urlPublica(sb, path);
}

export const mimeDeRuta = (p: string): string => {
  const ext = p.split('.').pop()?.toLowerCase() ?? 'mp4';
  if (ext === 'mov') return 'video/quicktime';
  if (ext === 'webm') return 'video/webm';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'mp3') return 'audio/mpeg';
  return 'video/mp4';
};

/** Lee una clave de app_settings sin devolverla entera nunca. */
export async function claveGuardada(sb: SupabaseClient, userId: string, key: string): Promise<string | null> {
  const { data } = await sb.from('app_settings').select('value').eq('user_id', userId).eq('key', key).maybeSingle();
  const v = typeof data?.value === 'string' ? data.value.trim() : '';
  return v || null;
}
