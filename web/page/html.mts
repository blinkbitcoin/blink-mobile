// The page the app is drawn in: Android's fonts under the names the app uses, and the few
// rules that make a browser lay text out as a phone does.

const APP_FONTS: Readonly<Record<string, string>> = {
  'SourceSansPro-Regular': 'SourceSansPro-Regular.ttf',
  'SourceSansPro-Bold': 'SourceSansPro-Bold.ttf',
  'SourceSansPro-Italic': 'SourceSansPro-Italic.ttf',
  'SourceSansPro-BoldItalic': 'SourceSansPro-BoldItalic.ttf',
  'DMSans-Bold': 'DMSans-Bold.ttf',
  Ionicons: 'Ionicons.ttf',
  'Material Icons': 'MaterialIcons.ttf',
  Roboto: 'Roboto-Regular.ttf',
  Emoji: 'NotoColorEmoji.ttf',
  Flags: 'NotoColorEmojiFlags.ttf',
};

/** Android's own fonts, which the app does not ship: web/README.md says where to get them. */
export const SYSTEM_FONTS = [
  'Roboto-Regular.ttf',
  'NotoColorEmoji.ttf',
  'NotoColorEmojiFlags.ttf',
] as const;

const EMOJI = 'U+1F000-1F1E5,U+1F200-1FAFF,U+2600-27BF,U+FE0F,U+200D';
const FLAGS = 'U+1F1E6-1F1FF';
const TEXT_FONTS = ['SourceSansPro-Regular', 'SourceSansPro-Bold', 'Roboto'];

const face = (family: string, file: string, range = ''): string =>
  `@font-face{font-family:"${family}";src:url("/fonts/${file}");font-display:block${range && `;unicode-range:${range}`}}`;

const fontFaces = (): string =>
  [
    ...Object.entries(APP_FONTS).map(([family, file]) => face(family, file)),
    // Android's emoji, whatever the family of the text around them.
    ...TEXT_FONTS.flatMap((family) => [
      face(family, 'NotoColorEmoji.ttf', EMOJI),
      face(family, 'NotoColorEmojiFlags.ttf', FLAGS),
    ]),
  ].join('\n');

const STYLE = `
html,body,#root{height:100%;margin:0}
body{overflow:hidden;background:#fff;-webkit-font-smoothing:antialiased}
#root{display:flex;flex-direction:column}
/* A phone never lays a text out wider than what it is in; a flex item in CSS may be. */
:where([dir="auto"]){max-width:100%}
input,textarea{outline:none}
/* The back arrow and the title where Android's toolbar puts them. */
[aria-label="Go back"],[aria-label$=", back"]{margin-left:14.6px!important;margin-right:5.5px!important}
*{scrollbar-width:none}
*::-webkit-scrollbar{display:none}
`;

/** System text is Roboto, as on Android, and not this computer's own font. */
const NO_SYSTEM_FONT = `
const insertRule = CSSStyleSheet.prototype.insertRule;
CSSStyleSheet.prototype.insertRule = function (rule, index) {
  const own = rule.replace(/-apple-system,\\s*BlinkMacSystemFont,\\s*"Segoe UI",\\s*/g, '');
  return insertRule.call(this, own, index);
};`;

const LOAD_FONTS = `
for (const family of ${JSON.stringify(Object.keys(APP_FONTS))})
  document.fonts.load('16px "' + family + '"');`;

export const pageHtml = (): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Blink</title>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>${fontFaces()}${STYLE}</style></head>
<body><div id="root"></div>
<script>${NO_SYSTEM_FONT}${LOAD_FONTS}</script>
<script src="/app.js"></script></body></html>`;
