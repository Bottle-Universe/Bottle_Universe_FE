// expo-haptics 스텁 — 진동은 테스트에서 의미가 없으므로 호출만 받고 아무 일도 하지 않는다.
export const selectionAsync = async () => {};
export const impactAsync = async () => {};
export const notificationAsync = async () => {};
export const ImpactFeedbackStyle = { Light: 'light', Medium: 'medium', Heavy: 'heavy', Rigid: 'rigid', Soft: 'soft' };
export const NotificationFeedbackType = { Success: 'success', Warning: 'warning', Error: 'error' };
