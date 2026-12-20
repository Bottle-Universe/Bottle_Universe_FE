// 테스트용 expo-linking 스텁
export const parse = (url) => ({ path: '', hostname: '', queryParams: {}, url });
export const getInitialURL = async () => null;
export const addEventListener = () => ({ remove() {} });
