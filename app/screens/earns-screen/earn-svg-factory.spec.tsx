import type { SVGs as SVGsType } from '@app/screens/earns-screen/earn-svg-factory';
import type { ReactElement } from 'react';
import { Dimensions, Text } from 'react-native';

// Every illustration this factory picks, keyed by quiz id.
const illustrationByQuizId: readonly [string, string][] = [
  ['whatIsBitcoin', '01-so-what-exactly-is-bitcoin-01.svg'],
  ['sat', '02-i-just-earned-a-sat-01.svg'],
  ['whereBitcoinExist', '03-where-do-the-bitcoins-exist-01.svg'],
  ['whoControlsBitcoin', '04-who-controls-Bitcoin-01.svg'],
  ['copyBitcoin', '05-cant-copy-bitcoin-01.svg'],
  ['coincidenceOfWants', '02-coincidence-of-wants-01.svg'],
  ['moneyEvolution', '03-money-has-evolved-01.svg'],
  ['moneyIsImportant', '05-money-is-important-01.svg'],
  ['moneyImportantGovernement', '06-important-to-governments-03.svg'],
  ['WhatIsFiat', '01-fiat-currency-01.svg'],
  ['whyCareAboutFiatMoney', '02-i-trust-my-government-01.svg'],
  ['LimitedSupply', '01-limited-supply-01.svg'],
  ['HighlyDivisible', '04-highly-divisible-01.svg'],
  ['originsOfMoney', '201-01-origins-of-money.svg'],
  ['primitiveMoney', '201-02-primitive-money.svg'],
  ['anticipatingDemand', '201-03-anticipating-demand.svg'],
  ['nashEquilibrium', '201-04-nash-equilibrium.svg'],
  ['singleStoreOfValue', '201-05-single-store-of-value.svg'],
  ['whatIsGoodSOV', '202-01-what-is-good-sov.svg'],
  ['durability', '202-02-durability.svg'],
  ['portability', '202-03-portability.svg'],
  ['fungibility', '202-04-fungibility.svg'],
  ['verifiability', '202-05-verifiability.svg'],
  ['divisibility', '202-06-devisibility.svg'],
  ['scarce', '202-07-scarce.svg'],
  ['establishedHistory', '202-08-established-history.svg'],
  ['censorshipResistance', '202-09-censorship-resistance.svg'],
  ['evolutionMoney', '203-01-evolution-money.svg'],
  ['collectible', '203-02-collectible.svg'],
  ['storeOfValue', '203-03-store-of-value.svg'],
  ['mediumOfExchange', '203-04-medium-of-exchange.svg'],
  ['unitOfAccount', '203-05-unit-of-account.svg'],
  ['partlyMonetized', '203-06-partly-monetized.svg'],
  ['monetizationStage', '203-07-monetization-stage.svg'],
  ['notFromGovernment', '204-01-not-from-government.svg'],
  ['primaryFunction', '204-02-primary-function.svg'],
  ['monetaryMetals', '204-03-monetary-metals.svg'],
  ['stockToFlow', '204-05-stock-to-flow.svg'],
  ['hardMoney', '204-06-hard-money.svg'],
  ['convergingOnGold', '205-01-converging-on-gold.svg'],
  ['originsOfPaperMoney', '205-02-origins-of-paper-money.svg'],
  ['fractionalReserve', '205-03-fractional-reserve.svg'],
  ['bankRun', '205-04-bank-run.svg'],
  ['modernCentralBanking', '205-05-modern-central-banking.svg'],
  ['goldBacked', '205-06-gold-backed.svg'],
  ['brettonWoods', '205-07-bretton-woods.svg'],
  ['globalReserve', '205-08-global-reserve.svg'],
  ['nixonShock', '206-01-nixon-shock.svg'],
  ['fiatEra', '206-02-fiat-era.svg'],
  ['digitalFiat', '206-03-digital-fiat.svg'],
  ['plasticCredit', '206-04-plastic-credit.svg'],
  ['doubleSpendProblem', '206-05-double-spend-problem.svg'],
  ['satoshisBreakthrough', '206-06-Satoshis-breakthrough.svg'],
  ['nativelyDigital', '206-07-natively-digital.svg'],
  ['CBDCs', '206-08-CBDCs.svg'],
  ['rootProblem', '301-01-root-problem.svg'],
  ['bitcoinCreator', '301-02-bitcoin-creator.svg'],
  ['fiatRequiresTrust', '301-02b-fiat-requires-trust.svg'],
  ['moneyPrinting', '301-03-money-printing.svg'],
  ['genesisBlock', '301-04-genesis-block.svg'],
  ['cypherpunks', '301-05-cypherpunks.svg'],
  ['peer2Peer', '302-01-peer-to-peer.svg'],
  ['blockchain', '302-02-blockchain.svg'],
  ['privateKey', '302-03-private-key.svg'],
  ['publicKey', '302-04-public-key.svg'],
  ['mining', '302-05-mining.svg'],
  ['proofOfWork', '302-06-proof-of-work.svg'],
  ['difficultyAdjustment', '302-07-difficulty-adjustment.svg'],
  ['halving', '302-08-halving.svg'],
  ['bitcoinDrawbacks', '401-01-bitcoin-drawbacks.svg'],
  ['blocksizeWars', '401-02-blocksize-wars.svg'],
  ['lightningNetwork', '401-03-lightning-network.svg'],
  ['instantPayments', '401-04-instant-payments.svg'],
  ['micropayments', '401-05-micro-payments.svg'],
  ['scalability', '401-06-scalability.svg'],
  ['paymentChannels', '401-07-payment-channels.svg'],
  ['routing', '401-08-routing.svg'],
  ['itsaBubble', '501-01-its-a-bubble.svg'],
  ['itstooVolatile', '501-02-its-too-volatile.svg'],
  ['itsnotBacked', '501-03-its-not-backed.svg'],
  ['willbecomeObsolete', '501-04-will-become-obsolete.svg'],
  ['toomuchEnergy', '501-05-too-much-energy.svg'],
  ['strandedEnergy', '501-06-stranded-energy.svg'],
  ['internetDependent', '502-01-internet-dependent.svg'],
  ['forcrimeOnly', '502-02-for-crime-only.svg'],
  ['ponziScheme', '502-03-ponzi-scheme.svg'],
  ['bitcoinisTooSlow', '502-04-bitcoin-is-too-slow.svg'],
  ['supplyLimit', '502-05-supply-limit.svg'],
  ['governmentBan', '502-06-government-ban.svg'],
  ['concentratedOwnership', '503-01-concentrated-ownership.svg'],
  ['centralizedMining', '503-02-centralized-mining.svg'],
  ['tooExpensive', '503-03-too-expensive.svg'],
  ['prohibitivelyHigh', '503-04-prohibitively-high.svg'],
  ['willBeHoarded', '503-05-will-be-hoarded.svg'],
  ['canBeDuplicated', '503-06-can-be-duplicated.svg'],
  ['scarcity', '601-01-scarcity.svg'],
  ['monetaryPremium', '601-02-monetary-premium.svg'],
  ['greshamsLaw', '601-03-greshams-law.svg'],
  ['thiersLaw', '601-04-thiers-law.svg'],
  ['cantillonEffect', '601-05-cantillon-effect.svg'],
  ['schellingPoint', '601-06-schelling-point.svg'],
  ['opportunityCost', '602-01-opportunity-cost.svg'],
  ['timePreference', '602-02-time-preference.svg'],
  ['impossibleTrinity', '602-03-impossible-trinity.svg'],
  ['jevonsParadox', '602-04-jevons-paradox.svg'],
  ['powerLaws', '602-05-power-laws.svg'],
  ['winnerTakeAll', '602-06-winner-take-all.svg'],
  ['unitBias', '603-01-unit-bias.svg'],
  ['veblenGood', '603-02-veblen-good.svg'],
  ['malinvestment', '603-03-malinvestment.svg'],
  ['asymmetricPayoff', '603-04-asymmetric-payoff.svg'],
  ['ansoffMatrix', '603-05-ansoff-matrix.svg'],
];

// Quizzes with a separate artwork for the dark theme: [quiz id, light, dark].
const themedIllustrationByQuizId: readonly [string, string, string][] = [
  [
    'moneySocialAgreement',
    '01-money-is-a-social-agreement-01.svg',
    '01-money-is-a-social-agreement-02.svg',
  ],
  ['whyStonesShellGold', '04-why-used-as-money-01.svg', '04-why-used-as-money-02.svg'],
  [
    'GovernementCanPrintMoney',
    '03-print-unlimited-money-01.svg',
    '03-print-unlimited-money-02.svg',
  ],
  [
    'FiatLosesValueOverTime',
    '04-fiat-money-loses-value-01.svg',
    '04-fiat-money-loses-value-02.svg',
  ],
  ['OtherIssues', '05-are-there-other-issues-01.svg', '05-are-there-other-issues-02.svg'],
  ['Decentralized', '02-decentralized-01.svg', '02-decentralized-02.svg'],
  ['NoCounterfeitMoney', '03-no-counterfeit-money-01.svg', '03-no-counterfeit-money-02.svg'],
  ['securePartOne', '05-secure-part-i-01.svg', '05-secure-part-i-02.svg'],
  ['securePartTwo', '06-secure-part-ii-01.svg', '06-secure-part-ii-02.svg'],
];

type SvgElement = ReactElement<{ width: number }>;

describe('SVGs', () => {
  let SVGs: typeof SVGsType;

  beforeAll(async () => {
    // The svg transform stubs every file to the same empty string, so give each file
    // its own name as its component: the element type then says which file was picked.
    const files = [
      ...illustrationByQuizId.map(([, file]) => file),
      ...themedIllustrationByQuizId.flatMap(([, light, dark]) => [light, dark]),
    ];
    files.forEach((file) => {
      jest.doMock(`./${file}`, () => ({ __esModule: true, default: file }));
    });
    ({ SVGs } = await import('@app/screens/earns-screen/earn-svg-factory'));
  });

  it.each(illustrationByQuizId)('draws %s with %s', (name, file) => {
    const element = SVGs({ name, width: 120 }) as SvgElement;

    expect(element.type).toBe(file);
    // Decorative: the card's title says what the illustration shows.
    expect(element.props).toEqual({ width: 120, accessible: false });
  });

  it.each(themedIllustrationByQuizId)(
    'draws %s with %s by default and with %s in the dark theme',
    (name, light, dark) => {
      expect((SVGs({ name, width: 80 }) as SvgElement).type).toBe(light);
      expect((SVGs({ name, width: 80, theme: 'light' }) as SvgElement).type).toBe(light);

      const darkElement = SVGs({ name, width: 80, theme: 'dark' }) as SvgElement;
      expect(darkElement.type).toBe(dark);
      expect(darkElement.props).toEqual({ width: 80, accessible: false });
    },
  );

  it('ignores the theme for quizzes with a single artwork', () => {
    const element = SVGs({ name: 'sat', width: 10, theme: 'dark' }) as SvgElement;

    expect(element.type).toBe('02-i-just-earned-a-sat-01.svg');
  });

  it('falls back to the window width when no width is given', () => {
    const element = SVGs({ name: 'whatIsBitcoin' }) as SvgElement;

    expect(element.props.width).toBe(Dimensions.get('window').width);
  });

  it('keeps a width of zero rather than falling back to the window width', () => {
    const element = SVGs({ name: 'whatIsBitcoin', width: 0 }) as SvgElement;

    expect(element.props.width).toBe(0);
  });

  it('says so in text when the quiz id has no illustration', () => {
    const element = SVGs({ name: 'unknownQuiz', width: 50 }) as ReactElement<{
      children: unknown;
    }>;

    expect(element.type).toBe(Text);
    expect(element.props.children).toEqual(['unknownQuiz', ' does not exist']);
  });
});
