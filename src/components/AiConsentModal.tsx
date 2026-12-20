// AiConsentModal — 외부 AI(Anthropic) 데이터 전송 명시적 동의 시트 (Apple App Store 가이드라인 5.1.2(i)).
// 라벨 스캔(촬영·사진 선택), 글 리뷰 AI 향미 분석, 설정 화면에서 공용으로 사용한다.
import React from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { C, ink, paper, radius, shadow } from '../theme/tokens';
import { Btn, Divider, T } from './ui';
import { openPrivacyPolicy } from '../legal/privacy';
import { tr } from '../i18n';

export type AiConsentContext = 'scan' | 'review' | 'settings';

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ paddingVertical: 11, paddingHorizontal: 14, gap: 4 }}>
      <T sb style={{ fontSize: 12, color: C.accent700 }}>{label}</T>
      <T style={{ fontSize: 13.5, lineHeight: 19.5, color: ink(86) }}>{value}</T>
    </View>
  );
}

export function AiConsentModal({
  visible,
  context = 'scan',
  onAgree,
  onDecline,
  onClose,
}: {
  visible: boolean;
  context?: AiConsentContext;
  onAgree: () => void;
  onDecline: () => void;
  onClose?: () => void;
}) {
  const subtitle = context === 'review'
    ? tr(
      'Written reviews are currently sent to a third-party AI service to automatically extract flavor scores. You can decline and use quick slider reviews instead without AI.',
      '글 리뷰는 현재 서버에서 자동으로 외부 AI 향미 분석을 실행합니다. 동의하지 않으면 AI 전송 없이 간단 리뷰(슬라이더)를 이용할 수 있어요.',
    )
    : context === 'settings'
      ? tr(
        'Manage your consent for sending label photos and written reviews to third-party AI. If you withdraw consent, no further data will be sent.',
        '라벨 사진과 글 리뷰의 외부 AI 전송 동의를 확인하거나 철회할 수 있어요. 철회하면 이후 전송이 중단됩니다.',
      )
      : tr(
        'Before scanning a label photo, please review and choose whether to allow sending your data to a third-party AI service.',
        '라벨 사진을 스캔하기 전에 외부 AI 서비스로 전송되는 정보를 확인하고 동의 여부를 선택해 주세요.',
      );

  const declineNote = context === 'review'
    ? tr('If you decline, written review text is not sent to AI and you can switch to quick slider ratings.', '거부하면 글 리뷰를 외부 AI로 보내지 않으며, 간단 리뷰(15축 슬라이더)로 평가할 수 있어요.')
    : tr('If you decline, no photo is sent to the server and you can search bottles by name instead.', '거부하면 사진을 서버로 보내지 않으며, 이름 검색으로 바틀을 찾을 수 있어요.');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose || onDecline}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: paper(78) }}>
        <Pressable style={{ flex: 1 }} onPress={onClose || onDecline} accessibilityLabel={tr('Close', '닫기')} />
        <View
          style={{
            maxHeight: '86%',
            backgroundColor: C.sheet,
            borderTopLeftRadius: radius,
            borderTopRightRadius: radius,
            borderWidth: 1,
            borderBottomWidth: 0,
            borderColor: C.neutral200,
            paddingTop: 20,
            paddingHorizontal: 20,
            paddingBottom: 28,
            ...shadow.lg,
          }}
        >
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
            <View style={{ gap: 6 }}>
              <T sb style={{ fontSize: 11, letterSpacing: 1.4, textTransform: 'uppercase', color: C.accent700 }}>
                {tr('Third-party AI data sharing', '외부 AI 데이터 전송 동의')}
              </T>
              <T sb accessibilityRole="header" style={{ fontSize: 21, lineHeight: 28, letterSpacing: -0.4 }}>
                {tr('Allow sending data to AI?', '외부 AI로 데이터를 전송할까요?')}
              </T>
              <T style={{ fontSize: 13.5, lineHeight: 20, color: C.muted }}>{subtitle}</T>
            </View>

            <View style={{ backgroundColor: C.card, borderRadius: 16, overflow: 'hidden' }}>
              <InfoRow
                label={tr('Data sent', '전송되는 데이터')}
                value={tr(
                  '• Label scan: the label photo you capture or select (processed in memory only and immediately discarded — never stored on our server)\n• Written review: the review text you submit for flavor extraction',
                  '• 라벨 스캔: 촬영하거나 선택한 라벨 사진 (인식 처리 후 서버 메모리에서 즉시 폐기, 저장하지 않음)\n• 글 리뷰: 향미 추출을 위해 작성한 리뷰 본문',
                )}
              />
              <Divider inset={14} />
              <InfoRow
                label={tr('Recipient', '제공받는 곳')}
                value={tr(
                  'Anthropic PBC (United States, via BizRouter API gateway)',
                  'Anthropic PBC (미국, BizRouter API 게이트웨이 경유 가능)',
                )}
              />
              <Divider inset={14} />
              <InfoRow
                label={tr('Purpose', '이용 목적')}
                value={tr(
                  'Alcohol bottle label text recognition and written review flavor analysis',
                  '주류 라벨 텍스트 인식 및 글 리뷰 향미 분석',
                )}
              />
            </View>

            <T style={{ fontSize: 12, lineHeight: 18, color: ink(60) }}>
              {declineNote}{' '}
              {tr('You can review or withdraw consent anytime in Settings.', '동의 여부는 설정 화면에서 언제든 다시 확인하거나 철회할 수 있어요.')}
            </T>

            <T style={{ fontSize: 11.5, lineHeight: 17, color: ink(52) }}>
              {tr(
                'Note: For bottles not in our catalog, product search terms (producer, name, age, vintage, ABV) may be sent to Anthropic for web lookup without any account or personal data. Name search stays available even if you decline.',
                '참고: 카탈로그에 없는 상품 정보를 찾기 위해 상품명 등 검색어를 계정 정보 없이 Anthropic으로 보내 웹 조회할 수 있으며, 동의를 거부해도 이름 검색은 계속 이용할 수 있어요.',
              )}
            </T>

            <Pressable
              accessibilityRole="link"
              onPress={openPrivacyPolicy}
              hitSlop={8}
              style={({ pressed }) => [{ alignSelf: 'flex-start', paddingVertical: 2, opacity: pressed ? 0.6 : 0.9 }]}
            >
              <T sb style={{ fontSize: 13, color: C.accent700, textDecorationLine: 'underline' }}>
                {tr('Read Privacy Policy', '개인정보처리방침 보기')}
              </T>
            </Pressable>

            <View style={{ gap: 10, marginTop: 4 }}>
              <Btn
                kind="primary"
                block
                label={tr('Agree & continue', '동의하고 계속하기')}
                onPress={onAgree}
              />
              <Btn
                kind="secondary"
                block
                label={context === 'settings' ? tr('Decline / withdraw consent', '거부 · 동의 철회') : tr('Decline', '거부')}
                onPress={onDecline}
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
