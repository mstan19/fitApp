import { useState, useEffect } from 'react';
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
import { Colors } from '../../../src/constants/colors';
import { getDatabase } from '../../../src/database/schema';

interface EntryData {
  entryId: number;
  foodId: number;
  name: string;
  brand: string | null;
  quantity: number;
  servingSize: number | null;
  servingUnit: string;
  mealType: string;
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

export default function EntryDetailScreen() {
  const { entryId } = useLocalSearchParams<{ entryId: string }>();
  const router = useRouter();

  const [entry, setEntry] = useState<EntryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [quantityText, setQuantityText] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const db = await getDatabase();
        const row = await db.getFirstAsync<{
          entry_id: number;
          food_id: number;
          name: string;
          brand: string | null;
          quantity: number;
          serving_size: number | null;
          serving_unit: string;
          meal_type: string;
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
          `SELECT
            de.id as entry_id,
            de.food_id,
            f.name,
            f.brand,
            de.quantity,
            f.serving_size,
            de.serving_unit,
            de.meal_type,
            f.calories,
            f.total_fat_g,
            f.sat_fat_g,
            f.trans_fat_g,
            f.cholesterol_mg,
            f.sodium_mg,
            f.total_carbs_g,
            f.fiber_g,
            f.total_sugars_g,
            f.added_sugars_g,
            f.protein_g,
            f.vitamin_d_ug,
            f.calcium_mg,
            f.iron_mg,
            f.potassium_mg
          FROM diary_entries de
          JOIN food f ON f.id = de.food_id
          WHERE de.id = ?`,
          [Number(entryId)]
        );

        if (row) {
          setQuantityText(String(row.quantity));
          setEntry({
            entryId: row.entry_id,
            foodId: row.food_id,
            name: row.name,
            brand: row.brand,
            quantity: row.quantity,
            servingSize: row.serving_size,
            servingUnit: row.serving_unit ?? 'g',
            mealType: row.meal_type,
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
          });
        }
      } catch {
        // Food entry not found
      }
      setLoading(false);
    })();
  }, [entryId]);

  const handleUpdate = async () => {
    if (!entry || saving) return;
    const newQuantity = Number(quantityText);
    if (!newQuantity || newQuantity <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount.');
      return;
    }
    setSaving(true);
    try {
      const db = await getDatabase();
      await db.runAsync(
        'UPDATE diary_entries SET quantity = ? WHERE id = ?',
        [newQuantity, Number(entryId)]
      );
      router.back();
    } catch {
      Alert.alert('Error', 'Could not update entry.');
      setSaving(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      'Remove Entry',
      'Are you sure you want to remove this food from your diary?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              const db = await getDatabase();
              await db.runAsync('DELETE FROM diary_entries WHERE id = ?', [Number(entryId)]);
              router.back();
            } catch {
              Alert.alert('Error', 'Could not remove entry.');
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={Colors.accent} />
      </View>
    );
  }

  if (!entry) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>Entry not found</Text>
        <TouchableOpacity style={styles.backLink} onPress={() => router.back()}>
          <Text style={styles.backLinkText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const mealLabel = entry.mealType.charAt(0).toUpperCase() + entry.mealType.slice(1);

  const quantity = Number(quantityText) || 0;

  // Scale nutrition values from per 100grams to the entered amount
  const multiplier = quantity / 100;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
        <Text style={styles.backText}>{'\u2190'} Back</Text>
      </TouchableOpacity>

      <Text style={styles.mealLabel}>{mealLabel.toUpperCase()}</Text>
      <Text style={styles.foodName}>{entry.name}</Text>
      {entry.brand ? <Text style={styles.brand}>{entry.brand}</Text> : null}

      {/* Amount */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>AMOUNT</Text>
        <View style={styles.amountRow}>
          <TextInput
            style={styles.amountInput}
            value={quantityText}
            onChangeText={setQuantityText}
            keyboardType={entry.servingUnit === 'serving' ? 'decimal-pad' : 'numeric'}
            selectTextOnFocus
          />
          <Text style={styles.amountUnit}>
            {entry.servingUnit === 'serving' ? (quantity === 1 ? 'serving' : 'servings') : entry.servingUnit}
          </Text>
        </View>
      </View>

      {/* Nutrition Facts */}
      <View style={styles.card}>
        <Text style={styles.nutritionTitle}>Nutrition Facts</Text>
        <Text style={styles.nutritionSubtitle}>
          {entry.servingUnit === 'serving' ? `${quantity} serving${quantity !== 1 ? 's' : ''}` : `${quantity}${entry.servingUnit}`}
        </Text>

        <Text style={styles.caloriesLabel}>Calories</Text>
        <Text style={styles.caloriesValue}>
          {entry.calories !== null ? Math.round(entry.calories * multiplier) : '--'}
        </Text>

        <NutrientRow label="Total Fat" value={formatVal(entry.totalFatG, 'g', multiplier)} />
        <NutrientRow label="Saturated Fat" value={formatVal(entry.satFatG, 'g', multiplier)} indent />
        <NutrientRow label="Trans Fat" value={formatVal(entry.transFatG, 'g', multiplier)} indent />
        <NutrientRow label="Cholesterol" value={formatVal(entry.cholesterolMg, 'mg', multiplier)} />
        <NutrientRow label="Sodium" value={formatVal(entry.sodiumMg, 'mg', multiplier)} />
        <NutrientRow label="Total Carbohydrate" value={formatVal(entry.totalCarbsG, 'g', multiplier)} />
        <NutrientRow label="Dietary Fiber" value={formatVal(entry.fiberG, 'g', multiplier)} indent />
        <NutrientRow label="Total Sugars" value={formatVal(entry.totalSugarsG, 'g', multiplier)} indent />
        <NutrientRow label="Added Sugars" value={formatVal(entry.addedSugarsG, 'g', multiplier)} indent />
        <NutrientRow label="Protein" value={formatVal(entry.proteinG, 'g', multiplier)} />
        <NutrientRow label="Vitamin D" value={formatVal(entry.vitaminDUg, 'µg', multiplier)} />
        <NutrientRow label="Calcium" value={formatVal(entry.calciumMg, 'mg', multiplier)} />
        <NutrientRow label="Iron" value={formatVal(entry.ironMg, 'mg', multiplier)} />
        <NutrientRow label="Potassium" value={formatVal(entry.potassiumMg, 'mg', multiplier)} />
      </View>

      {/* Update button */}
      <TouchableOpacity
        style={[styles.updateButton, saving && styles.updateButtonDisabled]}
        onPress={handleUpdate}
        disabled={saving}
      >
        <Text style={styles.updateButtonText}>
          {saving ? 'Saving...' : 'Update Entry'}
        </Text>
      </TouchableOpacity>

      {/* Remove button */}
      <TouchableOpacity
        style={[styles.removeButton, deleting && styles.removeButtonDisabled]}
        onPress={handleDelete}
        disabled={deleting}
      >
        <Ionicons name="trash-outline" size={18} color={Colors.danger} />
        <Text style={styles.removeButtonText}>
          {deleting ? 'Removing...' : 'Remove from Diary'}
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
  centered: {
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
  mealLabel: {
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

  updateButton: {
    backgroundColor: Colors.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  updateButtonDisabled: {
    opacity: 0.5,
  },
  updateButtonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '700',
  },

  removeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingVertical: 16,
    marginTop: 8,
    borderWidth: 1,
    borderColor: Colors.danger,
  },
  removeButtonDisabled: {
    opacity: 0.5,
  },
  removeButtonText: {
    color: Colors.danger,
    fontSize: 16,
    fontWeight: '700',
    marginLeft: 8,
  },
});
