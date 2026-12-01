import {
  MOCK_ACCOUNT_PURPOSE_OPTIONS,
  MOCK_ANNUAL_SALARY_OPTIONS,
  MOCK_EXPECTED_MONTHLY_VOLUME_OPTIONS,
  MOCK_OCCUPATION_OPTIONS,
} from '@app/screens/card-screen/onboarding/onboarding-mock-data';

type Option = { value: string; label: string };

const expectUniqueValues = (options: Option[]) => {
  const values = options.map((option) => option.value);
  expect(new Set(values).size).toBe(values.length);
};

describe('onboarding mock data', () => {
  describe('occupation options', () => {
    it('lists ten occupations keyed by occupation code', () => {
      expect(MOCK_OCCUPATION_OPTIONS).toHaveLength(10);
      MOCK_OCCUPATION_OPTIONS.forEach((option) => {
        expect(option.value).toMatch(/^\d{2}-\d{4}$/);
      });
      expectUniqueValues(MOCK_OCCUPATION_OPTIONS);
    });

    it('starts with software developers and ends with waiters', () => {
      expect(MOCK_OCCUPATION_OPTIONS[0]).toEqual({
        value: '15-1132',
        label: 'Software Developers, Applications',
      });
      expect(MOCK_OCCUPATION_OPTIONS[9]).toEqual({
        value: '35-3031',
        label: 'Waiters and Waitresses',
      });
    });
  });

  describe('annual salary options', () => {
    it('lists seven ranges in ascending order, labelled in dollars', () => {
      expect(MOCK_ANNUAL_SALARY_OPTIONS.map((option) => option.label)).toEqual([
        'Less than $25,000',
        '$25,000 - $49,999',
        '$50,000 - $74,999',
        '$75,000 - $99,999',
        '$100,000 - $149,999',
        '$150,000 - $249,999',
        '$250,000 or more',
      ]);
      expectUniqueValues(MOCK_ANNUAL_SALARY_OPTIONS);
    });

    it('uses the label without the dollar sign as the value', () => {
      MOCK_ANNUAL_SALARY_OPTIONS.forEach((option) => {
        expect(option.value).toBe(option.label.replace(/\$/g, ''));
      });
    });
  });

  describe('account purpose options', () => {
    it('lists personal, business and other purposes with matching values', () => {
      expect(MOCK_ACCOUNT_PURPOSE_OPTIONS).toEqual([
        { value: 'Personal spending', label: 'Personal spending' },
        { value: 'Business card', label: 'Business card' },
        { value: 'Other', label: 'Other' },
      ]);
    });
  });

  describe('expected monthly volume options', () => {
    it('lists four ascending ranges with dollar-free values', () => {
      expect(MOCK_EXPECTED_MONTHLY_VOLUME_OPTIONS).toEqual([
        { value: 'Less than 1,000', label: 'Less than $1,000' },
        { value: '1,000 - 1,999', label: '$1,000 - $1,999' },
        { value: '2,000 - 2,999', label: '$2,000 - $2,999' },
        { value: '3,000 or more', label: '$3,000 or more' },
      ]);
    });
  });
});
