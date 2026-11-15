import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Animated,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors } from '../../../src/constants/colors';
import { getDatabase } from '../../../src/database/schema';

const DRAFT_KEY = 'recipe_draft';
const RECIPE_ADD_FOOD_KEY = 'recipe_add_food';

interface RecipeIngredient {
  foodId: number;
  name: string;
  brand: string | null;
  quantity: number;
  servingUnit: string;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

export default function CreateRecipeScreen() {
  const router = useRouter();
  const { recipeId, meal, date } = useLocalSearchParams<{ recipeId?: string; meal?: string; date?: string }>();
  const isEditing = !!recipeId;
  const entryDate = date || new Date().toISOString().split('T')[0];
  const mealType = meal || 'breakfast';

  const [name, setName] = useState('');
  const [servings, setServings] = useState('1');
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
  const [saving, setSaving] = useState(false);
  const initRef = useRef(false);

  // Toast
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const [toastMessage, setToastMessage] = useState('');

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    toastOpacity.setValue(0);
    Animated.sequence([
      Animated.timing(toastOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.delay(1500),
      Animated.timing(toastOpacity, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start();
  }, [toastOpacity]);

  // On mount, restore draft (if returning from scan) or load existing recipe (if editing)
  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;

    (async () => {
      let restoredIngredients: RecipeIngredient[] = [];

      // First, restore draft from AsyncStorage. This survives navigation to scan
      try {
        const draftJson = await AsyncStorage.getItem(DRAFT_KEY);
        if (draftJson) {
          const draft = JSON.parse(draftJson);
          if (draft.name) setName(draft.name);
          if (draft.servings) setServings(draft.servings);
          if (draft.ingredients?.length) restoredIngredients = draft.ingredients;
          await AsyncStorage.removeItem(DRAFT_KEY);
        }
      } catch { 
        //ignore it
      }

      // Second, load existing recipe if editing and no draft was restored
      if (recipeId && restoredIngredients.length === 0) {
        try {
          const db = await getDatabase();
          const recipe = await db.getFirstAsync<{ name: string; servings: number }>(
            'SELECT name, servings FROM recipe WHERE id = ?', [recipeId]
          );
          if (recipe) {
            setName(recipe.name);
            setServings(String(recipe.servings));
          }
          const items = await db.getAllAsync<{
            food_id: number; quantity: number; serving_unit: string; name: string; brand: string | null;
            calories: number | null; protein_g: number | null; total_carbs_g: number | null; total_fat_g: number | null;
            food_serving_unit: string | null;
          }>(
            `SELECT ri.food_id, ri.quantity, ri.serving_unit, f.name, f.brand, f.calories, f.protein_g, f.total_carbs_g, f.total_fat_g, f.serving_unit AS food_serving_unit
             FROM recipe_items ri JOIN food f ON f.id = ri.food_id WHERE ri.recipe_id = ?`, [recipeId]
          );
          restoredIngredients = items.map(i => ({
            foodId: i.food_id, name: i.name, brand: i.brand, quantity: i.quantity,
            servingUnit: i.serving_unit || i.food_serving_unit || 'g',
            calories: i.calories, proteinG: i.protein_g, carbsG: i.total_carbs_g, fatG: i.total_fat_g,
          }));
        } catch { 
          //ignore it
         }
      }

      if (restoredIngredients.length > 0) {
        setIngredients(restoredIngredients);
      }
    })();
  }, []);

  // On focus, check if a food was added/edited from the picker or food-detail
  useFocusEffect(
    useCallback(() => {
      (async () => {
        try {
          const json = await AsyncStorage.getItem(RECIPE_ADD_FOOD_KEY);
          if (!json) return;
          await AsyncStorage.removeItem(RECIPE_ADD_FOOD_KEY);

          const data = JSON.parse(json) as { foodId: number; quantity: number; editIndex?: number };

          if (data.editIndex != null) {
            // Editing an existing ingredient's quantity
            setIngredients(prev => prev.map((item, i) =>
              i === data.editIndex ? { ...item, quantity: data.quantity } : item
            ));
            return;
          }

          // Adding a new food
          const db = await getDatabase();
          const food = await db.getFirstAsync<{
            id: number; name: string; brand: string | null; serving_size: number | null; serving_unit: string | null;
            calories: number | null; protein_g: number | null; total_carbs_g: number | null; total_fat_g: number | null;
          }>('SELECT id, name, brand, serving_size, serving_unit, calories, protein_g, total_carbs_g, total_fat_g FROM food WHERE id = ?', [data.foodId]);

          if (food) {
            setIngredients(prev => [...prev, {
              foodId: food.id, name: food.name, brand: food.brand,
              quantity: data.quantity || food.serving_size || 100,
              servingUnit: food.serving_unit || 'g',
              calories: food.calories, proteinG: food.protein_g,
              carbsG: food.total_carbs_g, fatG: food.total_fat_g,
            }]);
            showToast('Added!');
          }
        } catch { 
          //ignore
         }
      })();
    }, [showToast])
  );

  // Save current recipe state to AsyncStorage so it survives navigation
  const saveDraft = useCallback(async () => {
    try {
      await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ name, servings, ingredients, meal: mealType, date: entryDate }));
    } catch { 
      //ignore
     }
  }, [name, servings, ingredients, mealType, entryDate]);

  const removeIngredient = useCallback((index: number) => {
    setIngredients(prev => prev.filter((_, i) => i !== index));
  }, []);


  const totalNutrition = useCallback(() => {
    const servingsNum = parseFloat(servings) || 1;
    let cal = 0, p = 0, c = 0, f = 0;
    for (const ing of ingredients) {
      const mult = ing.quantity / 100;
      cal += (ing.calories ?? 0) * mult;
      p += (ing.proteinG ?? 0) * mult;
      c += (ing.carbsG ?? 0) * mult;
      f += (ing.fatG ?? 0) * mult;
    }
    return {
      total: { calories: Math.round(cal), protein: Math.round(p), carbs: Math.round(c), fat: Math.round(f) },
      perServing: {
        calories: Math.round(cal / servingsNum),
        protein: Math.round(p / servingsNum),
        carbs: Math.round(c / servingsNum),
        fat: Math.round(f / servingsNum),
      },
    };
  }, [ingredients, servings]);

  const saveRecipe = useCallback(async () => {
    if (!name.trim()) {
      Alert.alert('Missing Name', 'Please enter a recipe name.');
      return;
    }
    if (ingredients.length === 0) {
      Alert.alert('No Ingredients', 'Add at least one ingredient to your recipe.');
      return;
    }

    setSaving(true);
    try {
      const db = await getDatabase();
      const now = new Date().toISOString();
      const servingsNum = parseFloat(servings) || 1;

      if (isEditing) {
        await db.runAsync('UPDATE recipe SET name = ?, servings = ? WHERE id = ?', [name.trim(), servingsNum, recipeId]);
        await db.runAsync('DELETE FROM recipe_items WHERE recipe_id = ?', [recipeId]);
        for (const ing of ingredients) {
          await db.runAsync(
            'INSERT INTO recipe_items (recipe_id, food_id, quantity, serving_unit) VALUES (?, ?, ?, ?)',
            [recipeId, ing.foodId, ing.quantity, ing.servingUnit || 'g']
          );
        }
      } else {
        const result = await db.runAsync(
          'INSERT INTO recipe (name, servings, created_at) VALUES (?, ?, ?)',
          [name.trim(), servingsNum, now]
        );
        for (const ing of ingredients) {
          await db.runAsync(
            'INSERT INTO recipe_items (recipe_id, food_id, quantity, serving_unit) VALUES (?, ?, ?, ?)',
            [result.lastInsertRowId, ing.foodId, ing.quantity, ing.servingUnit || 'g']
          );
        }
      }

      await AsyncStorage.removeItem(DRAFT_KEY);
      // Pop back to the Food Picker's "My Meals" tab
      router.back();
    } catch {
      Alert.alert('Error', 'Could not save recipe.');
      setSaving(false);
    }
  }, [name, servings, ingredients, isEditing, recipeId, router]);

  const nutrition = totalNutrition();

  return (
    <View style={styles.container}>
      {/* Toast */}
      <Animated.View style={[styles.toast, { opacity: toastOpacity }]} pointerEvents="none">
        <Ionicons name="checkmark-circle" size={18} color={Colors.white} />
        <Text style={styles.toastText}>{toastMessage}</Text>
      </Animated.View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Header with back and save */}
          <View style={styles.header}>
            <TouchableOpacity onPress={() => router.back()}>
              <Ionicons name="arrow-back" size={24} color={Colors.text} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{isEditing ? 'Edit Meal' : 'Create a Meal'}</Text>
            <TouchableOpacity
              onPress={saveRecipe}
              disabled={!name.trim() || ingredients.length === 0 || saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color={Colors.accent} />
              ) : (
                <Text style={[styles.saveText, (!name.trim() || ingredients.length === 0) && { opacity: 0.4 }]}>Save</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Meal name */}
          <Text style={styles.label}>MEAL NAME</Text>
          <TextInput
            style={styles.textField}
            placeholder="e.g. Chicken Stir Fry"
            placeholderTextColor={Colors.textMuted}
            value={name}
            onChangeText={setName}
          />

          {/* Servings */}
          <Text style={styles.label}>NUMBER OF SERVINGS</Text>
          <TextInput
            style={styles.textField}
            placeholder="1"
            placeholderTextColor={Colors.textMuted}
            value={servings}
            onChangeText={setServings}
            keyboardType="numeric"
          />

          {/* Nutrition summary */}
          {ingredients.length > 0 && (
            <View style={styles.nutritionCard}>
              <View style={styles.nutritionRow}>
                <View style={styles.nutritionItem}>
                  <Text style={styles.nutritionValue}>{nutrition.perServing.calories}</Text>
                  <Text style={styles.nutritionLabel}>cal</Text>
                </View>
                <View style={styles.nutritionItem}>
                  <Text style={styles.nutritionValue}>{nutrition.perServing.protein}g</Text>
                  <Text style={styles.nutritionLabel}>protein</Text>
                </View>
                <View style={styles.nutritionItem}>
                  <Text style={styles.nutritionValue}>{nutrition.perServing.carbs}g</Text>
                  <Text style={styles.nutritionLabel}>carbs</Text>
                </View>
                <View style={styles.nutritionItem}>
                  <Text style={styles.nutritionValue}>{nutrition.perServing.fat}g</Text>
                  <Text style={styles.nutritionLabel}>fat</Text>
                </View>
              </View>
              {parseFloat(servings) > 1 && (
                <Text style={styles.totalLine}>
                  Total: {nutrition.total.calories} cal · P:{nutrition.total.protein}g · C:{nutrition.total.carbs}g · F:{nutrition.total.fat}g
                </Text>
              )}
            </View>
          )}

          {/* Meal items */}
          <Text style={styles.label}>MEAL ITEMS</Text>

          {ingredients.map((ing, index) => {
            const mult = ing.quantity / 100;
            const cal = Math.round((ing.calories ?? 0) * mult);
            return (
              <View key={`${ing.foodId}-${index}`} style={styles.ingredientCard}>
                <TouchableOpacity
                  style={styles.ingredientInfo}
                  onPress={() => {
                    router.push({
                      pathname: '/diary/food-detail',
                      params: { foodId: String(ing.foodId), meal: mealType, date: entryDate, servingSize: String(ing.quantity), mode: 'recipe', editIndex: String(index) },
                    });
                  }}
                >
                  <Text style={styles.ingredientName} numberOfLines={1}>{ing.name}</Text>
                  <Text style={styles.ingredientMacros}>{ing.quantity} {ing.servingUnit || 'g'} · {cal} cal</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => removeIngredient(index)} style={styles.removeBtn}>
                  <Ionicons name="close-circle" size={22} color={Colors.danger} />
                </TouchableOpacity>
              </View>
            );
          })}

          {/* Add food button */}
          <TouchableOpacity
            style={styles.addFoodBtn}
            onPress={async () => {
              await saveDraft();
              router.push({ pathname: '/diary/add-food', params: { meal: mealType, date: entryDate, mode: 'recipe' } });
            }}
          >
            <Ionicons name="add-circle" size={24} color={Colors.accent} />
            <Text style={styles.addFoodText}>Add a Food</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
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
  saveText: { fontSize: 16, fontWeight: '700', color: Colors.accent },

  label: { fontSize: 12, fontWeight: '700', color: Colors.textMuted, letterSpacing: 0.5, marginBottom: 8, marginTop: 16 },
  textField: {
    backgroundColor: Colors.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14,
    fontSize: 16, color: Colors.text, borderWidth: 0.5, borderColor: Colors.border,
  },

  nutritionCard: {
    backgroundColor: Colors.accentLight, borderRadius: 12, padding: 16, marginTop: 20,
  },
  nutritionRow: { flexDirection: 'row', justifyContent: 'space-around' },
  nutritionItem: { alignItems: 'center' },
  nutritionValue: { fontSize: 18, fontWeight: '700', color: Colors.accent },
  nutritionLabel: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  totalLine: { fontSize: 12, color: Colors.textMuted, textAlign: 'center', marginTop: 12 },

  ingredientCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface,
    borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 0.5, borderColor: Colors.border,
  },
  ingredientInfo: { flex: 1 },
  ingredientName: { fontSize: 15, fontWeight: '600', color: Colors.text },
  ingredientMacros: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  removeBtn: { marginLeft: 8 },

  addFoodBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.accentLight, borderRadius: 12,
    paddingVertical: 16, marginTop: 12, gap: 8,
  },
  addFoodText: { fontSize: 15, fontWeight: '700', color: Colors.accent },

  toast: {
    position: 'absolute', top: 60, alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.8)', borderRadius: 20,
    paddingHorizontal: 20, paddingVertical: 10,
    flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 100,
  },
  toastText: { color: Colors.white, fontSize: 14, fontWeight: '600' },
});
