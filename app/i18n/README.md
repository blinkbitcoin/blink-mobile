## i18n

1. If you want to add or edit a string in the wallet, you need to edit:

   ```
   en/index.ts
   ```
2. regenerate the types and the English source file (`raw-i18n/source/en.json`):

   ```
   pnpm update-translations
   ```
3. translate the new or changed keys in `raw-i18n/translations/<lang>.json` for each language. Every language needs every key: `__tests__/i18n/locale-parity.spec.ts` fails on a key missing from any of them.

### why the folder structure?

Blink-mobile relies on typesafe-i18n which has an [opinionated file structure](https://github.com/ivanhofer/typesafe-i18n/tree/main/packages/generator#folder-structure)

## additing a new language:

if the new language code is `af`:

- add `raw-i18n/translations/af.json` with every key in `en`, translated: `__tests__/i18n/locale-parity.spec.ts` fails on a missing key, and a missing string would show in English
- copy `ca/index.ts` into `af/index.ts`
- rename `ca.json` to `af.json` in `af/index.ts`
- add both formatjs imports into `mapping.ts` (`import "@formatjs/intl-numberformat/locale-data/af"` and `import "@formatjs/intl-relativetimeformat/locale-data/af"`)
- add mapping into `mapping.ts` with `language-code:native-language-name`
- run `pnpm update-translations`
- pin the new language in the specs that list every locale: `send-heading-copy.spec.ts`, `send-all-requote-copy.spec.ts`, `unknown-region-copy.spec.ts` and `retired-tier-copy.json` in `__tests__/i18n/`
