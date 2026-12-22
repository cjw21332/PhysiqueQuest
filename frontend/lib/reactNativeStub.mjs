// gifted-charts-core reads the screen width from React Native once, for a bubble chart this app does not use.
// next.config.ts points `react-native` here so the web bundle never loads the real package.
export const Dimensions = { get: () => ({ width: 360, height: 800 }) };
