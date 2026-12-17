import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Permite compilar en un directorio alterno (ej. CI/sandbox): NEXT_DIST_DIR=.next-build
  distDir: process.env.NEXT_DIST_DIR || '.next',
  turbopack: {
    root: process.cwd(),
  },
  // El clonador corre FFmpeg en el servidor: el binario y la fuente de los
  // subtítulos tienen que viajar dentro de la función.
  serverExternalPackages: ['ffmpeg-static'],
  outputFileTracingIncludes: {
    '/api/clonador/**': ['./node_modules/ffmpeg-static/ffmpeg', './assets/fonts/**'],
    '/api/estudio/**': ['./node_modules/ffmpeg-static/ffmpeg', './assets/fonts/**'],
  },
  // Las carpetas de trabajo de la Mac no son parte de la app. Cuando se despliega con el CLI
  // se colaban en las funciones del clonador (711 MB; el límite es 250) y el deploy fallaba.
  outputFileTracingExcludes: {
    '/**': ['./Claude outputs/**', './_to_delete/**', './.parches/**', './.next-tmp*/**', './.git/**'],
  },
  // El Estudio de Anuncios IA es una página propia (public/estudio-app.html);
  // sus archivos se piden como /_blob/<id> y salen de Supabase.
  async rewrites() {
    return [
      { source: '/estudio', destination: '/estudio-app.html' },
      { source: '/_blob/:id', destination: '/api/estudio/blob/:id' },
    ];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '50mb',
    },
  },
};

export default nextConfig;
