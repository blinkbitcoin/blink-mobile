// Serves the last web build on this checkout's web preview port, with its story proxy and local
// backend behind it: node web/serve.mts (serve.sh sets the ports).
// biome-ignore-all lint/suspicious/noConsole: a program: this is its output
import { existsSync } from 'node:fs';
import path from 'node:path';
import { SYSTEM_FONTS } from './page/html.mts';
import { webServer } from './server.mts';

const here = import.meta.dirname;
const port = Number(process.env.WEB_PREVIEW_PORT ?? 8083);
/** The story proxy, which `pnpm stories:fixtures` starts in front of the backend. */
const backend = Number(process.env.STORY_PROXY_PORT ?? 8085);
/** Another build than the last one, to try it beside a run: WEB_BUNDLE, as in build.mts. */
const bundle = process.env.WEB_BUNDLE ?? path.join(here, '.build/app.js');

for (const name of SYSTEM_FONTS)
  if (!existsSync(path.join(here, 'fonts', name)))
    console.warn(`web/fonts/${name} is missing: text in the system font will look different`);
webServer({ backend, bundle }).listen(port, '127.0.0.1', () =>
  console.log(`web build on http://localhost:${port}, story proxy ${backend}`),
);
