// legal/privacy.ts — 개인정보처리방침 및 지원 페이지 링크 (GitHub Pages 공개 URL).
import { Linking, Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

export const PRIVACY_POLICY_URL = 'https://bottle-universe.github.io/Bottle_Universe_FE/';
export const SUPPORT_URL = 'https://bottle-universe.github.io/Bottle_Universe_FE/#support';

export async function openExternalUrl(url: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      await Linking.openURL(url);
      return;
    }
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url).catch(() => {});
  }
}

export const openPrivacyPolicy = () => openExternalUrl(PRIVACY_POLICY_URL);
export const openSupportPage = () => openExternalUrl(SUPPORT_URL);
