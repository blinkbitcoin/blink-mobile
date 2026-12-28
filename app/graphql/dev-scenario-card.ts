/* istanbul ignore file -- __DEV__ E2E scenario fixtures */
import type { ApolloLink } from '@apollo/client';
import { type Observable, of } from 'rxjs';

const FIXTURE_CARD = {
  __typename: 'Card',
  id: 'fixture-card-1',
  lastFour: '4242',
  cardType: 'VIRTUAL',
  status: 'ACTIVE',
  createdAt: Math.floor(Date.UTC(new Date().getUTCFullYear(), 0, 1) / 1000),
  dailyLimitCents: 100_000,
  monthlyLimitCents: 500_000,
  shippingAddress: {
    __typename: 'ShippingAddress',
    firstName: 'Satoshi',
    lastName: 'Nakamoto',
    line1: '100 Bitcoin Way',
    line2: null,
    city: 'New York',
    region: 'NY',
    postalCode: '10001',
    country: 'United States',
    countryCode: 'US',
    phoneNumber: '+12125551234',
  },
  spendingLimits: [
    {
      __typename: 'SpendingLimit',
      category: 'ATM',
      period: 'DAILY',
      limitCents: 20_000,
    },
  ],
  spendingToggles: [
    {
      __typename: 'SpendingToggle',
      category: 'ATM',
      enabled: true,
    },
    {
      __typename: 'SpendingToggle',
      category: 'ONLINE',
      enabled: true,
    },
    {
      __typename: 'SpendingToggle',
      category: 'CONTACTLESS',
      enabled: true,
    },
  ],
} as const;

const FIXTURE_CARD_TX = {
  __typename: 'CardTransaction',
  id: 'fixture-card-tx-1',
  amount: 1250,
  currency: 'USD',
  merchantName: 'Coffee Shop',
  merchantCategory: 'Food & Drink',
  enrichedMerchantCategory: 'FOOD_AND_DRINK',
  merchantCategoryCode: '5814',
  merchantCity: 'El Zonte',
  merchantCountry: 'SV',
  status: 'COMPLETED',
  createdAt: new Date(Date.now() - 3600 * 1000).toISOString(),
  cardId: FIXTURE_CARD.id,
  satsAmount: 15_000,
  btcRate: 83_333,
  cardLastFour: '4242',
  paymentMethod: 'CONTACTLESS',
  declineReason: null,
} as const;

/**
 * Handles Blink Card GraphQL operations when a `card:*` dev scenario is active on
 * Local/Staging dev builds so Card E2E stories run deterministically without a live
 * issuer backend.
 */
let lastScenario = '';
let statusOverride: string | null = null;

export const handleCardScenario = (
  scenario: string,
  op: ApolloLink.Operation,
): Observable<ApolloLink.Result> | null => {
  if (!scenario.startsWith('card:')) return null;
  if (scenario !== lastScenario) {
    lastScenario = scenario;
    statusOverride = null;
  }
  const status = statusOverride ?? (scenario === 'card:frozen' ? 'LOCKED' : 'ACTIVE');
  const cardType =
    scenario === 'card:physical' ||
    scenario === 'card:physical:address-filled' ||
    scenario === 'card:lock-error'
      ? 'PHYSICAL'
      : FIXTURE_CARD.cardType;
  const card = {
    ...FIXTURE_CARD,
    status,
    cardType,
    ...(scenario === 'card:no-limits' ? { monthlyLimitCents: null, spendingLimits: [] } : {}),
  };

  switch (op.operationName) {
    case 'card':
      return of({
        data: {
          me: {
            __typename: 'User',
            id: 'fixture-user-1',
            defaultAccount: {
              __typename: 'ConsumerAccount',
              id: 'fixture-account-1',
              cards:
                scenario === 'card:none'
                  ? []
                  : [scenario === 'card:no-address' ? { ...card, shippingAddress: null } : card],
              cardConsumerApplications:
                scenario === 'card:no-application'
                  ? []
                  : [
                      {
                        __typename: 'ConsumerApplication',
                        id: 'fixture-app-1',
                        applicationStatus: 'APPROVED',
                      },
                    ],
            },
          },
        },
      });
    case 'cardCollateralBalance':
      if (scenario === 'card:balance-error') {
        return of({ errors: [{ message: 'Error' }] });
      }
      return of({
        data: {
          cardCollateralBalance: {
            __typename: 'CardCollateralBalance',
            availableSats:
              scenario === 'card:empty' ||
              scenario === 'card:pending-tx' ||
              scenario === 'card:close-error'
                ? 0
                : scenario === 'card:home-row'
                  ? 18_250
                  : 250_000,
            pendingSats: scenario === 'card:pending-tx' ? 5_000 : 0,
          },
        },
      });
    case 'cardTransactionsPaginated': {
      const year = new Date().getUTCFullYear();
      const tx1 =
        scenario === 'card:tx-declined'
          ? { ...FIXTURE_CARD_TX, status: 'DECLINED', declineReason: 'INSUFFICIENT_FUNDS' }
          : scenario === 'card:tx-declined-unknown'
            ? { ...FIXTURE_CARD_TX, status: 'DECLINED', declineReason: null }
            : scenario === 'card:tx-missing-fields'
              ? {
                  ...FIXTURE_CARD_TX,
                  merchantCategory: null,
                  enrichedMerchantCategory: null,
                  merchantCity: null,
                  merchantCountry: null,
                  merchantCategoryCode: null,
                }
              : FIXTURE_CARD_TX;
      const tx2 = {
        ...FIXTURE_CARD_TX,
        id: 'fixture-card-tx-2',
        merchantName: 'Bakery',
        createdAt: new Date(Date.UTC(year, 0, 15)).toISOString(),
      };
      const tx3 = {
        ...FIXTURE_CARD_TX,
        id: 'fixture-card-tx-3',
        merchantName: 'Bookstore',
        createdAt: new Date(Date.UTC(year, 1, 15)).toISOString(),
      };
      const edges =
        scenario === 'card:no-transactions'
          ? []
          : [tx1, tx2, tx3].map((node) => ({
              __typename: 'CardTransactionEdge',
              cursor: node.id,
              node,
            }));
      return of({
        data: {
          cardTransactionsPaginated: {
            __typename: 'CardTransactionConnection',
            edges,
            pageInfo: {
              __typename: 'CardTransactionPageInfo',
              hasNextPage: false,
              hasPreviousPage: false,
              startCursor: FIXTURE_CARD_TX.id,
              endCursor: tx3.id,
            },
          },
        },
      });
    }
    case 'cardSpendingControls':
      if (scenario === 'card:controls-error') {
        return of({ errors: [{ message: 'Failed to load ATM controls' }] });
      }
      return of({
        data: {
          me: {
            __typename: 'User',
            id: 'fixture-user-1',
            defaultAccount: {
              __typename: 'ConsumerAccount',
              id: 'fixture-account-1',
              cards:
                scenario === 'card:none'
                  ? []
                  : [scenario === 'card:no-address' ? { ...card, shippingAddress: null } : card],
            },
          },
        },
      });
    case 'personalDetails':
      return of({
        data: {
          me: {
            __typename: 'User',
            id: 'fixture-user-1',
            phone: '+50370001234',
            email: { __typename: 'Email', address: 'satoshi@blink.sv' },
            defaultAccount: {
              __typename: 'ConsumerAccount',
              id: 'fixture-account-1',
              firstName: 'Satoshi',
              lastName: 'Nakamoto',
              onboardingStatus:
                scenario === 'card:kyc-pending'
                  ? 'PROCESSING'
                  : scenario === 'card:kyc-declined'
                    ? 'DECLINED'
                    : 'APPROVED',
              cards:
                scenario === 'card:none'
                  ? []
                  : [scenario === 'card:no-address' ? { ...card, shippingAddress: null } : card],
            },
          },
        },
      });
    case 'cardHolderKyc':
      if (scenario === 'card:personal-details-error') {
        return of({ errors: [{ message: 'Failed to load verified details' }] });
      }
      return of({
        data: {
          cardHolder: {
            __typename: 'CardHolder',
            dateOfBirth: '1975-04-05',
            address:
              scenario === 'card:no-address'
                ? null
                : { ...FIXTURE_CARD.shippingAddress, __typename: 'CardholderAddress' },
          },
        },
      });
    case 'kycFlowStart':
      return of({
        data: {
          kycFlowStart: {
            __typename: 'OnboardingFlowStartResult',
            workflowRunId: 'fixture-kyc-run-1',
            tokenWeb: 'fixture-token-web',
          },
        },
      });
    case 'cardKycStatus':
      if (scenario === 'card:kyc-error') {
        return of({ errors: [{ message: 'Unexpected error occurred' }] });
      }
      return of({
        data: {
          me: {
            __typename: 'User',
            id: 'fixture-user-1',
            defaultAccount: {
              __typename: 'ConsumerAccount',
              id: 'fixture-account-1',
              onboardingStatus:
                scenario === 'card:kyc-none'
                  ? 'NOT_STARTED'
                  : scenario === 'card:kyc-pending'
                    ? 'PROCESSING'
                    : scenario === 'card:kyc-declined'
                      ? 'DECLINED'
                      : 'APPROVED',
              flowType: 'CARD',
            },
          },
        },
      });
    case 'cardConsumerApplicationCreate':
      if (scenario === 'card:no-application') {
        return of({ errors: [{ message: 'Failed to create card application' }] });
      }
      return of({
        data: {
          cardConsumerApplicationCreate: {
            __typename: 'ConsumerApplication',
            id: 'fixture-app-1',
            applicationStatus: 'APPROVED',
          },
        },
      });
    case 'cardApplicationStatus':
      return of({
        data: {
          me: {
            __typename: 'User',
            id: 'fixture-user-1',
            defaultAccount: {
              __typename: 'ConsumerAccount',
              id: 'fixture-account-1',
              cardConsumerApplications:
                scenario === 'card:no-application'
                  ? []
                  : [
                      {
                        __typename: 'ConsumerApplication',
                        id: 'fixture-app-1',
                        applicationStatus: 'APPROVED',
                      },
                    ],
            },
          },
        },
      });
    case 'cardUpdate':
    case 'cardUpdateLimits':
    case 'cardClose': {
      if (scenario === 'card:lock-error') {
        return of({ data: { cardUpdate: null } });
      }
      if (scenario === 'card:limit-error') {
        return of({ errors: [{ message: 'Failed to update limit' }] });
      }
      if (scenario === 'card:close-error') {
        return of({ data: { cardUpdate: null } });
      }
      const input = (
        op.variables as {
          input?: { status?: string; dailyLimitCents?: number; monthlyLimitCents?: number };
        }
      )?.input;
      if (input?.status) statusOverride = input.status;
      const updatedCard = {
        ...card,
        status: statusOverride ?? card.status,
        ...(input?.dailyLimitCents !== undefined ? { dailyLimitCents: input.dailyLimitCents } : {}),
        ...(input?.monthlyLimitCents !== undefined
          ? { monthlyLimitCents: input.monthlyLimitCents }
          : {}),
      };
      return of({
        data: {
          cardUpdate: updatedCard,
        },
      });
    }
    case 'cardSpendingLimitSet': {
      const input = (
        op.variables as { input?: { category?: string; period?: string; limitCents?: number } }
      )?.input;
      return of({
        data: {
          cardSpendingLimitSet: {
            __typename: 'CardSpendingLimitSetPayload',
            limit: {
              __typename: 'SpendingLimit',
              category: input?.category ?? 'ATM',
              period: input?.period ?? 'DAILY',
              limitCents: input?.limitCents ?? 20_000,
            },
          },
        },
      });
    }
    case 'cardSpendingLimitRemove': {
      const input = (op.variables as { input?: { category?: string; period?: string } })?.input;
      return of({
        data: {
          cardSpendingLimitRemove: {
            __typename: 'CardSpendingLimitRemovePayload',
            removedLimit: {
              __typename: 'SpendingLimit',
              category: input?.category ?? 'ATM',
              period: input?.period ?? 'DAILY',
              limitCents: 20_000,
            },
          },
        },
      });
    }
    case 'cardSpendingToggleSet': {
      const input = (op.variables as { input?: { category?: string; enabled?: boolean } })?.input;
      return of({
        data: {
          cardSpendingToggleSet: {
            __typename: 'CardSpendingToggleSetPayload',
            toggle: {
              __typename: 'SpendingToggle',
              category: input?.category ?? 'ATM',
              enabled: input?.enabled ?? true,
            },
          },
        },
      });
    }
    case 'cardCreate':
      return of({
        data: {
          cardCreate: card,
        },
      });
    case 'cardReplace':
      if (scenario === 'card:replace-error') {
        return of({ errors: [{ message: 'Failed to replace card' }] });
      }
      return of({
        data: {
          cardReplace: {
            __typename: 'CardReplacement',
            id: 'fixture-replacement-1',
            status: 'REQUESTED',
          },
        },
      });
    case 'accountDisableNotificationCategory':
    case 'accountEnableNotificationCategory':
      if (scenario === 'card:notif-error') {
        return of({ errors: [{ message: 'Failed to update notifications' }] });
      }
      return null;
    case 'cardPinUpdate':
      if (scenario === 'card:pin-error') {
        return of({ errors: [{ message: 'Failed to update PIN' }] });
      }
      return of({
        data: {
          cardPinUpdate: true,
        },
      });
    case 'cardSecretsEncrypted':
      if (scenario === 'card:secrets-error') {
        return of({ errors: [{ message: 'Unexpected error occurred' }] });
      }
      return null;
    default:
      return null;
  }
};
