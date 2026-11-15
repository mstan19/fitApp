import { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { Colors } from '../../src/constants/colors';
import { getDatabase } from '../../src/database/schema';

function NutrientBar({ label, current, target, unit }: {
  label: string;
  current: number;
  target: number;
  unit: string;
}) {
  const progress = target > 0 ? Math.min(current / target, 1) : 0;
  const isOver = current > target;

  return (
    <View style={styles.barRow}>
      <View style={styles.barHeader}>
        <Text style={[styles.barLabel, isOver && { color: Colors.danger }]}>{label}</Text>
        <Text style={[styles.barValue, isOver && { color: Colors.danger }]}>{current}/{target}{unit}</Text>
      </View>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${progress * 100}%` }, isOver && { backgroundColor: Colors.danger }]} />
      </View>
    </View>
  );
}

export default function NutrientsScreen() {
  const [caloriesTarget, setCaloriesTarget] = useState(2100);
  const [proteinTarget, setProteinTarget] = useState(150);
  const [carbTarget, setCarbTarget] = useState(220);
  const [fatTarget, setFatTarget] = useState(70);

  const [calories, setCalories] = useState(0);
  const [protein, setProtein] = useState(0);
  const [carbs, setCarbs] = useState(0);
  const [fat, setFat] = useState(0);
  const [satFat, setSatFat] = useState(0);
  const [fiber, setFiber] = useState(0);
  const [sugar, setSugar] = useState(0);
  const [sodium, setSodium] = useState(0);
  const [cholesterol, setCholesterol] = useState(0);
  const [potassium, setPotassium] = useState(0);
  const [vitaminD, setVitaminD] = useState(0);
  const [calcium, setCalcium] = useState(0);
  const [iron, setIron] = useState(0);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        try {
          const db = await getDatabase();
          const today = new Date().toISOString().split('T')[0];

          // Load user goals
          const user = await db.getFirstAsync<{
            calorie_target: number;
            protein_target: number;
            carb_target: number;
            fat_target: number;
          }>('SELECT calorie_target, protein_target, carb_target, fat_target FROM user LIMIT 1');

          if (user) {
            setCaloriesTarget(user.calorie_target);
            setProteinTarget(user.protein_target);
            setCarbTarget(user.carb_target);
            setFatTarget(user.fat_target);
          }

          // Load today's nutrient totals
          const rows = await db.getAllAsync<{
            quantity: number;
            calories: number | null;
            protein_g: number | null;
            total_carbs_g: number | null;
            total_fat_g: number | null;
            sat_fat_g: number | null;
            fiber_g: number | null;
            total_sugars_g: number | null;
            sodium_mg: number | null;
            cholesterol_mg: number | null;
            potassium_mg: number | null;
            vitamin_d_ug: number | null;
            calcium_mg: number | null;
            iron_mg: number | null;
          }>(
            `SELECT de.quantity, f.calories, f.protein_g, f.total_carbs_g, f.total_fat_g,
                    f.sat_fat_g, f.fiber_g, f.total_sugars_g, f.sodium_mg, f.cholesterol_mg,
                    f.potassium_mg, f.vitamin_d_ug, f.calcium_mg, f.iron_mg
             FROM diary_entries de
             JOIN food f ON f.id = de.food_id
             WHERE de.entry_date = ?`,
            [today]
          );

          let tCal = 0, tPro = 0, tCarb = 0, tFat = 0, tSatFat = 0, tFiber = 0, tSugar = 0;
          let tSodium = 0, tChol = 0, tPot = 0, tVitD = 0, tCalcium = 0, tIron = 0;

          for (const r of rows) {
            const mult = r.quantity / 100;
            if (r.calories != null) tCal += r.calories * mult;
            if (r.protein_g != null) tPro += r.protein_g * mult;
            if (r.total_carbs_g != null) tCarb += r.total_carbs_g * mult;
            if (r.total_fat_g != null) tFat += r.total_fat_g * mult;
            if (r.sat_fat_g != null) tSatFat += r.sat_fat_g * mult;
            if (r.fiber_g != null) tFiber += r.fiber_g * mult;
            if (r.total_sugars_g != null) tSugar += r.total_sugars_g * mult;
            if (r.sodium_mg != null) tSodium += r.sodium_mg * mult;
            if (r.cholesterol_mg != null) tChol += r.cholesterol_mg * mult;
            if (r.potassium_mg != null) tPot += r.potassium_mg * mult;
            if (r.vitamin_d_ug != null) tVitD += r.vitamin_d_ug * mult;
            if (r.calcium_mg != null) tCalcium += r.calcium_mg * mult;
            if (r.iron_mg != null) tIron += r.iron_mg * mult;
          }

          setCalories(Math.round(tCal));
          setProtein(Math.round(tPro));
          setCarbs(Math.round(tCarb));
          setFat(Math.round(tFat));
          setSatFat(Math.round(tSatFat));
          setFiber(Math.round(tFiber));
          setSugar(Math.round(tSugar));
          setSodium(Math.round(tSodium));
          setCholesterol(Math.round(tChol));
          setPotassium(Math.round(tPot));
          setVitaminD(Math.round(tVitD));
          setCalcium(Math.round(tCalcium));
          setIron(Math.round(tIron));
        } catch {
          // keep defaults
        }
      })();
    }, [])
  );

  const caloriesLeft = caloriesTarget - calories;
  const caloriesPercent = caloriesTarget > 0 ? Math.round((calories / caloriesTarget) * 100) : 0;
  const isOverCalories = calories > caloriesTarget;
  const ringColor = isOverCalories ? Colors.danger : caloriesPercent > 0 ? Colors.progress : Colors.border;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.dateText}>
          {new Date().toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }).toUpperCase().replace(',', ' \u00B7')}
        </Text>
        <Text style={styles.title}>Nutrients</Text>
      </View>

      {/* Calories Today */}
      <View style={styles.card}>
        <View style={styles.caloriesHeader}>
          <View>
            <Text style={styles.cardLabel}>CALORIES TODAY</Text>
            <Text style={[styles.caloriesBig, isOverCalories && { color: Colors.danger }]}>{calories}</Text>
            <Text style={styles.caloriesSub}>
              of {caloriesTarget} goal · <Text style={[styles.caloriesBold, isOverCalories && { color: Colors.danger }]}>
                {isOverCalories ? `${Math.abs(caloriesLeft)} over` : `${caloriesLeft} left`}
              </Text>
            </Text>
          </View>
          <View style={styles.progressContainer}>
            <Svg width={72} height={72}>
              <Circle
                cx={36}
                cy={36}
                r={30}
                stroke={Colors.border}
                strokeWidth={5}
                fill="none"
              />
              <Circle
                cx={36}
                cy={36}
                r={30}
                stroke={ringColor}
                strokeWidth={5}
                fill="none"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 30}`}
                strokeDashoffset={`${2 * Math.PI * 30 * (1 - Math.min(caloriesPercent / 100, 1))}`}
                transform="rotate(-90, 36, 36)"
              />
            </Svg>
            <Text style={[styles.percentText, { color: ringColor }]}>{caloriesPercent}%</Text>
          </View>
        </View>
      </View>

      {/* Macronutrients */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>MACRONUTRIENTS</Text>
        <NutrientBar label="Protein" current={protein} target={proteinTarget} unit="g" />
        <NutrientBar label="Carbohydrates" current={carbs} target={carbTarget} unit="g" />
        <NutrientBar label="Fat" current={fat} target={fatTarget} unit="g" />
        <NutrientBar label="Saturated Fat" current={satFat} target={20} unit="g" />
        <NutrientBar label="Dietary Fiber" current={fiber} target={30} unit="g" />
        <NutrientBar label="Sugar" current={sugar} target={50} unit="g" />
      </View>

      {/* Micronutrients */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>MICRONUTRIENTS</Text>
        <NutrientBar label="Sodium" current={sodium} target={2300} unit="mg" />
        <NutrientBar label="Cholesterol" current={cholesterol} target={300} unit="mg" />
        <NutrientBar label="Potassium" current={potassium} target={3500} unit="mg" />
        <NutrientBar label="Vitamin D" current={vitaminD} target={20} unit="mcg" />
        <NutrientBar label="Calcium" current={calcium} target={1000} unit="mg" />
        <NutrientBar label="Iron" current={iron} target={18} unit="mg" />
      </View>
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
    marginBottom: 12,
  },

  // Calories
  caloriesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  caloriesBig: {
    fontSize: 40,
    fontWeight: '800',
    color: Colors.text,
    marginTop: 4,
  },
  caloriesSub: {
    fontSize: 14,
    color: Colors.textMuted,
    marginTop: 2,
  },
  caloriesBold: {
    fontWeight: '700',
    color: Colors.text,
  },
  progressContainer: {
    width: 72,
    height: 72,
    justifyContent: 'center',
    alignItems: 'center',
  },
  percentText: {
    fontSize: 16,
    fontWeight: '700',
    position: 'absolute',
  },

  // Nutrient bars
  barRow: {
    marginBottom: 16,
  },
  barHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  barLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
  },
  barValue: {
    fontSize: 13,
    color: Colors.textMuted,
  },
  barTrack: {
    height: 6,
    backgroundColor: Colors.border,
    borderRadius: 3,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: Colors.progress,
    borderRadius: 3,
  },
});
