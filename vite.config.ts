import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function collectRelativeFiles(baseDir: string, currentDir: string = baseDir): string[] {
  if (!fs.existsSync(currentDir)) return [];
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const relPath = path.relative(baseDir, fullPath).split(path.sep).join('/');
    if (entry.isDirectory()) {
      if (relPath === 'src') continue;
      files.push(...collectRelativeFiles(baseDir, fullPath));
    } else if (entry.isFile()) {
      files.push(relPath);
    }
  }
  return files;
}

export default defineConfig(({ command }) => {
  return {
    base:
      command === 'serve' && process.env.DISABLE_HMR === 'true'
        ? './'
        : '/grupoScoutApp/',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ and generates versioned precache manifest in dist/sw.js
      {
        name: 'copy-unbundled-src-assets-and-sw-precache',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          const swPath = path.join(distDir, 'sw.js');
          if (fs.existsSync(distDir) && fs.existsSync(swPath)) {
            const distFiles = collectRelativeFiles(distDir)
              .filter(
                (f) =>
                  f === 'index.html' ||
                  f === 'manifest.json' ||
                  f.endsWith('.png') ||
                  f.startsWith('assets/')
              )
              .sort();

            const hash = crypto.createHash('sha256');
            for (const rel of distFiles) {
              hash.update(rel);
              hash.update(fs.readFileSync(path.join(distDir, rel)));
            }
            const cacheVersion = `gs15-shell-${hash.digest('hex').slice(0, 12)}`;
            const precacheUrls = [
              './',
              ...distFiles.map((f) => `./${f}`),
            ];

            let swSource = fs.readFileSync(swPath, 'utf8');
            swSource = swSource.replace(
              /\/\* __SW_CACHE_NAME_START__ \*\/[\s\S]*?\/\* __SW_CACHE_NAME_END__ \*\//,
              `const CACHE_NAME = '${cacheVersion}';`
            );
            swSource = swSource.replace(
              /\/\* __SW_PRECACHE_START__ \*\/[\s\S]*?\/\* __SW_PRECACHE_END__ \*\//,
              `const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};`
            );
            fs.writeFileSync(swPath, swSource, 'utf8');
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
