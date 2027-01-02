import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BackendFeatureGate } from '@app/components/backend-feature-gate';
import CustomModal from '@app/components/custom-modal/custom-modal';
import { useDevScenario } from '@app/config/dev-scenario';
import { useIsSelfCustodialAccount } from '@app/hooks/use-is-self-custodial-account';
import { useI18nContext } from '@app/i18n/i18n-react';
import { fonts } from '@app/rne-theme/fonts';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, useTheme } from '@rn-vui/themed';
import * as React from 'react';
import { useState } from 'react';
import { ActivityIndicator, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { Pressable, ScrollView } from 'react-native-gesture-handler';
import type { SvgProps } from 'react-native-svg';
import { MountainHeader } from '../../components/mountain-header';
import { Screen } from '../../components/screen';
import type { RootStackParamList } from '../../navigation/stack-param-lists';
import {
  augmentCardWithGqlData,
  getCardsFromSection,
  getQuizQuestionsContent,
} from '../earns-screen';
import { type EarnSectionType, earnSections } from '../earns-screen/sections';
import BitcoinCircle from './bitcoin-circle-01.svg';
import BottomStart from './bottom-start-01.svg';
import LeftFinish from './left-finished-01.svg';
import LeftLastOngoing from './left-last-section-ongoing-01.svg';
import LeftLastTodo from './left-last-section-to-do-01.svg';
import LeftComplete from './left-section-completed-01.svg';
import LeftOngoing from './left-section-ongoing-01.svg';
import LeftTodo from './left-section-to-do-01.svg';
import RightFinish from './right-finished-01.svg';
import RightFirst from './right-first-section-to-do-01.svg';
import RightLastOngoing from './right-last-section-ongoing-01.svg';
import RightLastTodo from './right-last-section-to-do-01.svg';
import RightComplete from './right-section-completed-01.svg';
import RightOngoing from './right-section-ongoing-01.svg';
import RightTodo from './right-section-to-do-01.svg';
import TextBlock from './text-block-medium.svg';
import { useQuizServer } from './use-quiz-server';

type SideType = 'left' | 'right';
interface IInBetweenTile {
  side: SideType;
  position: number;
  length: number;
  currSection: number;
  progress: number;
}

interface IBoxAdding {
  section: EarnSectionType;
  text: string;
  Icon: React.FunctionComponent<SvgProps>;
  side: SideType;
  position: number;
  length: number;
  currSection: number;
  progress: number;
  canDoNextSection: boolean | undefined;
  onPressSection: (section: EarnSectionType, nextSectionNotYetAvailable: boolean) => void;
}

type ProgressProps = {
  progress: number;
};

const BADGER_WIDTH = 134;

const ProgressBar = ({ progress }: ProgressProps) => {
  const {
    theme: { colors },
  } = useTheme();

  const styles = useStyles();
  const balanceWidth = Number(`${progress * 100}`);

  return (
    <View style={styles.progressContainer}>
      {/* pass props to style object to remove inline style */}
      {/* eslint-disable react-native/no-inline-styles */}
      <View
        style={{
          width: `${balanceWidth}%`,
          height: 3,
          backgroundColor: colors.staticWhite,
        }}
      />
      {/* eslint-enable react-native/no-inline-styles */}
    </View>
  );
};

type FinishProps = {
  currSection: number;
  length: number;
  sectionsCount: number;
};

const Finish = ({ currSection, length, sectionsCount }: FinishProps) => {
  const { LL } = useI18nContext();
  const styles = useStyles();

  if (currSection !== sectionsCount) return null;

  return (
    <>
      <Text maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER} style={styles.finishText}>
        {LL.EarnScreen.finishText()}
      </Text>
      {length % 2 ? <LeftFinish accessible={false} /> : <RightFinish accessible={false} />}
    </>
  );
};

const InBetweenTile: React.FC<IInBetweenTile> = ({
  side,
  position,
  length,
  currSection,
  progress,
}: IInBetweenTile) => {
  const styles = useStyles();

  if (currSection < position) {
    if (position === length - 1) {
      return side === 'left' ? (
        <LeftLastTodo accessible={false} />
      ) : (
        <RightLastTodo accessible={false} />
      );
    }

    return side === 'left' ? <LeftTodo accessible={false} /> : <RightTodo accessible={false} />;
  }
  if (currSection === position) {
    if (position === length - 1) {
      return (
        <>
          <View style={styles.position} />
          {side === 'left' ? (
            <LeftLastOngoing accessible={false} />
          ) : (
            <RightLastOngoing accessible={false} />
          )}
        </>
      );
    }

    if (position === 0 && progress === 0) {
      return <RightFirst accessible={false} />;
    }

    return side === 'left' ? (
      <LeftOngoing accessible={false} />
    ) : (
      <RightOngoing accessible={false} />
    );
  }
  return side === 'left' ? (
    <LeftComplete accessible={false} />
  ) : (
    <RightComplete accessible={false} />
  );
};

const BoxAdding: React.FC<IBoxAdding> = ({
  section,
  text,
  Icon,
  side,
  position,
  length,
  currSection,
  progress,
  canDoNextSection,
  onPressSection,
}: IBoxAdding) => {
  const styles = useStyles();

  const disabled = currSection < position;
  const nextSectionNotYetAvailable = currSection === position && !canDoNextSection;
  const progressSection = disabled ? 0 : currSection > position ? 1 : progress;

  const onPress = () => {
    onPressSection(section, nextSectionNotYetAvailable);
  };

  // rework this to pass props into the style object
  const boxStyle = StyleSheet.create({
    container: {
      position: 'absolute',
      bottom: currSection === position ? (currSection === 0 && progress === 0 ? 30 : 80) : 30,
      left: side === 'left' ? 35 : 200,
      opacity: disabled ? 0.5 : 1,
    },
  });

  return (
    <View>
      <InBetweenTile
        side={side}
        position={position}
        length={length}
        currSection={currSection}
        progress={progress}
      />

      <View style={boxStyle.container}>
        <View>
          <Pressable
            disabled={disabled}
            onPress={onPress}
            // TouchableOpacity's default press feedback
            style={({ pressed }) => pressed && styles.pressedSection}
          >
            <TextBlock />
            <View style={styles.fullView}>
              <ProgressBar progress={progressSection} />
              <Icon style={styles.icon} width={50} height={50} />
              <Text maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER} style={styles.textStyleBox}>
                {text}
              </Text>
            </View>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const EarnMapScreenContent: React.FC = () => {
  const {
    theme: { colors },
  } = useTheme();

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, 'Earn'>>();
  const { LL } = useI18nContext();
  const isSelfCustodial = useIsSelfCustodialAccount();
  /**
   * Rewards are paid out of the custodial backend, so self-custodial accounts get
   * the lessons only.
   */
  const rewardsAvailable = !isSelfCustodial;
  const quizQuestionsContent = getQuizQuestionsContent({ LL });
  const sections = Object.keys(earnSections) as EarnSectionType[];

  const sectionsData = sections.map((section) => ({
    index: section,
    text: LL.EarnScreen.earnSections[section].title(),
    icon: BitcoinCircle,
  }));
  const styles = useStyles();

  let currSection = 0;
  let progress = NaN;

  const [showModal, setShowModal] = useState(false);
  const [notRewards, setNotRewards] = useState(false);
  const [selectedSection, setSelectedSection] = useState<EarnSectionType>(sections[0]);

  const { loading, quizServerData, earnedSats } = useQuizServer({
    fetchPolicy: 'network-only',
  });

  let canDoNextSection: boolean | undefined;

  for (const section of sections) {
    const cardsOnSection = getCardsFromSection({
      section,
      quizQuestionsContent,
    });
    const cards = cardsOnSection.map((card) => augmentCardWithGqlData({ card, quizServerData }));

    const sectionCompleted = cards?.every((item) => item?.completed) ?? false;

    if (sectionCompleted) {
      currSection += 1;
    } else if (Number.isNaN(progress)) {
      // get progress of the current section
      progress = cards?.filter((item) => item?.completed).length / cards.length || 0;

      const notBefore = cards[cards.length - 1]?.notBefore;
      // The gate is checked against the clock on every render; a state initialiser would
      // freeze it at mount and a press handler would move the check to press time.
      // oxlint-disable-next-line react/purity -- keep the per-render clock check, any fix changes when the gate opens
      canDoNextSection = !notBefore || new Date() > notBefore;
    }
  }

  const devScenario = useDevScenario();
  if (__DEV__ && devScenario === 'earn:all-completed') {
    currSection = sectionsData.length;
    progress = 1;
  }

  const onPressSection = (section: EarnSectionType, nextSectionNotYetAvailable: boolean) => {
    if (nextSectionNotYetAvailable) {
      setSelectedSection(section);
      if (notRewards) {
        navigation.navigate('earnsSection', {
          section,
          isAvailable: false,
        });
        return;
      }
      setShowModal(true);
      return;
    }
    navigation.navigate('earnsSection', {
      section,
      isAvailable: rewardsAvailable,
    });
  };

  const SectionsComp = sectionsData
    .map((item, index) => (
      <BoxAdding
        key={item.index}
        section={item.index}
        text={item.text}
        Icon={item.icon}
        side={index % 2 ? 'left' : 'right'}
        position={index}
        length={sectionsData.length}
        currSection={currSection}
        progress={progress}
        canDoNextSection={canDoNextSection}
        onPressSection={onPressSection}
      />
    ))
    .reverse();

  const scrollViewRef = React.useRef<ScrollViewInstance | null>(null);

  React.useEffect(() => {
    if (scrollViewRef.current) {
      scrollViewRef.current.scrollToEnd();
    }
  }, []);

  if (loading) {
    return (
      <Screen edges={['left', 'right']}>
        <View style={styles.loadingView}>
          <ActivityIndicator size="large" color={colors.staticBlue} />
        </View>
      </Screen>
    );
  }

  const backgroundColor =
    currSection < sectionsData.length ? colors.staticPaleBlue : colors.staticBrandOrange;

  const continueNotRewards = () => {
    setNotRewards(true);
    setShowModal(false);
    navigation.navigate('earnsSection', {
      section: selectedSection,
      isAvailable: false,
    });
  };

  return (
    <Screen unsafe statusBar="light-content">
      <ScrollView
        // removeClippedSubviews={true}
        style={{ backgroundColor }}
        contentContainerStyle={styles.contentContainer}
        ref={scrollViewRef}
        onContentSizeChange={() => {
          if (scrollViewRef.current) {
            scrollViewRef.current.scrollToEnd();
          }
        }}
      >
        <MountainHeader
          amount={earnedSats.toString()}
          color={backgroundColor}
          isAvailable={rewardsAvailable}
        />
        <View style={styles.mainView}>
          <Finish
            currSection={currSection}
            length={sectionsData.length}
            sectionsCount={sectionsData.length}
          />
          {SectionsComp}
          {currSection === 0 ? (
            <View style={styles.bottomContainer}>
              <View style={styles.spacingBox}>
                {progress === 0 && (
                  <BottomStart accessible={false} height={159} width={BADGER_WIDTH} />
                )}
              </View>
              <View style={styles.bottomSectionInner}>
                <Text
                  maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
                  style={styles.bottomSectionText}
                >
                  {rewardsAvailable
                    ? LL.EarnScreen.motivatingBadger()
                    : LL.EarnScreen.motivatingBadgerNoRewards()}
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.position} />
          )}
        </View>
      </ScrollView>

      <CustomModal
        isVisible={showModal}
        toggleModal={() => setShowModal(false)}
        title={LL.EarnScreen.customMessages.oneSectionADay.title()}
        backgroundModalColor={colors.backgroundDefault}
        body={
          <View style={styles.modalBody}>
            <Text maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER} style={styles.modalBodyText}>
              {LL.EarnScreen.customMessages.oneSectionADay.message()}
            </Text>
          </View>
        }
        primaryButtonOnPress={continueNotRewards}
        primaryButtonTitle={LL.EarnScreen.continueNoRewards()}
        secondaryButtonTitle={LL.common.close()}
        secondaryButtonOnPress={() => setShowModal(false)}
      />
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  pressedSection: {
    opacity: 0.2,
  },
  contentContainer: {
    backgroundColor: colors.staticBrightBlue,
    flexGrow: 1,
  },
  bottomContainer: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    columnGap: 30,
    height: 200,
    padding: 10,
  },
  spacingBox: {
    height: 159,
    width: BADGER_WIDTH,
  },
  bottomSectionText: {
    fontFamily: fonts.regular,
    color: 'white',
    textAlign: 'center',
    fontSize: 16,
  },
  bottomSectionInner: {
    width: BADGER_WIDTH,
  },
  finishText: {
    fontFamily: fonts.regular,
    color: colors.staticWhite,
    fontSize: 18,
    position: 'absolute',
    right: 30,
    textAlign: 'center',
    top: 30,
    width: 160,
  },
  icon: {
    marginBottom: 6,
    marginHorizontal: 10,
  },
  mainView: {
    alignSelf: 'center',
  },
  textStyleBox: {
    color: colors.staticWhite,
    fontSize: 16,
    fontFamily: fonts.bold,
    marginHorizontal: 10,
  },
  progressContainer: { backgroundColor: colors.staticDarkGrey, margin: 10 },
  position: { height: 40 },
  loadingView: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  fullView: { position: 'absolute', width: '100%' },
  modalBodyText: {
    fontFamily: fonts.regular,
    fontSize: 17,
    color: colors.textOnBackground,
    textAlign: 'left',
  },
  modalBody: {
    marginTop: 20,
  },
}));

export const EarnMapScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const isSelfCustodial = useIsSelfCustodialAccount();

  /**
   * The lessons and quizzes are bundled with the app, so a self-custodial account
   * can work through them without a custodial backend behind it.
   */
  if (isSelfCustodial) return <EarnMapScreenContent />;

  return (
    <BackendFeatureGate
      featureName={LL.BackendFeatureGate.featureEarn()}
      icon={<BlinkIcon accessible={false} name="map" size={64} />}
    >
      <EarnMapScreenContent />
    </BackendFeatureGate>
  );
};
