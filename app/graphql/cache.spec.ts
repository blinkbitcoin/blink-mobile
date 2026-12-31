import { gql } from '@apollo/client';

import { createCache } from '@app/graphql/cache';

const LocalFieldsQuery = gql`
  query localFields {
    hideBalance
    beta
    countryCode
    region
    introducingCirclesModalShown
    innerCircleValue
    upgradeModalLastShownAt
    preferredAmountCurrency
    deviceSessionCount
  }
`;

const TxLastSeenQuery = gql`
  query txLastSeen($accountId: ID) {
    txLastSeen(accountId: $accountId) {
      accountId
      btcId
      usdId
    }
  }
`;

const TxLastSeenNoArgsQuery = gql`
  query txLastSeenNoArgs {
    txLastSeen {
      accountId
      btcId
      usdId
    }
  }
`;

describe('createCache', () => {
  it('returns a fresh cache each call', () => {
    const first = createCache();
    const second = createCache();

    first.writeQuery({
      query: gql`
        query {
          beta
        }
      `,
      data: { beta: true },
    });

    expect(
      second.readQuery({
        query: gql`
          query {
            beta
          }
        `,
      }),
    ).toEqual({ beta: false });
  });

  describe('local-only Query fields', () => {
    it('returns the defaults when nothing has been written', () => {
      const cache = createCache();

      expect(cache.readQuery({ query: LocalFieldsQuery })).toEqual({
        hideBalance: false,
        beta: false,
        countryCode: 'SV',
        region: null,
        introducingCirclesModalShown: false,
        innerCircleValue: -1,
        upgradeModalLastShownAt: null,
        preferredAmountCurrency: null,
        deviceSessionCount: 0,
      });
    });

    it('returns the written values when present', () => {
      const cache = createCache();
      const data = {
        hideBalance: true,
        beta: true,
        countryCode: 'US',
        region: { lat: 1 },
        introducingCirclesModalShown: true,
        innerCircleValue: 7,
        upgradeModalLastShownAt: '2024-01-01T00:00:00.000Z',
        preferredAmountCurrency: 'display',
        deviceSessionCount: 3,
      };
      cache.writeQuery({ query: LocalFieldsQuery, data });

      expect(cache.readQuery({ query: LocalFieldsQuery })).toEqual(data);
    });

    it('keeps falsy-but-defined values instead of the defaults', () => {
      const cache = createCache();
      cache.writeQuery({
        query: gql`
          query {
            countryCode
            innerCircleValue
          }
        `,
        data: { countryCode: '', innerCircleValue: 0 },
      });

      expect(
        cache.readQuery({
          query: gql`
            query {
              countryCode
              innerCircleValue
            }
          `,
        }),
      ).toEqual({ countryCode: '', innerCircleValue: 0 });
    });
  });

  describe('txLastSeen', () => {
    it('synthesizes an empty entry for the requested account when none is cached', () => {
      const cache = createCache();

      expect(
        cache.readQuery({ query: TxLastSeenQuery, variables: { accountId: 'acc-1' } }),
      ).toEqual({
        txLastSeen: {
          __typename: 'TxLastSeen',
          accountId: 'acc-1',
          btcId: '',
          usdId: '',
        },
      });
    });

    it('uses an empty accountId when the accountId argument is empty', () => {
      const cache = createCache();

      expect(cache.readQuery({ query: TxLastSeenQuery, variables: { accountId: '' } })).toEqual({
        txLastSeen: { __typename: 'TxLastSeen', accountId: '', btcId: '', usdId: '' },
      });
    });

    it('uses an empty accountId when the field has no arguments', () => {
      const cache = createCache();

      expect(cache.readQuery({ query: TxLastSeenNoArgsQuery })).toEqual({
        txLastSeen: { __typename: 'TxLastSeen', accountId: '', btcId: '', usdId: '' },
      });
    });

    it('returns the stored entry, keyed per account', () => {
      const cache = createCache();
      cache.writeQuery({
        query: TxLastSeenQuery,
        variables: { accountId: 'acc-1' },
        data: {
          txLastSeen: {
            __typename: 'TxLastSeen',
            accountId: 'acc-1',
            btcId: 'btc-tx',
            usdId: 'usd-tx',
          },
        },
      });

      expect(
        cache.readQuery({ query: TxLastSeenQuery, variables: { accountId: 'acc-1' } }),
      ).toEqual({
        txLastSeen: {
          __typename: 'TxLastSeen',
          accountId: 'acc-1',
          btcId: 'btc-tx',
          usdId: 'usd-tx',
        },
      });
      expect(
        cache.readQuery({ query: TxLastSeenQuery, variables: { accountId: 'acc-2' } }),
      ).toEqual({
        txLastSeen: {
          __typename: 'TxLastSeen',
          accountId: 'acc-2',
          btcId: '',
          usdId: '',
        },
      });
      expect(cache.identify({ __typename: 'TxLastSeen', accountId: 'acc-1' })).toBe(
        'TxLastSeen:{"accountId":"acc-1"}',
      );
    });
  });

  describe('Contact.prettyName', () => {
    const ContactQuery = gql`
      query contact {
        contact {
          id
          name
          prettyName
        }
      }
    `;

    it('uses the id when the contact has one', () => {
      const cache = createCache();
      cache.writeQuery({
        query: gql`
          query {
            contact {
              id
              name
            }
          }
        `,
        data: { contact: { __typename: 'Contact', id: 'alice', name: 'Alice' } },
      });

      expect(cache.readQuery({ query: ContactQuery })).toEqual({
        contact: {
          __typename: 'Contact',
          id: 'alice',
          name: 'Alice',
          prettyName: 'alice',
        },
      });
    });

    it('falls back to the name when the id is empty', () => {
      const cache = createCache();
      cache.writeQuery({
        query: gql`
          query {
            contact {
              id
              name
            }
          }
        `,
        data: { contact: { __typename: 'Contact', id: '', name: 'Bob' } },
      });

      expect(cache.readQuery({ query: ContactQuery })).toEqual({
        contact: { __typename: 'Contact', id: '', name: 'Bob', prettyName: 'Bob' },
      });
    });
  });

  describe('Earn.completed', () => {
    const EarnQuery = gql`
      query earn {
        earn {
          id
          completed
        }
      }
    `;

    it('defaults to false when the field was never written', () => {
      const cache = createCache();
      cache.writeQuery({
        query: gql`
          query {
            earn {
              id
            }
          }
        `,
        data: { earn: { __typename: 'Earn', id: 'quiz-1' } },
      });

      expect(cache.readQuery({ query: EarnQuery })).toEqual({
        earn: { __typename: 'Earn', id: 'quiz-1', completed: false },
      });
    });

    it('returns the stored value when present', () => {
      const cache = createCache();
      cache.writeQuery({
        query: EarnQuery,
        data: { earn: { __typename: 'Earn', id: 'quiz-1', completed: true } },
      });

      expect(cache.readQuery({ query: EarnQuery })).toEqual({
        earn: { __typename: 'Earn', id: 'quiz-1', completed: true },
      });
    });
  });

  describe('singleton and custom keys', () => {
    it('stores Globals and RealtimePrice as singletons', () => {
      const cache = createCache();

      expect(cache.identify({ __typename: 'Globals', network: 'mainnet' })).toBe('Globals:{}');
      expect(cache.identify({ __typename: 'RealtimePrice', id: 'p1' })).toBe('RealtimePrice:{}');
    });

    it('treats ConsumerAccount as a possible Account type', () => {
      const cache = createCache();
      cache.writeQuery({
        query: gql`
          query {
            account {
              id
              level
            }
          }
        `,
        data: { account: { __typename: 'ConsumerAccount', id: 'a1', level: 'ONE' } },
      });

      expect(
        cache.readFragment({
          id: 'ConsumerAccount:a1',
          fragment: gql`
            fragment AccountLevel on Account {
              level
            }
          `,
        }),
      ).toEqual({ __typename: 'ConsumerAccount', level: 'ONE' });
    });
  });
});
