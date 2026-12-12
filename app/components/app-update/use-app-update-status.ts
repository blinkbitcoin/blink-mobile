import { gql } from '@apollo/client';
import { useDevScenario } from '@app/config/dev-scenario';
import { useRemoteConfig } from '@app/config/feature-flags-context';
import { useMobileUpdateQuery } from '@app/graphql/generated';
import { updateFallbackLinkFor, updateLinkFor } from '@app/utils/app-store-link';
import { useCallback, useEffect } from 'react';
import { Linking, Platform } from 'react-native';
import { getBuildNumber, getInstallerPackageNameSync } from 'react-native-device-info';

import { isUpdateAvailableOrRequired, resolveUpdatePrompt } from './app-update.logic';

gql`
  query mobileUpdate {
    mobileVersions {
      platform
      currentSupported
      minSupported
    }
  }
`;

const logLinkError = (err: unknown) =>
  // biome-ignore lint/suspicious/noConsole: deliberate diagnostic when the store link fails to open
  console.log({ err }, 'error app link on link');

/**
 * Whether this build is out of date, and the way to the store that updates it. The
 * supported builds are the app's own, so every account asks, self-custodial included.
 * The store pages come from the remote config, so a moved listing needs no release.
 */
export const useAppUpdateStatus = () => {
  const devScenario = useDevScenario();
  const { data, loading, refetch } = useMobileUpdateQuery({ fetchPolicy: 'no-cache' });
  const { appUpdateLinks } = useRemoteConfig();

  useEffect(() => {
    if (__DEV__ && devScenario?.startsWith('home:update')) {
      void refetch();
    }
  }, [devScenario, refetch]);

  const { available, required, minSupported, currentSupported } = isUpdateAvailableOrRequired({
    buildNumber: Number(getBuildNumber()),
    mobileVersions: data?.mobileVersions,
    OS: Platform.OS,
  });
  const prompt = resolveUpdatePrompt({ available, required });

  const openStore = useCallback(() => {
    const os = Platform.OS;
    const primary = updateLinkFor({
      os,
      installer: os === 'android' ? getInstallerPackageNameSync() : null,
      links: appUpdateLinks,
    });
    const fallback = updateFallbackLinkFor({ os, primary, links: appUpdateLinks });
    Linking.openURL(primary).catch((err) => {
      if (!fallback) return logLinkError(err);
      return Linking.openURL(fallback).catch(logLinkError);
    });
  }, [appUpdateLinks]);

  /** The server answered, or failed to: an error ends the loading too, and owes no
   *  prompt. */
  const isAnswered = Boolean(data) || !loading;

  return { prompt, isAnswered, minSupported, currentSupported, openStore };
};
