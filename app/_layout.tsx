import { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet, LogBox } from 'react-native';

LogBox.ignoreAllLogs();
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Colors } from '../src/constants/colors';
import { AuthProvider, useAuth } from '../src/context/auth';

function RootNavigator() {
  const { authState, recheckAuth } = useAuth();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    recheckAuth();
  }, []);

  useEffect(() => {
    if (authState === 'loading') return;

    const currentRoute = segments[0];
    const inAuth = currentRoute === 'login' || currentRoute === 'signup';
    const inOnboarding = currentRoute === 'onboarding';
    if (authState === 'no-user' && !inAuth) {
      router.replace('/login');
    } else if (authState === 'needs-onboarding' && !inOnboarding) {
      router.replace('/onboarding');
    } else if (authState === 'ready' && (inAuth || inOnboarding)) {
      router.replace('/(tabs)');
    }
  }, [authState, segments]);

  if (authState === 'loading') {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.accent} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="signup" />
        <Stack.Screen name="login" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="weight-detail" options={{ presentation: 'card' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
});
