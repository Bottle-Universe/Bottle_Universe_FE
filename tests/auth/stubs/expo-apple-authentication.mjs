// expo-apple-authentication 테스트 스텁
export const AppleAuthenticationScope = { FULL_NAME: 0, EMAIL: 1 };
export const AppleAuthenticationButtonType = { SIGN_IN: 0, CONTINUE: 1, SIGN_UP: 2 };
export const AppleAuthenticationButtonStyle = { WHITE: 0, WHITE_OUTLINE: 1, BLACK: 2 };
export const AppleAuthenticationButton = () => null;

export const calls = [];
export const control = { next: null };
export const __reset = () => { calls.length = 0; control.next = null; };

export async function signInAsync(options) {
  calls.push(options);
  if (typeof control.next === 'function') return control.next(options);
  if (control.next) return control.next;
  return {
    user: 'apple-sub-1',
    identityToken: 'APPLE-ID-TOKEN-1',
    authorizationCode: 'APPLE-AUTH-CODE-1',
    fullName: { givenName: 'MinGyu', middleName: null, familyName: 'Lee' },
    email: 'user@privaterelay.appleid.com',
  };
}
