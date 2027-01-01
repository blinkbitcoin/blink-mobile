/* istanbul ignore file -- __DEV__ E2E scenario fixtures */
import { type ApolloClient, ApolloLink } from '@apollo/client';
import { getDevScenario, setDevScenario } from '@app/config/dev-scenario';
import { parse } from 'graphql';
import { catchError, concatMap, from, map, NEVER, Observable, of, throwError } from 'rxjs';
import { handleCardScenario } from './dev-scenario-card';
import { buildFixtureTransactionList } from './dev-scenario-transactions';

type ScenarioHandler = (
  operation: ApolloLink.Operation,
  forward: ApolloLink.ForwardFunction,
) => Observable<ApolloLink.Result> | null;

let totpValidatedInSession = false;
let onchainBroadcastFetches = 0;
let btcMapSubmitFails = 0;

const networkError = (): Observable<ApolloLink.Result> =>
  new Observable((observer) => {
    observer.error(new TypeError('Network request failed'));
  });

const quizClaimError =
  (code: string, message: string): ScenarioHandler =>
  (op) => {
    if (op.operationName !== 'quizClaim') return null;
    const input = (op.variables as { input?: { skipRewards?: boolean } })?.input;
    if (input?.skipRewards) return null;
    return of({
      data: {
        quizClaim: {
          __typename: 'QuizClaimPayload',
          errors: [{ __typename: 'GraphQLApplicationError', code, message }],
          quizzes: [],
        },
      },
    });
  };

const mobileUpdateOverride =
  (currentSupported: number, minSupported: number): ScenarioHandler =>
  (op) => {
    if (op.operationName !== 'mobileUpdate') return null;
    return of({
      data: {
        mobileVersions: [
          { __typename: 'MobileVersions', platform: 'android', currentSupported, minSupported },
          { __typename: 'MobileVersions', platform: 'ios', currentSupported, minSupported },
        ],
      },
    });
  };

const INVOICE_OPS: ReadonlySet<string> = new Set([
  'lnNoAmountInvoiceCreate',
  'lnInvoiceCreate',
  'lnUsdInvoiceCreate',
]);

const pendingForever = (): Observable<ApolloLink.Result> => new Observable(() => {});

/**
 * Sends a request on without the login token a scenario made up. The backend answers 401 to
 * a token it never issued, and "Your session has expired" then comes up over the screen the
 * story is about, before or after its checks; with no token it answers as it does a visitor.
 */
const withoutMadeUpToken =
  (token: string): ScenarioHandler =>
  (op, forward) => {
    const { headers } = op.getContext();
    if (headers?.authorization !== `Bearer ${token}`) return null;
    op.setContext({ headers: { ...headers, authorization: '' } });
    return forward(op);
  };

const SEND_FEE_OPS: ReadonlySet<string> = new Set([
  'lnNoAmountInvoiceFeeProbe',
  'lnInvoiceFeeProbe',
  'lnUsdInvoiceFeeProbe',
  'lnInvoiceSendAllFeeProbe',
  'lnNoAmountUsdInvoiceFeeProbe',
  'onChainTxFee',
  'onChainTxFeeBySpeed',
  'onChainUsdTxFee',
  'onChainUsdTxFeeAsBtcDenominated',
]);

const USERNAME_LOOKUP_OPS: ReadonlySet<string> = new Set([
  'accountDefaultWallet',
  'usernameAvailable',
]);

const SEND_LIMIT_OPS: ReadonlySet<string> = new Set([
  'sendBitcoinWithdrawalLimits',
  'sendBitcoinInternalLimits',
]);

const SEND_PAYMENT_OPS: ReadonlySet<string> = new Set([
  'intraLedgerPaymentSend',
  'intraLedgerUsdPaymentSend',
  'lnNoAmountInvoicePaymentSend',
  'lnInvoicePaymentSend',
  'lnInvoicePaymentSendAll',
  'lnNoAmountUsdInvoicePaymentSend',
  'onChainPaymentSend',
  'onChainPaymentSendAll',
  'onChainUsdPaymentSend',
  'onChainUsdPaymentSendAsBtcDenominated',
]);

const CONVERT_OPS: ReadonlySet<string> = new Set([
  'intraLedgerPaymentSend',
  'intraLedgerUsdPaymentSend',
]);

/** The type a phone code is answered with: a login, or a number added to the account. */
const loginPayload = (operationName: string) =>
  operationName === 'userLogin'
    ? { __typename: 'AuthTokenPayload' }
    : { __typename: 'UserPhoneRegistrationValidatePayload', me: null };

const SCENARIOS: Readonly<Record<string, ScenarioHandler>> = {
  'earn:empty-reward': quizClaimError('NOT_ENOUGH_BALANCE_FOR_QUIZ', 'Not enough balance for quiz'),
  'earn:telco-restricted': quizClaimError('INVALID_PHONE_FOR_QUIZ', 'Invalid phone for quiz'),
  'earn:claim-error': quizClaimError('CLAIM_FAILED', 'Claim failed'),
  'earn:unknown-refusal': quizClaimError('UNKNOWN_REFUSAL', 'Unknown refusal'),
  'receive:address-rate-limit': (op) =>
    op.operationName === 'onChainAddressCreate'
      ? of({
          data: {
            onChainAddressCreate: {
              __typename: 'OnChainAddressPayload',
              address: null,
              errors: [
                {
                  __typename: 'GraphQLApplicationError',
                  code: 'TOO_MANY_REQUEST',
                  message: 'Too many requests',
                },
              ],
            },
          },
        })
      : null,
  'receive:address-error': (op) =>
    op.operationName === 'onChainAddressCreate'
      ? of({
          data: {
            onChainAddressCreate: {
              __typename: 'OnChainAddressPayload',
              address: null,
              errors: [
                {
                  __typename: 'GraphQLApplicationError',
                  code: 'ADDRESS_CREATE_FAILED',
                  message: 'Failed to generate address',
                },
              ],
            },
          },
        })
      : null,
  'receive:address-load-error': (op) =>
    op.operationName === 'onChainAddressCreate' || op.operationName === 'onChainAddressCurrent'
      ? networkError()
      : null,
  'receive:address-pending': (op) =>
    op.operationName === 'onChainAddressCreate' || op.operationName === 'onChainAddressCurrent'
      ? pendingForever()
      : null,
  'receive:invoice-error': (op) => {
    const field = op.operationName ?? '';
    if (!INVOICE_OPS.has(field)) return null;
    return of({
      data: {
        [field]: {
          __typename:
            field === 'lnNoAmountInvoiceCreate' ? 'LnNoAmountInvoicePayload' : 'LnInvoicePayload',
          invoice: null,
          errors: [
            {
              __typename: 'GraphQLApplicationError',
              code: 'INVOICE_CREATE_FAILED',
              message: 'Failed to generate invoice',
            },
          ],
        },
      },
    });
  },
  'receive:invoice-pending': (op) =>
    INVOICE_OPS.has(op.operationName ?? '') ? pendingForever() : null,
  'send:fee-error': (op) =>
    SEND_FEE_OPS.has(op.operationName ?? '')
      ? of({ errors: [{ message: 'Fee lookup failed' }] })
      : null,
  'send:fee-pending': (op) => (SEND_FEE_OPS.has(op.operationName ?? '') ? pendingForever() : null),
  'send:limit-error': (op) =>
    SEND_LIMIT_OPS.has(op.operationName ?? '')
      ? of({ errors: [{ message: 'Limit check failed' }] })
      : null,
  'send:limit-error-once': (op) => {
    if (!SEND_LIMIT_OPS.has(op.operationName ?? '')) return null;
    setDevScenario(null);
    return of({ errors: [{ message: 'Limit check failed' }] });
  },
  'send:payment-pending': (op) =>
    SEND_PAYMENT_OPS.has(op.operationName ?? '') ? pendingForever() : null,
  'send:payment-status-pending': (op) => {
    const field = op.operationName ?? '';
    if (!SEND_PAYMENT_OPS.has(field)) return null;
    return of({
      data: {
        [field]: {
          __typename: 'PaymentSendPayload',
          status: 'PENDING',
          errors: [],
          transaction: null,
        },
      },
    });
  },
  'convert:refused': (op) => {
    if (!CONVERT_OPS.has(op.operationName ?? '')) return null;
    const field = op.operationName ?? 'intraLedgerPaymentSend';
    return of({
      data: {
        [field]: {
          __typename: 'PaymentSendPayload',
          status: 'FAILURE',
          errors: [
            { __typename: 'GraphQLApplicationError', message: 'Transfer refused by server' },
          ],
          transaction: null,
        },
      },
    });
  },
  'convert:no-status': (op) => {
    if (!CONVERT_OPS.has(op.operationName ?? '')) return null;
    const field = op.operationName ?? 'intraLedgerPaymentSend';
    return of({
      data: {
        [field]: {
          __typename: 'PaymentSendPayload',
          status: null,
          errors: [],
          transaction: null,
        },
      },
    });
  },
  'people:contact-tx-error': (op) =>
    op.operationName === 'transactionListForContact' ? networkError() : null,
  'people:contact-tx-empty': (op, forward) => {
    if (op.operationName !== 'transactionListForContact') return null;
    return forward(op).pipe(
      map((result) => {
        const data = result.data as
          | { me?: { contactByUsername?: Record<string, unknown> } & Record<string, unknown> }
          | undefined;
        if (!data?.me?.contactByUsername) return result;
        return {
          ...result,
          data: {
            ...data,
            me: {
              ...data.me,
              contactByUsername: {
                ...data.me.contactByUsername,
                transactions: {
                  __typename: 'TransactionConnection',
                  edges: [],
                  pageInfo: {
                    __typename: 'PageInfo',
                    endCursor: null,
                    hasNextPage: false,
                    hasPreviousPage: false,
                    startCursor: null,
                  },
                },
              },
            },
          },
        };
      }),
    );
  },
  'transactions:list-error': (op) =>
    op.operationName === 'transactionListForDefaultAccount' ? networkError() : null,
  'transactions:fixture-list': (op, forward) => {
    if (op.operationName !== 'transactionListForDefaultAccount') return null;
    return forward(op).pipe(
      map((result) => {
        const data = result.data as
          | { me?: { defaultAccount?: Record<string, unknown> } & Record<string, unknown> }
          | undefined;
        if (!data?.me?.defaultAccount) return result;
        const fixture = buildFixtureTransactionList();
        return {
          ...result,
          data: {
            ...data,
            me: {
              ...data.me,
              defaultAccount: {
                ...data.me.defaultAccount,
                pendingIncomingTransactions: fixture.pendingIncomingTransactions,
                transactions: fixture.transactions,
              },
            },
          },
        };
      }),
    );
  },
  'settings:csv-error': (op) =>
    op.operationName === 'ExportCsvSetting'
      ? throwError(() => new Error('CSV export failed'))
      : null,
  'settings:api-revoke-error': (op) => {
    if (op.operationName === 'apiKeys') {
      return of({
        data: {
          me: {
            __typename: 'User',
            id: 'fixture-apikey-user',
            apiKeys: [
              {
                __typename: 'ApiKey',
                id: 'fixture-apikey-1',
                name: 'Shop',
                createdAt: 1700000000,
                revoked: false,
                expired: false,
                lastUsedAt: null,
                expiresAt: null,
                scopes: ['READ', 'RECEIVE'],
                readOnly: false,
              },
            ],
          },
        },
      });
    }
    if (op.operationName === 'apiKeyRevoke') {
      return of({
        errors: [{ message: 'Failed to revoke API key' }],
      });
    }
    return null;
  },
  'settings:notifications': (op) => {
    if (op.operationName === 'UnacknowledgedNotificationCount') {
      return of({
        data: {
          me: {
            __typename: 'User',
            id: 'fixture-notif-user',
            unacknowledgedStatefulNotificationsWithoutBulletinEnabledCount: 1,
          },
        },
      });
    }
    if (op.operationName === 'StatefulNotifications') {
      return of({
        data: {
          me: {
            __typename: 'User',
            id: 'fixture-notif-user',
            statefulNotificationsWithoutBulletinEnabled: {
              __typename: 'StatefulNotificationConnection',
              nodes: [
                {
                  __typename: 'StatefulNotification',
                  id: 'fixture-notif-1',
                  title: 'Security update',
                  body: 'Review your account security.',
                  createdAt: 1700000000,
                  acknowledgedAt: null,
                  bulletinEnabled: false,
                  dismissible: true,
                  icon: null,
                  action: {
                    __typename: 'OpenExternalLinkAction',
                    url: 'https://blink.sv',
                    label: 'Learn more',
                  },
                },
              ],
              edges: [
                {
                  __typename: 'StatefulNotificationEdge',
                  cursor: 'fixture-notif-1',
                  node: {
                    __typename: 'StatefulNotification',
                    id: 'fixture-notif-1',
                    title: 'Security update',
                    body: 'Review your account security.',
                    createdAt: 1700000000,
                    acknowledgedAt: null,
                    bulletinEnabled: false,
                    dismissible: true,
                    icon: null,
                    action: {
                      __typename: 'OpenExternalLinkAction',
                      url: 'https://blink.sv',
                      label: 'Learn more',
                    },
                  },
                },
              ],
              pageInfo: {
                __typename: 'PageInfo',
                hasNextPage: false,
                hasPreviousPage: false,
                startCursor: 'fixture-notif-1',
                endCursor: 'fixture-notif-1',
              },
            },
          },
        },
      });
    }
    if (op.operationName === 'statefulNotificationAcknowledge') {
      return of({
        data: {
          statefulNotificationAcknowledge: {
            __typename: 'StatefulNotificationAcknowledgePayload',
            notification: {
              __typename: 'StatefulNotification',
              id: 'fixture-notif-1',
              acknowledgedAt: Math.floor(Date.now() / 1000),
            },
          },
        },
      });
    }
    return null;
  },
  'settings:totp-enabled': (op, forward) => {
    if (op.operationName !== 'SettingsScreen') return null;
    return forward(op).pipe(
      map((result) => {
        const data = result.data as { me?: Record<string, unknown> } | undefined;
        if (!data?.me) return result;
        return {
          ...result,
          data: { ...data, me: { ...data.me, totpEnabled: true } },
        };
      }),
    );
  },
  'settings:totp-mandatory': (op, forward) => {
    if (op.operationName !== 'SettingsScreen') return null;
    return forward(op).pipe(
      map((result) => {
        const data = result.data as { me?: Record<string, unknown> } | undefined;
        if (!data?.me) return result;
        return {
          ...result,
          data: { ...data, me: { ...data.me, totpEnabled: true } },
        };
      }),
    );
  },
  'settings:unverified-email': (op, forward) => {
    if (op.operationName === 'userEmailRegistrationInitiate') {
      return of({
        data: {
          userEmailRegistrationInitiate: {
            __typename: 'UserEmailRegistrationInitiatePayload',
            emailRegistrationId: 'fixture-email-reg-1',
            errors: [],
            me: {
              __typename: 'User',
              id: 'fixture-user-1',
              email: {
                __typename: 'Email',
                address: 'unverified@blink.sv',
                verified: false,
              },
            },
          },
        },
      });
    }
    if (op.operationName !== 'SettingsScreen') return null;
    return forward(op).pipe(
      map((result) => {
        const data = result.data as { me?: Record<string, unknown> } | undefined;
        if (!data?.me) return result;
        return {
          ...result,
          data: {
            ...data,
            me: {
              ...data.me,
              email: { __typename: 'Email', address: 'unverified@blink.sv', verified: false },
            },
          },
        };
      }),
    );
  },
  'settings:unverified-email-totp': (op, forward) => {
    if (op.operationName !== 'SettingsScreen') return null;
    return forward(op).pipe(
      map((result) => {
        const data = result.data as { me?: Record<string, unknown> } | undefined;
        if (!data?.me) return result;
        return {
          ...result,
          data: {
            ...data,
            me: {
              ...data.me,
              totpEnabled: true,
              email: { __typename: 'Email', address: 'unverified@blink.sv', verified: false },
            },
          },
        };
      }),
    );
  },
  'settings:no-phone': (op, forward) => {
    if (op.operationName !== 'SettingsScreen') return null;
    return forward(op).pipe(
      map((result) => {
        const data = result.data as { me?: Record<string, unknown> } | undefined;
        if (!data?.me) return result;
        return {
          ...result,
          data: {
            ...data,
            me: {
              ...data.me,
              phone: null,
              email: { __typename: 'Email', address: 'hal@finney.org', verified: true },
            },
          },
        };
      }),
    );
  },
  'settings:verified-email-phone': (() => {
    let emailDeleted = false;
    let phoneDeleted = false;
    let lastUserId = 'fixture-user-1';
    return (op: ApolloLink.Operation, forward: ApolloLink.ForwardFunction) => {
      if (op.operationName === 'userEmailDelete') {
        emailDeleted = true;
        return of({
          data: {
            userEmailDelete: {
              __typename: 'UserEmailDeletePayload',
              errors: [],
              me: {
                __typename: 'User',
                id: lastUserId,
                phone: phoneDeleted ? null : '+50366667777',
                totpEnabled: false,
                email: { __typename: 'Email', address: null, verified: false },
              },
            },
          },
        });
      }
      if (op.operationName === 'userPhoneDelete') {
        phoneDeleted = true;
        return of({
          data: {
            userPhoneDelete: {
              __typename: 'UserPhoneDeletePayload',
              errors: [],
              me: {
                __typename: 'User',
                id: lastUserId,
                phone: null,
                totpEnabled: false,
                email: emailDeleted
                  ? { __typename: 'Email', address: null, verified: false }
                  : { __typename: 'Email', address: 'verified@blink.sv', verified: true },
              },
            },
          },
        });
      }
      if (op.operationName !== 'SettingsScreen') return null;
      return forward(op).pipe(
        map((result) => {
          const data = result.data as { me?: Record<string, unknown> } | undefined;
          if (!data?.me) return result;
          if (typeof data.me.id === 'string') lastUserId = data.me.id;
          return {
            ...result,
            data: {
              ...data,
              me: {
                ...data.me,
                phone: phoneDeleted ? null : '+50366667777',
                email: emailDeleted
                  ? { __typename: 'Email', address: null, verified: false }
                  : { __typename: 'Email', address: 'verified@blink.sv', verified: true },
              },
            },
          };
        }),
      );
    };
  })(),
  'map:submit-ok': (op) =>
    op.operationName === 'btcMapPlaceSubmit'
      ? of({
          data: {
            btcMapPlaceSubmit: {
              __typename: 'BtcMapPlacePayload',
              errors: [],
              place: { __typename: 'BtcMapPlace', id: 'fixture-place-1' },
            },
          },
        })
      : null,
  'map:submit-fail-once': (op) => {
    if (op.operationName !== 'btcMapPlaceSubmit') return null;
    if (btcMapSubmitFails < 5) {
      btcMapSubmitFails += 1;
      return networkError();
    }
    return of({
      data: {
        btcMapPlaceSubmit: {
          __typename: 'BtcMapPlacePayload',
          errors: [],
          place: { __typename: 'BtcMapPlace', id: 'fixture-place-1' },
        },
      },
    });
  },
  'send:username-outage': (op) =>
    USERNAME_LOOKUP_OPS.has(op.operationName ?? '') ? networkError() : null,
  'account:migration-pending-deposit': (op) => {
    if (op.operationName !== 'migrationPendingDeposits') return null;
    const nowSec = Math.floor(Date.now() / 1000);
    return of({
      data: {
        me: {
          __typename: 'User',
          id: 'fixture-user-1',
          defaultAccount: {
            __typename: 'ConsumerAccount',
            id: 'fixture-account-1',
            pendingIncomingTransactions: [
              {
                __typename: 'Transaction',
                id: 'fixture-pending-deposit-1',
                direction: 'RECEIVE',
                status: 'PENDING',
                memo: null,
                createdAt: nowSec - 60,
                settlementAmount: 25000,
                settlementFee: 0,
                settlementDisplayFee: '0',
                settlementCurrency: 'BTC',
                settlementDisplayAmount: '25.00',
                settlementDisplayCurrency: 'USD',
                settlementPrice: {
                  __typename: 'PriceOfOneSettlementMinorUnitInDisplayMinorUnit',
                  base: 100000,
                  offset: 6,
                  currencyUnit: 'USDCENT',
                  formattedAmount: '0.1',
                },
                initiationVia: {
                  __typename: 'InitiationViaOnChain',
                  address: 'bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080',
                },
                settlementVia: {
                  __typename: 'SettlementViaOnChain',
                  transactionHash: 'a'.repeat(64),
                  arrivalInMempoolEstimatedAt: nowSec - 60,
                },
              },
            ],
          },
        },
      },
    });
  },
  'account:migration-gate-error': (op) => {
    if (op.operationName !== 'migrationPendingDeposits') return null;
    return networkError();
  },
  'transactions:loading': (op) => {
    if (op.operationName === 'transactionListForDefaultAccount') return NEVER;
    return null;
  },
  'tx:onchain-broadcast': (op, forward) => {
    if (op.operationName !== 'transactionListForDefaultAccount') return null;
    const isRefetch = onchainBroadcastFetches > 0;
    onchainBroadcastFetches += 1;
    const nowSec = Math.floor(Date.now() / 1000);
    const tx = {
      __typename: 'Transaction',
      id: 'fixture-tx-onchain-broadcast',
      direction: 'SEND',
      status: isRefetch ? 'SUCCESS' : 'PENDING',
      memo: 'OnChain queued send',
      createdAt: nowSec - 10,
      settlementAmount: -1000,
      settlementFee: 50,
      settlementDisplayFee: '0.05',
      settlementCurrency: 'BTC',
      settlementDisplayAmount: '-1.00',
      settlementDisplayCurrency: 'USD',
      settlementPrice: {
        __typename: 'PriceOfOneSettlementMinorUnitInDisplayMinorUnit',
        base: 100000,
        offset: 6,
        currencyUnit: 'USDCENT',
        formattedAmount: '0.1',
      },
      initiationVia: {
        __typename: 'InitiationViaOnChain',
        address: 'bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080',
      },
      settlementVia: {
        __typename: 'SettlementViaOnChain',
        transactionHash: isRefetch
          ? '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b'
          : null,
        vout: isRefetch ? 0 : null,
        arrivalInMempoolEstimatedAt: null,
      },
    };
    return forward(op).pipe(
      map((result) => {
        const data = result.data as
          | { me?: { defaultAccount?: Record<string, unknown> } & Record<string, unknown> }
          | undefined;
        if (!data?.me?.defaultAccount) return result;
        return {
          ...result,
          data: {
            ...data,
            me: {
              ...data.me,
              defaultAccount: {
                ...data.me.defaultAccount,
                pendingIncomingTransactions: [],
                transactions: {
                  __typename: 'TransactionConnection',
                  edges: [{ __typename: 'TransactionEdge', cursor: tx.id, node: tx }],
                  pageInfo: {
                    __typename: 'PageInfo',
                    hasNextPage: false,
                    hasPreviousPage: false,
                    startCursor: tx.id,
                    endCursor: tx.id,
                  },
                },
              },
            },
          },
        };
      }),
    );
  },
  'security:login-method-code-invalid': (op) => {
    if (op.operationName !== 'userEmailRegistrationInitiate') return null;
    const input = (op.variables as { input?: { totpCode?: string } } | undefined)?.input;
    const hasTotpCode = Boolean(input?.totpCode);
    return of({
      data: {
        userEmailRegistrationInitiate: {
          __typename: 'UserEmailRegistrationInitiatePayload',
          emailRegistrationId: null,
          errors: [
            {
              __typename: 'GraphQLApplicationError',
              code: hasTotpCode ? 'TOTP_CODE_INVALID' : 'TOTP_CODE_REQUIRED',
              message: hasTotpCode ? 'Invalid TOTP code' : 'TOTP code required',
            },
          ],
          me: null,
        },
      },
    });
  },
  'security:totp-delete-mandatory': (op, forward) => {
    if (op.operationName === 'userTotpDelete') {
      return of({
        data: {
          userTotpDelete: {
            __typename: 'UserTotpDeletePayload',
            errors: [
              {
                __typename: 'GraphQLApplicationError',
                code: 'TOTP_REMOVAL_BALANCE_TOO_HIGH',
                message: 'Balance too high',
              },
            ],
            me: null,
          },
        },
      });
    }
    if (op.operationName !== 'SettingsScreen') return null;
    return forward(op).pipe(
      map((result) => {
        const data = result.data as { me?: Record<string, unknown> } | undefined;
        if (!data?.me) return result;
        return { ...result, data: { ...data, me: { ...data.me, totpEnabled: true } } };
      }),
    );
  },
  'onboarding:totp-validate': (op, forward) => {
    if (op.operationName === 'userTotpRegistrationValidate') {
      totpValidatedInSession = true;
      return of({
        data: {
          userTotpRegistrationValidate: {
            __typename: 'UserTotpRegistrationValidatePayload',
            errors: [],
            me: {
              __typename: 'User',
              id: 'fixture-user-1',
              totpEnabled: true,
              phone: '+50366667777',
              email: null,
            },
          },
        },
      });
    }
    if (op.operationName === 'SettingsScreen' && totpValidatedInSession) {
      return forward(op).pipe(
        map((result) => {
          const data = result.data as { me?: Record<string, unknown> } | undefined;
          if (!data?.me) return result;
          return { ...result, data: { ...data, me: { ...data.me, totpEnabled: true } } };
        }),
      );
    }
    return null;
  },
  'home:update-available': mobileUpdateOverride(999999, 1),
  'home:update-required': mobileUpdateOverride(1, 999999),
  'home:bulletin': (op) => {
    if (op.operationName === 'Bulletins') {
      return of({
        data: {
          me: {
            __typename: 'User',
            id: 'fixture-bulletin-user',
            unacknowledgedStatefulNotificationsWithBulletinEnabled: {
              __typename: 'StatefulNotificationConnection',
              edges: [
                {
                  __typename: 'StatefulNotificationEdge',
                  cursor: 'fixture-bulletin-1',
                  node: {
                    __typename: 'StatefulNotification',
                    id: 'fixture-bulletin-1',
                    title: 'Welcome to Blink',
                    body: 'Check out what is new in Blink.',
                    createdAt: 1700000000,
                    acknowledgedAt: null,
                    bulletinEnabled: true,
                    dismissible: true,
                    icon: null,
                    action: {
                      __typename: 'OpenDeepLinkAction',
                      deepLink: '/home',
                      label: 'Learn more',
                    },
                  },
                },
              ],
              pageInfo: {
                __typename: 'PageInfo',
                hasNextPage: false,
                hasPreviousPage: false,
                startCursor: 'fixture-bulletin-1',
                endCursor: 'fixture-bulletin-1',
              },
            },
          },
        },
      });
    }
    if (op.operationName === 'statefulNotificationAcknowledge') {
      return of({
        data: {
          statefulNotificationAcknowledge: {
            __typename: 'StatefulNotificationAcknowledgePayload',
            notification: {
              __typename: 'StatefulNotification',
              id: 'fixture-bulletin-1',
              acknowledgedAt: Math.floor(Date.now() / 1000),
            },
          },
        },
      });
    }
    return null;
  },
  'home:pending-receive': (op, forward) => {
    if (op.operationName !== 'homeAuthed') return null;
    return forward(op).pipe(
      map((result) => {
        const data = result.data as
          | {
              me?: {
                defaultAccount?: Record<string, unknown>;
              } & Record<string, unknown>;
            }
          | undefined;
        if (!data?.me?.defaultAccount) return result;
        const [basePending] = buildFixtureTransactionList().pendingIncomingTransactions;
        return {
          ...result,
          data: {
            ...data,
            me: {
              ...data.me,
              defaultAccount: {
                ...data.me.defaultAccount,
                pendingIncomingTransactions: [
                  {
                    ...basePending,
                    settlementAmount: 1000,
                    settlementCurrency: 'USD',
                    settlementDisplayAmount: '10.00',
                    settlementDisplayCurrency: 'USD',
                  },
                ],
              },
            },
          },
        };
      }),
    );
  },
  'home:wallet-count': (op, forward) => {
    if (op.operationName !== 'homeAuthed') return null;
    return forward(op).pipe(
      map((result) => {
        const data = result.data as
          | {
              me?: { defaultAccount?: { wallets?: unknown[] } & Record<string, unknown> } & Record<
                string,
                unknown
              >;
            }
          | undefined;
        const wallets = data?.me?.defaultAccount?.wallets;
        if (!data?.me?.defaultAccount || !Array.isArray(wallets) || wallets.length < 2) {
          return result;
        }
        return {
          ...result,
          data: {
            ...data,
            me: {
              ...data.me,
              defaultAccount: {
                ...data.me.defaultAccount,
                wallets: wallets.slice(0, 1),
              },
            },
          },
        };
      }),
    );
  },
  'onboarding:phone-too-many-requests': (op) => {
    const name = op.operationName ?? '';
    if (name === 'captchaRequestAuthCode' || name === 'userPhoneRegistrationInitiate') {
      return of({
        data: {
          [name]: {
            __typename: 'SuccessPayload',
            success: false,
            errors: [
              {
                __typename: 'GraphQLApplicationError',
                code: 'TOO_MANY_REQUEST',
                message: 'Too many requests',
              },
            ],
          },
        },
      });
    }
    return null;
  },
  'onboarding:phone-code-pending': (op) => {
    const name = op.operationName ?? '';
    if (name === 'captchaRequestAuthCode' || name === 'userPhoneRegistrationInitiate') {
      return of({ data: { [name]: { __typename: 'SuccessPayload', success: true, errors: [] } } });
    }
    if (
      name === 'userLogin' ||
      name === 'userLoginUpgrade' ||
      name === 'userPhoneRegistrationValidate'
    ) {
      return new Observable(() => {});
    }
    return null;
  },
  'onboarding:phone-code-invalid': (op) => {
    const name = op.operationName ?? '';
    if (name === 'captchaRequestAuthCode' || name === 'userPhoneRegistrationInitiate') {
      return of({ data: { [name]: { __typename: 'SuccessPayload', success: true, errors: [] } } });
    }
    if (name === 'userLogin' || name === 'userPhoneRegistrationValidate') {
      return of({
        data: {
          [name]: {
            ...loginPayload(name),
            authToken: null,
            totpRequired: false,
            errors: [
              {
                __typename: 'GraphQLApplicationError',
                code: 'PHONE_CODE_ERROR',
                message: 'Invalid code',
              },
            ],
          },
        },
      });
    }
    return null;
  },
  'onboarding:phone-too-many-attempts': (op) => {
    const name = op.operationName ?? '';
    if (name === 'captchaRequestAuthCode' || name === 'userPhoneRegistrationInitiate') {
      return of({ data: { [name]: { __typename: 'SuccessPayload', success: true, errors: [] } } });
    }
    if (name === 'userLogin' || name === 'userPhoneRegistrationValidate') {
      return of({
        data: {
          [name]: {
            ...loginPayload(name),
            authToken: null,
            totpRequired: false,
            errors: [
              {
                __typename: 'GraphQLApplicationError',
                code: 'TOO_MANY_REQUEST',
                message: 'Too many attempts',
              },
            ],
          },
        },
      });
    }
    return null;
  },
  'onboarding:phone-not-allowed': (op) => {
    const name = op.operationName ?? '';
    if (name === 'captchaRequestAuthCode' || name === 'userPhoneRegistrationInitiate') {
      return of({ data: { [name]: { __typename: 'SuccessPayload', success: true, errors: [] } } });
    }
    if (name === 'userLogin' || name === 'userPhoneRegistrationValidate') {
      return of({
        data: {
          [name]: {
            ...loginPayload(name),
            authToken: null,
            totpRequired: false,
            errors: [
              {
                __typename: 'GraphQLApplicationError',
                code: 'PHONE_NOT_ALLOWED_TO_ONBOARD_ERROR',
                message: 'Phone not allowed',
              },
            ],
          },
        },
      });
    }
    return null;
  },
  'onboarding:phone-2fa': (op, forward) => {
    const name = op.operationName ?? '';
    if (name === 'captchaRequestAuthCode' || name === 'userPhoneRegistrationInitiate') {
      return of({ data: { [name]: { __typename: 'SuccessPayload', success: true, errors: [] } } });
    }
    if (name === 'userLogin' || name === 'userPhoneRegistrationValidate') {
      return of({
        data: {
          [name]: {
            ...loginPayload(name),
            authToken: 'dev-totp-token',
            totpRequired: true,
            errors: [],
          },
        },
      });
    }
    return withoutMadeUpToken('dev-totp-token')(op, forward);
  },
  'onboarding:email-login-ok': withoutMadeUpToken('fixture-email-auth-token'),
  /** Both made-up profiles hold the one session the app has, so removing one must not end it. */
  'account:profiles-multi': (op) =>
    op.operationName === 'userLogout'
      ? of({ data: { userLogout: { __typename: 'SuccessPayload', success: true } } })
      : null,
  'onboarding:kyc-processing': (op) =>
    op.operationName === 'fullOnboardingScreen'
      ? of({
          data: {
            me: {
              __typename: 'User',
              id: 'dev-user',
              defaultAccount: {
                __typename: 'ConsumerAccount',
                id: 'dev-account',
                onboardingStatus: 'PROCESSING',
              },
            },
          },
        })
      : null,
  'onboarding:kyc-declined': (op) =>
    op.operationName === 'fullOnboardingScreen'
      ? of({
          data: {
            me: {
              __typename: 'User',
              id: 'dev-user',
              defaultAccount: {
                __typename: 'ConsumerAccount',
                id: 'dev-account',
                onboardingStatus: 'DECLINED',
              },
            },
          },
        })
      : null,
  'onboarding:phone-already-exists': (op) =>
    op.operationName === 'userLoginUpgrade'
      ? of({
          data: {
            userLoginUpgrade: {
              __typename: 'UpgradePayload',
              errors: [
                {
                  __typename: 'GraphQLApplicationError',
                  code: 'PHONE_ACCOUNT_ALREADY_EXISTS_ERROR',
                  message: 'Phone account already exists',
                },
              ],
              success: false,
              authToken: null,
            },
          },
        })
      : null,
  'onboarding:kyc-start-fail': (op) =>
    op.operationName === 'kycFlowStart' ? networkError() : null,
  'onboarding:unsupported-country': (op) =>
    op.operationName === 'supportedCountries'
      ? of({
          data: {
            globals: {
              __typename: 'Globals',
              supportedCountries: [
                {
                  __typename: 'Country',
                  id: 'US',
                  supportedAuthChannels: ['SMS'],
                },
                {
                  __typename: 'Country',
                  id: 'SV',
                  supportedAuthChannels: ['SMS'],
                },
                {
                  __typename: 'Country',
                  id: 'DE',
                  supportedAuthChannels: [],
                },
              ],
            },
          },
        })
      : null,
  'account:close-error': (op) =>
    op.operationName === 'accountDelete'
      ? of({
          data: {
            accountDelete: {
              __typename: 'AccountDeletePayload',
              success: false,
              errors: [
                {
                  __typename: 'GraphQLApplicationError',
                  code: 'ACCOUNT_CLOSE_FAILED',
                  message: 'Account close failed',
                },
              ],
            },
          },
        })
      : null,
  'migration:address-error': (op) => (op.operationName === 'addressScreen' ? networkError() : null),
  'send:phone-recipient': (op) =>
    op.operationName === 'accountDefaultWallet'
      ? of({
          data: {
            accountDefaultWallet: {
              __typename: 'PublicWallet',
              id: 'fixture-phone-wallet-1',
              walletCurrency: 'BTC',
            },
          },
        })
      : null,
  'onboarding:email-verify-ok': (op) => {
    if (op.operationName === 'userEmailRegistrationInitiate') {
      return of({
        data: {
          userEmailRegistrationInitiate: {
            __typename: 'UserEmailRegistrationInitiatePayload',
            emailRegistrationId: 'fixture-email-reg-1',
            errors: [],
            me: {
              __typename: 'User',
              id: 'fixture-user-1',
              email: {
                __typename: 'Email',
                address: 'hal@finney.org',
                verified: false,
              },
            },
          },
        },
      });
    }
    if (op.operationName === 'userEmailRegistrationValidate') {
      return of({
        data: {
          userEmailRegistrationValidate: {
            __typename: 'UserEmailRegistrationValidatePayload',
            errors: [],
            me: {
              __typename: 'User',
              id: 'fixture-user-1',
              email: {
                __typename: 'Email',
                address: 'hal@finney.org',
                verified: true,
              },
            },
          },
        },
      });
    }
    return null;
  },
  'send:lnurl:comment': (op) =>
    op.operationName === 'lnInvoiceFeeProbe'
      ? of({
          data: {
            lnInvoiceFeeProbe: {
              __typename: 'SatAmountPayload',
              amount: 0,
              errors: [],
            },
          },
        })
      : null,
};

export const isDevScenarioAvailable = (instanceId: string): boolean =>
  __DEV__ && (instanceId === 'Staging' || instanceId === 'Local');

const FIXTURE_USER_ID = 'fixture-user-1';
const FIXTURE_ACCOUNT_ID = 'fixture-account-1';

type LoggedInUser = { me?: { id: string; defaultAccount?: { id: string } | null } | null };

/** `parse`, not `gql`: codegen writes a hook for every `gql` query, and no screen uses this. */
const LOGGED_IN_USER = parse('query devScenarioUser { me { id defaultAccount { id } } }');

/**
 * Gives a scenario's made-up user the ids of the one logged in. The cache holds one `me`:
 * under an id of its own, the scenario's user and the real one replaced each other with
 * every query, and a card screen that lost its card that way closed itself.
 */
const asLoggedInUser = (
  answer: Observable<ApolloLink.Result>,
  client: ApolloClient,
): Observable<ApolloLink.Result> =>
  answer.pipe(
    concatMap((result) => {
      const text = JSON.stringify(result);
      if (!text.includes(FIXTURE_USER_ID)) return of(result);
      return from(client.query<LoggedInUser>({ query: LOGGED_IN_USER })).pipe(
        map(({ data }) => {
          if (!data?.me) return result;
          const { id, defaultAccount } = data.me;
          return JSON.parse(
            text
              .replaceAll(FIXTURE_USER_ID, id)
              .replaceAll(FIXTURE_ACCOUNT_ID, defaultAccount?.id ?? FIXTURE_ACCOUNT_ID),
          ) as ApolloLink.Result;
        }),
        catchError(() => of(result)),
      );
    }),
  );

const createDevScenarioLink = (): ApolloLink =>
  new ApolloLink((operation, forward) => {
    const answer = answerScenario(operation, forward);
    return getDevScenario() ? asLoggedInUser(answer, operation.client) : answer;
  });

const answerScenario = (
  operation: ApolloLink.Operation,
  forward: ApolloLink.ForwardFunction,
): Observable<ApolloLink.Result> => {
  const key = getDevScenario();
  if (key !== 'tx:onchain-broadcast') onchainBroadcastFetches = 0;
  if (key !== 'map:submit-fail-once') btcMapSubmitFails = 0;
  if (!key) return forward(operation);
  if (
    key.startsWith('send:onchain-fee:') ||
    key.startsWith('send:outcome:') ||
    key.startsWith('send:payment-')
  ) {
    const amount = key.startsWith('send:onchain-fee:')
      ? Number(key.slice('send:onchain-fee:'.length)) || 500
      : 10;
    if (operation.operationName === 'onChainTxFee') {
      return of({
        data: { onChainTxFee: { __typename: 'OnChainTxFee', amount } },
      });
    }
    if (operation.operationName === 'onChainTxFeeBySpeed') {
      return of({
        data: {
          fast: { __typename: 'OnChainTxFee', amount },
          medium: { __typename: 'OnChainTxFee', amount },
          slow: { __typename: 'OnChainTxFee', amount },
        },
      });
    }
  }
  if (
    (key.startsWith('account:wind-down:') || key === 'account:migration-pending-deposit-gated') &&
    operation.operationName === 'windDown'
  ) {
    const now = Math.floor(Date.now() / 1000);
    const isTrial = key.includes('trial');
    const status =
      key.includes('gated-closed') || key === 'account:migration-pending-deposit-gated'
        ? 'GATED_CLOSED'
        : key.includes('receive-disabled')
          ? 'RECEIVE_DISABLED'
          : 'PRE_CUTOFF';
    return of({
      data: {
        windDown: {
          __typename: 'AccountWindDown',
          status,
          reason: isTrial ? 'LEVEL_ZERO' : 'REGION',
          receiveDisabledAt: now + 86_400 * 7,
          finalDeadline: now + 86_400 * 30,
          gateArmsAt: now + 86_400 * 30,
          timezone: 'UTC',
        },
      },
    });
  }
  if (
    key === 'send:low-daily-limit' &&
    (operation.operationName === 'sendBitcoinDetailsScreen' ||
      SEND_LIMIT_OPS.has(operation.operationName ?? ''))
  ) {
    return forward(operation).pipe(
      map((result) => {
        const me = result.data?.me as
          | {
              defaultAccount?: {
                limits?: {
                  internalSend?: { remainingLimit?: number | null }[];
                  withdrawal?: { remainingLimit?: number | null }[];
                };
              };
            }
          | undefined;
        const limits = me?.defaultAccount?.limits;
        if (!limits) return result;
        const cap = (arr?: { remainingLimit?: number | null }[]) =>
          arr?.map((item) => ({ ...item, remainingLimit: 500 }));
        return {
          ...result,
          data: {
            ...result.data,
            me: {
              ...me,
              defaultAccount: {
                ...me?.defaultAccount,
                limits: {
                  ...limits,
                  internalSend: cap(limits.internalSend),
                  withdrawal: cap(limits.withdrawal),
                },
              },
            },
          },
        };
      }),
    );
  }
  const cardHandled = handleCardScenario(key, operation);
  if (cardHandled) return cardHandled;
  const handler =
    SCENARIOS[
      key === 'account:migration-pending-deposit-gated' ? 'account:migration-pending-deposit' : key
    ];
  const handled = handler?.(operation, forward);
  return handled ?? forward(operation);
};

export const devScenarioLinksFor = (instanceId: string): ApolloLink[] =>
  isDevScenarioAvailable(instanceId) ? [createDevScenarioLink()] : [];
