import { ApolloLink } from '@apollo/client';
import { getDevScenario } from '@app/config/dev-scenario';
import { map, Observable, of } from 'rxjs';
import { handleCardScenario } from './dev-scenario-card';
import { buildFixtureTransactionList } from './dev-scenario-transactions';

type ScenarioHandler = (
  operation: ApolloLink.Operation,
  forward: ApolloLink.ForwardFunction,
) => Observable<ApolloLink.Result> | null;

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

const CONVERT_OPS: ReadonlySet<string> = new Set([
  'intraLedgerPaymentSend',
  'intraLedgerUsdPaymentSend',
]);

const SCENARIOS: Readonly<Record<string, ScenarioHandler>> = {
  'earn:empty-reward': quizClaimError('NOT_ENOUGH_BALANCE_FOR_QUIZ', 'Not enough balance for quiz'),
  'earn:telco-restricted': quizClaimError('INVALID_PHONE_FOR_QUIZ', 'Invalid phone for quiz'),
  'earn:claim-error': quizClaimError('CLAIM_FAILED', 'Claim failed'),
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
        },
      },
    });
  },
  'people:contact-tx-error': (op) =>
    op.operationName === 'transactionListForContact' ? networkError() : null,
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
    op.operationName === 'walletCsvTransactions' ? networkError() : null,
  'home:update-available': mobileUpdateOverride(999999, 1),
  'home:update-required': mobileUpdateOverride(999999, 999999),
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
        if (!Array.isArray(wallets) || wallets.length < 2) return result;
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
};

export const isDevScenarioAvailable = (instanceId: string): boolean =>
  __DEV__ && (instanceId === 'Staging' || instanceId === 'Local');

const createDevScenarioLink = (): ApolloLink =>
  new ApolloLink((operation, forward) => {
    const key = getDevScenario();
    if (!key) return forward(operation);
    const cardHandled = handleCardScenario(key, operation);
    if (cardHandled) return cardHandled;
    const handler = SCENARIOS[key];
    const handled = handler?.(operation, forward);
    return handled ?? forward(operation);
  });

export const devScenarioLinksFor = (instanceId: string): ApolloLink[] =>
  isDevScenarioAvailable(instanceId) ? [createDevScenarioLink()] : [];
