import type { Quiz } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { QuizSectionContent } from '@app/screens/earns-screen/earns-section';
import { earnSections } from '@app/screens/earns-screen/sections';

type HelpersModule = typeof import('@app/screens/earns-screen/helpers');

// The "alert already shown" set lives at module level; a fresh copy per test keeps
// the tests independent of each other.
const loadHelpers = async (): Promise<HelpersModule> => {
  jest.resetModules();
  return import('@app/screens/earns-screen/helpers');
};

const card = {
  id: 'sat',
  title: 'Sat title',
  text: 'Sat text',
  question: 'What is a sat?',
  answers: ['a', 'b', 'c'],
  feedback: ['fa', 'fb', 'fc'],
};

const quiz = (overrides: Partial<Quiz>): Quiz => ({
  __typename: 'Quiz',
  id: 'sat',
  amount: 2,
  completed: true,
  notBefore: undefined,
  ...overrides,
});

describe('earn helpers', () => {
  let helpers: HelpersModule;

  beforeEach(async () => {
    helpers = await loadHelpers();
  });

  describe('getCardsFromSection', () => {
    const content: QuizSectionContent[] = [
      { section: { id: 'bitcoinWhatIsIt', title: 'Intro' }, content: [card] },
      { section: { id: 'WhatIsMoney', title: 'Money' }, content: [] },
    ];

    it('returns the cards of the matching section as a new array', () => {
      const cards = helpers.getCardsFromSection({
        section: 'bitcoinWhatIsIt',
        quizQuestionsContent: content,
      });

      expect(cards).toEqual([card]);
      expect(cards).not.toBe(content[0].content);
      expect(cards[0]).toBe(card);
    });

    it('returns an empty list when the section has no content', () => {
      expect(
        helpers.getCardsFromSection({
          section: 'HowDoesMoneyWork',
          quizQuestionsContent: content,
        }),
      ).toEqual([]);
    });
  });

  describe('augmentCardWithGqlData', () => {
    it('adds the server amount, completion and notBefore converted from seconds', () => {
      expect(
        helpers.augmentCardWithGqlData({
          card,
          quizServerData: [quiz({ id: 'other', amount: 99 }), quiz({ notBefore: 1700 })],
        }),
      ).toEqual({
        ...card,
        amount: 2,
        completed: true,
        notBefore: new Date(1_700_000),
      });
    });

    it('defaults to an unpaid, open card when the server has no record of it', () => {
      expect(helpers.augmentCardWithGqlData({ card, quizServerData: [] })).toEqual({
        ...card,
        amount: 0,
        completed: false,
        notBefore: undefined,
      });
    });

    it('treats a zero or missing notBefore as no wait', () => {
      expect(
        helpers.augmentCardWithGqlData({
          card,
          quizServerData: [quiz({ notBefore: 0, completed: false, amount: 0 })],
        }),
      ).toEqual({ ...card, amount: 0, completed: false, notBefore: undefined });
      expect(
        helpers.augmentCardWithGqlData({
          card,
          quizServerData: [quiz({ notBefore: null })],
        }).notBefore,
      ).toBeUndefined();
    });
  });

  describe('getQuizQuestionsContent', () => {
    it('builds every section, in order, with its translated questions', () => {
      loadLocale('en');
      const LL = i18nObject('en');

      const content = helpers.getQuizQuestionsContent({ LL });

      expect(content.map(({ section }) => section.id)).toEqual(Object.keys(earnSections));
      expect(content.map(({ section }) => section.title)).toEqual(
        (Object.keys(earnSections) as (keyof typeof earnSections)[]).map((sectionId) =>
          LL.EarnScreen.earnSections[sectionId].title(),
        ),
      );
      const cardIds = (section: QuizSectionContent) => section.content.map(({ id }) => id);
      expect(content.map(cardIds)).toEqual(
        Object.values(earnSections).map((section) => section.questions),
      );
      expect(content[0].content[0]).toEqual({
        id: 'whatIsBitcoin',
        title: 'So what exactly is Bitcoin?',
        text: 'Bitcoin is digital money. \n\nIt can be transferred instantly and securely between any two people in the world — without the need for a bank or any other financial company in the middle.',
        question: 'So what exactly is Bitcoin?',
        answers: ['Digital money', 'A video game', 'A new cartoon character'],
        feedback: [
          'Correct. You just earned 1 “sat”!',
          'Incorrect, please try again.',
          'Nope. At least not one that we know of!',
        ],
      });
    });
  });

  describe('skipRewardErrorCodes', () => {
    it.each([
      'INVALID_PHONE_FOR_QUIZ',
      'INVALID_IP_METADATA',
      'QUIZ_CLAIMED_TOO_EARLY',
      'NOT_ENOUGH_BALANCE_FOR_QUIZ',
      'INVALID_QUIZ_QUESTION_ID',
    ])('lets the user continue without rewards on %s', (code) => {
      expect(helpers.skipRewardErrorCodes(code)).toBe(true);
    });

    it.each([undefined, null, '', 'UNKNOWN_CODE'])('does not on %p', (code) => {
      expect(helpers.skipRewardErrorCodes(code)).toBe(false);
    });
  });

  describe('error code alerts', () => {
    it('reports an alert as shown only after it was marked', () => {
      expect(helpers.errorCodeAlertAlreadyShown('INVALID_IP_METADATA')).toBe(false);

      helpers.markErrorCodeAlertAsShown('INVALID_IP_METADATA');

      expect(helpers.errorCodeAlertAlreadyShown('INVALID_IP_METADATA')).toBe(true);
      expect(helpers.errorCodeAlertAlreadyShown('QUIZ_CLAIMED_TOO_EARLY')).toBe(false);
    });

    it('never reports a code outside the skip-reward list as shown, even once marked', () => {
      helpers.markErrorCodeAlertAsShown('UNKNOWN_CODE');

      expect(helpers.errorCodeAlertAlreadyShown('UNKNOWN_CODE')).toBe(false);
    });

    it('ignores empty codes', () => {
      helpers.markErrorCodeAlertAsShown(undefined);
      helpers.markErrorCodeAlertAsShown(null);
      helpers.markErrorCodeAlertAsShown('');

      expect(helpers.errorCodeAlertAlreadyShown(undefined)).toBe(false);
      expect(helpers.errorCodeAlertAlreadyShown(null)).toBe(false);
      expect(helpers.errorCodeAlertAlreadyShown('')).toBe(false);
    });

    it('starts each module load with no alerts shown', async () => {
      helpers.markErrorCodeAlertAsShown('INVALID_PHONE_FOR_QUIZ');
      const fresh = await loadHelpers();

      expect(fresh.errorCodeAlertAlreadyShown('INVALID_PHONE_FOR_QUIZ')).toBe(false);
    });
  });
});
