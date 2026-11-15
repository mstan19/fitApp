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

interface Recipe {
  id: number;
  name: string;
  servings: number;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  ingredientCount: number;
}

export default function RecipesScreen() {
  const router = useRouter();
  const { meal, date } = useLocalSearchParams<{ meal?: string; date?: string }>();
  const [recipes, setRecipes] = useState<Recipe[]>([]);

  const loadRecipes = useCallback(async () => {
    try {
      const db = await getDatabase();
      const rows = await db.getAllAsync<{
        id: number; name: string; servings: number;
      }>('SELECT id, name, servings FROM recipe ORDER BY created_at DESC');

      const enriched: Recipe[] = [];
      for (const r of rows) {
        const items = await db.getAllAsync<{
          quantity: number; calories: number | null; protein_g: number | null;
          total_carbs_g: number | null; total_fat_g: number | null;
        }>(
          `SELECT ri.quantity, f.calories, f.protein_g, f.total_carbs_g, f.total_fat_g
           FROM recipe_items ri JOIN food f ON f.id = ri.food_id WHERE ri.recipe_id = ?`,
          [r.id]
        );

        let cal = 0, p = 0, c = 0, f = 0;
        for (const item of items) {
          const mult = item.quantity / 100;
          cal += (item.calories ?? 0) * mult;
          p += (item.protein_g ?? 0) * mult;
          c += (item.total_carbs_g ?? 0) * mult;
          f += (item.total_fat_g ?? 0) * mult;
        }

        enriched.push({
          id: r.id, name: r.name, servings: r.servings,
          totalCalories: Math.round(cal), totalProtein: Math.round(p),
          totalCarbs: Math.round(c), totalFat: Math.round(f),
          ingredientCount: items.length,
        });
      }
      setRecipes(enriched);
    } catch { setRecipes([]); }
  }, []);

  useFocusEffect(useCallback(() => { loadRecipes(); }, [loadRecipes]));

  const addToDiary = useCallback(async (recipe: Recipe) => {
    if (!meal) {
      Alert.alert('Add to Diary', 'Which meal?', [
        { text: 'Breakfast', onPress: () => logRecipe(recipe, 'breakfast') },
        { text: 'Lunch', onPress: () => logRecipe(recipe, 'lunch') },
        { text: 'Dinner', onPress: () => logRecipe(recipe, 'dinner') },
        { text: 'Snack', onPress: () => logRecipe(recipe, 'snack') },
        { text: 'Cancel', style: 'cancel' },
      ]);
    } else {
      logRecipe(recipe, meal);
    }
  }, [meal, date]);

  const logRecipe = useCallback(async (recipe: Recipe, mealType: string) => {
    try {
      const db = await getDatabase();
      const entryDate = date || new Date().toISOString().split('T')[0];
      const now = new Date().toISOString();

      const items = await db.getAllAsync<{ food_id: number; quantity: number; serving_unit: string | null }>(
        'SELECT food_id, quantity, serving_unit FROM recipe_items WHERE recipe_id = ?', [recipe.id]
      );

      const servingMult = 1 / recipe.servings;
      for (const item of items) {
        await db.runAsync(
          `INSERT INTO diary_entries (food_id, entry_date, meal_type, quantity, serving_unit, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [item.food_id, entryDate, mealType, Math.round(item.quantity * servingMult), item.serving_unit || 'g', now]
        );
      }

      router.dismissAll();
    } catch {
      Alert.alert('Error', 'Could not add recipe to diary.');
    }
  }, [date, meal, router]);

  const deleteRecipe = useCallback(async (id: number, name: string) => {
    Alert.alert('Delete Recipe', `Are you sure you want to delete "${name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            const db = await getDatabase();
            await db.runAsync('DELETE FROM recipe WHERE id = ?', [id]);
            setRecipes(prev => prev.filter(r => r.id !== id));
          } catch {
            Alert.alert('Error', 'Could not delete recipe.');
          }
        },
      },
    ]);
  }, []);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backText}>{'\u2190'} Diary</Text>
        </TouchableOpacity>

        <View style={styles.headerRow}>
          <Text style={styles.title}>My Meals</Text>
          <TouchableOpacity
            style={styles.createButton}
            onPress={() => router.push('/diary/create-recipe')}
          >
            <Ionicons name="add-circle" size={20} color={Colors.white} />
            <Text style={styles.createButtonText}>New</Text>
          </TouchableOpacity>
        </View>

        {recipes.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="book-outline" size={48} color={Colors.border} />
            <Text style={styles.emptyTitle}>No meals yet</Text>
            <Text style={styles.emptySubtext}>Create a meal to quickly log foods you eat often</Text>
            <TouchableOpacity
              style={styles.emptyCreateBtn}
              onPress={() => router.push('/diary/create-recipe')}
            >
              <Text style={styles.emptyCreateText}>Create your first meal</Text>
            </TouchableOpacity>
          </View>
        ) : (
          recipes.map(recipe => {
            const perServing = {
              cal: Math.round(recipe.totalCalories / recipe.servings),
              p: Math.round(recipe.totalProtein / recipe.servings),
              c: Math.round(recipe.totalCarbs / recipe.servings),
              f: Math.round(recipe.totalFat / recipe.servings),
            };
            return (
              <View key={recipe.id} style={styles.recipeCard}>
                <TouchableOpacity
                  style={styles.recipeTop}
                  onPress={() => router.push({ pathname: '/diary/create-recipe', params: { recipeId: String(recipe.id), meal: meal ?? 'breakfast', date: date ?? new Date().toISOString().split('T')[0] } })}
                >
                  <View style={styles.recipeInfo}>
                    <Text style={styles.recipeName}>{recipe.name}</Text>
                    <Text style={styles.recipeMeta}>
                      {recipe.ingredientCount} item{recipe.ingredientCount !== 1 ? 's' : ''} · {recipe.servings} serving{recipe.servings !== 1 ? 's' : ''}
                    </Text>
                    <Text style={styles.recipeMacros}>
                      {perServing.cal} cal · P:{perServing.p}g · C:{perServing.c}g · F:{perServing.f}g per serving
                    </Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.recipeActions}>
                  <TouchableOpacity
                    style={styles.addCircle}
                    onPress={() => addToDiary(recipe)}
                  >
                    <Ionicons name="add" size={22} color={Colors.white} />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.actionBtn} onPress={() => deleteRecipe(recipe.id, recipe.name)}>
                    <Ionicons name="trash-outline" size={18} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  backButton: { marginBottom: 4 },
  backText: { fontSize: 15, color: Colors.accent, fontWeight: '600' },

  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  title: { fontSize: 28, fontWeight: '800', color: Colors.text },
  createButton: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.accent,
    borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14, gap: 6,
  },
  createButtonText: { fontSize: 14, fontWeight: '700', color: Colors.white },

  emptyState: { alignItems: 'center', paddingTop: 50 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: Colors.text, marginTop: 16 },
  emptySubtext: { fontSize: 14, color: Colors.textMuted, marginTop: 4, textAlign: 'center', paddingHorizontal: 20 },
  emptyCreateBtn: {
    backgroundColor: Colors.accent, borderRadius: 12, paddingVertical: 14,
    paddingHorizontal: 24, marginTop: 24,
  },
  emptyCreateText: { fontSize: 15, fontWeight: '700', color: Colors.white },

  recipeCard: {
    backgroundColor: Colors.surface, borderRadius: 12, padding: 16,
    marginBottom: 12, borderWidth: 0.5, borderColor: Colors.border,
    flexDirection: 'row', alignItems: 'center',
  },
  recipeTop: { flex: 1 },
  recipeInfo: { flex: 1 },
  recipeName: { fontSize: 17, fontWeight: '700', color: Colors.text },
  recipeMeta: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  recipeMacros: { fontSize: 13, color: Colors.accent, fontWeight: '500', marginTop: 4 },

  recipeActions: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 12,
  },
  addCircle: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.accent, justifyContent: 'center', alignItems: 'center',
  },
  actionBtn: { padding: 8 },
});
