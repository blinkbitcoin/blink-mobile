// A real measurement: the browser lays the text out off screen in the same font.
type Asked = {
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: string;
  width?: number;
  lineHeight?: number;
};
export const measure = async ({
  text = '',
  fontSize = 14,
  fontFamily,
  fontWeight,
  width,
  lineHeight,
}: Asked) => {
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'absolute',
    visibility: 'hidden',
    whiteSpace: 'pre-wrap',
    fontSize: `${fontSize}px`,
    fontFamily: fontFamily ?? 'Roboto, sans-serif',
    fontWeight: fontWeight ?? 'normal',
    ...(width ? { maxWidth: `${width}px` } : {}),
    ...(lineHeight ? { lineHeight: `${lineHeight}px` } : {}),
  });
  el.textContent = text;
  document.body.appendChild(el);
  const box = el.getBoundingClientRect();
  const line = lineHeight ?? Number.parseFloat(getComputedStyle(el).lineHeight);
  el.remove();
  return {
    width: box.width,
    height: box.height,
    lineCount: Math.max(1, Math.round(box.height / (line || fontSize * 1.2))),
  };
};
export const flatHeights = async ({
  text = [],
  ...rest
}: Omit<Asked, 'text'> & { text?: string[] }) =>
  Promise.all(text.map(async (t) => (await measure({ ...rest, text: t })).height));
export default { measure, flatHeights };
