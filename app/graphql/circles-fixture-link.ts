import { ApolloLink } from '@apollo/client';
import { CirclesFixtureMode, getCirclesFixtureMode } from '@app/config/circles-fixture';
import { of } from 'rxjs';

const ACTIVE_WELCOME_PROFILE = {
  __typename: 'WelcomeProfile',
  allTimePoints: 50,
  allTimeRank: 12,
  innerCircleAllTimeCount: 5,
  innerCircleThisMonthCount: 2,
  outerCircleAllTimeCount: 12,
  outerCircleThisMonthCount: 3,
  thisMonthPoints: 20,
  thisMonthRank: 4,
} as const;

const QUIET_WELCOME_PROFILE = {
  __typename: 'WelcomeProfile',
  allTimePoints: 50,
  allTimeRank: 12,
  innerCircleAllTimeCount: 5,
  innerCircleThisMonthCount: 0,
  outerCircleAllTimeCount: 12,
  outerCircleThisMonthCount: 0,
  thisMonthPoints: 0,
  thisMonthRank: 12,
} as const;

export const isCirclesFixtureAvailable = (instanceId: string): boolean =>
  __DEV__ && (instanceId === 'Staging' || instanceId === 'Local');

const createCirclesFixtureLink = (): ApolloLink =>
  new ApolloLink((operation, forward) => {
    const mode = getCirclesFixtureMode();
    if (mode === CirclesFixtureMode.Off || operation.operationName !== 'Circles') {
      return forward(operation);
    }

    const welcomeProfile =
      mode === CirclesFixtureMode.Quiet ? QUIET_WELCOME_PROFILE : ACTIVE_WELCOME_PROFILE;

    return of({
      data: {
        me: {
          __typename: 'User',
          id: 'fixture-circles-user',
          defaultAccount: {
            __typename: 'ConsumerAccount',
            id: 'fixture-circles-account',
            welcomeProfile,
          },
        },
      },
    });
  });

export const circlesFixtureLinksFor = (instanceId: string): ApolloLink[] =>
  isCirclesFixtureAvailable(instanceId) ? [createCirclesFixtureLink()] : [];
