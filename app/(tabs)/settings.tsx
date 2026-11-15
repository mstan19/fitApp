import { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../src/constants/colors';
import { getDatabase } from '../../src/database/schema';
import { useAuth } from '../../src/context/auth';
import { isHealthAvailable, isHealthConnected, requestHealthPermissions } from '../../src/services/health';

const GOAL_OPTIONS = [
  { value: 'lose', label: 'Lose Weight', calorieOffset: -500 },
  { value: 'maintain', label: 'Maintain Weight', calorieOffset: 0 },
  { value: 'gain', label: 'Gain Weight', calorieOffset: 500 },
];

const ACTIVITY_OPTIONS = [
  { value: 'sedentary', label: 'Sedentary', description: 'Little or no exercise', factor: 1.2 },
  { value: 'light', label: 'Lightly Active', description: 'Exercise 1-3 days/week', factor: 1.375 },
  { value: 'moderate', label: 'Moderately Active', description: 'Exercise 3-5 days/week', factor: 1.55 },
  { value: 'active', label: 'Very Active', description: 'Exercise 6-7 days/week', factor: 1.725 },
];

const SEX_OPTIONS = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
];

function calculateTargets(
  sex: string,
  age: number,
  heightIn: number,
  weightLbs: number,
  activityLevel: string,
  goalType: string,
  bodyFatPct?: number,
) {
  const weightKg = weightLbs * 0.453592;
  const heightCm = heightIn * 2.54;

  let bmr: number;
  if (bodyFatPct && bodyFatPct > 0 && bodyFatPct < 100) {
    // Using the Katch-McArdle equation  when it uses lean body mass
    const leanMass = weightKg * (1 - bodyFatPct / 100);
    bmr = 370 + 21.6 * leanMass;
  } else if (sex === 'female') {
    //Use if the sex is female Mifflin-St Jeor
    bmr = 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
  } else {
    bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
  }

  const activity = ACTIVITY_OPTIONS.find((a) => a.value === activityLevel);
  const tdee = bmr * (activity?.factor ?? 1.2);

  const goal = GOAL_OPTIONS.find((g) => g.value === goalType);
  const calorieTarget = Math.round(tdee + (goal?.calorieOffset ?? 0));

  // Macro split: 30% protein, 40% carbs, 30% fat
  const proteinTarget = Math.round((calorieTarget * 0.3) / 4);
  const carbTarget = Math.round((calorieTarget * 0.4) / 4);
  const fatTarget = Math.round((calorieTarget * 0.3) / 9);

  return { calorieTarget, proteinTarget, carbTarget, fatTarget, heightCm, weightKg };
}

function OptionSelector({ options, selected, onSelect }: {
  options: { value: string; label: string; description?: string }[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  return (
    <View style={styles.optionGroup}>
      {options.map((opt) => (
        <TouchableOpacity
          key={opt.value}
          style={[styles.optionButton, selected === opt.value && styles.optionSelected]}
          onPress={() => onSelect(opt.value)}
        >
          <Text style={[styles.optionLabel, selected === opt.value && styles.optionLabelSelected]}>
            {opt.label}
          </Text>
          {opt.description && (
            <Text style={[styles.optionDesc, selected === opt.value && styles.optionDescSelected]}>
              {opt.description}
            </Text>
          )}
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const { setAuthState } = useAuth();

  const [sex, setSex] = useState('male');
  const [age, setAge] = useState('');
  const [heightFt, setHeightFt] = useState('');
  const [heightIn, setHeightIn] = useState('');
  const [weight, setWeight] = useState('');
  const [bodyFat, setBodyFat] = useState('');
  const [activityLevel, setActivityLevel] = useState('sedentary');
  const [goalType, setGoalType] = useState('maintain');
  const [waterGoal, setWaterGoal] = useState('8');
  const [calorieTarget, setCalorieTarget] = useState('');
  const [proteinTarget, setProteinTarget] = useState('');
  const [carbTarget, setCarbTarget] = useState('');
  const [fatTarget, setFatTarget] = useState('');
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [healthConnected, setHealthConnected] = useState(false);
  const [healthAvailable, setHealthAvailable] = useState(false);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        try {
          const db = await getDatabase();
          const user = await db.getFirstAsync<{
            sex: string | null;
            age: number | null;
            height_cm: number | null;
            current_weight_kg: number | null;
            body_fat_pct: number | null;
            activity_level: string | null;
            goal_type: string | null;
            calorie_target: number | null;
            protein_target: number | null;
            carb_target: number | null;
            fat_target: number | null;
          }>(
            'SELECT sex, age, height_cm, current_weight_kg, body_fat_pct, activity_level, goal_type, calorie_target, protein_target, carb_target, fat_target FROM user LIMIT 1'
          );

          try {
            const wg = await db.getFirstAsync<{ water_goal: number | null }>(
              'SELECT water_goal FROM user LIMIT 1'
            );
            if (wg?.water_goal) setWaterGoal(String(wg.water_goal));
          } catch {
            // column may not exist yet
          }

          if (user) {
            if (user.sex) setSex(user.sex);
            if (user.age) setAge(String(user.age));
            if (user.height_cm) {
              const totalInches = Math.round(user.height_cm / 2.54);
              setHeightFt(String(Math.floor(totalInches / 12)));
              setHeightIn(String(totalInches % 12));
            }
            if (user.current_weight_kg) {
              setWeight(String(Math.round(user.current_weight_kg / 0.453592 * 10) / 10));
            }
            if (user.body_fat_pct) setBodyFat(String(user.body_fat_pct));
            if (user.activity_level) setActivityLevel(user.activity_level);
            if (user.goal_type) setGoalType(user.goal_type);
            if (user.calorie_target) setCalorieTarget(String(user.calorie_target));
            if (user.protein_target) setProteinTarget(String(user.protein_target));
            if (user.carb_target) setCarbTarget(String(user.carb_target));
            if (user.fat_target) setFatTarget(String(user.fat_target));
          }
          setLoaded(true);
        } catch {
          setLoaded(true);
        }

        // Check health connection status
        setHealthAvailable(isHealthAvailable());
        const connected = await isHealthConnected();
        setHealthConnected(connected);
      })();
    }, [])
  );

  const saveToDb = async (cals: number, protein: number, carbs: number, fat: number) => {
    const ageNum = parseInt(age, 10) || 0;
    const ftNum = parseFloat(heightFt) || 0;
    const inNum = parseFloat(heightIn) || 0;
    const weightNum = parseFloat(weight) || 0;
    const bodyFatNum = parseFloat(bodyFat) || undefined;
    const waterGoalNum = parseInt(waterGoal, 10) || 8;
    const totalInches = ftNum * 12 + inNum;
    const heightCm = totalInches * 2.54;
    const weightKg = weightNum * 0.453592;

    const db = await getDatabase();

    try {
      await db.execAsync(`ALTER TABLE user ADD COLUMN water_goal INTEGER DEFAULT 8`);
    } catch {
       // column already exists 
     }

    await db.runAsync(
      `UPDATE user SET
        sex = ?, age = ?, height_cm = ?, current_weight_kg = ?, body_fat_pct = ?,
        activity_level = ?, goal_type = ?, water_goal = ?,
        calorie_target = ?, protein_target = ?, carb_target = ?, fat_target = ?
      WHERE id = 1`,
      [sex, ageNum, heightCm, weightKg, bodyFatNum ?? null, activityLevel, goalType, waterGoalNum,
       cals, protein, carbs, fat]
    );

    setCalorieTarget(String(cals));
    setProteinTarget(String(protein));
    setCarbTarget(String(carbs));
    setFatTarget(String(fat));

    Alert.alert(
      'Settings Saved',
      `Daily target: ${cals} cal\nProtein: ${protein}g · Carbs: ${carbs}g · Fat: ${fat}g`,
      [{ text: 'OK', onPress: () => router.back() }]
    );
  };

  const handleSave = async () => {
    const ageNum = parseInt(age, 10) || 0;
    if (ageNum < 13 || ageNum > 100) {
      Alert.alert('Invalid age', 'Age must be between 13 and 100.');
      return;
    }

    const userCals = parseInt(calorieTarget, 10) || 0;
    const userProtein = parseInt(proteinTarget, 10) || 0;
    const userCarbs = parseInt(carbTarget, 10) || 0;
    const userFat = parseInt(fatTarget, 10) || 0;

    setSaving(true);

    try {
      if (userCals > 0) {
        await saveToDb(userCals, userProtein, userCarbs, userFat);
      } else {
        // If no calorie target then just save profile and water goal
        const waterGoalNum = parseInt(waterGoal, 10) || 8;
        const db = await getDatabase();
        try {
          await db.execAsync(`ALTER TABLE user ADD COLUMN water_goal INTEGER DEFAULT 8`);
        } catch { 
          //it already exists
         }

        const ftNum = parseFloat(heightFt) || 0;
        const inNum = parseFloat(heightIn) || 0;
        const weightNum = parseFloat(weight) || 0;
        const bodyFatNum = parseFloat(bodyFat) || undefined;
        const heightCm = (ftNum * 12 + inNum) * 2.54;
        const weightKg = weightNum * 0.453592;

        await db.runAsync(
          `UPDATE user SET sex = ?, age = ?, height_cm = ?, current_weight_kg = ?, body_fat_pct = ?,
           activity_level = ?, goal_type = ?, water_goal = ? WHERE id = 1`,
          [sex, ageNum, heightCm, weightKg, bodyFatNum ?? null, activityLevel, goalType, waterGoalNum]
        );
        Alert.alert('Settings Saved', `Water goal: ${waterGoalNum} glasses (${Math.round(waterGoalNum * 16.9)} fl oz)`,
          [{ text: 'OK', onPress: () => router.back() }]);
      }
    } catch {
      Alert.alert('Error', 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  // Compute TDEE from profile. Returns null if profile is incomplete
  const getTDEE = useCallback((overrides?: { goal?: string; activity?: string; s?: string }) => {
    const ageNum = parseInt(age, 10) || 0;
    const ftNum = parseFloat(heightFt) || 0;
    const inNum = parseFloat(heightIn) || 0;
    const weightNum = parseFloat(weight) || 0;
    const bodyFatNum = parseFloat(bodyFat) || undefined;
    const totalInches = ftNum * 12 + inNum;
    if (ageNum <= 0 || totalInches <= 0 || weightNum <= 0) return null;

    const weightKg = weightNum * 0.453592;
    const heightCm = totalInches * 2.54;

    let bmr: number;
    if (bodyFatNum && bodyFatNum > 0 && bodyFatNum < 100) {
      const leanMass = weightKg * (1 - bodyFatNum / 100);
      bmr = 370 + 21.6 * leanMass;
    } else if ((overrides?.s ?? sex) === 'female') {
      bmr = 10 * weightKg + 6.25 * heightCm - 5 * ageNum - 161;
    } else {
      bmr = 10 * weightKg + 6.25 * heightCm - 5 * ageNum + 5;
    }

    const activity = ACTIVITY_OPTIONS.find((a) => a.value === (overrides?.activity ?? activityLevel));
    return Math.round(bmr * (activity?.factor ?? 1.2));
  }, [age, heightFt, heightIn, weight, bodyFat, sex, activityLevel]);

  // Infer goal type from calories vs TDEE
  const inferGoalFromCalories = useCallback((cals: number) => {
    const tdee = getTDEE();
    if (!tdee) return;
    if (cals < tdee - 250) {
      setGoalType('lose');
    } else if (cals > tdee + 250) {
      setGoalType('gain');
    } else {
      setGoalType('maintain');
    }
  }, [getTDEE]);

  // Recalculate all macros from profile and goal used when sex/activity/goal selectors change
  const recalcMacros = (overrides?: { goal?: string; activity?: string; s?: string }) => {
    const ageNum = parseInt(age, 10) || 0;
    const ftNum = parseFloat(heightFt) || 0;
    const inNum = parseFloat(heightIn) || 0;
    const weightNum = parseFloat(weight) || 0;
    const bodyFatNum = parseFloat(bodyFat) || undefined;
    const totalInches = ftNum * 12 + inNum;
    if (ageNum <= 0 || totalInches <= 0 || weightNum <= 0) return;

    const calc = calculateTargets(
      overrides?.s ?? sex,
      ageNum,
      totalInches,
      weightNum,
      overrides?.activity ?? activityLevel,
      overrides?.goal ?? goalType,
      bodyFatNum,
    );
    lastEditedRef.current = null;
    setCalorieTarget(String(calc.calorieTarget));
    setProteinTarget(String(calc.proteinTarget));
    setCarbTarget(String(calc.carbTarget));
    setFatTarget(String(calc.fatTarget));
  };

  // When the user edits calories directly, make sure to validate against profile, infer goal, recalculate macros
  const onCaloriesEdited = useCallback(() => {
    let cals = parseInt(calorieTarget, 10) || 0;
    if (cals <= 0) return;

    // The lowest the person can set their calories is to 1200
    if (cals < 1200) {
      cals = 1200;
      setCalorieTarget('1200');
      Alert.alert('Minimum Calories', 'Calorie target has been set to the minimum of 1,200.');
    }

    // Validate against TDEE if profile is complete
    const tdee = getTDEE();
    if (tdee) {
      if (cals > tdee + 1000) {
        Alert.alert(
          'High Calorie Target',
          `Your maintenance (TDEE) is ~${tdee} cal based on your profile. ${cals} cal is ${cals - tdee} above that.`,
        );
      }
    }

    inferGoalFromCalories(cals);
    lastEditedRef.current = null;
    setProteinTarget(String(Math.round((cals * 0.3) / 4)));
    setCarbTarget(String(Math.round((cals * 0.4) / 4)));
    setFatTarget(String(Math.round((cals * 0.3) / 9)));
  }, [calorieTarget, inferGoalFromCalories, getTDEE]);

  // Track which macro was edited second-to-last so we know which one to auto-adjust
  const lastEditedRef = useRef<'protein' | 'carbs' | 'fat' | null>(null);

  // When the user edits one macro (e.g. protein), the app keeps that macro and the previously edited macro fixed, then auto-adjusts the third macro to still hit the calorie target
  const onProteinEdited = useCallback(() => {
    const cals = parseInt(calorieTarget, 10) || 0;
    const pro = parseInt(proteinTarget, 10) || 0;
    if (cals <= 0 || pro < 0) return;

    const prev = lastEditedRef.current;
    lastEditedRef.current = 'protein';
    // Adjusting the macros
    if (prev === 'carbs') {
      // Protein and carbs fixed then adjust fat
      const carb = parseInt(carbTarget, 10) || 0;
      const remaining = Math.max(cals - pro * 4 - carb * 4, 0);
      setFatTarget(String(Math.round(remaining / 9)));
    } else if (prev === 'fat') {
      // Protein and fat fixed then adjust carbs
      const f = parseInt(fatTarget, 10) || 0;
      const remaining = Math.max(cals - pro * 4 - f * 9, 0);
      setCarbTarget(String(Math.round(remaining / 4)));
    } else {
      // If no previous edit, then split remaining between carbs (60%) and fat (40%)
      const remaining = Math.max(cals - pro * 4, 0);
      setCarbTarget(String(Math.round((remaining * 0.6) / 4)));
      setFatTarget(String(Math.round((remaining * 0.4) / 9)));
    }
  }, [calorieTarget, proteinTarget, carbTarget, fatTarget]);

  const onCarbsEdited = useCallback(() => {
    const cals = parseInt(calorieTarget, 10) || 0;
    const carb = parseInt(carbTarget, 10) || 0;
    if (cals <= 0 || carb < 0) return;

    const prev = lastEditedRef.current;
    lastEditedRef.current = 'carbs';

    if (prev === 'protein') {
      // Carbs and protein fixed then adjust fat
      const pro = parseInt(proteinTarget, 10) || 0;
      const remaining = Math.max(cals - carb * 4 - pro * 4, 0);
      setFatTarget(String(Math.round(remaining / 9)));
    } else if (prev === 'fat') {
      // Carbs and fat fixed then adjust protein
      const f = parseInt(fatTarget, 10) || 0;
      const remaining = Math.max(cals - carb * 4 - f * 9, 0);
      setProteinTarget(String(Math.round(remaining / 4)));
    } else {
      // If there are no previous edit, then split the remaining between protein (50%) and fat (50%)
      const remaining = Math.max(cals - carb * 4, 0);
      setProteinTarget(String(Math.round((remaining * 0.5) / 4)));
      setFatTarget(String(Math.round((remaining * 0.5) / 9)));
    }
  }, [calorieTarget, proteinTarget, carbTarget, fatTarget]);

  const onFatEdited = useCallback(() => {
    const cals = parseInt(calorieTarget, 10) || 0;
    const f = parseInt(fatTarget, 10) || 0;
    if (cals <= 0 || f < 0) return;

    const prev = lastEditedRef.current;
    lastEditedRef.current = 'fat';

    if (prev === 'protein') {
      // Fat and protein fixed then adjust carbs
      const pro = parseInt(proteinTarget, 10) || 0;
      const remaining = Math.max(cals - f * 9 - pro * 4, 0);
      setCarbTarget(String(Math.round(remaining / 4)));
    } else if (prev === 'carbs') {
      // Fat and carbs fixed then adjust protein
      const carb = parseInt(carbTarget, 10) || 0;
      const remaining = Math.max(cals - f * 9 - carb * 4, 0);
      setProteinTarget(String(Math.round(remaining / 4)));
    } else {
      // If no previous edit, then split remaining between protein (40%) and carbs (60%)
      const remaining = Math.max(cals - f * 9, 0);
      setProteinTarget(String(Math.round((remaining * 0.4) / 4)));
      setCarbTarget(String(Math.round((remaining * 0.6) / 4)));
    }
  }, [calorieTarget, proteinTarget, carbTarget, fatTarget]);

  if (!loaded) return null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
        <Text style={styles.backText}>{'\u2190'} Back</Text>
      </TouchableOpacity>
      <Text style={styles.title}>Settings</Text>

      {/* Sex */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>SEX</Text>
        <OptionSelector options={SEX_OPTIONS} selected={sex} onSelect={(v) => { setSex(v); recalcMacros({ s: v }); }} />
      </View>

      {/* Age */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>AGE</Text>
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Age"
            placeholderTextColor={Colors.textMuted}
            keyboardType="number-pad"
            value={age}
            onChangeText={setAge}
            onEndEditing={() => recalcMacros()}
          />
          <Text style={styles.inputUnit}>years</Text>
        </View>
      </View>

      {/* Height */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>HEIGHT</Text>
        <View style={styles.inputRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="Feet"
            placeholderTextColor={Colors.textMuted}
            keyboardType="decimal-pad"
            value={heightFt}
            onChangeText={setHeightFt}
            onEndEditing={() => recalcMacros()}
          />
          <Text style={styles.inputUnit}>ft</Text>
          <TextInput
            style={[styles.input, { flex: 1, marginLeft: 12 }]}
            placeholder="Inches"
            placeholderTextColor={Colors.textMuted}
            keyboardType="decimal-pad"
            value={heightIn}
            onChangeText={setHeightIn}
            onEndEditing={() => recalcMacros()}
          />
          <Text style={styles.inputUnit}>in</Text>
        </View>
      </View>

      {/* Weight */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>CURRENT WEIGHT</Text>
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Weight"
            placeholderTextColor={Colors.textMuted}
            keyboardType="decimal-pad"
            value={weight}
            onChangeText={setWeight}
            onEndEditing={() => recalcMacros()}
          />
          <Text style={styles.inputUnit}>lbs</Text>
        </View>
      </View>

      {/* Body Fat */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>BODY FAT PERCENTAGE (OPTIONAL)</Text>
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Body fat"
            placeholderTextColor={Colors.textMuted}
            keyboardType="decimal-pad"
            value={bodyFat}
            onChangeText={setBodyFat}
            onEndEditing={() => recalcMacros()}
          />
          <Text style={styles.inputUnit}>%</Text>
        </View>
      </View>

      {/* Activity Level */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>ACTIVITY LEVEL</Text>
        <OptionSelector options={ACTIVITY_OPTIONS} selected={activityLevel} onSelect={(v) => { setActivityLevel(v); recalcMacros({ activity: v }); }} />
      </View>

      {/* Goal */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>GOAL</Text>
        <OptionSelector options={GOAL_OPTIONS} selected={goalType} onSelect={(v) => { setGoalType(v); recalcMacros({ goal: v }); }} />
      </View>

      {/* Macros */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>DAILY MACROS</Text>
        {(() => {
          const tdee = getTDEE();
          if (!tdee) return null;
          return (
            <View style={styles.tdeeInfo}>
              <Text style={styles.tdeeText}>
                Your maintenance: <Text style={styles.tdeeBold}>{tdee} cal</Text>
                {'  '}(Lose: {Math.max(tdee - 500, 1200)} · Gain: {tdee + 500})
              </Text>
            </View>
          );
        })()}
        <View style={styles.macroRow}>
          <View style={styles.macroField}>
            <Text style={styles.macroFieldLabel}>Calories</Text>
            <TextInput
              style={styles.macroInput}
              placeholder="--"
              placeholderTextColor={Colors.textMuted}
              keyboardType="number-pad"
              value={calorieTarget}
              onChangeText={setCalorieTarget}
              onEndEditing={onCaloriesEdited}
            />
          </View>
          <View style={styles.macroField}>
            <Text style={styles.macroFieldLabel}>Protein (g)</Text>
            <TextInput
              style={styles.macroInput}
              placeholder="--"
              placeholderTextColor={Colors.textMuted}
              keyboardType="number-pad"
              value={proteinTarget}
              onChangeText={setProteinTarget}
              onEndEditing={onProteinEdited}
            />
          </View>
        </View>
        <View style={styles.macroRow}>
          <View style={styles.macroField}>
            <Text style={styles.macroFieldLabel}>Carbs (g)</Text>
            <TextInput
              style={styles.macroInput}
              placeholder="--"
              placeholderTextColor={Colors.textMuted}
              keyboardType="number-pad"
              value={carbTarget}
              onChangeText={setCarbTarget}
              onEndEditing={onCarbsEdited}
            />
          </View>
          <View style={styles.macroField}>
            <Text style={styles.macroFieldLabel}>Fat (g)</Text>
            <TextInput
              style={styles.macroInput}
              placeholder="--"
              placeholderTextColor={Colors.textMuted}
              keyboardType="number-pad"
              value={fatTarget}
              onChangeText={setFatTarget}
              onEndEditing={onFatEdited}
            />
          </View>
        </View>
      </View>

      {/* Water Goal */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>DAILY WATER GOAL</Text>
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="8"
            placeholderTextColor={Colors.textMuted}
            keyboardType="number-pad"
            value={waterGoal}
            onChangeText={(v) => {
              const n = parseInt(v, 10);
              if (v === '' || (n >= 1 && n <= 11)) setWaterGoal(v);
            }}
            maxLength={2}
          />
          <Text style={styles.inputUnit}>glasses (max 11)</Text>
        </View>
        <Text style={styles.waterHint}>
          {parseInt(waterGoal, 10) > 0 ? `${Math.round(parseInt(waterGoal, 10) * 16.9)} fl oz total` : ''}
        </Text>
      </View>

      {/* Apple Health */}
      {healthAvailable && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>HEALTH</Text>
          <TouchableOpacity
            style={[styles.healthRow, healthConnected && styles.healthRowConnected]}
            onPress={async () => {
              if (healthConnected) return;
              const result = await requestHealthPermissions();
              if (result.success) {
                setHealthConnected(true);
                Alert.alert('Connected', 'Apple Health is now connected.');
              } else {
                Alert.alert('Error', result.error ?? 'Could not connect to Apple Health.');
              }
            }}
            disabled={healthConnected}
          >
            <View style={styles.healthRowLeft}>
              <Ionicons
                name="heart-circle"
                size={28}
                color={healthConnected ? Colors.accent : Colors.textMuted}
              />
              <Text style={styles.healthRowText}>Apple Health</Text>
            </View>
            {healthConnected ? (
              <View style={styles.healthBadge}>
                <Ionicons name="checkmark-circle" size={18} color={Colors.accent} />
                <Text style={styles.healthBadgeText}>Connected</Text>
              </View>
            ) : (
              <Text style={styles.healthConnectText}>Connect</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* Save */}
      <TouchableOpacity
        style={[styles.saveButton, saving && styles.saveButtonDisabled]}
        onPress={handleSave}
        disabled={saving}
      >
        <Text style={styles.saveButtonText}>{saving ? 'Saving...' : 'Save Settings'}</Text>
      </TouchableOpacity>

      {/* Logout */}
      <TouchableOpacity
        style={styles.logoutButton}
        onPress={() => {
          Alert.alert('Log Out', 'Are you sure you want to log out?', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Log Out',
              style: 'destructive',
              onPress: async () => {
                try {
                  const db = await getDatabase();
                  await db.runAsync('DELETE FROM chat_messages');
                  await db.runAsync('DELETE FROM diary_entries');
                  await db.runAsync('DELETE FROM food');
                  await db.runAsync('DELETE FROM water_intake');
                  await db.runAsync('DELETE FROM weight_log');
                  await db.runAsync('DELETE FROM recipe_items');
                  await db.runAsync('DELETE FROM recipe');
                } catch {
                  // ignore
                }
                setAuthState('no-user');
                router.replace('/login');
              },
            },
          ]);
        }}
      >
        <Text style={styles.logoutButtonText}>Log Out</Text>
      </TouchableOpacity>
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
  backButton: {
    marginBottom: 4,
  },
  backText: {
    fontSize: 15,
    color: Colors.accent,
    fontWeight: '600',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.text,
    marginBottom: 24,
  },

  section: {
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: 0.5,
    marginBottom: 10,
  },

  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  inputUnit: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.textMuted,
    marginLeft: 10,
  },
  waterHint: {
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 6,
  },

  optionGroup: {
    gap: 8,
  },
  optionButton: {
    backgroundColor: Colors.surface,
    borderRadius: 10,
    padding: 14,
    borderWidth: 1.5,
    borderColor: Colors.border,
  },
  optionSelected: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentLight,
  },
  optionLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  optionLabelSelected: {
    color: Colors.accent,
  },
  optionDesc: {
    fontSize: 13,
    color: Colors.textMuted,
    marginTop: 2,
  },
  optionDescSelected: {
    color: Colors.accent,
  },

  macroRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  macroField: {
    flex: 1,
  },
  macroFieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textMuted,
    marginBottom: 6,
  },
  macroInput: {
    backgroundColor: Colors.surface,
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  tdeeInfo: {
    backgroundColor: Colors.accentLight,
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  tdeeText: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  tdeeBold: {
    fontWeight: '700',
    color: Colors.accent,
  },

  saveButton: {
    backgroundColor: Colors.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  saveButtonDisabled: {
    opacity: 0.5,
  },
  saveButtonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '700',
  },
  logoutButton: {
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 20,
    borderWidth: 1.5,
    borderColor: Colors.danger,
  },
  logoutButtonText: {
    color: Colors.danger,
    fontSize: 16,
    fontWeight: '700',
  },

  // Health
  healthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 10,
    padding: 14,
    borderWidth: 1.5,
    borderColor: Colors.border,
  },
  healthRowConnected: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentLight,
  },
  healthRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  healthRowText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  healthBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  healthBadgeText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.accent,
  },
  healthConnectText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.accent,
  },
});
