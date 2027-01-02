import { LocaleToTranslateLanguageSelector } from '@app/i18n/mapping';

describe('LocaleToTranslateLanguageSelector', () => {
  it('names every supported locale in its own language', () => {
    expect(LocaleToTranslateLanguageSelector).toEqual({
      af: 'Afrikaans',
      ar: 'العربية',
      ca: 'Catalan',
      cs: 'Česky',
      da: 'Dansk',
      de: 'Deutsch',
      en: 'English',
      el: 'Ελληνικά',
      es: 'Español',
      fr: 'Français',
      ja: '日本語',
      hr: 'Hrvatski',
      hu: 'Magyar',
      hy: 'Հայերեն',
      id: 'Bahasa Indonesia',
      it: 'Italiano',
      ko: '한국어',
      lg: 'Luganda',
      nl: 'Nederlands',
      ms: 'Bahasa Melayu',
      pt: 'Português',
      qu: 'Quechua',
      ro: 'Română',
      sk: 'Slovensky',
      sr: 'Српски',
      sw: 'KiSwahili',
      th: 'ไทย',
      tr: 'Türkçe',
      vi: 'Tiếng Việt',
      xh: 'isiXhosa',
    });
  });

  it('covers exactly the locales with a translation folder', () => {
    const fs = jest.requireActual<typeof import('fs')>('fs');
    const localeDirs = fs
      .readdirSync(__dirname, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== 'raw-i18n')
      .map((entry) => entry.name)
      .sort();

    expect(Object.keys(LocaleToTranslateLanguageSelector).sort()).toEqual(localeDirs);
  });

  it('installs the Intl polyfills with locale data, so numbers format per locale', () => {
    expect(new Intl.NumberFormat('de').format(1234.5)).toBe('1.234,5');
    expect(new Intl.NumberFormat('fr').format(1234.5)).toBe('1\u202f234,5');
    expect(new Intl.RelativeTimeFormat('es').format(-1, 'day')).toBe('hace 1 día');
  });
});
