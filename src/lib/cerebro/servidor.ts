// Sesión + marca del usuario, en un solo paso, para las rutas del cerebro.
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase';
import { getSessionUser } from '@/lib/supabase-server';

export async function marcaDeSesion(brandId: string | null | undefined): Promise<{ sb: SupabaseClient; userId: string; brandId: string } | { error: string; status: number }> {
  const user = await getSessionUser();
  if (!user) return { error: 'No autenticado', status: 401 };
  if (!brandId || !/^[0-9a-f-]{36}$/i.test(brandId)) return { error: 'Falta la marca', status: 400 };
  const sb = getSupabase();
  const { data } = await sb.from('brands').select('id').eq('id', brandId).eq('user_id', user.id).maybeSingle();
  return data ? { sb, userId: user.id, brandId } : { error: 'Marca no encontrada', status: 404 };
}
/** Las tablas nuevas pueden no existir todavía: se dice claro en vez de un error críptico. */
export function errorClaro(m: string): string {
  return /organico_|voz_|cerebro_gasto|veredicto|signo|schema cache/i.test(m) && /(does not exist|not find|schema cache)/i.test(m) ? 'Falta aplicar la migración 030 en la base de datos.' : m;
}
