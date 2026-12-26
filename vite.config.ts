import { defineConfig } from 'vite';
import { siteOf } from './pipeline/card.ts';
import { config } from './src/config.ts';
export default defineConfig(({ command, isPreview }) => {
  if (command === 'build' && !isPreview) siteOf(config.siteUrl); // a wrong address stops the build before it writes anything
  return { base: './', build: { target: 'es2022', assetsInlineLimit: 0 }, server: { port: 5313, strictPort: true }, preview: { port: 5313, strictPort: true } };
});
