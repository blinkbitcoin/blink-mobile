import {
  LABEL_ANCHOR,
  LABEL_BASELINE_DROP,
  LABEL_ELLIPSIS,
  LABEL_FONT_SIZE,
  LABEL_HALO_PADDING,
  LABEL_LINE_HEIGHT,
  LABEL_MAX_CHARACTERS,
  LABEL_MAX_WIDTH,
  LABEL_OFFSET_X,
  LABEL_OFFSET_Y,
  PIN_ANCHOR,
  truncateLabel,
} from '@app/components/map-component/marker-layout';

describe('truncateLabel', () => {
  it('leaves a name within the budget untouched', () => {
    expect(truncateLabel('Engen')).toBe('Engen');
  });

  it('leaves a name of exactly the budget untouched', () => {
    const name = 'a'.repeat(LABEL_MAX_CHARACTERS);

    expect(truncateLabel(name)).toBe(name);
  });

  it('cuts a longer name to the budget and marks the cut', () => {
    expect(truncateLabel('Pupusería Victoria')).toBe('Pupusería Victor…');
    expect(LABEL_ELLIPSIS).toBe('…');
  });

  it('drops the space a cut lands on, so the ellipsis sits against the text', () => {
    // The sixteenth character is the space after "Cafetería Luna".
    expect(truncateLabel('Cafetería Luna  Llena')).toBe('Cafetería Luna…');
  });

  it('counts in characters, not UTF-16 units, so an emoji is never split', () => {
    const name = '\u{1F355}'.repeat(20);

    const cut = truncateLabel(name);

    expect(cut).toBe('\u{1F355}'.repeat(LABEL_MAX_CHARACTERS) + LABEL_ELLIPSIS);
    expect([...cut]).toHaveLength(LABEL_MAX_CHARACTERS + 1);
  });

  it('keeps a name whose UTF-16 length is over the budget but whose characters are not', () => {
    const name = '\u{1F355}'.repeat(LABEL_MAX_CHARACTERS);

    expect(name.length).toBeGreaterThan(LABEL_MAX_CHARACTERS);
    expect(truncateLabel(name)).toBe(name);
  });
});

describe('marker geometry', () => {
  it("puts the pin's tip on the coordinate", () => {
    expect(PIN_ANCHOR).toEqual({ x: 0.5, y: 1 });
  });

  it("starts the name clear of the pin's half-width plus a gap", () => {
    expect(LABEL_OFFSET_X).toBe(22);
  });

  it("lifts the name level with the pin's head", () => {
    expect(LABEL_OFFSET_Y).toBe(-25);
    expect(LABEL_BASELINE_DROP).toBe(17.5);
  });

  it('anchors the label by its bottom-left corner', () => {
    expect(LABEL_ANCHOR).toEqual({ x: 0, y: 1 });
  });

  it('keeps the text sizes and clamps the label drawing relies on', () => {
    expect(LABEL_LINE_HEIGHT).toBe(15);
    expect(LABEL_FONT_SIZE).toBe(12);
    expect(LABEL_MAX_CHARACTERS).toBe(16);
    expect(LABEL_MAX_WIDTH).toBe(144);
    expect(LABEL_HALO_PADDING).toBe(3);
  });
});
