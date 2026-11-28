import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { TabBar, type TabKey } from './src/components/TabBar';
import { Toasts } from './src/components/Toasts';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { StoreProvider } from './src/store/hooks';
import { colors } from './src/theme/tokens';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    'Pretendard-Regular': require('./assets/fonts/Pretendard-Regular.otf'),
    'Pretendard-Medium': require('./assets/fonts/Pretendard-Medium.otf'),
    'Pretendard-SemiBold': require('./assets/fonts/Pretendard-SemiBold.otf'),
    'Pretendard-Bold': require('./assets/fonts/Pretendard-Bold.otf'),
  });
  const ready = fontsLoaded || !!fontError; // 글꼴이 실패해도 앱은 열린다

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return <View style={styles.root} />;

  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

/** 화면 3개를 모두 올려 두고 보이는 것만 바꾼다. 홈의 그래프가 탭을 옮겨도 이어지도록 하기 위해서다. */
function Shell() {
  const [tab, setTab] = useState<TabKey>('home');
  const goSettings = useCallback(() => setTab('settings'), []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab === 'home') return false; // 홈에서 뒤로 가기는 앱 종료
      setTab('home');
      return true;
    });
    return () => sub.remove();
  }, [tab]);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.body}>
        <Pane visible={tab === 'home'}>
          <HomeScreen onOpenSettings={goSettings} />
        </Pane>
        <Pane visible={tab === 'history'}>
          <HistoryScreen active={tab === 'history'} />
        </Pane>
        <Pane visible={tab === 'settings'}>
          <SettingsScreen />
        </Pane>
      </View>
      <TabBar active={tab} onChange={setTab} />
      <Toasts />
    </View>
  );
}

function Pane({ visible, children }: { visible: boolean; children: React.ReactNode }) {
  return (
    <View
      style={[StyleSheet.absoluteFill, !visible && styles.hidden]}
      pointerEvents={visible ? 'auto' : 'none'}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!visible}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1 },
  hidden: { display: 'none' },
});
