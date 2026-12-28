import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runFixture } from '@blinkbitcoin/story-contract/dsl';
import { emptyAppMap, i18nStringCatalog, stepTester } from '@blinkbitcoin/story-contract/testing';
import en from '../../app-strings.mts';
import slice from './money.mts';

const steps = stepTester(slice, i18nStringCatalog(en), emptyAppMap());

describe('the steps about what an account holds and who it knows', () => {
  it('gives the account the balance as the story writes it, and only whole sats', async () => {
    for (const written of ['10000', '10,000'])
      assert.deepEqual(await steps.actions(`Given my Bitcoin Balance holds ${written} sats`), [
        runFixture('account', { bitcoinSats: '10000' }),
      ]);
    for (const written of ['10.5', '1,00', 'many'])
      assert.equal(
        (await steps.resolve(`Given my Bitcoin Balance holds ${written} sats`)).kind,
        'pending',
        written,
      );
  });

  it('gives an account a transaction by paying it', async () => {
    assert.deepEqual(
      await steps.actions('Given I am logged in to a custodial account with transactions'),
      [runFixture('account', { kind: 'custodial', bitcoinSats: '1000' })],
    );
  });

  it('gives the contacts to the kind of account the story runs in', async () => {
    const line = 'Given I have contacts "maria" and "jose"';
    const contacts = 'maria,jose';
    assert.deepEqual(await steps.actions(line, 'custodial'), [runFixture('account', { contacts })]);
    assert.deepEqual(await steps.actions(line, 'non-custodial'), [
      runFixture('account', { kind: 'non-custodial', contacts }),
    ]);
  });

  it('makes another user without telling the account about them', async () => {
    assert.deepEqual(await steps.actions('Given "maria" exists and is not in my contacts'), [
      runFixture('user', { username: 'maria' }),
    ]);
  });
});
