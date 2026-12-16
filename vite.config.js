import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function buildSiteSourceBundle() {
  const sourceEntries = [
    {path: 'index.html', label: 'HTML Structure (index.html)'},
    {path: 'src/styles.css', label: 'Stylesheet & RGB Border Theme (src/styles.css)'},
    {path: 'src/main.js', label: 'Main App, Catalog, Accounts & Utilities (src/main.js)'},
    {path: 'src/messaging.js', label: 'Discord-Style Messaging & Groups (src/messaging.js)'},
    {path: 'games.json', label: 'Game Catalog JSON (games.json)'},
    {path: 'vite.config.js', label: 'Vite Build Config (vite.config.js)'},
    {path: 'package.json', label: 'Package Manifest (package.json)'},
  ];

  const files = [];
  for (const entry of sourceEntries) {
    const absPath = path.resolve(__dirname, entry.path);
    if (fs.existsSync(absPath)) {
      files.push({
        path: entry.path,
        label: entry.label,
        content: fs.readFileSync(absPath, 'utf8'),
      });
    }
  }

  return {
    name: 'ChickenDuck',
    generatedAt: new Date().toISOString(),
    files,
  };
}

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Serves live /site-source.json in dev and copies assets + site-source.json into dist/
      {
        name: 'copy-unbundled-src-assets',
        configureServer(server) {
          server.middlewares.use('/site-source.json', (_req, res) => {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(buildSiteSourceBundle()));
          });
        },
        closeBundle(error) {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }

          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          const gamesDir = path.resolve(__dirname, 'games');
          const distGamesDir = path.resolve(distDir, 'games');
          if (fs.existsSync(gamesDir)) {
            fs.cpSync(gamesDir, distGamesDir, {recursive: true, force: true});
          }

          const gamesJson = path.resolve(__dirname, 'games.json');
          const distGamesJson = path.resolve(distDir, 'games.json');
          if (fs.existsSync(gamesJson)) {
            fs.copyFileSync(gamesJson, distGamesJson);
          }

          const distSourceJson = path.resolve(distDir, 'site-source.json');
          fs.writeFileSync(distSourceJson, JSON.stringify(buildSiteSourceBundle()), 'utf8');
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
