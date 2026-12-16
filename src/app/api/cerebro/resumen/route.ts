// GET /api/cerebro/resumen?brand= — la portada del cerebro: qué tan al día está,
// qué copiar, qué evitar, qué dice la gente y qué espera tu visto bueno.
// PATCH { brandId, id, accion: 'confirmar'|'descartar' } — veredicto sobre un aprendizaje.
import { NextRequest, NextResponse } from 'next/server';
import { errorClaro, marcaDeSesion } from '@/lib/cerebro/servidor';
import { economiaDe, gastoPorAnuncio } from '@/lib/cerebro/gasto';
import { colaConSentido, LIMITES } from '@/lib/cerebro/trabajador';
import { pendientesDeLeer } from '@/lib/brain-ingest-run';
import { fichaCruda, CAMPOS_FICHA } from '@/lib/cerebro/ficha';
import { fetchAll } from '@/lib/fetch-all';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const m = await marcaDeSesion(req.nextUrl.searchParams.get('brand'));
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  const { sb, userId, brandId } = m;
  const own = { brand_id: brandId, user_id: userId };
  try {
    const [eco, gasto, cola, porLeer, ficha, analizados, ultimo, conteos, aprendizajes, voz, personas, angulos] = await Promise.all([
      economiaDe(sb, brandId), gastoPorAnuncio(sb, brandId, LIMITES.ventanaDias), colaConSentido(sb, brandId), pendientesDeLeer(sb, userId, brandId), fichaCruda(sb, userId, brandId),
      fetchAll<{ ad_id: string }>(() => sb.from('meta_ads').select('ad_id').eq('brand_id', brandId).not('creative_id', 'is', null).order('ad_id') as never),
      sb.from('creatives').select('created_at').match(own).eq('source', 'auto').order('created_at', { ascending: false }).limit(1).maybeSingle(),
      Promise.all(['ganador', 'medio', 'perdedor', 'sin_senal', 'referencia'].map(async (v) => [v, (await sb.from('creatives').select('id', { count: 'exact', head: true }).match(own).eq('veredicto', v)).count ?? 0] as const)),
      sb.from('learnings').select('id,text,evidence,signo,status,created_at').match(own).eq('active', true).in('signo', ['funciona', 'evitar']).neq('status', 'rejected').order('created_at', { ascending: false }).limit(120),
      sb.from('voz_lectura').select('alcance,n_textos,data,created_at').match(own).order('created_at', { ascending: false }).limit(6),
      sb.from('personas').select('id,name,description,pains,evidence,review_status,source,reviewed_at').match(own).in('review_status', ['proposed', 'accepted']).order('created_at', { ascending: false }),
      sb.from('angles').select('id,code,name,pain,evidence,review_status').match(own).eq('review_status', 'proposed').order('created_at', { ascending: false }),
    ]);
    if (aprendizajes.error) throw new Error(aprendizajes.error.message);
    const con = new Set(analizados.map((a) => a.ad_id));
    const total = gasto.reduce((s, g) => s + g.spend, 0);
    const visto = gasto.filter((g) => con.has(g.ad_id)).reduce((s, g) => s + g.spend, 0);
    const ap = aprendizajes.data ?? [];
    return NextResponse.json({
      estado: {
        coberturaPct: total > 0 ? Math.round((100 * visto) / total) : null, top: LIMITES.topPorGasto, topAnalizados: gasto.slice(0, LIMITES.topPorGasto).filter((g) => con.has(g.ad_id)).length, topTotal: Math.min(gasto.length, LIMITES.topPorGasto),
        enCola: cola.length, porLeer: porLeer.length, ultimoAnalisis: ultimo.data?.created_at ?? null, porDia: LIMITES.analisisPorDia,
        conteos: Object.fromEntries(conteos), objetivo: eco.target, equilibrio: eco.breakeven,
        ficha: ficha ? { campos: CAMPOS_FICHA.filter(([k]) => String(ficha.data[k] ?? '').trim().length > 40).length, de: CAMPOS_FICHA.length, fecha: Number(ficha.data.actualizado) || null } : null,
      },
      funciona: ap.filter((a) => a.signo === 'funciona').slice(0, 12), evitar: ap.filter((a) => a.signo === 'evitar').slice(0, 12),
      voz: voz.data ?? [],
      porAprobar: [
        ...(personas.data ?? []).filter((p) => p.review_status === 'proposed' || (p.source === 'ia' && !p.reviewed_at)).map((p) => ({ tipo: 'persona', id: p.id, nombre: p.name, detalle: p.pains || p.description, evidencia: p.evidence })),
        ...(angulos.data ?? []).map((a) => ({ tipo: 'angle', id: a.id, nombre: a.name, detalle: a.pain, evidencia: a.evidence })),
      ],
    });
  } catch (e) {
    return NextResponse.json({ error: errorClaro(e instanceof Error ? e.message : 'falló') }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as { brandId?: string; id?: string; accion?: string };
  const m = await marcaDeSesion(b.brandId);
  if ('error' in m) return NextResponse.json({ error: m.error }, { status: m.status });
  if (!b.id || !['confirmar', 'descartar'].includes(b.accion ?? '')) return NextResponse.json({ error: 'Faltan datos' }, { status: 400 });
  const { error } = await m.sb.from('learnings').update(b.accion === 'confirmar' ? { status: 'confirmed' } : { status: 'rejected', active: false }).eq('id', b.id).eq('brand_id', m.brandId).eq('user_id', m.userId);
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
}
