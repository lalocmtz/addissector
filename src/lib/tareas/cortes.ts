// Parte un video en tomas dentro del navegador: busca dónde cambia la imagen de
// golpe y saca un cuadro de cada toma. No usa IA ni servidor.

const W = 36, H = 64;
/** Diferencia media por canal (0-255) entre dos cuadros chicos. */
export function diferencia(x: Uint8ClampedArray, y: Uint8ClampedArray): number {
  let s = 0;
  for (let i = 0; i < x.length; i += 4) s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]);
  return s / ((x.length / 4) * 3);
}

export type Leer = (t: number) => Promise<Uint8ClampedArray>;
const PASO = 0.1, SOSPECHA = 11, CORTE = 13, SOLO = 1.8, CUADRO = 1 / 30, MINIMA = 0.15;

/**
 * Primero compara cada décima de segundo. Donde hay un salto, lo parte a la mitad
 * hasta llegar a un cuadro y lo compara con el de antes y el de después: un corte
 * es un salto solo; una mano que se mueve rápido salta igual en los de al lado.
 * Calibrado con 8 anuncios (86 cortes de ffmpeg: 0 faltantes, y 22 que ffmpeg no vio).
 */
export async function buscarCortes(leer: Leer, duracion: number, avance?: (p: number) => void): Promise<number[]> {
  const cortes: number[] = [];
  let ta = 0, a = await leer(0);
  for (let i = 1; i * PASO < duracion - 0.05; i++) {
    const tb = i * PASO, b = await leer(tb);
    if (diferencia(a, b) > SOSPECHA) {
      let t0 = ta, x = a, t1 = tb, y = b;
      while (t1 - t0 > CUADRO * 1.2) {
        const tm = (t0 + t1) / 2, m = await leer(tm);
        if (diferencia(x, m) >= diferencia(m, y)) { t1 = tm; y = m; } else { t0 = tm; x = m; }
      }
      const ultimo = cortes[cortes.length - 1] ?? 0;
      const salto = diferencia(x, y);
      if (salto > CORTE && t1 - ultimo >= MINIMA) {
        const vecinos = Math.max(t0 > CUADRO ? diferencia(await leer(t0 - CUADRO), x) : 0, diferencia(y, await leer(t1 + CUADRO)));
        if (salto > SOLO * vecinos) cortes.push(Math.round(t1 * 100) / 100);
      }
    }
    ta = tb; a = b;
    if (i % 5 === 0) avance?.(tb / duracion);
  }
  return cortes;
}

async function abrir(url: string): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = url;
  await new Promise<void>((ok, mal) => {
    const tope = setTimeout(() => mal(new Error('El video tardó demasiado en abrir.')), 30_000);
    v.onloadeddata = () => { clearTimeout(tope); ok(); };
    v.onerror = () => { clearTimeout(tope); mal(new Error('No pude abrir el video en este navegador. Prueba con un MP4.')); };
    v.load();
  });
  return v;
}
function ir(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((ok, mal) => {
    const listo = () => { clearTimeout(tope); v.removeEventListener('seeked', listo); ok(); };
    const tope = setTimeout(() => { v.removeEventListener('seeked', listo); mal(new Error('El video dejó de responder.')); }, 8000);
    v.addEventListener('seeked', listo);
    v.currentTime = Math.min(Math.max(t, 0.001), Math.max(0.001, v.duration - 0.02));
  });
}
const cerrar = (v: HTMLVideoElement) => { v.removeAttribute('src'); v.load(); };

/** Las tomas de un archivo recién elegido. */
export async function partir(archivo: File, avance: (p: number) => void): Promise<{ duracion: number; tomas: { a: number; b: number }[] }> {
  const url = URL.createObjectURL(archivo);
  const v = await abrir(url);
  try {
    if (!Number.isFinite(v.duration) || v.duration < 1) throw new Error('No pude leer la duración del video.');
    if (v.duration > 180) throw new Error('El video dura más de 3 minutos.');
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) throw new Error('Este navegador no deja leer el video.');
    const duracion = Math.round(v.duration * 100) / 100;
    const cortes = await buscarCortes(async (t) => { await ir(v, t); g.drawImage(v, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; }, duracion, avance);
    const bordes = [0, ...cortes, duracion];
    return { duracion, tomas: bordes.slice(0, -1).map((a, i) => ({ a, b: bordes[i + 1] })) };
  } finally { cerrar(v); URL.revokeObjectURL(url); }
}

/**
 * Un cuadro por toma, para la línea de tiempo. Va entregando conforme salen.
 * El video se baja completo primero: saltar dentro de un archivo remoto tarda
 * segundos por cuadro y compite con el reproductor.
 */
export async function cuadros(url: string, tomas: { id: string; a: number; b: number }[], listo: (id: string, imagen: string) => void, sigue: () => boolean): Promise<void> {
  const r = await fetch(url);
  if (!r.ok) throw new Error('No pude bajar el video de referencia.');
  const local = URL.createObjectURL(await r.blob());
  try {
    if (!sigue()) return;
    const v = await abrir(local);
    try {
      const c = document.createElement('canvas'); c.width = 180; c.height = Math.round((180 * (v.videoHeight || 16)) / (v.videoWidth || 9));
      const g = c.getContext('2d');
      if (!g) return;
      for (const t of tomas) {
        if (!sigue()) return;
        try { await ir(v, t.a + Math.min(0.4, (t.b - t.a) * 0.5)); } catch { continue; }
        g.drawImage(v, 0, 0, c.width, c.height);
        listo(t.id, c.toDataURL('image/jpeg', 0.75));
      }
    } finally { cerrar(v); }
  } finally { URL.revokeObjectURL(local); }
}
