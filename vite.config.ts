import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Baut die App als EINE HTML-Datei (zum Öffnen im Browser / als Artifact).
// Für iOS später: derselbe Build wird mit Capacitor in eine native Hülle gepackt.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { outDir: 'dist', target: 'es2020' },
});
