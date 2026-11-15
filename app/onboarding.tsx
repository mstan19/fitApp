import { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Colors } from '../src/constants/colors';
import { getDatabase } from '../src/database/schema';
import { useAuth } from '../src/context/auth';
import { requestHealthPermissions } from '../src/services/health';

type Sex = 'male' | 'female';
type GoalType = 'lose' | 'maintain' | 'gain';
type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';

const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string; factor: number }[] = [
  { value: 'sedentary', label: 'Sedentary', factor: 1.2 },
  { value: 'light', label: 'Lightly Active', factor: 1.375 },
  { value: 'moderate', label: 'Moderately Active', factor: 1.55 },
  { value: 'active', label: 'Active', factor: 1.725 },
  { value: 'very_active', label: 'Very Active', factor: 1.9 },
];

const GOAL_OPTIONS: { value: GoalType; label: string; adjustment: number }[] = [
  { value: 'lose', label: 'Lose Weight', adjustment: -500 },
  { value: 'maintain', label: 'Maintain Weight', adjustment: 0 },
  { value: 'gain', label: 'Gain Weight', adjustment: 500 },
];

function lbsToKg(lbs: number): number {
  return lbs * 0.453592;
}

function ftInToCm(ft: number, inches: number): number {
  return (ft * 12 + inches) * 2.54;
}

function calculateCalories(
  sex: Sex,
  weightKg: number,
  heightCm: number,
  age: number,
  activityFactor: number,
  goalAdjustment: number
): number {
  // This the Mifflin-St Jeor equation
  const bmr =
    sex === 'male'
      ? 10 * weightKg + 6.25 * heightCm - 5 * age + 5
      : 10 * weightKg + 6.25 * heightCm - 5 * age - 161;

  const tdee = bmr * activityFactor;
  return Math.round(Math.max(tdee + goalAdjustment, 1200)); 
}

function calculateMacros(calories: number, weightLbs: number) {
  const proteinG = Math.round(weightLbs * 0.8);
  const fatCalories = calories * 0.25;
  const fatG = Math.round(fatCalories / 9);
  const remainingCalories = calories - proteinG * 4 - fatG * 9;
  const carbsG = Math.round(Math.max(remainingCalories / 4, 0));
  return { proteinG, fatG, carbsG };
}

function ToggleGroup<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.toggleGroup}>
      {options.map((opt) => (
        <TouchableOpacity
          key={opt.value}
          style={[styles.toggleOption, value === opt.value && styles.toggleOptionActive]}
          onPress={() => onChange(opt.value)}
        >
          <Text
            style={[styles.toggleText, value === opt.value && styles.toggleTextActive]}
          >
            {opt.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function OnboardingScreen() {
  const router = useRouter();
  const { setAuthState } = useAuth();
  const [showHealthStep, setShowHealthStep] = useState(false);

  const [sex, setSex] = useState<Sex | null>(null);
  const [age, setAge] = useState('');
  const [heightFt, setHeightFt] = useState('');
  const [heightIn, setHeightIn] = useState('');
  const [weight, setWeight] = useState('');
  const [goalWeight, setGoalWeight] = useState('');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel | null>(null);
  const [goalType, setGoalType] = useState<GoalType | null>(null);

  // Auto-fill goal weight when "Maintain" is selected
  useEffect(() => {
    if (goalType === 'maintain' && weight) {
      setGoalWeight(weight);
    }
  }, [goalType, weight]);

  const [calories, setCalories] = useState<number | null>(null);
  const [proteinG, setProteinG] = useState(0);
  const [carbsG, setCarbsG] = useState(0);
  const [fatG, setFatG] = useState(0);

  // Recalculate when inputs change
  useEffect(() => {
    if (!sex || !age || !heightFt || !weight || !activityLevel || !goalType) {
      setCalories(null);
      return;
    }

    const weightLbs = parseFloat(weight);
    const ageNum = parseInt(age, 10);
    const ft = parseInt(heightFt, 10);
    const inches = parseInt(heightIn || '0', 10);

    if (isNaN(weightLbs) || isNaN(ageNum) || isNaN(ft)) return;

    const weightKg = lbsToKg(weightLbs);
    const heightCm = ftInToCm(ft, inches);
    const activity = ACTIVITY_OPTIONS.find((a) => a.value === activityLevel)!;
    const goal = GOAL_OPTIONS.find((g) => g.value === goalType)!;

    const cal = calculateCalories(sex, weightKg, heightCm, ageNum, activity.factor, goal.adjustment);
    setCalories(cal);

    const macros = calculateMacros(cal, weightLbs);
    setProteinG(macros.proteinG);
    setCarbsG(macros.carbsG);
    setFatG(macros.fatG);
  }, [sex, age, heightFt, heightIn, weight, activityLevel, goalType]);

  const proteinPct = calories ? Math.round((proteinG * 4 / calories) * 100) : 0;
  const fatPct = calories ? Math.round((fatG * 9 / calories) * 100) : 0;
  const carbsPct = calories ? 100 - proteinPct - fatPct : 0;

  const STEP = 5;

  const adjustMacro = (macro: 'protein' | 'fat', direction: 1 | -1) => {
    if (!calories) return;

    const calPerG = macro === 'fat' ? 9 : 4;
    const currentG = macro === 'protein' ? proteinG : fatG;
    const newG = Math.max(0, currentG + direction * STEP);
    const calChange = (newG - currentG) * calPerG;

    // Carbs absorb the difference
    const newCarbsG = Math.round((carbsG * 4 - calChange) / 4);
     // Carbs cannot go below 0
    if (newCarbsG < 0) return;

    if (macro === 'protein') setProteinG(newG);
    else setFatG(newG);
    setCarbsG(newCarbsG);
  };

  const handleSave = async () => {
    if (!sex || !age || !heightFt || !weight || !activityLevel || !goalType || !calories) {
      Alert.alert('Missing fields', 'Please fill in all fields above.');
      return;
    }

    const ageNum = parseInt(age, 10);
    if (isNaN(ageNum) || ageNum < 13 || ageNum > 100) {
      Alert.alert('Invalid age', 'Age must be between 13 and 100.');
      return;
    }

    const weightLbs = parseFloat(weight);
    const goalWeightLbs = parseFloat(goalWeight);
    const ft = parseInt(heightFt, 10);
    const inches = parseInt(heightIn || '0', 10);

    if (goalType === 'lose' && goalWeightLbs >= weightLbs) {
      Alert.alert('Invalid Goal Weight', 'Goal weight must be less than your current weight when losing weight.');
      return;
    }
    if (goalType === 'gain' && goalWeightLbs <= weightLbs) {
      Alert.alert('Invalid Goal Weight', 'Goal weight must be more than your current weight when gaining weight.');
      return;
    }

    try {
      // Calculate water goal: body weight (lbs) × 0.5 = daily fl oz, rounded up to 16.9 oz glasses
      const dailyOz = weightLbs * 0.5;
      const waterGlasses = Math.min(Math.ceil(dailyOz / 16.9), 11);

      const db = await getDatabase();

      // Ensure water goal column exists
      try {
        await db.execAsync('ALTER TABLE user ADD COLUMN water_goal INTEGER DEFAULT 8');
      } catch {
        // column already exists
      }

      await db.runAsync(
        `UPDATE user SET
          sex = ?, age = ?, height_cm = ?, current_weight_kg = ?,
          activity_level = ?, goal_type = ?, goal_weight_kg = ?,
          calorie_target = ?, protein_target = ?, carb_target = ?, fat_target = ?,
          water_goal = ?
        WHERE id = 1`,
        [
          sex,
          parseInt(age, 10),
          ftInToCm(ft, inches),
          lbsToKg(weightLbs),
          activityLevel,
          goalType,
          goalWeight ? lbsToKg(parseFloat(goalWeight)) : null,
          calories,
          proteinG,
          carbsG,
          fatG,
          waterGlasses,
        ]
      );

      // Show Apple Health step on iOS, skip on Android
      if (Platform.OS === 'ios') {
        setShowHealthStep(true);
      } else {
        setAuthState('ready');
        router.replace('/(tabs)');
      }
    } catch {
      Alert.alert('Error', 'Something went wrong. Please try again.');
    }
  };

  const handleConnectHealth = async () => {
    const result = await requestHealthPermissions();
    if (result.success) {
      Alert.alert('Connected', 'Apple Health is now connected.', [
        { text: 'OK', onPress: () => { setAuthState('ready'); router.replace('/(tabs)'); } }
      ]);
    } else {
      Alert.alert('Could not connect', result.error ?? 'Unknown error. Make sure you allow access when prompted.', [
        { text: 'Try Again', onPress: handleConnectHealth },
        { text: 'Skip', onPress: () => { setAuthState('ready'); router.replace('/(tabs)'); } }
      ]);
    }
  };

  const handleSkipHealth = () => {
    setAuthState('ready');
    router.replace('/(tabs)');
  };

  if (showHealthStep) {
    return (
      <View style={styles.container}>
        <View style={styles.healthContent}>
          <View style={styles.healthIconWrap}>
            <Ionicons name="heart-circle" size={80} color={Colors.accent} />
          </View>
          <Text style={styles.title}>Connect Apple Health</Text>
          <Text style={styles.healthSubtitle}>
            Track your steps, sleep, calories burned, and heart rate right from your dashboard.
          </Text>
          <TouchableOpacity style={[styles.button, styles.healthButton]} onPress={handleConnectHealth}>
            <Text style={styles.buttonText}>Connect</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.skipLink} onPress={handleSkipHealth}>
            <Text style={styles.skipText}>Skip for now</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>About You</Text>
        <Text style={styles.subtitle}>
          We'll calculate your daily targets based on your info.
        </Text>

        {/* Sex */}
        <Text style={styles.label}>Sex</Text>
        <ToggleGroup
          options={[
            { value: 'male' as Sex, label: 'Male' },
            { value: 'female' as Sex, label: 'Female' },
          ]}
          value={sex}
          onChange={setSex}
        />

        {/* Age */}
        <Text style={styles.label}>Age</Text>
        <TextInput
          style={styles.input}
          placeholder="25"
          placeholderTextColor={Colors.textMuted}
          value={age}
          onChangeText={setAge}
          keyboardType="number-pad"
        />

        {/* Height */}
        <Text style={styles.label}>Height</Text>
        <View style={styles.row}>
          <View style={styles.rowField}>
            <TextInput
              style={styles.input}
              placeholder="5"
              placeholderTextColor={Colors.textMuted}
              value={heightFt}
              onChangeText={setHeightFt}
              keyboardType="number-pad"
            />
            <Text style={styles.unitLabel}>ft</Text>
          </View>
          <View style={styles.rowField}>
            <TextInput
              style={styles.input}
              placeholder="8"
              placeholderTextColor={Colors.textMuted}
              value={heightIn}
              onChangeText={setHeightIn}
              keyboardType="number-pad"
            />
            <Text style={styles.unitLabel}>in</Text>
          </View>
        </View>

        {/* Current Weight */}
        <Text style={styles.label}>Current Weight (lbs)</Text>
        <TextInput
          style={styles.input}
          placeholder="160"
          placeholderTextColor={Colors.textMuted}
          value={weight}
          onChangeText={setWeight}
          keyboardType="decimal-pad"
        />

        {/* Activity Level */}
        <Text style={styles.label}>Activity Level</Text>
        <ToggleGroup
          options={ACTIVITY_OPTIONS.map((a) => ({ value: a.value, label: a.label }))}
          value={activityLevel}
          onChange={setActivityLevel}
        />

        {/* Goal */}
        <Text style={styles.label}>Goal</Text>
        <ToggleGroup
          options={GOAL_OPTIONS.map((g) => ({ value: g.value, label: g.label }))}
          value={goalType}
          onChange={setGoalType}
        />

        {/* Goal Weight */}
        <Text style={styles.label}>Goal Weight (lbs){goalType === 'maintain' ? ' — matches current weight' : ''}</Text>
        {goalType === 'maintain' ? (
          <View style={[styles.input, { opacity: 0.5, justifyContent: 'center' }]}>
            <Text style={{ fontSize: 16, color: Colors.text }}>{goalWeight || weight || '—'}</Text>
          </View>
        ) : (
          <TextInput
            style={styles.input}
            placeholder="150"
            placeholderTextColor={Colors.textMuted}
            value={goalWeight}
            onChangeText={setGoalWeight}
            keyboardType="decimal-pad"
          />
        )}

        {/* Calculated targets */}
        {calories !== null && (
          <View style={styles.resultsCard}>
            <Text style={styles.resultsTitle}>YOUR DAILY TARGETS</Text>

            <View style={styles.calorieRow}>
              <Text style={styles.calorieLabel}>Calories</Text>
              <Text style={styles.calorieValue}>{calories} kcal</Text>
            </View>

            <Text style={styles.macroSectionLabel}>
              Adjust macros (tap +/- to change by {STEP}g)
            </Text>

            <View style={styles.macroRow}>
              <View style={styles.macroField}>
                <Text style={styles.macroLabel}>Protein</Text>
                <Text style={styles.macroPct}>{proteinPct}%</Text>
                <View style={styles.stepperRow}>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustMacro('protein', -1)}
                  >
                    <Text style={styles.stepperBtnText}>−</Text>
                  </TouchableOpacity>
                  <Text style={styles.macroGrams}>{proteinG}g</Text>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustMacro('protein', 1)}
                  >
                    <Text style={styles.stepperBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.macroKcal}>{proteinG * 4} kcal</Text>
              </View>
              <View style={styles.macroField}>
                <Text style={styles.macroLabel}>Carbs</Text>
                <Text style={styles.macroPct}>{carbsPct}%</Text>
                <Text style={styles.macroGrams}>{carbsG}g</Text>
                <Text style={styles.macroKcal}>{carbsG * 4} kcal</Text>
                <Text style={styles.macroHint}>auto-adjusts</Text>
              </View>
              <View style={styles.macroField}>
                <Text style={styles.macroLabel}>Fat</Text>
                <Text style={styles.macroPct}>{fatPct}%</Text>
                <View style={styles.stepperRow}>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustMacro('fat', -1)}
                  >
                    <Text style={styles.stepperBtnText}>−</Text>
                  </TouchableOpacity>
                  <Text style={styles.macroGrams}>{fatG}g</Text>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustMacro('fat', 1)}
                  >
                    <Text style={styles.stepperBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.macroKcal}>{fatG * 9} kcal</Text>
              </View>
            </View>
          </View>
        )}

        <TouchableOpacity
          style={[styles.button, !calories && styles.buttonDisabled]}
          onPress={handleSave}
          disabled={!calories}
        >
          <Text style={styles.buttonText}>Continue</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: Colors.text,
  },
  subtitle: {
    fontSize: 16,
    color: Colors.textMuted,
    marginTop: 6,
    marginBottom: 28,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 8,
    marginTop: 20,
  },
  input: {
    backgroundColor: Colors.surface,
    borderRadius: 10,
    borderWidth: 0.5,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    color: Colors.text,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  rowField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unitLabel: {
    fontSize: 15,
    color: Colors.textMuted,
    fontWeight: '600',
  },

  // Toggle group
  toggleGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  toggleOption: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  toggleOptionActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text,
  },
  toggleTextActive: {
    color: Colors.white,
  },

  // Results card
  resultsCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 20,
    marginTop: 28,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  resultsTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: 0.5,
    marginBottom: 16,
  },
  calorieRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  calorieLabel: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.text,
  },
  calorieValue: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.accent,
  },
  macroSectionLabel: {
    fontSize: 13,
    color: Colors.textMuted,
    marginBottom: 12,
  },
  macroRow: {
    flexDirection: 'row',
    gap: 10,
  },
  macroField: {
    flex: 1,
    alignItems: 'center',
  },
  macroLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 4,
  },
  macroPct: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.accent,
    marginBottom: 6,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepperBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    color: Colors.white,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 20,
  },
  macroGrams: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
    minWidth: 40,
    textAlign: 'center',
  },
  macroKcal: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 4,
  },
  macroHint: {
    fontSize: 10,
    color: Colors.textMuted,
    marginTop: 2,
    fontStyle: 'italic',
  },

  button: {
    backgroundColor: Colors.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 28,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '700',
  },

  // Health step
  healthContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  healthIconWrap: {
    marginBottom: 24,
  },
  healthSubtitle: {
    fontSize: 16,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 32,
    lineHeight: 22,
  },
  healthButton: {
    width: '100%',
    paddingVertical: 18,
  },
  skipLink: {
    marginTop: 20,
  },
  skipText: {
    fontSize: 15,
    color: Colors.textMuted,
    fontWeight: '600',
  },
});
