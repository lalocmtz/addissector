// =============================================================================
// POST /api/meta/analyze-fast { id }  — el motor rápido (Gemini, servidor).
//
// Toma UN anuncio de la cola (meta_ads.id), baja el creativo del lado del
// servidor, se lo manda entero a Gemini y guarda el resultado exactamente donde
// lo guarda el barrido del navegador: creatives (+ ad_dimension), meta_ads
// (creative_id / queue_status) y el Cerebro. ~30–90 s por video, sin techo de
// 12 min ni descargas por el proxy.
//
// Respuesta: { ok, creative_id, hook, headline, seconds }.
// Fallo:     queue_status 'error', queue_attempts+1, queue_error; 502/500 {error}.
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { getSessionUser } from '@/lib/supabase-server';
import { analizarAnuncio } from '@/lib/meta-analyze';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { id?: string };
  const id = (body.id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'Falta id' }, { status: 400 });
  const r = await analizarAnuncio(getSupabase(), user.id, id);
  return NextResponse.json(r.body, { status: r.status });
}
