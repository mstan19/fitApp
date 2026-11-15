import { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors } from '../../../src/constants/colors';
import { searchFoods, getFoodById, USDASearchResult } from '../../../src/api/usda';
import { getDatabase } from '../../../src/database/schema';

const RECIPE_ADD_FOOD_KEY = 'recipe_add_food';

// A food from the local database (previously logged)
interface LocalFood {
  id: number;
  name: string;
  brand: string | null;
  servingSize: number | null;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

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

type Tab = 'all' | 'meals' | 'foods';

export default function AddFoodScreen() {
  const { meal, date, mode } = useLocalSearchParams<{ meal: string; date?: string; mode?: string }>();
  const entryDate = date || new Date().toISOString().split('T')[0];
  const router = useRouter();
  const isRecipeMode = mode === 'recipe';
  const mealLabel = meal ? meal.charAt(0).toUpperCase() + meal.slice(1) : 'Meal';

  const [activeTab, setActiveTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [recentFoods, setRecentFoods] = useState<LocalFood[]>([]);
  const [localResults, setLocalResults] = useState<LocalFood[]>([]);
  const [results, setResults] = useState<USDASearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // My Meals state
  const [recipes, setRecipes] = useState<Recipe[]>([]);

  // My Foods state
  const [allFoods, setAllFoods] = useState<LocalFood[]>([]);

  // Load recent foods on mount
  useEffect(() => {
    (async () => {
      try {
        const db = await getDatabase();
        const rows = await db.getAllAsync<{
          id: number;
          name: string;
          brand: string | null;
          serving_size: number | null;
          calories: number | null;
          protein_g: number | null;
          total_carbs_g: number | null;
          total_fat_g: number | null;
        }>(
          `SELECT f.id, f.name, f.brand, f.serving_size, f.calories, f.protein_g, f.total_carbs_g, f.total_fat_g
           FROM diary_entries de
           JOIN food f ON f.id = de.food_id
           WHERE f.calories IS NOT NULL
           ORDER BY de.created_at DESC
           LIMIT 50`
        );

        // Remove duplicate name + brand so the same product doesn't repeat
        const seen = new Set<string>();
        const unique: LocalFood[] = [];
        for (const r of rows) {
          const key = `${r.name.toLowerCase()}::${(r.brand ?? '').toLowerCase()}`;
          if (!seen.has(key)) {
            seen.add(key);
            unique.push({
              id: r.id,
              name: r.name,
              brand: r.brand,
              servingSize: r.serving_size,
              calories: r.calories,
              proteinG: r.protein_g,
              carbsG: r.total_carbs_g,
              fatG: r.total_fat_g,
            });
            if (unique.length >= 20) break;
          }
        }
        setRecentFoods(unique);
      } catch {
        // ignore
      }
    })();
  }, []);

  // Load recipes when My Meals tab is active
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

  // Load all foods for My Foods tab 
  const loadAllFoods = useCallback(async () => {
    try {
      const db = await getDatabase();
      const rows = await db.getAllAsync<{
        id: number; name: string; brand: string | null; serving_size: number | null;
        calories: number | null; protein_g: number | null;
        total_carbs_g: number | null; total_fat_g: number | null;
      }>(
        `SELECT id, name, brand, serving_size, calories, protein_g, total_carbs_g, total_fat_g
         FROM food WHERE calories IS NOT NULL AND calories > 0
         ORDER BY created_at DESC`
      );
      const seen = new Set<string>();
      const unique: LocalFood[] = [];
      for (const r of rows) {
        const key = `${r.name.toLowerCase()}::${(r.brand ?? '').toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push({
          id: r.id, name: r.name, brand: r.brand, servingSize: r.serving_size,
          calories: r.calories, proteinG: r.protein_g, carbsG: r.total_carbs_g, fatG: r.total_fat_g,
        });
        if (unique.length >= 50) break;
      }
      setAllFoods(unique);
    } catch { setAllFoods([]); }
  }, []);

  // Reload data when tab changes or screen focuses
  useFocusEffect(useCallback(() => {
    if (activeTab === 'meals') loadRecipes();
    if (activeTab === 'foods') loadAllFoods();
  }, [activeTab, loadRecipes, loadAllFoods]));

  // Search the local food database for foods the user has logged before
  const searchLocalFoods = useCallback(async (text: string): Promise<LocalFood[]> => {
    if (!text.trim()) return [];

    try {
      const db = await getDatabase();
      const rows = await db.getAllAsync<{
        id: number;
        name: string;
        brand: string | null;
        serving_size: number | null;
        calories: number | null;
        protein_g: number | null;
        total_carbs_g: number | null;
        total_fat_g: number | null;
      }>(
        `SELECT id, name, brand, serving_size, calories, protein_g, total_carbs_g, total_fat_g
         FROM food
         WHERE name LIKE ?
         ORDER BY created_at DESC
         LIMIT 10`,
        [`%${text.trim()}%`]
      );

      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        brand: r.brand,
        servingSize: r.serving_size,
        calories: r.calories,
        proteinG: r.protein_g,
        carbsG: r.total_carbs_g,
        fatG: r.total_fat_g,
      }));
    } catch {
      return [];
    }
  }, []);

  const runSearch = useCallback(async (text: string) => {
    if (!text.trim()) {
      setLocalResults([]);
      setResults([]);
      setSearched(false);
      setLoading(false);
      return;
    }
    setLoading(true);

    // Search local database and USDA API at the same time
    const [local, api] = await Promise.all([
      searchLocalFoods(text),
      searchFoods(text),
    ]);

    setLocalResults(local.filter((f) => f.calories != null));
    setResults(api.filter((f) => f.calories != null));
    setSearched(true);
    setLoading(false);
  }, [searchLocalFoods]);

  const handleChangeText = useCallback((text: string) => {
    setQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (!text.trim()) {
      setLocalResults([]);
      setResults([]);
      setSearched(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    debounceRef.current = setTimeout(() => runSearch(text), 300);
  }, [runSearch]);

  const handleSubmit = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    runSearch(query);
  }, [query, runSearch]);

  // Quick add a local food so need to call the API, just create a diary entry
  const quickAddLocal = useCallback(async (food: LocalFood) => {
    try {
      const db = await getDatabase();
      const now = new Date().toISOString();
      const quantity = food.servingSize ?? 100;

      await db.runAsync(
        `INSERT INTO diary_entries (food_id, entry_date, meal_type, quantity, serving_unit, created_at)
         VALUES (?, ?, ?, ?, 'g', ?)`,
        [food.id, entryDate, meal, quantity, now]
      );

      router.dismissAll();
    } catch {
      // silently fail. User can retry
    }
  }, [meal, entryDate, router]);

  // Add a USDA food to recipe. This saves to the food table, then go back to create the recipe
  const quickAddToRecipe = useCallback(async (food: USDASearchResult) => {
    try {
      const product = await getFoodById(food.fdcId);
      if (!product) return;

      const db = await getDatabase();
      const now = new Date().toISOString();

      const result = await db.runAsync(
        `INSERT INTO food (
          name, brand, serving_size, serving_unit, source, created_at,
          calories, total_fat_g, sat_fat_g, trans_fat_g, cholesterol_mg, sodium_mg,
          total_carbs_g, fiber_g, total_sugars_g, added_sugars_g, protein_g,
          vitamin_d_ug, calcium_mg, iron_mg, potassium_mg
        ) VALUES (?, ?, ?, ?, 'usda', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          product.name, product.brand || null, product.servingSize, product.servingUnit, now,
          product.calories, product.totalFatG, product.satFatG, product.transFatG,
          product.cholesterolMg, product.sodiumMg, product.totalCarbsG, product.fiberG,
          product.totalSugarsG, product.addedSugarsG, product.proteinG,
          product.vitaminDUg, product.calciumMg, product.ironMg, product.potassiumMg,
        ]
      );

      await AsyncStorage.setItem(RECIPE_ADD_FOOD_KEY, JSON.stringify({ foodId: result.lastInsertRowId, quantity: product.servingSize ?? 100 }));
      router.back();
    } catch { 
      //ignore
     }
  }, [router]);

  // Add a USDA food. This fetches the full details, then saves it to the food table and also create diary entry
  const quickAdd = useCallback(async (food: USDASearchResult) => {
    try {
      const product = await getFoodById(food.fdcId);
      if (!product) return;

      const db = await getDatabase();
      const now = new Date().toISOString();

      const result = await db.runAsync(
        `INSERT INTO food (
          name, brand, serving_size, serving_unit, source, created_at,
          calories, total_fat_g, sat_fat_g, trans_fat_g, cholesterol_mg, sodium_mg,
          total_carbs_g, fiber_g, total_sugars_g, added_sugars_g, protein_g,
          vitamin_d_ug, calcium_mg, iron_mg, potassium_mg
        ) VALUES (?, ?, ?, ?, 'usda', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          product.name,
          product.brand || null,
          product.servingSize,
          product.servingUnit,
          now,
          product.calories,
          product.totalFatG,
          product.satFatG,
          product.transFatG,
          product.cholesterolMg,
          product.sodiumMg,
          product.totalCarbsG,
          product.fiberG,
          product.totalSugarsG,
          product.addedSugarsG,
          product.proteinG,
          product.vitaminDUg,
          product.calciumMg,
          product.ironMg,
          product.potassiumMg,
        ]
      );

      const quantity = product.servingSize ?? 100;

      await db.runAsync(
        `INSERT INTO diary_entries (food_id, entry_date, meal_type, quantity, serving_unit, created_at)
         VALUES (?, ?, ?, ?, 'g', ?)`,
        [result.lastInsertRowId, entryDate, meal, quantity, now]
      );

      router.dismissAll();
    } catch {
      // silently fail, but user can retry
    }
  }, [meal, entryDate, router]);

  // Add a recipe to the diary
  const addRecipeToDiary = useCallback(async (recipe: Recipe) => {
    try {
      const db = await getDatabase();
      const now = new Date().toISOString();

      const items = await db.getAllAsync<{ food_id: number; quantity: number; serving_unit: string | null }>(
        'SELECT food_id, quantity, serving_unit FROM recipe_items WHERE recipe_id = ?', [recipe.id]
      );

      const servingMult = 1 / recipe.servings;
      for (const item of items) {
        await db.runAsync(
          `INSERT INTO diary_entries (food_id, entry_date, meal_type, quantity, serving_unit, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [item.food_id, entryDate, meal, Math.round(item.quantity * servingMult), item.serving_unit || 'g', now]
        );
      }

      router.dismissAll();
    } catch {
      Alert.alert('Error', 'Could not add meal to diary.');
    }
  }, [meal, entryDate, router]);

  const deleteRecipe = useCallback(async (id: number, name: string) => {
    Alert.alert('Delete Meal', `Are you sure you want to delete "${name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            const db = await getDatabase();
            await db.runAsync('DELETE FROM recipe WHERE id = ?', [id]);
            setRecipes(prev => prev.filter(r => r.id !== id));
          } catch {
            Alert.alert('Error', 'Could not delete meal.');
          }
        },
      },
    ]);
  }, []);

  const formatMacros = (food: { proteinG: number | null; carbsG: number | null; fatG: number | null }, mult = 1) => {
    const p = food.proteinG !== null ? `P:${Math.round(food.proteinG * mult)}g` : '';
    const c = food.carbsG !== null ? `C:${Math.round(food.carbsG * mult)}g` : '';
    const f = food.fatG !== null ? `F:${Math.round(food.fatG * mult)}g` : '';
    return [p, c, f].filter(Boolean).join('  ');
  };

  const formatCalories = (calories: number | null, mult = 1) => {
    if (calories === null) return '';
    return `${Math.round(calories * mult)} cal`;
  };

  const noResults = searched && !loading && localResults.length === 0 && results.length === 0;

  // Filter My Foods by search query
  const filteredFoods = query.trim()
    ? allFoods.filter(f => f.name.toLowerCase().includes(query.trim().toLowerCase()))
    : allFoods;

  // Filter My Meals by search query
  const filteredRecipes = query.trim()
    ? recipes.filter(r => r.name.toLowerCase().includes(query.trim().toLowerCase()))
    : recipes;

  const goToFoodDetail = useCallback((foodId: number, servingSize?: number | null) => {
    router.push({
      pathname: '/diary/food-detail',
      params: {
        foodId: String(foodId),
        meal: meal,
        date: entryDate,
        ...(servingSize != null ? { servingSize: String(servingSize) } : {}),
        ...(isRecipeMode ? { mode: 'recipe' } : {}),
      },
    });
  }, [router, meal, entryDate, isRecipeMode]);

  const renderFoodCard = (food: LocalFood, onQuickAdd: () => void) => {
    const serving = food.servingSize ?? 100;
    const mult = serving / 100;
    return (
      <TouchableOpacity
        key={food.id}
        style={styles.foodCard}
        onPress={() => goToFoodDetail(food.id, food.servingSize)}
      >
        <View style={styles.foodInfo}>
          <Text style={styles.foodName} numberOfLines={1}>{food.name}</Text>
          {food.brand ? (
            <Text style={styles.foodBrand} numberOfLines={1}>{food.brand}</Text>
          ) : null}
          <Text style={styles.foodMacros}>
            {formatCalories(food.calories, mult)}{formatCalories(food.calories, mult) && formatMacros(food, mult) ? '  ·  ' : ''}{formatMacros(food, mult)}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.addCircle}
          onPress={isRecipeMode
            ? async () => {
                await AsyncStorage.setItem(RECIPE_ADD_FOOD_KEY, JSON.stringify({ foodId: food.id, quantity: food.servingSize ?? 100 }));
                router.back();
              }
            : onQuickAdd
          }
        >
          <Ionicons name="add" size={22} color={Colors.white} />
        </TouchableOpacity>
      </TouchableOpacity>
    );
  };

  // All Tabs
  const renderAllTab = () => (
    <>
      {noResults && (
        <View style={styles.emptyState}>
          <Ionicons name="search" size={40} color={Colors.border} />
          <Text style={styles.emptyText}>No results found</Text>
          <Text style={styles.emptySubtext}>Try a different search term</Text>
        </View>
      )}

      {/* Recent foods so this is shown when no there is no search query */}
      {!query.trim() && recentFoods.length > 0 && (
        <>
          <Text style={styles.sectionLabel}>RECENT</Text>
          {recentFoods.map((food) => renderFoodCard(food, () => quickAddLocal(food)))}
        </>
      )}

      {/* Local foods (previously logged) */}
      {localResults.length > 0 && (
        <>
          <Text style={styles.sectionLabel}>YOUR FOODS</Text>
          {localResults.map((food) => renderFoodCard(food, () => quickAddLocal(food)))}
        </>
      )}

      {/* API results */}
      {results.length > 0 && (
        <Text style={styles.sectionLabel}>RESULTS</Text>
      )}

      {results.map((food) => {
        const serving = food.servingSize ?? 100;
        const mult = serving / 100;
        return (
          <TouchableOpacity
            key={food.fdcId}
            style={styles.foodCard}
            onPress={() =>
              router.push({
                pathname: '/diary/food-detail',
                params: {
                  fdcId: String(food.fdcId), meal: meal, date: entryDate,
                  ...(food.servingSize != null ? { servingSize: String(food.servingSize) } : {}),
                  ...(isRecipeMode ? { mode: 'recipe' } : {}),
                },
              })
            }
          >
            <View style={styles.foodInfo}>
              <Text style={styles.foodName} numberOfLines={1}>{food.name}</Text>
              {food.brand ? (
                <Text style={styles.foodBrand} numberOfLines={1}>{food.brand}</Text>
              ) : null}
              <Text style={styles.foodMacros}>
                {formatCalories(food.calories, mult)}{formatCalories(food.calories, mult) && formatMacros(food, mult) ? '  ·  ' : ''}{formatMacros(food, mult)}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.addCircle}
              onPress={isRecipeMode ? () => quickAddToRecipe(food) : () => quickAdd(food)}
            >
              <Ionicons name="add" size={22} color={Colors.white} />
            </TouchableOpacity>
          </TouchableOpacity>
        );
      })}
    </>
  );

  // "My Meals" Tabs
  const renderMealsTab = () => (
    <>
      {/* Action cards */}
      <View style={styles.actionCards}>
        <TouchableOpacity
          style={styles.actionCard}
          onPress={() => router.push({ pathname: '/diary/create-recipe', params: { meal: meal ?? 'breakfast', date: entryDate } })}
        >
          <Ionicons name="restaurant-outline" size={28} color={Colors.accent} />
          <Text style={styles.actionCardText}>Create a Meal</Text>
        </TouchableOpacity>
      </View>

      {/* Meals list */}
      {filteredRecipes.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="book-outline" size={40} color={Colors.border} />
          <Text style={styles.emptyText}>No meals yet</Text>
          <Text style={styles.emptySubtext}>Create a meal to quickly log foods you eat often</Text>
        </View>
      ) : (
        <>
          <Text style={styles.sectionLabel}>MY MEALS</Text>
          {filteredRecipes.map(recipe => {
            const perServing = {
              cal: Math.round(recipe.totalCalories / recipe.servings),
              p: Math.round(recipe.totalProtein / recipe.servings),
              c: Math.round(recipe.totalCarbs / recipe.servings),
              f: Math.round(recipe.totalFat / recipe.servings),
            };
            return (
              <View key={recipe.id} style={styles.foodCard}>
                <TouchableOpacity
                  style={styles.foodInfo}
                  onPress={() => router.push({ pathname: '/diary/create-recipe', params: { recipeId: String(recipe.id), meal: meal ?? 'breakfast', date: entryDate } })}
                >
                  <Text style={styles.foodName} numberOfLines={1}>{recipe.name}</Text>
                  <Text style={styles.foodMacros}>
                    {perServing.cal} cal · P:{perServing.p}g · C:{perServing.c}g · F:{perServing.f}g
                  </Text>
                  <Text style={styles.mealMeta}>
                    {recipe.ingredientCount} item{recipe.ingredientCount !== 1 ? 's' : ''}, {recipe.servings} serving{recipe.servings !== 1 ? 's' : ''}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.deleteBtn}
                  onPress={() => deleteRecipe(recipe.id, recipe.name)}
                >
                  <Ionicons name="trash-outline" size={18} color={Colors.danger} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.addCircle}
                  onPress={() => addRecipeToDiary(recipe)}
                >
                  <Ionicons name="add" size={22} color={Colors.white} />
                </TouchableOpacity>
              </View>
            );
          })}
        </>
      )}
    </>
  );

  //"MyFoods" tab
  const renderFoodsTab = () => (
    <>
      {filteredFoods.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="nutrition-outline" size={40} color={Colors.border} />
          <Text style={styles.emptyText}>No foods yet</Text>
          <Text style={styles.emptySubtext}>Foods you log will appear here</Text>
        </View>
      ) : (
        <>
          <Text style={styles.sectionLabel}>MY FOODS</Text>
          {filteredFoods.map((food) => renderFoodCard(food, () => quickAddLocal(food)))}
        </>
      )}
    </>
  );

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color={Colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{isRecipeMode ? 'Add to Recipe' : mealLabel}</Text>
          <View style={{ width: 24 }} />
        </View>

        {/* Search bar */}
        <View style={styles.searchContainer}>
          <Ionicons name="search-outline" size={18} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder={activeTab === 'meals' ? 'Search my meals...' : activeTab === 'foods' ? 'Search my foods...' : 'Search foods...'}
            placeholderTextColor={Colors.textMuted}
            value={query}
            onChangeText={handleChangeText}
            onSubmitEditing={handleSubmit}
            autoCorrect={false}
            returnKeyType="search"
          />
          {loading && <ActivityIndicator size="small" color={Colors.accent} />}
          <TouchableOpacity
            style={styles.barcodeButton}
            onPress={() => router.push({ pathname: '/diary/scan', params: { meal: meal ?? 'breakfast', date: entryDate, ...(isRecipeMode ? { mode: 'recipe' } : {}) } })}
          >
            <Ionicons name="barcode-outline" size={22} color={Colors.accent} />
          </TouchableOpacity>
        </View>

        {/* Hide My Meals when adding to a recipe */}
        <View style={styles.tabBar}>
          {([
            { key: 'all', label: 'All' },
            ...(!isRecipeMode ? [{ key: 'meals' as const, label: 'My Meals' }] : []),
            { key: 'foods', label: 'My Foods' },
          ] as const).map(tab => (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tab, activeTab === tab.key && styles.tabActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {activeTab === 'all' && renderAllTab()}
        {activeTab === 'meals' && !isRecipeMode && renderMealsTab()}
        {activeTab === 'foods' && renderFoodsTab()}
      </ScrollView>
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
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.accent,
  },

  // Search
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 0.5,
    borderColor: Colors.border,
    marginBottom: 16,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: Colors.text,
    marginLeft: 10,
  },
  barcodeButton: {
    marginLeft: 10,
    padding: 4,
  },

  // Tabs
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    marginBottom: 16,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
  },
  tabActive: {
    borderBottomWidth: 2,
    borderBottomColor: Colors.accent,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textMuted,
  },
  tabTextActive: {
    color: Colors.accent,
  },

  // Action cards (My Meals tab)
  actionCards: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  actionCard: {
    flex: 1,
    backgroundColor: Colors.accentLight,
    borderRadius: 12,
    paddingVertical: 20,
    alignItems: 'center',
    gap: 8,
  },
  actionCardText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.accent,
  },

  // Shared
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textMuted,
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  foodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  foodInfo: {
    flex: 1,
  },
  foodName: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
  },
  foodBrand: {
    fontSize: 13,
    color: Colors.textMuted,
    marginTop: 2,
  },
  foodMacros: {
    fontSize: 13,
    color: Colors.textMuted,
    marginTop: 2,
  },
  mealMeta: {
    fontSize: 11,
    color: Colors.border,
    marginTop: 2,
  },
  addCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  deleteBtn: {
    padding: 8,
    marginLeft: 4,
  },
  emptyState: {
    alignItems: 'center',
    paddingTop: 40,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.textMuted,
    marginTop: 12,
  },
  emptySubtext: {
    fontSize: 14,
    color: Colors.border,
    marginTop: 4,
    textAlign: 'center',
  },
});
