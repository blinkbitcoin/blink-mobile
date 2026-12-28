// The price history, which the local backend has no data for: a made-up curve, the same shape
// on every run, so the chart draws and its picture can be compared.

const DAYS: Readonly<Record<string, number>> = {
  ONE_DAY: 1,
  ONE_WEEK: 7,
  ONE_MONTH: 30,
  ONE_YEAR: 365,
  FIVE_YEARS: 1825,
};
const POINTS = 24;
const HOUR = 3600;

/** Cents for one bitcoin. */
const priceAt = (point: number): number =>
  Math.round(
    9_650_000 + 110_000 * Math.sin(point / 2.3) + 60_000 * Math.cos(point * 1.7) + point * 6_000,
  );

type Asked = { operationName?: string; variables?: { range?: string } };

const askedOf = (body: string): Asked | null => {
  try {
    return JSON.parse(body) as Asked | null;
  } catch {
    return null;
  }
};

/** The answer to a request for the price history; null for any other request. */
export const priceHistory = (body: string, now: number): unknown => {
  const asked = askedOf(body);
  if (asked?.operationName !== 'btcPriceList') return null;
  const end = Math.floor(now / 1000 / HOUR) * HOUR;
  const step = ((DAYS[asked.variables?.range ?? ''] ?? 1) * 24 * HOUR) / POINTS;
  const btcPriceList = Array.from({ length: POINTS + 1 }, (_, point) => ({
    __typename: 'PricePoint',
    timestamp: end - (POINTS - point) * step,
    price: {
      __typename: 'PriceOfOneSatInMinorUnit',
      base: priceAt(point) * 100,
      offset: 2,
      currencyUnit: 'USDCENT',
    },
  }));
  return { data: { btcPriceList } };
};
