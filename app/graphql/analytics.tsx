import { gql } from '@apollo/client';
import { useAnalyticsQuery } from '@app/graphql/generated';
import { useAppConfig } from '@app/hooks';
import {
  getAnalytics,
  setUserId,
  setUserProperties,
  setUserProperty,
} from '@react-native-firebase/analytics';
import { useEffect } from 'react';

import { useIsAuthed } from './is-authed-context';
import { useLevel } from './level-context';

gql`
  query analytics {
    me {
      username
      id
    }
    globals {
      network
    }
  }
`;

export const AnalyticsContainer = () => {
  const isAuthed = useIsAuthed();
  const level = useLevel();
  const {
    appConfig: {
      blinkInstance: { name: blinkInstanceName },
    },
  } = useAppConfig();

  const { data } = useAnalyticsQuery({
    skip: !isAuthed,
    fetchPolicy: 'cache-first',
  });

  useEffect(() => {
    setUserProperty(getAnalytics(), 'hasUsername', data?.me?.username ? 'true' : 'false');
  }, [data?.me?.username]);

  useEffect(() => {
    if (data?.me?.id) {
      setUserId(getAnalytics(), data?.me?.id);
    }
  }, [data?.me?.id]);

  useEffect(() => {
    if (data?.globals?.network) {
      setUserProperties(getAnalytics(), { network: data.globals.network });
    }
  }, [data?.globals?.network]);

  useEffect(() => {
    setUserProperty(getAnalytics(), 'accountLevel', level.currentLevel);
  }, [level]);

  useEffect(() => {
    setUserProperty(getAnalytics(), 'galoyInstance', blinkInstanceName);
  }, [blinkInstanceName]);

  return null;
};
