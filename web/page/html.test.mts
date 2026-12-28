import assert from 'node:assert/strict';
import { it } from 'node:test';
import { pageHtml, SYSTEM_FONTS } from './html.mts';

const html = pageHtml();

it('starts the app in a root of the page’s own', () => {
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(html, /<script src="\/app\.js"><\/script>/);
});

it('names every font once by its family, and Android’s emoji inside the text fonts', () => {
  for (const font of SYSTEM_FONTS) assert.ok(html.includes(`/fonts/${font}`), font);
  const sans = html.match(/@font-face\{font-family:"SourceSansPro-Regular"[^}]*\}/g) ?? [];
  assert.equal(sans.length, 3);
  assert.equal(sans.filter((face) => face.includes('unicode-range')).length, 2);
});

it('asks no other host for anything', () => {
  assert.doesNotMatch(html, /https?:\/\//);
});
