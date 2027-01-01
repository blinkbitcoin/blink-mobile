import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { before, beforeEach, describe, it } from 'node:test';
import { fakePage, fakeStorage } from './test-page.mts';

// The library's kinds, as far as the played wallet makes any: the package itself loads only
// where React Native does.
const KINDS = `
class Refusal extends Error {}
export const SdkError = {
  InvalidInput: class InvalidInput extends Refusal {},
  Generic: class Generic extends Refusal {},
  InsufficientFunds: class InsufficientFunds extends Refusal {},
};
export const SdkEvent = { Synced: class Synced {} };
export const ServiceStatus = { Operational: 'operational' };`;
registerHooks({
  resolve: (name, context, next) =>
    name.startsWith('@breeztech/')
      ? { url: `data:text/javascript,${encodeURIComponent(KINDS)}`, shortCircuit: true }
      : next(name, context),
});

type Library = typeof import('./wallet.ts');
let library: Library;
const WORDS = { inner: { mnemonic: 'zoo zoo zoo' } };
const config = { lnurlDomain: 'pay.example' };
const open = (seed?: object) => library.connect({ config, seed } as never);

before(async () => {
  fakePage();
  library = await import('./wallet.ts');
});
beforeEach(() => Object.assign(globalThis, { localStorage: fakeStorage() }));

describe('the played wallet', () => {
  it('is the same wallet for the same words, and empty', async () => {
    const [one, again, other] = await Promise.all([open(WORDS), open(WORDS), open()]);
    const { identityPubkey, balanceSats } = await one.getInfo();
    assert.match(identityPubkey, /^02[0-9a-f]{64}$/);
    assert.equal(balanceSats, 0n);
    assert.equal((await again.getInfo()).identityPubkey, identityPubkey);
    assert.notEqual((await other.getInfo()).identityPubkey, identityPubkey);
    assert.deepEqual(await one.listPayments(), { payments: [] });
    assert.deepEqual(await one.listUnclaimedDeposits(), { deposits: [] });
    assert.deepEqual(await one.syncWallet(), {});
    await assert.rejects(one.getPayment(), /Not found/);
  });

  it('receives by an invoice, an address of its own, and a Bitcoin address until a new one is asked for', async () => {
    const wallet = await open(WORDS);
    const ask = async (tag: string, inner?: { newAddress?: boolean }) =>
      (await wallet.receivePayment({ paymentMethod: { tag, inner } })).paymentRequest;
    assert.match(await ask('Bolt11Invoice'), /^lnbcrt1p/);
    assert.match(await ask('SparkAddress'), /^sparkrt1/);
    const address = await ask('BitcoinAddress');
    assert.match(address, /^bcrt1p[a-z0-9]{58}$/);
    assert.equal(await ask('BitcoinAddress', {}), address);
    const next = await ask('BitcoinAddress', { newAddress: true });
    assert.notEqual(next, address);
    assert.equal(await ask('BitcoinAddress'), next);
    await assert.rejects(ask('Unheard'), /the played wallet has no Unheard/);
  });

  it('holds a Lightning address, which nobody else can then take', async () => {
    const wallet = await open(WORDS);
    assert.equal(await wallet.getLightningAddress(), undefined);
    assert.equal(await wallet.checkLightningAddressAvailable({ username: 'ada' }), true);
    const { lightningAddress } = await wallet.registerLightningAddress({ username: 'ada' });
    assert.equal(lightningAddress, 'ada@pay.example');
    assert.equal((await wallet.getLightningAddress())?.username, 'ada');
    const other = await library.connect({ config: {} });
    assert.equal(await other.checkLightningAddressAvailable({ username: 'ada' }), false);
  });

  it('keeps its settings and its contacts', async () => {
    const wallet = await open(WORDS);
    const label = async () => (await wallet.getUserSettings()).stableBalanceActiveLabel;
    await wallet.updateUserSettings({
      stableBalanceActiveLabel: { tag: 'Set', inner: { label: 'USD' } },
    });
    await wallet.updateUserSettings({});
    assert.equal(await label(), 'USD');
    await wallet.updateUserSettings({ stableBalanceActiveLabel: { tag: 'Unset' } });
    assert.equal(await label(), undefined);

    const add = (name: string) =>
      wallet.addContact({ id: '', name, paymentIdentifier: `${name}@pay.example` });
    const ada = await add('ada');
    await add('bob');
    await wallet.updateContact({ ...ada, name: 'Ada L' });
    const names = async (page = {}) => (await wallet.listContacts(page)).map(({ name }) => name);
    assert.deepEqual(await names(), ['Ada L', 'bob']);
    assert.deepEqual(await names({ offset: 1, limit: 1 }), ['bob']);
    await wallet.deleteContact(ada.id);
    assert.deepEqual(await names(), ['bob']);
  });

  it('tells its listeners it is in step, until they leave', async () => {
    const wallet = await open(WORDS);
    const heard = await new Promise<object>((onEvent) => {
      void wallet.addEventListener({ onEvent: (event) => onEvent(event as object) });
    });
    assert.equal(heard.constructor.name, 'Synced');
    const id = await wallet.addEventListener({ onEvent: () => {} });
    assert.equal(await wallet.removeEventListener(id), true);
    assert.equal(await wallet.removeEventListener(id), false);
    await wallet.disconnect();
    wallet.uniffiDestroy();
  });

  it('knows fees, limits and prices, signs, and reads no destination', async () => {
    const wallet = await open(WORDS);
    assert.equal((await wallet.recommendedFees()).fastestFee, 3n);
    assert.equal((await wallet.fetchConversionLimits()).minFromAmount, 1000n);
    const { currencies } = await wallet.listFiatCurrencies();
    const { rates } = await wallet.listFiatRates();
    assert.deepEqual(
      currencies.map(({ id }) => id),
      rates.map(({ coin }) => coin),
    );
    const { signature } = await wallet.signMessage({ message: 'hello' });
    assert.match(signature, /^[0-9a-f]{64}$/);
    await assert.rejects(wallet.parse('x'), /Unrecognized input type: x/);
  });

  it('has nothing to pay with', async () => {
    const wallet = await open(WORDS);
    const refused = (name: string) => (error: Error) => error.constructor.name === name;
    const pay = (input: string, amount?: bigint) =>
      wallet.prepareSendPayment({ paymentRequest: { inner: { input } }, amount });
    await assert.rejects(wallet.prepareLnurlPay(), refused('InsufficientFunds'));
    await assert.rejects(pay('lnbcrt1abc', 10n), refused('InsufficientFunds'));
    await assert.rejects(pay('bcrt1qabc', 294n), refused('InsufficientFunds'));
    await assert.rejects(pay('bcrt1qabc'), refused('InsufficientFunds'));
    // An amount no transaction carries is refused before the balance is looked at.
    await assert.rejects(pay('bcrt1qabc', 293n), refused('InvalidInput'));
  });

  it('fails by name on what nobody wrote an answer for', async () => {
    const wallet = (await open(WORDS)) as unknown as Record<string, unknown>;
    assert.throws(() => wallet.refundDeposit, /the played wallet.refundDeposit has no stand-in/);
  });
});

describe('the library around it', () => {
  it('has defaults, signers for the words, a status and a log file', async () => {
    assert.deepEqual(library.defaultConfig(1), { network: 1, syncIntervalSecs: 60 });
    const { breezSigner, sparkSigner } = library.defaultExternalSigners('zoo');
    const { bytes } = await breezSigner.getIdentityPublicKey();
    assert.equal(bytes.byteLength, 33);
    sparkSigner.uniffiDestroy();
    assert.equal((await library.getSparkStatus()).status, 'operational');
    library.initLogging();
    const { files } = await import('@blinkbitcoin/story-contract/web-app/phone');
    await files.mkdir('/logs');
    library.initLogging('/logs');
    assert.equal(await files.readFile('/logs/sdk.log'), 'the played wallet\n');
  });
});
