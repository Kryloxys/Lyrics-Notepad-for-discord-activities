import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dictionary as cmuDictionary } from 'cmu-pronouncing-dictionary';
import type { Plugin, ResolvedConfig } from 'vite';
import { buildWordInfo } from './wordInfo';

/**
 * Offline support for Cadence.
 *
 * 1. Ships the CMU Pronouncing Dictionary as a standalone, content-hashed JSON
 *    asset (`assets/cmudict.<hash>.json`) instead of inlining it into the
 *    phonetic worker bundle. The worker downloads it once and keeps it in the
 *    browser's Cache Storage, so rhyme detection keeps working offline.
 * 2. Generates `sw.js`, a service worker that precaches the app shell (HTML,
 *    JS, CSS, Monaco worker) so the whole app opens without a network.
 */

const NOTICES_PATH = path.resolve(__dirname, '../src/legal/third-party-notices.txt');
const SW_TEMPLATE_PATH = path.resolve(__dirname, 'service-worker.template.js');

function buildDictionaryAsset() {
  // The word-info table (commonness, part of speech, explicit flag) rides in
  // the same asset under a key that can never be a dictionary word.
  const json = JSON.stringify({
    ...cmuDictionary,
    __wordinfo__: buildWordInfo(Object.keys(cmuDictionary)),
  });
  const hash = createHash('sha256').update(json).digest('hex').slice(0, 10);
  return { json, hash, fileName: `cmudict.${hash}.json` };
}

function listFiles(dir: string, root = dir): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFiles(full, root));
    } else {
      out.push(path.relative(root, full).split(path.sep).join('/'));
    }
  }
  return out;
}

function shouldPrecache(file: string, dictionaryFile: string): boolean {
  if (file === 'sw.js') return false;
  // Hosting config: Cloudflare reads it but does not serve it.
  if (file === '_headers') return false;
  // Source maps, and the promo video that the app never loads.
  if (file.endsWith('.map') || file.endsWith('.mp4')) return false;
  // Monaco's icon font. The # menu brings it along, but shows no icons.
  if (/^assets\/codicon-.*\.ttf$/.test(file)) return false;
  // The dictionary is cached by the phonetic worker in its own cache.
  if (file === `assets/${dictionaryFile}`) return false;
  // AI Studio screenshots are not part of the app.
  if (file.startsWith('assets/aistudio/')) return false;
  return true;
}

export function cadenceOfflinePlugin(): Plugin {
  const dict = buildDictionaryAsset();
  let config: ResolvedConfig;

  return {
    name: 'cadence-offline',

    config() {
      return {
        define: {
          __CMUDICT_FILE__: JSON.stringify(dict.fileName),
        },
      };
    },

    configResolved(resolved) {
      config = resolved;
    },

    configureServer(server) {
      const route = `${server.config.base.replace(/\/?$/, '/')}assets/${dict.fileName}`;
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== route) return next();
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.end(dict.json);
      });
    },

    generateBundle() {
      if (config.command !== 'build') return;
      this.emitFile({
        type: 'asset',
        fileName: `assets/${dict.fileName}`,
        source: dict.json,
      });
      // The CMU licence requires its notice to travel with the dictionary
      // file, so publish the notices next to it as well as inside the app.
      this.emitFile({
        type: 'asset',
        fileName: 'third-party-notices.txt',
        source: fs.readFileSync(NOTICES_PATH, 'utf8'),
      });
    },

    closeBundle: {
      // Run after other plugins have finished writing into dist/.
      order: 'post',
      handler() {
        if (config.command !== 'build') return;
        const outDir = path.resolve(config.root, config.build.outDir);
        if (!fs.existsSync(outDir)) return;

        const files = listFiles(outDir)
          .filter((f) => shouldPrecache(f, dict.fileName))
          .sort();
        const version = createHash('sha256')
          .update(
            files
              .map((f) => `${f}:${createHash('sha256').update(fs.readFileSync(path.join(outDir, f))).digest('hex')}`)
              .join('\n')
          )
          .digest('hex')
          .slice(0, 12);

        const template = fs.readFileSync(SW_TEMPLATE_PATH, 'utf8');
        const sw = template
          .replace('__CACHE_VERSION__', version)
          .replace('__PRECACHE_MANIFEST__', JSON.stringify(files, null, 2))
          .replace('__DICTIONARY_FILE__', dict.fileName);
        fs.writeFileSync(path.join(outDir, 'sw.js'), sw);
      },
    },
  };
}
