// biome-ignore-all lint/suspicious/noConsole: a program: this is its output
// Builds the app for a browser into web/.build/app.js: node web/build.mts
import { mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import Metro from 'metro';
import { getDefaultConfig, type InputConfigT, mergeConfig } from 'metro-config';
import config from './metro.config.mts';

const bundle = process.env.WEB_BUNDLE ?? path.join(import.meta.dirname, '.build/app.js');
const unfinished = `${bundle}.new.js`;
await mkdir(path.dirname(bundle), { recursive: true });
const started = Date.now();
const whole = mergeConfig(await getDefaultConfig(config.projectRoot), config as InputConfigT);
// A debug build, as the flows use on a phone: the developer screen is part of it.
await Metro.runBuild(whole, {
  entry: 'web/page/entry.tsx',
  platform: 'web',
  dev: true,
  minify: false,
  out: unfinished,
  sourceMap: false,
});
// Put in place in one step: a server that is running never hands out half a bundle.
await rename(unfinished, bundle);
console.log(`web build: ${bundle} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
