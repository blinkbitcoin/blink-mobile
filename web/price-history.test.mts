import assert from 'node:assert/strict';
import { it } from 'node:test';
import { priceHistory } from './price-history.mts';

const NOW = Date.UTC(2026, 0, 2, 10, 30);
const HOUR = 3600;
type Answer = { data: { btcPriceList: { timestamp: number; price: { base: number } }[] } };
const asked = (range?: string) =>
  priceHistory(JSON.stringify({ operationName: 'btcPriceList', variables: { range } }), NOW);

it('answers the price history with a curve that ends at this hour, the same every time', () => {
  const { data } = asked('ONE_WEEK') as Answer;
  const times = data.btcPriceList.map(({ timestamp }) => timestamp);
  assert.equal(times.at(-1), Date.UTC(2026, 0, 2, 10) / 1000);
  assert.equal((times.at(-1) as number) - (times[0] as number), 7 * 24 * HOUR);
  assert.ok(data.btcPriceList.every(({ price }) => Number.isInteger(price.base) && price.base > 0));
  assert.deepEqual(asked('ONE_WEEK'), { data });
});

it('takes a range it does not know, or none, for a day', () => {
  for (const range of ['A_DECADE', undefined]) {
    const { data } = asked(range) as Answer;
    const [first, last] = [data.btcPriceList[0], data.btcPriceList.at(-1)];
    assert.equal((last?.timestamp ?? 0) - (first?.timestamp ?? 0), 24 * HOUR);
  }
  const bare = priceHistory('{"operationName":"btcPriceList"}', NOW);
  assert.deepEqual(bare, asked('ONE_DAY'));
});

it('leaves any other request to the backend', () => {
  assert.equal(priceHistory('{"operationName":"me"}', NOW), null);
  for (const body of ['', 'no json', 'null']) assert.equal(priceHistory(body, NOW), null);
});
