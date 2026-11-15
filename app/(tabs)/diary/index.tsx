import { useState, useCallback, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Animated, Alert, AppState } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Swipeable from 'react-native-gesture-handler/Swipeable';
import { Colors } from '../../../src/constants/colors';
import { MealType } from '../../../src/types';
import { getDatabase } from '../../../src/database/schema';
import { getTodayHealthSummary, getActiveCaloriesForDate, HealthSummary } from '../../../src/services/health';

interface DiaryFood {
  entryId: number;
  foodId: number;
  name: string;
  brand: string | null;
  quantity: number;
  servingUnit: string;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  mealType: MealType;
}

const MEALS: { type: MealType; label: string }[] = [
  { type: 'breakfast', label: 'Breakfast' },
  { type: 'lunch', label: 'Lunch' },
  { type: 'dinner', label: 'Dinner' },
  { type: 'snack', label: 'Snacks' },
];

function formatDate(date: Date): string {
  return date.toISOString().split('T')[0];
}

function formatDisplayDate(date: Date): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const compare = new Date(date);
  compare.setHours(0, 0, 0, 0);

  const diffDays = Math.round((compare.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === -1) return 'Yesterday';
  if (diffDays === 1) return 'Tomorrow';

  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function SwipeableEntryRow({
  entry,
  scaled,
  onPress,
  onDelete,
  onSwipeOpen,
  swipeableRef,
}: {
  entry: DiaryFood;
  scaled: { calories: number; protein: number; carbs: number; fat: number };
  onPress: () => void;
  onDelete: () => void;
  onSwipeOpen: (ref: Swipeable) => void;
  swipeableRef: React.MutableRefObject<Swipeable | null>;
}) {
  const renderRightActions = (
    _progress: Animated.AnimatedInterpolation<number>,
    dragX: Animated.AnimatedInterpolation<number>
  ) => {
    const scale = dragX.interpolate({
      inputRange: [-80, 0],
      outputRange: [1, 0.5],
      extrapolate: 'clamp',
    });

    return (
      <TouchableOpacity style={styles.deleteAction} onPress={onDelete} activeOpacity={0.8}>
        <Animated.View style={{ transform: [{ scale }] }}>
          <Ionicons name="trash-outline" size={22} color={Colors.white} />
        </Animated.View>
      </TouchableOpacity>
    );
  };

  return (
    <Swipeable
      ref={(ref) => { swipeableRef.current = ref; }}
      renderRightActions={renderRightActions}
      rightThreshold={40}
      overshootRight={false}
      onSwipeableWillOpen={() => onSwipeOpen(swipeableRef.current!)}
    >
      <TouchableOpacity
        style={styles.entryRow}
        onPress={onPress}
        activeOpacity={0.7}
      >
        <View style={styles.entryInfo}>
          <Text style={styles.entryName} numberOfLines={1}>{entry.name}</Text>
          <Text style={styles.entryDetail}>
            {entry.quantity}{entry.servingUnit === 'serving' ? (entry.quantity === 1 ? ' serving' : ' servings') : entry.servingUnit} · {scaled.calories} cal
          </Text>
        </View>
        <Text style={styles.entryMacros}>
          P:{scaled.protein}g  C:{scaled.carbs}g  F:{scaled.fat}g
        </Text>
      </TouchableOpacity>
    </Swipeable>
  );
}

function SummaryPill({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillValue}>{value}</Text>
      <Text style={styles.pillLabel}>{label}</Text>
    </View>
  );
}

export default function DiaryScreen() {
  const router = useRouter();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [entries, setEntries] = useState<DiaryFood[]>([]);
  const [calorieGoal, setCalorieGoal] = useState(2100);
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const openSwipeableRef = useRef<Swipeable | null>(null);
  const swipeableRefs = useRef<Map<number, React.MutableRefObject<Swipeable | null>>>(new Map());

  const handleSwipeOpen = useCallback((swipeable: Swipeable) => {
    if (openSwipeableRef.current && openSwipeableRef.current !== swipeable) {
      openSwipeableRef.current.close();
    }
    openSwipeableRef.current = swipeable;
  }, []);

  const getSwipeableRef = (entryId: number) => {
    if (!swipeableRefs.current.has(entryId)) {
      swipeableRefs.current.set(entryId, { current: null });
    }
    return swipeableRefs.current.get(entryId)!;
  };

  const loadEntries = useCallback(async () => {
    try {
      const db = await getDatabase();
      const dateStr = formatDate(selectedDate);

      const rows = await db.getAllAsync<{
        entry_id: number;
        food_id: number;
        name: string;
        brand: string | null;
        quantity: number;
        serving_unit: string | null;
        calories: number | null;
        protein_g: number | null;
        total_carbs_g: number | null;
        total_fat_g: number | null;
        meal_type: string;
      }>(
        `SELECT
          de.id as entry_id,
          de.food_id,
          f.name,
          f.brand,
          de.quantity,
          de.serving_unit,
          f.calories,
          f.protein_g,
          f.total_carbs_g,
          f.total_fat_g,
          de.meal_type
        FROM diary_entries de
        JOIN food f ON f.id = de.food_id
        WHERE de.entry_date = ?
        ORDER BY de.created_at ASC`,
        [dateStr]
      );

      setEntries(
        rows.map((r) => ({
          entryId: r.entry_id,
          foodId: r.food_id,
          name: r.name,
          brand: r.brand,
          quantity: r.quantity,
          servingUnit: r.serving_unit || 'g',
          calories: r.calories,
          proteinG: r.protein_g,
          carbsG: r.total_carbs_g,
          fatG: r.total_fat_g,
          mealType: r.meal_type as MealType,
        }))
      );

      const user = await db.getFirstAsync<{ calorie_target: number }>(
        'SELECT calorie_target FROM user LIMIT 1'
      );
      if (user?.calorie_target) setCalorieGoal(user.calorie_target);
    } catch {
      setEntries([]);
    }
  }, [selectedDate]);

  const [exerciseCal, setExerciseCal] = useState(0);

  const loadHealth = useCallback(() => {
    getTodayHealthSummary().then(setHealth).catch(() => {});
  }, []);

  // Load exercise calories for the selected date (not just today)
  const loadExerciseForDate = useCallback(async () => {
    const cal = await getActiveCaloriesForDate(selectedDate);
    setExerciseCal(cal ?? 0);
  }, [selectedDate]);

  useFocusEffect(
    useCallback(() => {
      loadEntries();
      loadHealth();
      loadExerciseForDate();
    }, [loadEntries, loadHealth, loadExerciseForDate])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        loadHealth();
        loadExerciseForDate();
      }
    });
    return () => sub.remove();
  }, [loadHealth, loadExerciseForDate]);

  const goToPreviousDay = () => {
    const prev = new Date(selectedDate);
    prev.setDate(prev.getDate() - 1);
    setSelectedDate(prev);
  };

  const goToNextDay = () => {
    const next = new Date(selectedDate);
    next.setDate(next.getDate() + 1);
    setSelectedDate(next);
  };

  const goToToday = () => {
    setSelectedDate(new Date());
  };

  // The food table stores per 100g, so it needs to compute per-entry scaled nutrition 
  const scaledEntry = (e: DiaryFood) => {
    const mult = e.quantity / 100;
    return {
      calories: e.calories !== null ? Math.round(e.calories * mult) : 0,
      protein: e.proteinG !== null ? Math.round(e.proteinG * mult) : 0,
      carbs: e.carbsG !== null ? Math.round(e.carbsG * mult) : 0,
      fat: e.fatG !== null ? Math.round(e.fatG * mult) : 0,
    };
  };

  // Sum up the raw values first, then round once to match the nutrients page
  const totalCalories = Math.round(entries.reduce((sum, e) => {
    const mult = e.quantity / 100;
    return sum + (e.calories !== null ? e.calories * mult : 0);
  }, 0));
  const totalProtein = Math.round(entries.reduce((sum, e) => {
    const mult = e.quantity / 100;
    return sum + (e.proteinG !== null ? e.proteinG * mult : 0);
  }, 0));
  const totalCarbs = Math.round(entries.reduce((sum, e) => {
    const mult = e.quantity / 100;
    return sum + (e.carbsG !== null ? e.carbsG * mult : 0);
  }, 0));
  const totalFat = Math.round(entries.reduce((sum, e) => {
    const mult = e.quantity / 100;
    return sum + (e.fatG !== null ? e.fatG * mult : 0);
  }, 0));
  const exerciseCalories = exerciseCal;
  const caloriesRemaining = calorieGoal - totalCalories + exerciseCalories;

  const deleteEntry = useCallback(async (entryId: number) => {
    try {
      const db = await getDatabase();
      await db.runAsync('DELETE FROM diary_entries WHERE id = ?', [entryId]);
      setEntries((prev) => prev.filter((e) => e.entryId !== entryId));
    } catch {
      Alert.alert('Error', 'Could not remove entry.');
    }
  }, []);

  const entriesForMeal = (mealType: MealType) =>
    entries.filter((e) => e.mealType === mealType);

  const mealCalories = (mealType: MealType) =>
    Math.round(entriesForMeal(mealType).reduce((sum, e) => {
      const mult = e.quantity / 100;
      return sum + (e.calories !== null ? e.calories * mult : 0);
    }, 0));

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Food Diary</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.addIcon}
              onPress={() =>
                router.push({
                  pathname: '/diary/create-food',
                  params: { meal: 'breakfast', date: formatDate(selectedDate) },
                })
              }
            >
              <Ionicons name="add" size={28} color={Colors.accent} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Date navigator */}
        <View style={styles.dateNav}>
          <TouchableOpacity onPress={goToPreviousDay} style={styles.dateArrow}>
            <Ionicons name="chevron-back" size={22} color={Colors.accent} />
          </TouchableOpacity>
          <TouchableOpacity onPress={goToToday}>
            <Text style={styles.dateLabel}>{formatDisplayDate(selectedDate)}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={goToNextDay} style={styles.dateArrow}>
            <Ionicons name="chevron-forward" size={22} color={Colors.accent} />
          </TouchableOpacity>
        </View>
        {formatDisplayDate(selectedDate) !== 'Today' && (
          <TouchableOpacity style={styles.todayButton} onPress={goToToday}>
            <Text style={styles.todayButtonText}>Go to Today</Text>
          </TouchableOpacity>
        )}

        {/* Calories Remaining */}
        <View style={styles.caloriesCard}>
          <Text style={styles.caloriesCardTitle}>Calories Remaining</Text>
          <View style={styles.caloriesRow}>
            <View style={styles.caloriesItem}>
              <Text style={styles.caloriesNumber}>{calorieGoal.toLocaleString()}</Text>
              <Text style={styles.caloriesLabel}>Goal</Text>
            </View>
            <Text style={styles.caloriesOperator}>-</Text>
            <View style={styles.caloriesItem}>
              <Text style={styles.caloriesNumber}>{totalCalories}</Text>
              <Text style={styles.caloriesLabel}>Food</Text>
            </View>
            <Text style={styles.caloriesOperator}>+</Text>
            <View style={styles.caloriesItem}>
              <Text style={styles.caloriesNumber}>{exerciseCalories}</Text>
              <Text style={styles.caloriesLabel}>Exercise</Text>
            </View>
            <Text style={styles.caloriesOperator}>=</Text>
            <View style={styles.caloriesItem}>
              <Text style={[styles.caloriesNumber, styles.caloriesRemainingValue, caloriesRemaining < 0 && { color: Colors.danger }]}>
                {caloriesRemaining.toLocaleString()}
              </Text>
              <Text style={styles.caloriesLabel}>Remaining</Text>
            </View>
          </View>
        </View>

        {/* Summary pills */}
        <View style={styles.pillRow}>
          <SummaryPill value={`${totalProtein}g`} label="PROTEIN" />
          <SummaryPill value={`${totalCarbs}g`} label="CARBS" />
          <SummaryPill value={`${totalFat}g`} label="FAT" />
        </View>

        {/* Meal cards */}
        {MEALS.map((meal) => {
          const mealEntries = entriesForMeal(meal.type);
          return (
            <View key={meal.type} style={styles.mealCard}>
              <View style={styles.mealHeader}>
                <Text style={styles.mealTitle}>{meal.label}</Text>
                <Text style={styles.mealCalories}>{mealCalories(meal.type)} cal</Text>
              </View>

              {mealEntries.length === 0 ? (
                <View style={styles.emptyMeal}>
                  <Text style={styles.emptyText}>No foods logged</Text>
                </View>
              ) : (
                mealEntries.map((entry) => {
                  const scaled = scaledEntry(entry);
                  return (
                    <SwipeableEntryRow
                      key={entry.entryId}
                      entry={entry}
                      scaled={scaled}
                      onPress={() =>
                        router.push({
                          pathname: '/diary/entry-detail',
                          params: { entryId: String(entry.entryId) },
                        })
                      }
                      onDelete={() => deleteEntry(entry.entryId)}
                      onSwipeOpen={handleSwipeOpen}
                      swipeableRef={getSwipeableRef(entry.entryId)}
                    />
                  );
                })
              )}

              <TouchableOpacity
                style={styles.addFoodButton}
                onPress={() =>
                  router.push({
                    pathname: '/diary/add-food',
                    params: { meal: meal.type, date: formatDate(selectedDate) },
                  })
                }
              >
                <Ionicons name="add-circle-outline" size={18} color={Colors.accent} />
                <Text style={styles.addFoodText}>Add a food</Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>

      {/* Barcode FAB */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() =>
          router.push({
            pathname: '/diary/scan',
            params: { meal: 'breakfast', date: formatDate(selectedDate) },
          })
        }
      >
        <Ionicons name="barcode-outline" size={28} color={Colors.white} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: 20,
    paddingTop: 60,
    paddingBottom: 100,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.text,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recipeIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.accentLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.accentLight,
    justifyContent: 'center',
    alignItems: 'center',
  },

  dateNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    gap: 16,
  },
  dateArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  todayButton: {
    alignSelf: 'center',
    backgroundColor: Colors.accentLight,
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 16,
    marginBottom: 16,
    marginTop: -12,
  },
  todayButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.accent,
  },
  dateLabel: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.text,
    minWidth: 100,
    textAlign: 'center',
  },

  caloriesCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  caloriesCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 12,
  },
  caloriesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  caloriesItem: {
    alignItems: 'center',
    flex: 1,
  },
  caloriesNumber: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.text,
  },
  caloriesLabel: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 2,
    fontWeight: '500',
  },
  caloriesOperator: {
    fontSize: 18,
    color: Colors.textMuted,
    fontWeight: '300',
    paddingHorizontal: 4,
  },
  caloriesRemainingValue: {
    color: Colors.accent,
  },

  pillRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 20,
  },
  pill: {
    flex: 1,
    backgroundColor: Colors.accentLight,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  pillValue: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.accent,
  },
  pillLabel: {
    fontSize: 9,
    fontWeight: '600',
    color: Colors.textMuted,
    letterSpacing: 0.5,
    marginTop: 2,
  },

  mealCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  mealHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  mealTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.text,
  },
  mealCalories: {
    fontSize: 14,
    color: Colors.textMuted,
    fontWeight: '600',
  },
  emptyMeal: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: Colors.textMuted,
  },
  deleteAction: {
    backgroundColor: Colors.danger,
    justifyContent: 'center',
    alignItems: 'center',
    width: 80,
    borderRadius: 12,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  entryInfo: {
    flex: 1,
    marginRight: 8,
  },
  entryName: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
  },
  entryDetail: {
    fontSize: 13,
    color: Colors.textMuted,
    marginTop: 2,
  },
  entryMacros: {
    fontSize: 12,
    color: Colors.textMuted,
    fontWeight: '500',
  },
  addFoodButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 0.5,
    borderTopColor: Colors.border,
  },
  addFoodText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.accent,
    marginLeft: 6,
  },

  fab: {
    position: 'absolute',
    bottom: 24,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 6,
  },
});
