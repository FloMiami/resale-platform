import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { cspFor, PROD_FIRESTORE_ORIGIN } from './src/config/csp.ts';

const EMULATOR_HOST = process.env.EMULATOR_HOST ?? '127.0.0.1:8080';

/** Puts the exact CSP into the meta tag that must be the first element in <head> (AC-19). */
function csp(mode: string): Plugin {
  const origin = mode === 'test' ? `http://${EMULATOR_HOST}` : PROD_FIRESTORE_ORIGIN;
  return {
    name: 'csp-meta',
    transformIndexHtml(html) {
      return html.replace('__CSP__', cspFor(origin));
    },
  };
}

/** Emits sw.js from public/sw.js with this build's asset list and a per-build cache version (AC-17). */
function serviceWorker(): Plugin {
  return {
    name: 'sw-assets',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const publicFiles = ['manifest.webmanifest', 'frame-guard.css', 'icon-192.png', 'icon-512.png', 'icon.svg'];
      const assets = ['./', ...files, ...publicFiles].filter((f, i, a) => a.indexOf(f) === i && f !== 'sw.js' && f !== 'index.html');
      const version = String(Date.now().toString(36)) + '-' + files.join('|').length.toString(36);
      const src = readFileSync('public/sw.js', 'utf8')
        .replace('__BUILD_ID__', version)
        .replace('[/*__ASSETS__*/]', JSON.stringify(assets));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [csp(mode), serviceWorker()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  define: {
    __TEST_BUILD__: JSON.stringify(mode === 'test'),
    __EMULATOR_HOST__: JSON.stringify(mode === 'test' ? EMULATOR_HOST : ''),
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 800,
  },
}));
