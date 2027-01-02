import { getDevScenario, setDevScenario } from '@app/config/dev-scenario';
import { useFeatureFlags } from '@app/config/feature-flags-context';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import {
  useMigrationCheckpoint,
  useSelfCustodialDisabled,
} from '@app/screens/account-migration/hooks';
import { useMigrationLock } from '@app/screens/account-migration/hooks/use-migration-lock';
import { resolveCommitPointRoute } from '@app/screens/account-migration/utils/migration-checkpoint-storage';
import {
  overdueReceiveSupport,
  resolveAwaitedReceiveAnswer,
} from '@app/screens/account-migration/utils/migration-receive-wait';
import { statusUnrecognisedSupport } from '@app/screens/account-migration/utils/server-migration-flow';
import { CommitPointRoute, MigrationSupportReason } from '@app/types/migration';
import { AccountType } from '@app/types/wallet';
import { toastShow } from '@app/utils/toast';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';
import { useEffect } from 'react';

/** The single dispatcher for every migration entry: the deeplink (blink://account-migration),
 *  the Settings row and the home bulletin all route here, so this is the one place that
 *  decides resume-vs-fresh. Enforcing the kill-switch here keeps any entry point from leaking
 *  a resume past the choke point. It replaces itself so it never stays in the stack. */
export const MigrationEntryScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeAccount, loading: registryLoading } = useAccountRegistry();
  const { loading, replaceToCheckpoint, isAtCommitPoint, isStartConfirmed, checkpointOwnerId } =
    useMigrationCheckpoint();
  const { flow, loading: lockLoading } = useMigrationLock();
  const { LL } = useI18nContext();
  const isSelfCustodialDisabled = useSelfCustodialDisabled();
  const { remoteConfigReady } = useFeatureFlags();

  const isSelfCustodialAccount = activeAccount?.type === AccountType.SelfCustodial;

  /** Only the commit point resumes (#4109): a flow left before it restarts at the gate, so
   *  reopening replays the whole thing from its first step instead of dropping the user
   *  into a backup screen they have no context for. The kill-switch outranks even that: a
   *  disabled stack falls through to the gate, which shows the unavailable screen.
   *
   *  And only on the server's word, read through the same rule the flow's steps follow.
   *  The checkpoint records which screen the device left off on, never whether that is
   *  still where the user belongs:
   *  - resume when the flow is open, or never started (the commit screen starts it, as a
   *    conversion that emptied the dollar balance returns here to do);
   *  - await the swap when the funds already moved and this device is finishing on its
   *    own: leave the flow alone. Resuming would ask the server to start a migration it
   *    already finished and hand the user to support; the gate would walk them into a new
   *    run that drops the figure the swap waits on;
   *  - hand over when the server answered with a phase this build does not know: asking
   *    again only gets it back, and the gate would walk the user into the same dead end;
   *  - anything else goes to the gate: a flow support cleared starts over there, and an
   *    unanswered read blocks there with a retry. */
  const commitPointRoute = resolveCommitPointRoute(flow, isStartConfirmed);
  const isCommitPointActive = !isSelfCustodialDisabled && isAtCommitPoint;
  const isResumeRoute = commitPointRoute === CommitPointRoute.Resume;
  const isAwaitSwapRoute = commitPointRoute === CommitPointRoute.AwaitSwap;
  const isHandOverRoute = commitPointRoute === CommitPointRoute.HandOver;
  const shouldResume = isCommitPointActive && isResumeRoute;
  const isAwaitingSwap = isCommitPointActive && isAwaitSwapRoute;
  const isHandedOver = isCommitPointActive && isHandOverRoute;

  useEffect(() => {
    /** Wait for the account list and the flag too, not just the checkpoint: an unhydrated
     *  registry reads as non-self-custodial (bouncing an SC user into the custodial gate),
     *  and an unresolved flag reads as enabled (slipping a resume past a disabled stack). */
    if (loading || registryLoading || lockLoading || !remoteConfigReady) return;

    /** This screen renders nothing, so leaving it goes back to wherever the entry came
     *  from, or home when there is nothing to go back to. */
    const leave = (): void => {
      if (navigation.canGoBack()) {
        navigation.goBack();
        return;
      }
      navigation.replace('Primary');
    };

    if (__DEV__) {
      const scenario = getDevScenario();
      if (
        scenario === 'migration:balances' ||
        scenario === 'migration:balances-complete' ||
        scenario === 'migration:balances-dollar'
      ) {
        navigation.replace('accountMigrationBalancesOverview');
        return;
      }
      if (scenario === 'migration:balances-deposit') {
        navigation.replace('accountMigrationBalancesOverview', { isDepositRefused: true });
        return;
      }
      if (scenario === 'migration:support-failed') {
        navigation.replace('accountMigrationContactSupport', {
          reason: MigrationSupportReason.TransferFailed,
        });
        return;
      }
      if (scenario === 'migration:support-retry') {
        setDevScenario(null);
        navigation.replace('accountMigrationContactSupport', {
          reason: MigrationSupportReason.StartRefused,
        });
        return;
      }
      if (scenario === 'migration:funds-on-way') {
        toastShow({ message: LL.AccountMigration.transferInProgress.body(), LL, type: 'warning' });
        leave();
        return;
      }
      if (scenario === 'migration:address-error') {
        navigation.replace('accountMigrationKeepReceiving');
        return;
      }
      if (
        scenario === 'migration:transfer-connection' ||
        scenario === 'migration:transfer-delayed' ||
        scenario === 'migration:transfer-clock' ||
        scenario === 'migration:transfer-close-retry'
      ) {
        navigation.replace('accountMigrationTransferringFunds', { isDepositChecked: true });
        return;
      }
    }

    if (isSelfCustodialAccount) {
      leave();
      return;
    }

    if (isAwaitingSwap) {
      /** Genuinely late funds go to support, anything sooner gets a notice: the step
       *  routing's rule, so a tap here and a tap on a step never disagree. */
      const answer = resolveAwaitedReceiveAnswer(LL);
      if (answer.kind === 'support') {
        navigation.replace(
          'accountMigrationContactSupport',
          overdueReceiveSupport(checkpointOwnerId),
        );
        return;
      }
      toastShow({ message: answer.message, LL, type: 'warning' });
      leave();
      return;
    }

    if (isHandedOver) {
      navigation.replace(
        'accountMigrationContactSupport',
        statusUnrecognisedSupport(checkpointOwnerId),
      );
      return;
    }

    if (shouldResume) {
      replaceToCheckpoint();
      return;
    }

    navigation.replace('accountMigrationStart');
  }, [
    loading,
    registryLoading,
    lockLoading,
    remoteConfigReady,
    isSelfCustodialAccount,
    isAwaitingSwap,
    isHandedOver,
    checkpointOwnerId,
    shouldResume,
    replaceToCheckpoint,
    navigation,
    LL,
  ]);

  return null;
};
