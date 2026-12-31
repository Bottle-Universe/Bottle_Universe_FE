// 프로필 탭의 첫 화면 — 이름, 내 취향 카드, 좋아요·관심·리뷰·배지의 목록. 한 화면에 다 들어오게 여기에는 간추린 것만 놓고, 자세한 것은 눌러서 여는 화면에 둔다(ShelfStage).
// 무엇을 얼마나 마셨는지는 기록 탭에 있다. 로그인·로그아웃·탈퇴, 언어, 문의는 오른쪽 위의 톱니바퀴로 여는 설정 화면(SettingsScreen)에 있다.
import React, { useMemo } from 'react';
import { ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { tasteOf } from '../../data/myTaste';
import { computeQuestData } from '../../data/quests';
import { tr } from '../../i18n';
import { isSignedIn, openAuthPatch } from '../../state/authNav';
import { useBU } from '../../state/store';
import type { Shelf } from '../../state/store';
import { C, shadow, type as typography } from '../../theme/tokens';
import { useAtlasInsets, useScreenWidth } from '../../theme/useAtlasInsets';
import { HeartIcon, MedalIcon, PenIcon, SettingsIcon, StarIcon } from '../Icons';
import { ListRow } from '../ListRow';
import { Reveal } from '../Motion';
import { UnconfirmedDeletionBanner } from '../UnconfirmedDeletionBanner';
import { SIDE } from '../log/Pic';
import { shelfName, totalOf, useOwn } from '../log/useLog';
import type { HomeProps } from '../log/ShelfStage';
import { Btn, Card, Divider, RoundBtn, T } from '../ui';
import { TasteCard } from './TasteCard';

const NEXT = { marginTop: 14 };

export function ProfileHome(p: HomeProps) {
  const insets = useAtlasInsets();
  return (
    <ScrollView scrollsToTop={!p.still} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.headerTop + 6, paddingHorizontal: SIDE, paddingBottom: insets.bottom + 90 }}>
      <Me {...p} />
    </ScrollView>
  );
}

const Me = React.memo(function Me({ log, onOpen, onTab }: HomeProps) {
  const { st, set } = useBU(), insets = useAtlasInsets(), width = useScreenWidth() - SIDE * 2, { member } = log;
  const own = useOwn(), mine = useMemo(() => tasteOf(own, st.likes), [own, st.likes]), badges = useMemo(() => computeQuestData().questDone, [st.dataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = isSignedIn(st.profile) ? st.profile!.name.trim() : null, n = log.records.length; // 새 폰으로 옮겨 로그인만 풀린 계정도 이름은 그대로 보인다
  return (
    <>
      {st.unconfirmedDeletionUserId && <View style={{ marginBottom: 16 }}><UnconfirmedDeletionBanner onSignInToCheck={() => set(openAuthPatch)} /></View>}
      <Reveal index={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginRight: insets.headerRight, marginBottom: 6 }}>
        <Avatar initial={name ? name[0] : '✦'} />
        <View style={{ flex: 1 }}>
          <T sb accessibilityRole="header" numberOfLines={1} style={{ fontSize: 24, letterSpacing: -0.6 }}>{name ?? tr('Guest', '게스트')}</T>
          <T numberOfLines={1} style={{ ...typography.sub, color: C.muted, marginTop: 1 }}>{n ? tr(totalOf(log), `마신 술 ${totalOf(log)}`) : tr('No tastings yet', '아직 시음 기록이 없어요')}</T>
        </View>
        <RoundBtn label={tr('Settings', '설정')} onPress={() => set({ page: 'settings' })}>{() => <SettingsIcon size={20} color={C.text} />}</RoundBtn>
      </Reveal>

      {!member && <Reveal index={1}><Note words={tr('Log in to record tastings and keep them, with your badges, in your account.', '로그인하면 시음 기록을 남기고, 배지까지 여러 기기에서 이어 볼 수 있어요.')} label={tr('Log in', '로그인하기')} onPress={() => set(openAuthPatch)} /></Reveal>}

      <Reveal index={1}>
        {mine ? <View style={NEXT}><TasteCard mine={mine} width={width} onPress={() => onOpen('taste')} /></View>
          : n ? <Note words={tr('Rate the flavors in a review and your taste shows up here.', '리뷰에서 맛을 매기면 내 취향이 여기에 나타나요.')} />
          : member && <Note words={tr('Record your first bottle and your taste shows up here.', '첫 바틀을 기록하면 내 취향이 여기에 나타나요.')} label={tr('Open scanner', '스캐너 열기')} onPress={() => onTab('scan')} />}
      </Reveal>

      {/* 관심과 리뷰는 계정에 있는 것이라 로그인했을 때만 */}
      {(member || n > 0) && (
        <Reveal index={2}>
          <Card solid style={NEXT}>
            <Door at="likes" Icon={HeartIcon} n={log.liked.length} onOpen={onOpen} first />
            {member && <Door at="wants" Icon={StarIcon} n={log.wanted} onOpen={onOpen} />}
            {member && <Door at="reviews" Icon={PenIcon} n={log.wrote} onOpen={onOpen} />}
            <Door at="badges" Icon={MedalIcon} n={badges} onOpen={onOpen} />
          </Card>
        </Reveal>
      )}
    </>
  );
}, (_, next) => next.still);

// 목록의 한 줄 — 아이콘과 이름, 개수. 아직 세지 못했으면(받는 중이거나 받지 못했으면) 줄표
const ICON = 25;
function Door({ at, Icon, n, onOpen, first }: { at: Shelf; Icon: typeof StarIcon; n: number | null; onOpen: (shelf: Shelf) => void; first?: boolean }) {
  const name = shelfName(at);
  return (
    <>
      {!first && <Divider inset={16 + ICON + 13} />}
      <ListRow icon={<View style={{ width: ICON, alignItems: 'center' }}><Icon size={20} color={C.gold} /></View>} title={name} label={n === null ? name : `${name} ${n}`} onPress={() => onOpen(at)}
        right={<T style={{ fontFamily: 'PretendardSemiBold', fontSize: 15, color: C.muted }}>{n ?? '–'}</T>} />
    </>
  );
}

// 한마디와, 그다음에 할 일
function Note({ words, label, onPress }: { words: string; label?: string; onPress?: () => void }) {
  return (
    <Card solid pad={18} style={NEXT}>
      <T lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14, lineHeight: 21, color: C.muted }}>{words}</T>
      {!!label && <Btn block kind="soft" label={label} onPress={onPress} style={{ marginTop: 16 }} />}
    </Card>
  );
}

// 이름의 첫 글자를 넣은 별빛 동그라미
function Avatar({ initial }: { initial: string }) {
  return (
    <LinearGradient colors={['#fff4e6', '#f1b194']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={[{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' }, shadow.md, { shadowColor: '#f1b194', shadowOpacity: 0.35, shadowRadius: 12 }]}>
      <T sb style={{ fontSize: 22, color: C.night }}>{initial}</T>
    </LinearGradient>
  );
}
