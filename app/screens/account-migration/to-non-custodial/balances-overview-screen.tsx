import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { DollarBalanceMigrationModal } from '@app/components/dollar-balance-migration-modal';
import { IconHero } from '@app/components/icon-hero';
import { RichText } from '@app/components/rich-text';
import { Screen } from '@app/components/screen';
import { WarningBanner } from '@app/components/warning-banner';
import { useDevScenario } from '@app/config/dev-scenario';
import { MigrationStatus } from '@app/graphql/generated';
import { useContactSupport } from '@app/hooks/use-contact-support';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { TranslationFunctions } from '@app/i18n/i18n-types';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { BalancePairCard } from '@app/screens/account-migration/balance-pair-card';
import {
  MigrationCheckpoint,
  useHardwareBackGuard,
  useMigrationBalancesPreview,
  useMigrationCheckpoint,
} from '@app/screens/account-migration/hooks';
import { useCustodialOwnerId } from '@app/screens/account-migration/hooks/use-custodial-owner-id';
import { useMigrationLnAddressTransfer } from '@app/screens/account-migration/hooks/use-migration-ln-address-transfer';
import { useMigrationStatus } from '@app/screens/account-migration/hooks/use-migration-status';
import { usePendingDepositHold } from '@app/screens/account-migration/hooks/use-pending-deposit-hold';
import { PendingDepositModal } from '@app/screens/account-migration/pending-deposit-modal';
import { resolveServerFlow } from '@app/screens/account-migration/utils/server-migration-flow';
import { armMigrationConversion } from '@app/screens/conversion-flow/drain-conversion';
import {
  MigrationLnAddressOutcome,
  MigrationSupportOrigin,
  MigrationSupportReason,
  ServerMigrationFlow,
} from '@app/types/migration';
import { reportError } from '@app/utils/error-logging';
import { StorageFailure, type StorageWriteResult } from '@app/utils/storage/storage-failure';
import { testProps } from '@app/utils/testProps';
import {
  type RouteProp,
  useFocusEffect,
  useIsFocused,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

type RetryMessageInput = {
  LL: TranslationFunctions;
  hasNetworkFailure: boolean;
  /** A server-backed read failed other than on the network (a GraphQL or an auth error). */
  hasServerDataError: boolean;
  /** The kind the checkpoint read failed with, null when that read is not what failed. */
  checkpointReadFailure: StorageFailure | null;
  /** The kind the commit-point write failed with, null when it did not fail at the store. */
  commitPointWriteFailure: StorageFailure | null;
};

/**
 * The line above the retry names the device only when the device is all that failed: any
 * network source failing alongside keeps the connection wording, since telling a user whose
 * request also dropped to free up space would send them looking in the wrong place (the
 * gate follows the same rule).
 *
 * Between the two storage sources, the answer the user can act on wins, as in the gate: a
 * full disk is named whichever side hit it, in that side's words. Otherwise the read leads,
 * since the write reads the record before replacing it and an unreadable store fails both;
 * a write can still fail on its own after a clean read, which is why a full disk on the
 * write is checked before the read's opaque failure rather than after it.
 *
 * A write turned away before it reached the store carries no kind: it waits on the owner
 * lookup, which is the network's.
 *
 * A server error gets the generic wording, as in the gate: it is neither the connection
 * nor the device, and naming either sends the user looking in the wrong place.
 */
const resolveRetryMessage = ({
  LL,
  hasNetworkFailure,
  hasServerDataError,
  checkpointReadFailure,
  commitPointWriteFailure,
}: RetryMessageInput): string => {
  const { storageUnavailable } = LL.AccountMigration;
  if (hasNetworkFailure) return LL.errors.network.connection();
  if (hasServerDataError) return LL.errors.generic();

  const isWriteOutOfSpace = commitPointWriteFailure === StorageFailure.OutOfSpace;
  if (isWriteOutOfSpace) return storageUnavailable.notSavedOutOfSpaceBody();

  const isReadOutOfSpace = checkpointReadFailure === StorageFailure.OutOfSpace;
  if (isReadOutOfSpace) return storageUnavailable.outOfSpaceBody();

  if (checkpointReadFailure !== null) return storageUnavailable.unreadableBody();
  if (commitPointWriteFailure !== null) return storageUnavailable.notSavedBody();

  return LL.errors.network.connection();
};

/**
 * The migration commit screen: the current and resulting balances plus the network fee,
 * rendered from the preview model. Landing here (not Approve) is the point of no return: it
 * declares the migration started; Approve then commits the transfer on the next screen.
 */
export const MigrationBalancesOverviewScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const LLOverview = LL.AccountMigration.balancesOverview;
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { params: routeParams } =
    useRoute<RouteProp<RootStackParamList, 'accountMigrationBalancesOverview'>>();

  const {
    checkpoint: storedCheckpoint,
    expectedReceiveSats: storedExpectedReceiveSats,
    isStartConfirmed: storedIsStartConfirmed,
    accountId: selfCustodialAccountId,
    loading: checkpointLoading,
    hasError: hasCheckpointError,
    storageFailure: checkpointStorageFailure,
    refetch: refetchCheckpoint,
    saveCheckpoint,
  } = useMigrationCheckpoint();
  /** The commit screen must never present unknown balances as zeros: until the preview
   *  is ready, its area holds a spinner and Approve stays off. */
  const preview = useMigrationBalancesPreview({
    provisionedAccountId: selfCustodialAccountId,
    isProvisionedAccountLoading: checkpointLoading,
  });
  const { openSupport } = useContactSupport();
  const isFocused = useIsFocused();

  /** The commit point has no return path: the gesture is disabled on the
   *  route, and the hardware back is swallowed here. */
  useHardwareBackGuard();

  /** A migration the server already reports as FAILED skips arming and the re-point and
   *  hands straight over to support. */
  const {
    status: migrationStatus,
    error: migrationStatusError,
    refetch: refetchMigrationStatus,
  } = useMigrationStatus();
  const isMigrationFailed = migrationStatus === MigrationStatus.Failed;
  /** Read through the lock's own rule, so this screen and the routing never disagree on
   *  what counts as the server's answer: a stale phase under a failed re-read is none. */
  const hasMigrationStatusError = Boolean(migrationStatusError);
  const serverFlow = resolveServerFlow(migrationStatus, hasMigrationStatusError);
  /** A phase this build does not know is an answer, but not one to start a run on: the
   *  start waits on it like on no answer, and the handover below takes the user to support. */
  const isServerFlowUnrecognised = serverFlow === ServerMigrationFlow.Unrecognised;
  const isServerFlowUnanswered = serverFlow === ServerMigrationFlow.Unanswered;
  /**
   * The start waits for this instance's first answer, not for every later read to be
   * current. Once a phase has answered, the save that may replace the figure is already
   * queued ahead of the start, and a re-read that fails afterwards must not flip the
   * start's skip: that cancels an accepted start in flight, and nothing fires it again.
   */
  const [hasPhaseAnswered, setHasPhaseAnswered] = useState(false);
  const isPhaseAnswered = !isServerFlowUnanswered && !isServerFlowUnrecognised;
  /** Latched while rendering, not in an effect: an effect would render once more with it unset. */
  if (isPhaseAnswered && !hasPhaseAnswered) setHasPhaseAnswered(true);
  const isPhaseAwaited = !isPhaseAnswered && !hasPhaseAnswered;

  /** Until the server starts a run, the figure is the preview's latest word rather than the
   *  first one saved: converting dollars from this screen changes the bitcoin it will send.
   *  An unanswered read keeps the stored figure, which is only the safe side of the two
   *  because the start above waits for the answer. */
  const isServerFlowNotStarted = serverFlow === ServerMigrationFlow.NotStarted;
  /**
   * Kept once this visit has seen it. The start then goes out from here, so the run the
   * server reports afterwards is this screen's own and its figure is still the preview's:
   * a confirming write held back by a missing owner or a full disk must not lose the flag
   * to a later read that answers in progress, or fails, or it binds the stale figure.
   * Nothing drains before that write lands (Approve waits on it), and once the record
   * holds the accepted start the flag no longer moves the figure.
   */
  const [hasSeenUnstartedFlow, setHasSeenUnstartedFlow] = useState(false);
  if (isServerFlowNotStarted && !hasSeenUnstartedFlow) setHasSeenUnstartedFlow(true);
  const isServerFlowUnstarted = isServerFlowNotStarted || hasSeenUnstartedFlow;
  const serverFlowUnstarted = isServerFlowUnstarted ? true : undefined;
  /** The figure the latest save carrying the flag recorded in this visit, so the disk holds
   *  the preview's figure rather than one stored before a dollar conversion. Null until one
   *  has landed. */
  const [unstartedFigureRecorded, setUnstartedFigureRecorded] = useState<number | null>(null);
  /** While the server reports the run not started, the start waits for that save as well
   *  as for the answer: an accepted start makes the stored figure the run's, and a save
   *  that never landed (no owner yet, or a full disk) would leave the old one to be bound,
   *  on this visit or on a relaunch that reads the run as already in progress. It waits for
   *  the save of the figure on screen now, not any earlier one: the figures are read again
   *  once a deposit clears, and the start must not bind the reading from before it. */
  const isUnstartedFigureRecorded =
    unstartedFigureRecorded !== null && unstartedFigureRecorded === preview.expectedReceiveSats;
  const isUnstartedFigureAwaited = isServerFlowUnstarted && !isUnstartedFigureRecorded;

  /** Read once at mount, and again each time the user comes back to this instance (from
   *  the support screen it hands over to): a read that failed at mount would otherwise
   *  never answer, and the start waits on it. A dollar conversion does not come back here:
   *  it re-enters through the entry screen onto a fresh instance, whose own mount reads. */
  const wasFocusedRef = useRef(isFocused);
  useEffect(() => {
    const isReturning = isFocused && !wasFocusedRef.current;
    wasFocusedRef.current = isFocused;
    if (isReturning) refetchMigrationStatus().catch(() => undefined);
  }, [isFocused, refetchMigrationStatus]);

  /** A remaining dollar balance goes to the in-app conversion first: the backend refuses a
   *  non-empty USD wallet and never converts it, so it is emptied before the start arms. */
  const hasDollarBalance = preview.hasDollarBalance;
  const goToDollarTransfer = useCallback(() => {
    armMigrationConversion();
    navigation.navigate('conversionDetails');
  }, [navigation]);
  const leaveFlow = useCallback(() => {
    navigation.reset({ index: 0, routes: [{ name: 'Primary' }] });
  }, [navigation]);

  /**
   * Landing here WITH figures declares the migration started server-side, which is what
   * makes this the point of no return: the lock then lives on the backend and survives a
   * reinstall, where the checkpoint below only remembers which screen to resume on. It
   * waits for the figures because a screen that cannot show what is being migrated has no
   * business claiming the user consented to migrating it.
   *
   * It waits for the server's phase too. The accepted start binds the receive figure for
   * the run (mergeCheckpoint), and only a save that knows the run has not started may
   * replace the one already stored: this screen is mounted afresh after a dollar
   * conversion, and a start that lands before that instance's phase read would bind the
   * figure from before the conversion, which the receive gate then reads as "nothing will
   * arrive" while the converted funds are still in transit (#4102). Held, the save that
   * may replace the figure is queued ahead of the one carrying the start.
   */
  const isMigrationStartHeld =
    !preview.isReady ||
    isMigrationFailed ||
    hasDollarBalance ||
    isPhaseAwaited ||
    isServerFlowUnrecognised ||
    isUnstartedFigureAwaited;
  /** A deposit still confirming holds the start too, see usePendingDepositHold. */
  const depositHold = usePendingDepositHold({
    isStartHeld: isMigrationStartHeld,
    isModalOutranked: hasDollarBalance,
    refreshFigures: preview.refresh,
    isUndrained: isServerFlowUnstarted || migrationStatus === MigrationStatus.InProgress,
    isCommitRefusedForDeposit: routeParams?.isDepositRefused === true,
    isServerFlowNotStarted,
    leaveFlow,
  });
  /** Taken once: a later refusal sets it again, which has to read as a change. */
  useEffect(() => {
    if (routeParams?.isDepositRefused) navigation.setParams({ isDepositRefused: undefined });
  }, [routeParams?.isDepositRefused, navigation]);
  const {
    migrationStart,
    figureRefreshes,
    receiveFigureRefreshed,
    isRefreshedFigureAwaited,
    recordRefreshedFigure,
  } = depositHold;

  const {
    ownerId,
    loading: isOwnerIdLoading,
    isSkipped: isOwnerIdSkipped,
    hasError: hasOwnerIdError,
    refetch: refetchOwnerId,
  } = useCustodialOwnerId();

  /** The re-point runs here, only once the start is confirmed so a rejected start never
   *  moves the address irreversibly. It needs the custodial session the completion swap
   *  discards, so this is the last place it can fire, and Approve waits on it. */
  const isLnRepointBlocked = !preview.isReady || !migrationStart.isStarted;
  const { outcome: lnAddressOutcome, retry: retryLnAddressTransfer } =
    useMigrationLnAddressTransfer({
      custodialAccountId: ownerId,
      selfCustodialAccountId,
      skip: isLnRepointBlocked,
    });

  /** Each kind earns a different answer below, so each is named where it is read rather
   *  than compared inline: the address moved, the server refused it, the device has no key
   *  for the account, the proof could not be built, or the network dropped the attempt. */
  const isLnAddressTransferred = lnAddressOutcome === MigrationLnAddressOutcome.Transferred;
  const isLnAddressRejected = lnAddressOutcome === MigrationLnAddressOutcome.Rejected;
  const isLnAddressAccountMissing = lnAddressOutcome === MigrationLnAddressOutcome.AccountMissing;
  const isLnAddressProofFailed = lnAddressOutcome === MigrationLnAddressOutcome.ProofFailed;
  const hasLnAddressConnectionIssue =
    lnAddressOutcome === MigrationLnAddressOutcome.ConnectionIssue;

  /** The checkpoint only remembers which screen to resume on — plus the preview's
   *  receive figure, which the transfer's receive gate needs and which is knowable only
   *  here, before the drain empties the balance the preview reads. Gated on focus so a
   *  background instance (this screen stays mounted under the completion screen) never
   *  re-saves the checkpoint the migration just cleared, and on ready figures so it is
   *  never recorded before the commit point exists. */
  const expectedReceiveSats = preview.expectedReceiveSats;
  /**
   * Watched, not fired and forgotten: the write refuses when the prior record cannot be
   * read, and this is the one step that cannot be taken back. Approving without it leaves
   * a drained account whose device remembers neither the commit point nor the figure the
   * receive gate waits on, so the button holds until the record lands.
   */
  const [isStepRecorded, setIsStepRecorded] = useState(false);
  const [isStartConfirmationRecorded, setIsStartConfirmationRecorded] = useState(false);
  /** The latest attempt's answer, kept whole so the retry below can say why it is there:
   *  a store that refused is not a connection that dropped. Null until the first attempt. */
  const [lastCommitPointWrite, setLastCommitPointWrite] = useState<StorageWriteResult | null>(null);
  const latestCommitPointWriteRef = useRef(0);
  const hasReportedOwnerlessWriteRef = useRef(false);
  /** The step is recorded as soon as the figures are ready, which can be before the server
   *  accepts the start (it waits on an emptied dollar balance, and can fail). The accepted
   *  start is written with it once it lands, the one thing that later tells a flow support
   *  cleared from one that never started, since the server reads not started for both. */
  const startConfirmation = migrationStart.isStarted ? true : undefined;
  /** What this focus already recorded: the figure, whether the write carried the accepted
   *  start and whether it said the server had not started the run, since a change to any
   *  of them is a new record to write. A landed write updates the very state that
   *  saveCheckpoint closes over, so without this the effect below would fire a second,
   *  identical write on the one screen where the disk is the thing in doubt. Cleared on
   *  blur so every focus still refreshes the record. */
  const commitPointWriteKey = [
    expectedReceiveSats,
    startConfirmation === true,
    serverFlowUnstarted === true,
    receiveFigureRefreshed === true,
    figureRefreshes,
  ].join(':');
  const recordedWriteKeyRef = useRef<string | null>(null);
  const recordCommitPoint = useCallback(async (): Promise<void> => {
    if (expectedReceiveSats === null) return;
    latestCommitPointWriteRef.current += 1;
    const writeId = latestCommitPointWriteRef.current;
    const writeResult = await saveCheckpoint(MigrationCheckpoint.BalancesOverview, {
      expectedReceiveSats,
      isStartConfirmed: startConfirmation,
      isServerFlowUnstarted: serverFlowUnstarted,
      isReceiveFigureRefreshed: receiveFigureRefreshed,
    });
    /** Latched, never unlatched: this runs again on every focus, figure change and retry,
     *  and a later failure cannot un-record a write that already landed. The confirmation
     *  latches apart, since a write without it can land first. */
    setIsStepRecorded((wasRecorded) => wasRecorded || writeResult.isSaved);
    if (startConfirmation) {
      setIsStartConfirmationRecorded((wasRecorded) => wasRecorded || writeResult.isSaved);
    }
    if (writeResult.isSaved) recordedWriteKeyRef.current = commitPointWriteKey;
    const isUnstartedFigureLanded = writeResult.isSaved && serverFlowUnstarted === true;
    if (isUnstartedFigureLanded) setUnstartedFigureRecorded(expectedReceiveSats);
    const isRefreshedFigureLanded = writeResult.isSaved && receiveFigureRefreshed === true;
    if (isRefreshedFigureLanded) recordRefreshedFigure(figureRefreshes);
    /** saveCheckpoint already reported a store that refused. One turned away for want of
     *  an owner never reached the store and reported nothing; it repeats on every focus
     *  and retry while the owner lookup is down, so it is reported once for as long as the
     *  screen is mounted, by the same rule as the handover below: one failure is one event,
     *  however many times the user comes back to it. */
    const isRefusedWithoutOwner = !writeResult.isSaved && writeResult.failure === null;
    if (isRefusedWithoutOwner && !hasReportedOwnerlessWriteRef.current) {
      hasReportedOwnerlessWriteRef.current = true;
      reportError(
        'Migration commit point',
        new Error('Migration checkpoint save refused without an owner'),
      );
    }
    /** The store takes its writes in turn, but a refusal for want of an owner answers at
     *  once, ahead of a write still queued. Only the latest one issued speaks for the store
     *  now, so an older answer that lands late never puts a stale reason above the retry. */
    const isLatestWrite = writeId === latestCommitPointWriteRef.current;
    if (isLatestWrite) setLastCommitPointWrite(writeResult);
  }, [
    expectedReceiveSats,
    startConfirmation,
    serverFlowUnstarted,
    receiveFigureRefreshed,
    figureRefreshes,
    recordRefreshedFigure,
    commitPointWriteKey,
    saveCheckpoint,
  ]);
  const hasCommitPointWriteFailed = lastCommitPointWrite?.isSaved === false;
  /** The commit point and the accepted start are one record, not two: once the server has
   *  taken the start, a step written without it is the record a support-cleared flow is
   *  later mistaken for a fresh one by, so only the write carrying it counts. */
  const isCommitPointRecorded = startConfirmation ? isStartConfirmationRecorded : isStepRecorded;
  /**
   * A resumed commit point is already on disk, and the write this screen issues cannot
   * change what Approve depends on: the step is already this one and the figure is
   * write-once per owner (mergeCheckpoint), so only savedAt would move. Holding Approve on
   * that write would trap a user whose disk filled after the lock was taken server-side,
   * with the hardware back swallowed, over a record that already exists. The latch above
   * still governs the first visit, where the record genuinely does not exist yet. Once the
   * server has taken the start, the stored record counts only if it carries it, by the
   * same rule as the latch.
   */
  const isStoredStartCurrent = !startConfirmation || storedIsStartConfirmed;
  const isCommitPointOnDisk =
    storedCheckpoint === MigrationCheckpoint.BalancesOverview &&
    storedExpectedReceiveSats !== null &&
    isStoredStartCurrent;
  const isCommitPointHeld = isCommitPointOnDisk || isCommitPointRecorded;

  /** Still re-fires on a new saveCheckpoint after a write that did NOT land: an owner
   *  that resolves late is what heals a write refused for want of one. */
  useEffect(() => {
    if (!isFocused) {
      recordedWriteKeyRef.current = null;
      return;
    }
    if (checkpointLoading) return;
    const isAlreadyRecorded = recordedWriteKeyRef.current === commitPointWriteKey;
    if (isAlreadyRecorded) return;
    recordCommitPoint();
  }, [isFocused, checkpointLoading, commitPointWriteKey, recordCommitPoint]);

  /**
   * The ways this screen ends without an Approve to offer, as one value: the preview settled
   * empty, the wallet query failed, the server refused to start, the re-point found no
   * device key, or the proof it signs could not be built. Each strands the user here where
   * the hardware back is swallowed, and each is as final as the others, so support takes
   * over rather than leaving an Approve that would commit into a flow the backend already
   * declined.
   *
   * An address the server REFUSED is deliberately not one of them: it breaks nothing the
   * commit needs, so it draws the banner below and the migration carries on. A re-point
   * still waiting on its account ids only keeps Approve off (never a false handover on a
   * transient skip); the always-present contact-support button is its escape. Null means
   * none of them.
   */
  const startFailureReason = migrationStart.isRejected ? MigrationSupportReason.StartRefused : null;
  /** The two re-point outcomes that still hand over, both of them failures of the device
   *  rather than of the address: a missing device key is the same cause the commit reports,
   *  and a proof that could not be built breaks the commit the same way, since it signs the
   *  same proof through the same SDK chain. */
  const lnAddressMissingReason = isLnAddressAccountMissing
    ? MigrationSupportReason.SelfCustodialAccountMissing
    : null;
  const lnAddressProofFailureReason = isLnAddressProofFailed
    ? MigrationSupportReason.LnAddressTransferFailed
    : null;

  /**
   * The re-point is done as far as the commit is concerned: the address either moved or was
   * refused, and neither leaves anything else to wait for.
   *
   * A refusal used to end the migration here. It must not: the address is a convenience and
   * the funds are not, so a user whose address cannot move is left with an account locked
   * server-side and no way to reach their money (blink-wip#1211). An interrupted migration
   * that resumes does NOT ordinarily land here — it reuses the pending wallet, so the same
   * pubkey comes back already transferred — but one that provisions a fresh account does:
   * the address is parked on the pubkey of the attempt that failed, which the user no longer
   * holds, and the lnurl server will refuse to move it again.
   */
  const isLnAddressSettled = isLnAddressTransferred || isLnAddressRejected;

  /**
   * The re-point fires for neither id, and reports nothing when it does not fire, so an id
   * that has SETTLED missing is a settled failure rather than a wait: left as a wait it
   * holds Approve off for good with no message and no retry, which is the dead end the
   * commit screen has no way back out of. Judged only once the re-point is unblocked, so an
   * id still loading behind a preview or a start in flight is never mistaken for a missing
   * one.
   */
  const isCustodialOwnerMissing = !ownerId && !isOwnerIdLoading;
  const settledMissingIdReason = isCustodialOwnerMissing
    ? MigrationSupportReason.CustodialOwnerMissing
    : null;

  /**
   * The provisioned account is held to a softer standard than the owner, and offered the
   * retry rather than the handover: the checkpoint keys its id by an owner it resolves
   * through its OWN instance of an uncached query, which can fail while this screen's
   * instance is healthy, and a null read through that failure is indistinguishable here
   * from a migration that never provisioned one. Support is one tap away throughout, so
   * the retry costs a user who really has no account nothing but a press, where a handover
   * would cost one whose lookup merely dropped their migration.
   */
  const isProvisionedAccountMissing = !selfCustodialAccountId && !checkpointLoading;
  /**
   * The owner is judged missing only on an answer. A query that never ran (the session
   * ended, or the active account is no longer the custodial one) and one that failed both
   * report a null id without either being an answer, and reading that silence as a missing
   * owner would hand a user to support over an expired token or a lost request, in the one
   * step they cannot take back. The preview's own skip guard exists for exactly this.
   */
  const isOwnerIdUnanswered = isOwnerIdSkipped || hasOwnerIdError;
  /** And only while the re-point still needs them. Once the address has moved the ids have
   *  done their work, and the session that carried them is about to be discarded by the
   *  completion swap: judging them past that point would hand a finished re-point to
   *  support. */
  const areTransferIdsNeeded = !isLnAddressSettled;
  const isMissingOwnerJudgeable =
    !isLnRepointBlocked && !isOwnerIdUnanswered && areTransferIdsNeeded;
  const missingOwnerFailureReason = isMissingOwnerJudgeable ? settledMissingIdReason : null;

  /** A migration already failed server-side leads the handover: nothing else on this screen
   *  matters once the phase is FAILED. */
  const failedReason = isMigrationFailed ? MigrationSupportReason.TransferFailed : null;
  /** Asking again only gets the same unknown phase back, so this ends here like a failure. */
  const unrecognisedPhaseReason = isServerFlowUnrecognised
    ? MigrationSupportReason.StatusUnrecognised
    : null;
  const handoverReason =
    failedReason ??
    unrecognisedPhaseReason ??
    startFailureReason ??
    lnAddressMissingReason ??
    lnAddressProofFailureReason ??
    missingOwnerFailureReason ??
    preview.unavailableReason;

  const hasReportedHandoverRef = useRef(false);

  /**
   * Reported once but routed on every focus. Backing out of the support screen returns
   * here, and a screen that has handed over has nothing left to offer: its Approve is
   * dead and its hardware back is swallowed, so landing on it would be a worse dead end
   * than the support screen the user just left. Telemetry stays at one report because the
   * failure is one event however many times the user bounces off it.
   */
  useFocusEffect(
    useCallback(() => {
      if (!handoverReason) return;

      if (!hasReportedHandoverRef.current) {
        hasReportedHandoverRef.current = true;
        reportError('Migration handed over to support', new Error(handoverReason));
      }

      navigation.navigate('accountMigrationContactSupport', {
        reason: handoverReason,
        origin: MigrationSupportOrigin.Commit,
      });
    }, [handoverReason, navigation]),
  );

  /** Read when the check before Approve answers: the screen may have lost focus, or a
   *  guard may have turned Approve off, while the check was out. */
  const canStillApproveRef = useRef(false);

  const { checkBeforeApprove } = depositHold;
  const handleApprove = useCallback(async () => {
    const isClear = await checkBeforeApprove();
    const canStillApprove = isClear && canStillApproveRef.current;
    if (!canStillApprove) return;
    navigation.navigate('accountMigrationTransferringFunds', { isDepositChecked: true });
  }, [checkBeforeApprove, navigation]);

  /** Either source losing the network earns the same retry, and it refreshes both:
   *  figures without a started migration are as useless as the reverse. */
  /** The id sources join the retry only while the re-point still needs them: past it they
   *  hold nothing back, and the retry replaces Approve on this screen, so offering it then
   *  would hide a commit the user is ready to make behind an error about nothing. The
   *  checkpoint read is the device's store, not the network, so it is kept apart from the
   *  owner lookup: an id missing because that read failed is the store's failure too. */
  const hasCheckpointReadFailure = areTransferIdsNeeded && hasCheckpointError;
  const isProvisionedAccountUnresolved = isProvisionedAccountMissing && !hasCheckpointError;
  const hasIdLookupFailure =
    areTransferIdsNeeded && (hasOwnerIdError || isProvisionedAccountUnresolved);
  /** The start waits on the phase read, so a read that fails would otherwise leave Approve
   *  off with nothing to tap. Only while the start is still waiting on it: once a phase has
   *  answered it holds nothing back, and a retry over it would hide the Approve the user is
   *  ready to press. */
  const hasStatusReadFailure = hasMigrationStatusError && isPhaseAwaited;
  /** A refused commit-point write joins the retry rather than leaving the Approve it
   *  holds off dead: this screen swallows the hardware back, so a disabled button with
   *  nothing beside it is the one dead end it must never present. */
  /** A record already on disk does not hold the retry back while the start still waits for
   *  the save carrying the new figure: that save is what has failed, and nothing else on
   *  screen would send it again. */
  const isCommitPointStillNeeded =
    !isCommitPointHeld || isUnstartedFigureAwaited || isRefreshedFigureAwaited;
  const isCommitPointWriteRetryable = hasCommitPointWriteFailed && isCommitPointStillNeeded;
  const hasNetworkFailure =
    preview.isRetryable ||
    migrationStart.hasConnectionIssue ||
    hasLnAddressConnectionIssue ||
    hasIdLookupFailure ||
    hasStatusReadFailure ||
    depositHold.hasCheckNetworkFailure ||
    depositHold.hasFigureRefreshFailed;
  const isRetryable =
    hasNetworkFailure ||
    depositHold.hasCheckServerError ||
    hasCheckpointReadFailure ||
    isCommitPointWriteRetryable;

  const checkpointReadFailure = hasCheckpointReadFailure ? checkpointStorageFailure : null;
  const commitPointWriteFailure = isCommitPointWriteRetryable
    ? (lastCommitPointWrite?.failure ?? null)
    : null;
  const retryMessage = resolveRetryMessage({
    LL,
    hasNetworkFailure,
    hasServerDataError: depositHold.hasCheckServerError,
    checkpointReadFailure,
    commitPointWriteFailure,
  });

  const { retry: retryPreview } = preview;
  const { retry: retryMigrationStart } = migrationStart;
  const { checkAgain: checkPendingDepositsAgain, retryFigureRefresh } = depositHold;

  /** The owner and the checkpoint join the shared retry because the re-point cannot fire
   *  without the ids they carry: refreshing everything else around a lookup that failed
   *  would replay the same dead screen. Their rejections carry nothing the hooks' own state
   *  does not already report, so they are swallowed like the preview's. */
  const handleRetry = useCallback(() => {
    /** A reading after a deposit that failed is asked again through the hold, which reads
     *  both sources itself, so the figures are not fetched twice for one tap. */
    const retryFigures = depositHold.hasFigureRefreshFailed ? retryFigureRefresh : retryPreview;
    retryFigures();
    retryMigrationStart();
    retryLnAddressTransfer();
    recordCommitPoint();
    refetchOwnerId().catch(() => undefined);
    refetchCheckpoint().catch(() => undefined);
    refetchMigrationStatus().catch(() => undefined);
    checkPendingDepositsAgain();
  }, [
    recordCommitPoint,
    refetchMigrationStatus,
    depositHold.hasFigureRefreshFailed,
    retryFigureRefresh,
    retryPreview,
    retryMigrationStart,
    retryLnAddressTransfer,
    refetchOwnerId,
    refetchCheckpoint,
    checkPendingDepositsAgain,
  ]);

  /** Approve commits against a server-side flow, so it stays off until the server has
   *  confirmed one exists and the lightning address has moved, not merely until the
   *  figures render. The dollar verdict is held to the same bar: the figures may render
   *  before it lands, but nothing irreversible may be approved against a dollar balance
   *  the region has not ruled on. */
  const isApproveDisabled =
    !preview.isReady ||
    preview.isDollarRegionPending ||
    !migrationStart.isStarted ||
    !isLnAddressSettled ||
    !isCommitPointHeld ||
    depositHold.isBlocking ||
    isRefreshedFigureAwaited;

  const canApprove = isFocused && !isApproveDisabled;
  useEffect(() => {
    canStillApproveRef.current = canApprove;
  }, [canApprove]);

  const devScenario = useDevScenario();
  const isDevBalancesScenario = __DEV__ && (devScenario?.startsWith('migration:balances') ?? false);
  const effectivePreview = isDevBalancesScenario
    ? {
        ...preview,
        isReady: true,
        currentBitcoinBalance: '10,000 SAT',
        currentBitcoinFiat: '$10.00',
        currentDollarBalance: devScenario === 'migration:balances-dollar' ? '$5.00' : '$0.00',
        newBitcoinBalance: '9,900 SAT',
        newBitcoinFiat: '$9.90',
        newDollarBalance: '$0.00',
        networkFeeLine: 'Network fee: 100 SAT',
        isCurrentDollarBalanceRestricted: false,
        isNewDollarBalanceUnavailable: false,
        isDollarRegionPending: false,
      }
    : preview;
  const effectiveIsRetryable = isDevBalancesScenario ? false : isRetryable;
  const effectiveIsApproveDisabled = isDevBalancesScenario
    ? devScenario === 'migration:balances-deposit'
    : isApproveDisabled;
  const effectiveHasDollarBalance = isDevBalancesScenario
    ? devScenario === 'migration:balances-dollar'
    : hasDollarBalance;
  const effectiveIsDepositModalShown = isDevBalancesScenario
    ? devScenario === 'migration:balances-deposit'
    : depositHold.isModalShown;
  const effectiveHandleApprove = isDevBalancesScenario
    ? () => navigation.navigate('accountMigrationTransferringFunds', { isDepositChecked: true })
    : handleApprove;

  return (
    <Screen preset="fixed" headerShown={false}>
      <View style={styles.container}>
        <IconHero
          icon="send"
          iconColor={colors.accent}
          title={LLOverview.title()}
          subtitle={LLOverview.body()}
        />

        {effectivePreview.isReady ? (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
            <BalancePairCard
              bitcoinLabel={LLOverview.currentBitcoinBalance()}
              bitcoinValue={effectivePreview.currentBitcoinBalance}
              bitcoinFiat={effectivePreview.currentBitcoinFiat}
              dollarLabel={LLOverview.currentDollarBalance()}
              dollarValue={effectivePreview.currentDollarBalance}
              isDollarValueMuted={effectivePreview.isCurrentDollarBalanceRestricted}
              isDollarValuePending={effectivePreview.isDollarRegionPending}
            />

            <RichText text={effectivePreview.networkFeeLine} style={styles.networkFee} />

            <View style={styles.arrowCircle}>
              <BlinkIcon
                accessible={false}
                name="arrow-down"
                size={24}
                color={colors.textDisabled}
              />
            </View>

            <BalancePairCard
              bitcoinLabel={LLOverview.newBitcoinBalance()}
              bitcoinValue={effectivePreview.newBitcoinBalance}
              bitcoinFiat={effectivePreview.newBitcoinFiat}
              dollarLabel={LLOverview.newDollarBalance()}
              dollarValue={effectivePreview.newDollarBalance}
              isDollarValueMuted={effectivePreview.isNewDollarBalanceUnavailable}
              isDollarValuePending={effectivePreview.isDollarRegionPending}
            />

            {/** After the figures, not inside them: the before/after pair reads as one unit,
             *  and the caveat belongs next to the button that acts on it. The wrapper is
             *  only a test handle, which the banner takes no prop for; it carries no width,
             *  because the banner's own flex text already fills the content width under this
             *  body's centring (checked on device at both string lengths). */}
            {isLnAddressRejected ? (
              <View {...testProps('migration-balances-overview-ln-address-warning')}>
                <WarningBanner>{LLOverview.lnAddressNotMoved()}</WarningBanner>
              </View>
            ) : null}
          </ScrollView>
        ) : (
          <View style={styles.loadingContainer}>
            {effectiveIsRetryable ? null : (
              <ActivityIndicator
                size="large"
                color={colors.accent}
                {...testProps('migration-balances-overview-loading')}
              />
            )}
          </View>
        )}

        <View style={styles.buttonsContainer}>
          {/** Sits with the buttons, not in the figures' place: the start can fail over a
           *   preview that loaded, leaving a retry under visible balances with no reason. */}
          {effectiveIsRetryable ? <Text style={styles.retryReason}>{retryMessage}</Text> : null}

          {effectiveIsRetryable ? (
            <BlinkPrimaryButton
              title={LLOverview.retryCta()}
              onPress={handleRetry}
              {...testProps('migration-balances-overview-retry')}
            />
          ) : (
            <BlinkPrimaryButton
              title={LLOverview.approveCta()}
              onPress={effectiveHandleApprove}
              loading={depositHold.isRecheckRunning}
              disabled={effectiveIsApproveDisabled}
              {...testProps('migration-balances-overview-approve')}
            />
          )}
          <BlinkSecondaryButton
            title={LLOverview.contactSupportCta()}
            onPress={openSupport}
            {...testProps('migration-balances-overview-contact-support')}
          />
        </View>
      </View>
      {effectiveHasDollarBalance ? (
        <DollarBalanceMigrationModal
          isVisible={isFocused}
          toggleModal={goToDollarTransfer}
          onTransfer={goToDollarTransfer}
          showCloseIconButton={false}
        />
      ) : null}
      {effectiveIsDepositModalShown ? (
        <PendingDepositModal
          isVisible={isFocused}
          onAcknowledge={depositHold.acknowledgeModal}
          showCloseIconButton={depositHold.isModalClosable}
          isChecking={depositHold.isRecheckRunning}
          onContactSupport={depositHold.modalSupportAction}
          isStillPending={depositHold.isStillPendingShown}
        />
      ) : null}
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryReason: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.error,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  body: {
    gap: 20,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 20,
    alignItems: 'center',
  },
  networkFee: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textOnBackground,
    textAlign: 'center',
  },
  arrowCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.neutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonsContainer: {
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 20,
    paddingTop: 10,
  },
}));
