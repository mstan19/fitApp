import { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors } from '../../../src/constants/colors';
import { getProductByBarcode, OFFProduct } from '../../../src/api/openFoodFacts';

const RECIPE_ADD_FOOD_KEY = 'recipe_add_food';
import { getFoodById, lookupServingSize, USDAProduct } from '../../../src/api/usda';
import { getDatabase } from '../../../src/database/schema';

type ProductData = {
  source: 'off' | 'usda';
  barcode?: string;
  fdcId?: number;
  name: string;
  brand: string;
  servingSize: number | null;
  servingUnit: string;
  calories: number | null;
  totalFatG: number | null;
  satFatG: number | null;
  transFatG: number | null;
  cholesterolMg: number | null;
  sodiumMg: number | null;
  totalCarbsG: number | null;
  fiberG: number | null;
  totalSugarsG: number | null;
  addedSugarsG: number | null;
  proteinG: number | null;
  vitaminDUg: number | null;
  calciumMg: number | null;
  ironMg: number | null;
  potassiumMg: number | null;
};

function fromOFF(p: OFFProduct): ProductData {
  return { ...p, source: 'off' };
}

function fromUSDA(p: USDAProduct): ProductData {
  return { ...p, source: 'usda' };
}

function NutrientRow({ label, value, indent }: { label: string; value: string; indent?: boolean }) {
  return (
    <View style={[styles.nutrientRow, indent && styles.nutrientIndent]}>
      <Text style={[styles.nutrientName, indent && styles.nutrientNameIndent]}>{label}</Text>
      <Text style={styles.nutrientValue}>{value}</Text>
    </View>
  );
}

function formatVal(val: number | null, unit: string, multiplier: number): string {
  if (val === null) return '--' + unit;
  return Math.round(val * multiplier) + unit;
}

export default function FoodDetailScreen() {
  const { barcode, fdcId, foodId, meal, date, servingSize: servingSizeParam, mode, editIndex } = useLocalSearchParams<{
    barcode?: string;
    fdcId?: string;
    foodId?: string;
    meal: string;
    date?: string;
    servingSize?: string;
    mode?: string;
    editIndex?: string;
  }>();
  const isRecipeMode = mode === 'recipe';
  const isEditingIngredient = isRecipeMode && editIndex != null;
  const router = useRouter();
  const entryDate = date || new Date().toISOString().split('T')[0];
  const [selectedMeal, setSelectedMeal] = useState(meal || 'breakfast');
  const mealLabel = selectedMeal.charAt(0).toUpperCase() + selectedMeal.slice(1);

  const [product, setProduct] = useState<ProductData | null>(null);
  const [loading, setLoading] = useState(true);
  const [gramsText, setGramsText] = useState('');
  const [adding, setAdding] = useState(false);
  const localFoodIdRef = useRef<number | null>(null);

  useEffect(() => {
    (async () => {
      if (foodId) {
        // Load from local database
        try {
          const db = await getDatabase();
          const row = await db.getFirstAsync<{
            id: number;
            name: string;
            brand: string | null;
            serving_size: number | null;
            serving_unit: string | null;
            source: string | null;
            barcode: string | null;
            calories: number | null;
            total_fat_g: number | null;
            sat_fat_g: number | null;
            trans_fat_g: number | null;
            cholesterol_mg: number | null;
            sodium_mg: number | null;
            total_carbs_g: number | null;
            fiber_g: number | null;
            total_sugars_g: number | null;
            added_sugars_g: number | null;
            protein_g: number | null;
            vitamin_d_ug: number | null;
            calcium_mg: number | null;
            iron_mg: number | null;
            potassium_mg: number | null;
          }>(
            `SELECT * FROM food WHERE id = ?`,
            [Number(foodId)]
          );

          if (row) {
            localFoodIdRef.current = row.id;
            const productData: ProductData = {
              source: (row.source as 'off' | 'usda') ?? 'usda',
              barcode: row.barcode ?? undefined,
              name: row.name,
              brand: row.brand ?? '',
              servingSize: row.serving_size,
              servingUnit: row.serving_unit ?? 'g',
              calories: row.calories,
              totalFatG: row.total_fat_g,
              satFatG: row.sat_fat_g,
              transFatG: row.trans_fat_g,
              cholesterolMg: row.cholesterol_mg,
              sodiumMg: row.sodium_mg,
              totalCarbsG: row.total_carbs_g,
              fiberG: row.fiber_g,
              totalSugarsG: row.total_sugars_g,
              addedSugarsG: row.added_sugars_g,
              proteinG: row.protein_g,
              vitaminDUg: row.vitamin_d_ug,
              calciumMg: row.calcium_mg,
              ironMg: row.iron_mg,
              potassiumMg: row.potassium_mg,
            };
            setProduct(productData);
            setGramsText(servingSizeParam || String(productData.servingSize ?? 100));
          }
        } catch {
          setProduct(null);
        }
      } else if (barcode) {
        const data = await getProductByBarcode(barcode);
        if (data) {
          const productData = fromOFF(data);

          // If OFF doesn't have a serving size, then check USDA as a fallback
          if (!productData.servingSize) {
            const serving = await lookupServingSize(data.name);
            if (serving) {
              productData.servingSize = serving.size;
              productData.servingUnit = serving.unit;
            }
          }

          setProduct(productData);
          setGramsText(String(productData.servingSize ?? 100));
        } else {
          setProduct(null);
        }
      } else if (fdcId) {
        const data = await getFoodById(Number(fdcId));
        if (data) {
          const productData = fromUSDA(data);
          // Use serving size from search results as fallback
          if (!productData.servingSize && servingSizeParam) {
            productData.servingSize = Number(servingSizeParam);
          }
          setProduct(productData);
          setGramsText(String(productData.servingSize ?? 100));
        } else {
          setProduct(null);
        }
      }
      setLoading(false);
    })();
  }, [barcode, fdcId, foodId]);

  const totalGrams = Number(gramsText) || 0;
  const multiplier = totalGrams / 100;

  // Save food to database if needed and return its row ID
  const ensureFoodInDb = async (): Promise<number> => {
    if (localFoodIdRef.current) return localFoodIdRef.current;

    const db = await getDatabase();
    const now = new Date().toISOString();
    const result = await db.runAsync(
      `INSERT INTO food (
        barcode, name, brand, serving_size, serving_unit, source, created_at,
        calories, total_fat_g, sat_fat_g, trans_fat_g, cholesterol_mg, sodium_mg,
        total_carbs_g, fiber_g, total_sugars_g, added_sugars_g, protein_g,
        vitamin_d_ug, calcium_mg, iron_mg, potassium_mg
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        product!.barcode ?? null,
        product!.name,
        product!.brand || null,
        product!.servingSize,
        product!.servingUnit,
        product!.source,
        now,
        product!.calories,
        product!.totalFatG,
        product!.satFatG,
        product!.transFatG,
        product!.cholesterolMg,
        product!.sodiumMg,
        product!.totalCarbsG,
        product!.fiberG,
        product!.totalSugarsG,
        product!.addedSugarsG,
        product!.proteinG,
        product!.vitaminDUg,
        product!.calciumMg,
        product!.ironMg,
        product!.potassiumMg,
      ]
    );
    localFoodIdRef.current = result.lastInsertRowId;
    return result.lastInsertRowId;
  };

  const handleAdd = async () => {
    if (!product || adding) return;
    setAdding(true);

    try {
      const foodRowId = await ensureFoodInDb();

      if (isEditingIngredient) {
        // Editing an existing ingredient's serving by updating quantity and add it back in to the create recipe page
        await AsyncStorage.setItem(RECIPE_ADD_FOOD_KEY, JSON.stringify({ foodId: foodRowId, quantity: totalGrams, editIndex: Number(editIndex) }));
        router.back();
        return;
      }

      if (isRecipeMode) {
        // Adding a new food from the picker, then store and add it back to the picker 
        await AsyncStorage.setItem(RECIPE_ADD_FOOD_KEY, JSON.stringify({ foodId: foodRowId, quantity: totalGrams }));
        router.dismiss(2);
        return;
      }

      const db = await getDatabase();
      const now = new Date().toISOString();
      await db.runAsync(
        `INSERT INTO diary_entries (food_id, entry_date, meal_type, quantity, serving_unit, created_at)
         VALUES (?, ?, ?, ?, 'g', ?)`,
        [foodRowId, entryDate, selectedMeal, totalGrams, now]
      );

      router.dismissAll();
    } catch {
      Alert.alert('Error', 'Could not add food. Please try again.');
      setAdding(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.accent} />
      </View>
    );
  }

  if (!product) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.errorText}>Product not found</Text>
        <TouchableOpacity style={styles.backLink} onPress={() => router.back()}>
          <Text style={styles.backLinkText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
        <Text style={styles.backText}>{'\u2190'} Back</Text>
      </TouchableOpacity>

      <Text style={styles.addingTo}>{isRecipeMode ? 'ADDING TO RECIPE' : `ADDING TO ${mealLabel.toUpperCase()}`}</Text>
      <Text style={styles.foodName}>{product.name}</Text>
      {product.brand ? <Text style={styles.brand}>{product.brand}</Text> : null}

      {/* Serving Size */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>SERVING SIZE</Text>
        <View style={styles.amountRow}>
          <TextInput
            style={styles.amountInput}
            value={gramsText}
            onChangeText={setGramsText}
            keyboardType="numeric"
            selectTextOnFocus
          />
          <Text style={styles.amountUnit}>grams</Text>
        </View>
      </View>

      {/* Nutrition Facts */}
      <View style={styles.card}>
        <Text style={styles.nutritionTitle}>Nutrition Facts</Text>
        <Text style={styles.nutritionSubtitle}>{totalGrams}g</Text>

        <Text style={styles.caloriesLabel}>Calories</Text>
        <Text style={styles.caloriesValue}>
          {product.calories !== null ? Math.round(product.calories * multiplier) : '--'}
        </Text>

        <NutrientRow label="Total Fat" value={formatVal(product.totalFatG, 'g', multiplier)} />
        <NutrientRow label="Saturated Fat" value={formatVal(product.satFatG, 'g', multiplier)} indent />
        <NutrientRow label="Trans Fat" value={formatVal(product.transFatG, 'g', multiplier)} indent />
        <NutrientRow label="Cholesterol" value={formatVal(product.cholesterolMg, 'mg', multiplier)} />
        <NutrientRow label="Sodium" value={formatVal(product.sodiumMg, 'mg', multiplier)} />
        <NutrientRow label="Total Carbohydrate" value={formatVal(product.totalCarbsG, 'g', multiplier)} />
        <NutrientRow label="Dietary Fiber" value={formatVal(product.fiberG, 'g', multiplier)} indent />
        <NutrientRow label="Total Sugars" value={formatVal(product.totalSugarsG, 'g', multiplier)} indent />
        <NutrientRow label="Added Sugars" value={formatVal(product.addedSugarsG, 'g', multiplier)} indent />
        <NutrientRow label="Protein" value={formatVal(product.proteinG, 'g', multiplier)} />
        <NutrientRow label="Vitamin D" value={formatVal(product.vitaminDUg, 'µg', multiplier)} />
        <NutrientRow label="Calcium" value={formatVal(product.calciumMg, 'mg', multiplier)} />
        <NutrientRow label="Iron" value={formatVal(product.ironMg, 'mg', multiplier)} />
        <NutrientRow label="Potassium" value={formatVal(product.potassiumMg, 'mg', multiplier)} />
      </View>

      {/* If the food item has wrong info, then the user can create food manually */}
      <TouchableOpacity
        style={styles.scanLabelButton}
        onPress={() => {
          router.replace({
            pathname: '/diary/create-food',
            params: {
              meal: selectedMeal,
              date: entryDate,
              name: product.name !== 'Unknown' ? product.name : '',
              brand: product.brand || '',
              ...(isRecipeMode ? { mode: 'recipe' } : {}),
            },
          });
        }}
      >
        <Ionicons name="create-outline" size={18} color={Colors.accent} />
        <Text style={styles.scanLabelText}>Info incorrect? Create food manually</Text>
      </TouchableOpacity>

      {!isRecipeMode && !isEditingIngredient && (
        <View style={styles.mealSection}>
          <Text style={styles.mealSectionLabel}>ADD TO MEAL</Text>
          <View style={styles.mealRow}>
            {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((m) => (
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
      )}

      <TouchableOpacity
        style={[styles.addButton, adding && styles.addButtonDisabled]}
        onPress={handleAdd}
        disabled={adding}
      >
        <Text style={styles.addButtonText}>
          {adding ? 'Saving...' : isEditingIngredient ? 'Update Serving' : isRecipeMode ? 'Add to Recipe' : `Add to ${mealLabel}`}
        </Text>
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
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
  errorText: {
    fontSize: 16,
    color: Colors.textMuted,
    fontWeight: '600',
  },
  backLink: {
    marginTop: 12,
  },
  backLinkText: {
    fontSize: 15,
    color: Colors.accent,
    fontWeight: '600',
  },
  backButton: {
    marginBottom: 16,
  },
  backText: {
    fontSize: 15,
    color: Colors.accent,
    fontWeight: '600',
  },
  addingTo: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  foodName: {
    fontSize: 26,
    fontWeight: '800',
    color: Colors.text,
  },
  brand: {
    fontSize: 16,
    color: Colors.textMuted,
    marginTop: 2,
    marginBottom: 24,
  },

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
    marginBottom: 14,
  },

  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  amountInput: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: 10,
    padding: 14,
    fontSize: 18,
    fontWeight: '700',
    color: Colors.text,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  amountUnit: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.textMuted,
    marginLeft: 12,
  },

  nutritionTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.text,
  },
  nutritionSubtitle: {
    fontSize: 14,
    color: Colors.textMuted,
    marginTop: 2,
    marginBottom: 16,
  },
  caloriesLabel: {
    fontSize: 14,
    color: Colors.accent,
    fontWeight: '600',
  },
  caloriesValue: {
    fontSize: 40,
    fontWeight: '800',
    color: Colors.accent,
    marginBottom: 16,
  },
  nutrientRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 0.5,
    borderTopColor: Colors.border,
  },
  nutrientIndent: {
    paddingLeft: 16,
  },
  nutrientName: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
  },
  nutrientNameIndent: {
    fontWeight: '400',
    color: Colors.textMuted,
  },
  nutrientValue: {
    fontSize: 15,
    color: Colors.text,
  },

  scanLabelButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    marginTop: 8,
    gap: 6,
  },
  scanLabelText: {
    fontSize: 14,
    color: Colors.accent,
    fontWeight: '600',
  },
  mealSection: {
    marginTop: 16,
  },
  mealSectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  mealRow: {
    flexDirection: 'row',
    gap: 8,
  },
  mealButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
  },
  mealButtonActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentLight,
  },
  mealButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textMuted,
  },
  mealButtonTextActive: {
    color: Colors.accent,
  },
  addButton: {
    backgroundColor: Colors.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  addButtonDisabled: {
    opacity: 0.5,
  },
  addButtonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '700',
  },
});
