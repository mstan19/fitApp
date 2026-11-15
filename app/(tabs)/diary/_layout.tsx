import { useRef } from 'react';
import { Stack, useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Colors } from '../../../src/constants/colors';

export default function DiaryLayout() {
  const router = useRouter();
  const hasNavigatedAway = useRef(false);

  // Auto reset for the diary tab's navigation stack
  useFocusEffect(
    useCallback(() => {
      // When the diary tab gains focus, remove the dairy index
      if (hasNavigatedAway.current) {
        hasNavigatedAway.current = false;
        if (router.canDismiss()) {
          router.dismissAll();
        }
      }

      return () => {
        // When the diary tab loses focus, mark that we navigated away
        hasNavigatedAway.current = true;
      };
    }, [router])
  );

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="add-food" options={{ presentation: 'card' }} />
      <Stack.Screen name="food-detail" options={{ presentation: 'card' }} />
      <Stack.Screen name="entry-detail" options={{ presentation: 'card' }} />
      <Stack.Screen name="create-food" options={{ presentation: 'card' }} />
      <Stack.Screen name="recipes" options={{ presentation: 'card' }} />
      <Stack.Screen name="create-recipe" options={{ presentation: 'card', gestureEnabled: false, contentStyle: { backgroundColor: Colors.background } }} />
      <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal' }} />
    </Stack>
  );
}
