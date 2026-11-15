import { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../../src/constants/colors';
import { getDatabase } from '../../../src/database/schema';

interface Ingredient {
  foodId: number;
  name: string;
  quantity: number;
  servingUnit: string;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

export default function RecipeDetailScreen() {
  const router = useRouter();
  const { recipeId, meal, date } = useLocalSearchParams<{ recipeId: string; meal?: string; date?: string }>();
  const entryDate = date || new Date().toISOString().split('T')[0];

  const [name, setName] = useState('');
  const [servings, setServings] = useState(1);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [selectedMeal, setSelectedMeal] = useState(meal || 'breakfast');
  const [logging, setLogging] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!recipeId) return;
      (async () => {
        try {
          const db = await getDatabase();
          const recipe = await db.getFirstAsync<{ name: string; servings: number }>(
            'SELECT name, servings FROM recipe WHERE id = ?', [recipeId]
          );
          if (recipe) {
            setName(recipe.name);
            setServings(recipe.servings);
          }

          const items = await db.getAllAsync<{
            food_id: number; quantity: number; serving_unit: string; name: string;
            calories: number | null; protein_g: number | null;
            total_carbs_g: number | null; total_fat_g: number | null;
            food_serving_unit: string | null;
          }>(
            `SELECT ri.food_id, ri.quantity, ri.serving_unit, f.name, f.calories, f.protein_g, f.total_carbs_g, f.total_fat_g, f.serving_unit AS food_serving_unit
             FROM recipe_items ri JOIN food f ON f.id = ri.food_id WHERE ri.recipe_id = ?`,
            [recipeId]
          );

          setIngredients(items.map(i => ({
            foodId: i.food_id,
            name: i.name,
            quantity: i.quantity,
            servingUnit: i.serving_unit || i.food_serving_unit || 'g',
            calories: i.calories,
            proteinG: i.protein_g,
            carbsG: i.total_carbs_g,
            fatG: i.total_fat_g,
          })));
        } catch { 
          //ignore
         }
      })();
    }, [recipeId])
  );

  const perServing = (() => {
    let cal = 0, p = 0, c = 0, f = 0;
    for (const ing of ingredients) {
      const mult = ing.quantity / 100;
      cal += (ing.calories ?? 0) * mult;
      p += (ing.proteinG ?? 0) * mult;
      c += (ing.carbsG ?? 0) * mult;
      f += (ing.fatG ?? 0) * mult;
    }
    const s = servings || 1;
    return {
      calories: Math.round(cal / s),
      protein: Math.round(p / s),
      carbs: Math.round(c / s),
      fat: Math.round(f / s),
    };
  })();

  const handleLog = useCallback(async () => {
    setLogging(true);
    try {
      const db = await getDatabase();
      const now = new Date().toISOString();
      const servingMult = 1 / (servings || 1);

      for (const ing of ingredients) {
        await db.runAsync(
          `INSERT INTO diary_entries (food_id, entry_date, meal_type, quantity, serving_unit, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [ing.foodId, entryDate, selectedMeal, Math.round(ing.quantity * servingMult), ing.servingUnit, now]
        );
      }

      router.dismissAll();
    } catch {
      Alert.alert('Error', 'Could not add to diary.');
      setLogging(false);
    }
  }, [ingredients, servings, selectedMeal, entryDate, router]);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color={Colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Meal Detail</Text>
          <View style={{ width: 24 }} />
        </View>

        {/* Name */}
        <Text style={styles.recipeName}>{name}</Text>

        {/* Servings */}
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Number of Servings</Text>
          <Text style={styles.infoValue}>{servings}</Text>
        </View>

        {/* Meal selector */}
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Meal</Text>
          <View style={styles.mealSelector}>
            {MEALS.map((m) => (
              <TouchableOpacity
                key={m}
                style={[styles.mealButton, selectedMeal === m && styles.mealButtonActive]}
                onPress={() => setSelectedMeal(m)}
              >
                <Text style={[styles.mealButtonText, selectedMeal === m && styles.mealButtonTextActive]}>
                  {m.charAt(0).toUpperCase() + m.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Nutrition summary */}
        <View style={styles.nutritionCard}>
          <View style={styles.nutritionRow}>
            <View style={styles.nutritionItem}>
              <Text style={styles.nutritionValue}>{perServing.calories}</Text>
              <Text style={styles.nutritionLabel}>cal</Text>
            </View>
            <View style={styles.nutritionItem}>
              <Text style={styles.nutritionValue}>{perServing.protein}g</Text>
              <Text style={styles.nutritionLabel}>Protein</Text>
            </View>
            <View style={styles.nutritionItem}>
              <Text style={styles.nutritionValue}>{perServing.carbs}g</Text>
              <Text style={styles.nutritionLabel}>Carbs</Text>
            </View>
            <View style={styles.nutritionItem}>
              <Text style={styles.nutritionValue}>{perServing.fat}g</Text>
              <Text style={styles.nutritionLabel}>Fat</Text>
            </View>
          </View>
        </View>

        {/* Ingredients */}
        <Text style={styles.sectionTitle}>Meal Items</Text>
        {ingredients.map((ing, index) => {
          const cal = Math.round((ing.calories ?? 0) * ing.quantity / 100);
          return (
            <View key={`${ing.foodId}-${index}`} style={styles.ingredientRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ingredientName}>{ing.name}</Text>
                <Text style={styles.ingredientDetail}>{ing.quantity} {ing.servingUnit}</Text>
              </View>
              <Text style={styles.ingredientCal}>{cal}</Text>
            </View>
          );
        })}

        {/* Bottom buttons */}
        <View style={styles.bottomButtons}>
          <TouchableOpacity
            style={styles.editButton}
            onPress={() => router.push({
              pathname: '/diary/create-recipe',
              params: { recipeId, meal: selectedMeal, date: entryDate },
            })}
          >
            <Ionicons name="create-outline" size={18} color={Colors.accent} />
            <Text style={styles.editButtonText}>Edit</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.logButton, logging && { opacity: 0.5 }]}
            onPress={handleLog}
            disabled={logging}
          >
            <Text style={styles.logButtonText}>
              {logging ? 'Adding...' : `Add to ${selectedMeal.charAt(0).toUpperCase() + selectedMeal.slice(1)}`}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 20, paddingTop: 60, paddingBottom: 40 },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 20,
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: Colors.accent },

  recipeName: { fontSize: 24, fontWeight: '800', color: Colors.text, marginBottom: 20 },

  infoRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 14, borderBottomWidth: 0.5, borderBottomColor: Colors.border,
  },
  infoLabel: { fontSize: 16, color: Colors.text },
  infoValue: { fontSize: 16, fontWeight: '600', color: Colors.accent },

  mealSelector: { flexDirection: 'row', gap: 6 },
  mealButton: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
    borderWidth: 1, borderColor: Colors.border,
  },
  mealButtonActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  mealButtonText: { fontSize: 13, fontWeight: '600', color: Colors.textMuted },
  mealButtonTextActive: { color: Colors.white },

  nutritionCard: {
    backgroundColor: Colors.accentLight, borderRadius: 12, padding: 16, marginTop: 20,
  },
  nutritionRow: { flexDirection: 'row', justifyContent: 'space-around' },
  nutritionItem: { alignItems: 'center' },
  nutritionValue: { fontSize: 20, fontWeight: '700', color: Colors.accent },
  nutritionLabel: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },

  sectionTitle: {
    fontSize: 18, fontWeight: '700', color: Colors.text, marginTop: 24, marginBottom: 12,
  },

  ingredientRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
    borderBottomWidth: 0.5, borderBottomColor: Colors.border,
  },
  ingredientName: { fontSize: 15, fontWeight: '600', color: Colors.text },
  ingredientDetail: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  ingredientCal: { fontSize: 15, fontWeight: '600', color: Colors.textMuted },

  bottomButtons: { marginTop: 30, gap: 12 },
  editButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: Colors.accent, borderRadius: 12,
    paddingVertical: 14, gap: 6,
  },
  editButtonText: { fontSize: 16, fontWeight: '700', color: Colors.accent },
  logButton: {
    backgroundColor: Colors.accent, borderRadius: 12, paddingVertical: 16,
    alignItems: 'center',
  },
  logButtonText: { fontSize: 16, fontWeight: '700', color: Colors.white },
});
