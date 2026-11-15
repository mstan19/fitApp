import { useState, useCallback, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Dimensions, Alert, AppState } from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LineChart } from 'react-native-chart-kit';
import { Colors } from '../../src/constants/colors';
import { getDatabase } from '../../src/database/schema';
import { getTodayHealthSummary, HealthSummary } from '../../src/services/health';

function NutrientGoalBar({ label, current, target, unit }: {
  label: string;
  current: number;
  target: number;
  unit: string;
}) {
  const progress = target > 0 ? Math.min(current / target, 1) : 0;
  const isOver = current > target;

  return (
    <View style={styles.nutrientRow}>
      <Text style={[styles.nutrientLabel, isOver && { color: Colors.danger }]}>{label}</Text>
      <Text style={[styles.nutrientValue, isOver && { color: Colors.danger }]}>{current}/{target}{unit}</Text>
      <View style={styles.nutrientBarTrack}>
        <View style={[styles.nutrientBarFill, { width: `${progress * 100}%` }, isOver && { backgroundColor: Colors.danger }]} />
      </View>
    </View>
  );
}

export default function HomeScreen() {
  const router = useRouter();

  const [caloriesTarget, setCaloriesTarget] = useState(2100);
  const [proteinTarget, setProteinTarget] = useState(150);
  const [carbTarget, setCarbTarget] = useState(220);
  const [fatTarget, setFatTarget] = useState(70);

  const [caloriesCurrent, setCaloriesCurrent] = useState(0);
  const [proteinCurrent, setProteinCurrent] = useState(0);
  const [carbCurrent, setCarbCurrent] = useState(0);
  const [fatCurrent, setFatCurrent] = useState(0);
  const [waterGlasses, setWaterGlasses] = useState(0);
  const [waterGoal, setWaterGoal] = useState(8);
  const [weightText, setWeightText] = useState('');
  const [latestWeight, setLatestWeight] = useState<number | null>(null);
  const [avgWeight, setAvgWeight] = useState<number | null>(null);
  const [weightHistory, setWeightHistory] = useState<{ date: string; weight: number }[]>([]);
  const [firstName, setFirstName] = useState('');
  const [health, setHealth] = useState<HealthSummary | null>(null);

  const loadData = useCallback(async () => {
    try {
      const db = await getDatabase();
      const today = new Date().toISOString().split('T')[0];

      // Load user goals
      const user = await db.getFirstAsync<{
        calorie_target: number;
        protein_target: number;
        carb_target: number;
        fat_target: number;
        first_name: string | null;
      }>('SELECT calorie_target, protein_target, carb_target, fat_target, first_name FROM user LIMIT 1');

      if (user) {
        setCaloriesTarget(user.calorie_target);
        setProteinTarget(user.protein_target);
        setCarbTarget(user.carb_target);
        setFatTarget(user.fat_target);
        if (user.first_name) {
          const name = user.first_name.trim();
          setFirstName(name.charAt(0).toUpperCase() + name.slice(1).toLowerCase());
        }
      }

      // Load water goal (separate query in case column doesn't exist yet)
      try {
        const wg = await db.getFirstAsync<{ water_goal: number | null }>(
          'SELECT water_goal FROM user LIMIT 1'
        );
        setWaterGoal(wg?.water_goal ?? 8);
      } catch {
        setWaterGoal(8);
      }

      // Load today's totals
      const rows = await db.getAllAsync<{
        quantity: number;
        calories: number | null;
        protein_g: number | null;
        total_carbs_g: number | null;
        total_fat_g: number | null;
      }>(
        `SELECT de.quantity, f.calories, f.protein_g, f.total_carbs_g, f.total_fat_g
         FROM diary_entries de
         JOIN food f ON f.id = de.food_id
         WHERE de.entry_date = ?`,
        [today]
      );

      let cal = 0, pro = 0, carb = 0, fat = 0;
      for (const r of rows) {
        const mult = r.quantity / 100;
        if (r.calories != null) cal += r.calories * mult;
        if (r.protein_g != null) pro += r.protein_g * mult;
        if (r.total_carbs_g != null) carb += r.total_carbs_g * mult;
        if (r.total_fat_g != null) fat += r.total_fat_g * mult;
      }

      setCaloriesCurrent(Math.round(cal));
      setProteinCurrent(Math.round(pro));
      setCarbCurrent(Math.round(carb));
      setFatCurrent(Math.round(fat));

      // Load water intake
      const water = await db.getFirstAsync<{ glasses: number }>(
        'SELECT glasses FROM water_intake WHERE entry_date = ?',
        [today]
      );
      setWaterGlasses(water?.glasses ?? 0);

      // Load weight history (all entries for dashboard chart)
      try {
        const weightRows = await db.getAllAsync<{ weight_lbs: number; entry_date: string }>(
          `SELECT weight_lbs, entry_date FROM weight_log
           ORDER BY entry_date DESC
           LIMIT 90`
        );

        if (weightRows.length > 0) {
          setLatestWeight(weightRows[0].weight_lbs);
          const sum = weightRows.reduce((a, r) => a + r.weight_lbs, 0);
          setAvgWeight(Math.round((sum / weightRows.length) * 10) / 10);
          setWeightHistory([...weightRows].reverse().map((r) => ({ date: r.entry_date, weight: r.weight_lbs })));
        } else {
          setLatestWeight(null);
          setAvgWeight(null);
          setWeightHistory([]);
        }
      } catch {
        // weight_log table may not exist yet
      }
    } catch {
      // keep defaults
    }

  }, []);

  const loadHealth = useCallback(() => {
    getTodayHealthSummary().then(setHealth).catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
      loadHealth();
    }, [loadData, loadHealth])
  );

  // Refresh when app returns from background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        loadData();
        loadHealth();
      }
    });
    return () => sub.remove();
  }, [loadData, loadHealth]);

  const updateWater = useCallback(async (delta: number) => {
    const newValue = Math.max(0, Math.min(waterGoal, waterGlasses + delta));
    setWaterGlasses(newValue);
    try {
      const db = await getDatabase();
      const today = new Date().toISOString().split('T')[0];
      await db.runAsync(
        `INSERT INTO water_intake (entry_date, glasses) VALUES (?, ?)
         ON CONFLICT(entry_date) DO UPDATE SET glasses = ?`,
        [today, newValue, newValue]
      );
    } catch {
      // revert on error
      setWaterGlasses(waterGlasses);
    }
  }, [waterGlasses, waterGoal]);

  const logWeight = useCallback(async () => {
    const lbs = parseFloat(weightText);
    if (!lbs || lbs <= 0) {
      Alert.alert('Invalid weight', 'Please enter a valid weight in pounds.');
      return;
    }
    try {
      const db = await getDatabase();
      const now = new Date().toISOString();
      const today = now.split('T')[0];
      await db.runAsync(
        `INSERT INTO weight_log (weight_lbs, entry_date, created_at) VALUES (?, ?, ?)
         ON CONFLICT(entry_date) DO UPDATE SET weight_lbs = ?, created_at = ?`,
        [lbs, today, now, lbs, now]
      );
      setWeightText('');
      loadData();
    } catch {
      Alert.alert('Error', 'Could not log weight.');
    }
  }, [weightText, loadData]);

  const exerciseCalories = health?.activeCalories ?? 0;
  const caloriesRemaining = caloriesTarget - caloriesCurrent + exerciseCalories;
  const netCalories = caloriesCurrent - exerciseCalories;
  const caloriesPercent = caloriesTarget > 0 ? Math.round((netCalories / caloriesTarget) * 100) : 0;
  const isOverCalories = netCalories > caloriesTarget;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.dateText}>
            {new Date().toLocaleDateString('en-US', {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            }).toUpperCase().replace(',', ' \u00B7')}
          </Text>
          <TouchableOpacity
            style={styles.settingsButton}
            onPress={() => router.push('/settings')}
          >
            <Ionicons name="settings-outline" size={22} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>
        <Text style={styles.title}>{firstName ? `Welcome, ${firstName}` : 'Dashboard'}</Text>
      </View>

      {/* Daily Nutrient Goals */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>DAILY NUTRIENT GOALS</Text>

        <View style={styles.caloriesEquation}>
          <View style={styles.eqItem}>
            <Text style={styles.eqValue}>{caloriesTarget}</Text>
            <Text style={styles.eqLabel}>Goal</Text>
          </View>
          <Text style={styles.eqOp}>-</Text>
          <View style={styles.eqItem}>
            <Text style={styles.eqValue}>{caloriesCurrent}</Text>
            <Text style={styles.eqLabel}>Food</Text>
          </View>
          <Text style={styles.eqOp}>+</Text>
          <View style={styles.eqItem}>
            <Text style={styles.eqValue}>{exerciseCalories}</Text>
            <Text style={styles.eqLabel}>Exercise</Text>
          </View>
          <Text style={styles.eqOp}>=</Text>
          <View style={styles.eqItem}>
            <Text style={[styles.eqValue, styles.eqRemaining, isOverCalories && { color: Colors.danger }]}>
              {caloriesRemaining}
            </Text>
            <Text style={styles.eqLabel}>Remaining</Text>
          </View>
        </View>

        <NutrientGoalBar label="Protein" current={proteinCurrent} target={proteinTarget} unit="g" />
        <NutrientGoalBar label="Carbohydrates" current={carbCurrent} target={carbTarget} unit="g" />
        <NutrientGoalBar label="Fat" current={fatCurrent} target={fatTarget} unit="g" />
      </View>

      {/* Weight */}
      <View style={styles.card}>
        <View style={styles.weightHeader}>
          <Text style={styles.cardLabel}>WEIGHT</Text>
          <View style={styles.weightStats}>
            <Text style={styles.weightBig}>
              {latestWeight !== null ? latestWeight.toFixed(1) : '--.-'} <Text style={styles.weightUnit}>lbs</Text>
            </Text>
            <Text style={styles.weightAvg}>
              {avgWeight !== null ? avgWeight.toFixed(1) : '--.-'} <Text style={styles.weightUnit}>avg</Text>
            </Text>
          </View>
        </View>

        {weightHistory.length >= 2 ? (
          <TouchableOpacity style={styles.chartContainer} onPress={() => router.push('/weight-detail')} activeOpacity={0.7}>
            <LineChart
              data={{
                labels: weightHistory.map((w, i) => {
                  if (weightHistory.length > 7 && i % 5 !== 0 && i !== weightHistory.length - 1) return '';
                  const d = new Date(w.date + 'T00:00:00');
                  return `${d.getMonth() + 1}/${d.getDate()}`;
                }),
                datasets: [{ data: weightHistory.map((w) => w.weight) }],
              }}
              width={Dimensions.get('window').width - 80}
              height={180}
              yAxisSuffix=""
              chartConfig={{
                backgroundColor: Colors.surface,
                backgroundGradientFrom: Colors.surface,
                backgroundGradientTo: Colors.surface,
                decimalPlaces: 1,
                color: (opacity = 1) => `rgba(14, 165, 233, ${opacity})`,
                labelColor: (opacity = 1) => `rgba(100, 116, 139, ${opacity})`,
                propsForDots: {
                  r: '4',
                  strokeWidth: '2',
                  stroke: Colors.accent,
                },
                propsForBackgroundLines: {
                  strokeDasharray: '',
                  stroke: Colors.border,
                },
              }}
              bezier
              withDots={false}
              withVerticalLines={false}
              style={{ borderRadius: 8 }}
            />
            <Text style={styles.chartHint}>Tap to see full history</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.chartPlaceholder} onPress={() => router.push('/weight-detail')} activeOpacity={0.7}>
            <Text style={styles.placeholderText}>
              {weightHistory.length === 1 ? 'Log one more day to see the chart' : 'Log your weight to see trends'}
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.weightInputRow}>
          <TextInput
            style={styles.weightInput}
            placeholder="Log weight (lbs)"
            placeholderTextColor={Colors.textMuted}
            keyboardType="decimal-pad"
            value={weightText}
            onChangeText={setWeightText}
            onSubmitEditing={logWeight}
          />
          <TouchableOpacity style={styles.logButton} onPress={logWeight}>
            <Text style={styles.logButtonText}>+ Log</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Water Intake */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>WATER INTAKE</Text>

        <View style={styles.waterOzRow}>
          <Text style={styles.waterOzValue}>{Math.round(waterGlasses * 16.9)} fl oz</Text>
          <Text style={styles.waterOzTarget}> / {Math.round(waterGoal * 16.9)} fl oz</Text>
        </View>

        <View style={styles.waterDroplets}>
          {Array.from({ length: Math.min(waterGoal, 11) }).map((_, i) => (
            <View
              key={i}
              style={[styles.droplet, i < waterGlasses && styles.dropletFilled]}
            >
              <Ionicons
                name="water"
                size={Math.min(waterGoal, 11) > 8 ? 20 : 24}
                color={i < waterGlasses ? Colors.accent : Colors.border}
              />
            </View>
          ))}
        </View>

        <Text style={styles.waterDropHint}>Each drop = 16.9 fl oz</Text>

        <View style={styles.waterButtons}>
          <TouchableOpacity style={styles.waterButtonMinus} onPress={() => updateWater(-1)}>
            <Text style={styles.waterButtonMinusText}>-</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.waterButtonPlus} onPress={() => updateWater(1)}>
            <Text style={styles.waterButtonPlusText}>+</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Health from Apple */}
      {health?.connected && (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>TODAY'S HEALTH</Text>
          <View style={styles.healthGrid}>
            <View style={styles.healthCell}>
              <Ionicons name="footsteps-outline" size={22} color={Colors.accent} />
              <Text style={styles.healthValue}>
                {health.steps != null ? Math.floor(health.steps).toLocaleString() : '--'}
              </Text>
              <Text style={styles.healthMetric}>steps</Text>
            </View>
            <View style={styles.healthCell}>
              <Ionicons name="flame-outline" size={22} color={Colors.accent} />
              <Text style={styles.healthValue}>
                {health.activeCalories != null ? health.activeCalories : '--'}
              </Text>
              <Text style={styles.healthMetric}>active energy</Text>
            </View>
            <View style={styles.healthCell}>
              <Ionicons name="battery-charging-outline" size={22} color={Colors.accent} />
              <Text style={styles.healthValue}>
                {health.restingEnergy != null ? health.restingEnergy : '--'}
              </Text>
              <Text style={styles.healthMetric}>resting energy</Text>
            </View>
            <View style={styles.healthCell}>
              <Ionicons name="moon-outline" size={22} color={Colors.accent} />
              <Text style={styles.healthValue}>
                {health.sleepHours != null
                  ? `${Math.floor(health.sleepHours)}h ${Math.round((health.sleepHours % 1) * 60)}m`
                  : '--'}
              </Text>
              <Text style={styles.healthMetric}>sleep</Text>
            </View>
            <View style={styles.healthCell}>
              <Ionicons name="fitness-outline" size={22} color={Colors.accent} />
              <Text style={styles.healthValue}>
                {health.exerciseMinutes != null ? health.exerciseMinutes : '--'}
              </Text>
              <Text style={styles.healthMetric}>exercise min</Text>
            </View>
          </View>
        </View>
      )}
    </ScrollView>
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
    paddingBottom: 40,
  },
  header: {
    marginBottom: 24,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  settingsButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  dateText: {
    fontSize: 13,
    color: Colors.textMuted,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.text,
    marginTop: 4,
  },

  // Card
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  cardLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: 0.5,
    marginBottom: 16,
  },

  // Calories summary
  caloriesEquation: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: Colors.background,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginBottom: 20,
  },
  eqItem: {
    alignItems: 'center',
  },
  eqValue: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text,
  },
  eqLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: Colors.textMuted,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  eqOp: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textMuted,
    marginHorizontal: 1,
  },
  eqRemaining: {
    color: Colors.accent,
  },

  // Nutrient bars
  nutrientRow: {
    marginBottom: 14,
  },
  nutrientLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 2,
  },
  nutrientValue: {
    fontSize: 13,
    color: Colors.textMuted,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  nutrientBarTrack: {
    height: 6,
    backgroundColor: Colors.border,
    borderRadius: 3,
    marginTop: 6,
    overflow: 'hidden',
  },
  nutrientBarFill: {
    height: '100%',
    backgroundColor: Colors.progress,
    borderRadius: 3,
  },

  // Weight
  weightHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  weightStats: {
    flexDirection: 'row',
    gap: 16,
  },
  weightBig: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.text,
  },
  weightAvg: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.textMuted,
  },
  weightUnit: {
    fontSize: 14,
    fontWeight: '400',
  },
  chartContainer: {
    alignItems: 'center',
    marginBottom: 16,
    marginHorizontal: -10,
  },
  chartPlaceholder: {
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    borderRadius: 8,
    marginBottom: 16,
  },
  placeholderText: {
    fontSize: 14,
    color: Colors.textMuted,
  },
  chartHint: {
    fontSize: 12,
    color: Colors.accent,
    textAlign: 'center',
    marginTop: 4,
  },
  weightInputRow: {
    flexDirection: 'row',
    gap: 12,
  },
  weightInput: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.text,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  logButton: {
    backgroundColor: Colors.accent,
    borderRadius: 10,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  logButtonText: {
    color: Colors.white,
    fontWeight: '700',
    fontSize: 15,
  },

  // Water
  waterHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  waterCount: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.accent,
  },
  waterOzRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 12,
  },
  waterOzValue: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.text,
  },
  waterOzTarget: {
    fontSize: 14,
    fontWeight: '400',
    color: Colors.textMuted,
  },
  waterDroplets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
    justifyContent: 'center',
  },
  waterDropHint: {
    fontSize: 11,
    color: Colors.textMuted,
    textAlign: 'center',
    marginBottom: 12,
  },
  droplet: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dropletFilled: {
    backgroundColor: Colors.accentLight,
  },
  waterButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  waterButtonMinus: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  waterButtonMinusText: {
    fontSize: 20,
    fontWeight: '600',
    color: Colors.text,
  },
  waterButtonPlus: {
    flex: 1,
    backgroundColor: Colors.accent,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  waterButtonPlusText: {
    fontSize: 20,
    fontWeight: '600',
    color: Colors.white,
  },

  // Health
  healthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  healthCell: {
    width: '47%',
    backgroundColor: Colors.background,
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
    gap: 4,
  },
  healthValue: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.text,
  },
  healthMetric: {
    fontSize: 12,
    color: Colors.textMuted,
    fontWeight: '500',
  },
});
