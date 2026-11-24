import { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../../src/constants/colors';
import { getDatabase } from '../../../src/database/schema';
import { parseNutritionLabel } from '../../../src/api/groq';

function FormField({ label, placeholder, value, onChangeText, keyboardType = 'default', fullWidth = false }: {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  keyboardType?: 'default' | 'decimal-pad' | 'numeric';
  fullWidth?: boolean;
}) {
  return (
    <View style={fullWidth ? styles.fieldFull : styles.fieldHalf}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.fieldInput}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        keyboardType={keyboardType}
        value={value}
        onChangeText={onChangeText}
      />
    </View>
  );
}

export default function CreateFoodScreen() {
  const params = useLocalSearchParams<{
    meal: string;
    name?: string;
    brand?: string;
    servingSize?: string;
    calories?: string;
    protein?: string;
    carbs?: string;
    fat?: string;
    fiber?: string;
    sodium?: string;
    sugar?: string;
    satFat?: string;
    transFat?: string;
    cholesterol?: string;
    potassium?: string;
    calcium?: string;
    iron?: string;
    date?: string;
    mode?: string;
  }>();
  const isRecipeMode = params.mode === 'recipe';
  const router = useRouter();
  const entryDate = params.date || new Date().toISOString().split('T')[0];
  const [selectedMeal, setSelectedMeal] = useState(params.meal || 'breakfast');

  // Form state — pre-fill from params if available
  const [name, setName] = useState(params.name ?? '');
  const [brand, setBrand] = useState(params.brand ?? '');
  const [servingSize, setServingSize] = useState(params.servingSize ?? '');
  const [calories, setCalories] = useState(params.calories ?? '');
  const [protein, setProtein] = useState(params.protein ?? '');
  const [carbs, setCarbs] = useState(params.carbs ?? '');
  const [fat, setFat] = useState(params.fat ?? '');
  const [fiber, setFiber] = useState(params.fiber ?? '');
  const [sodium, setSodium] = useState(params.sodium ?? '');
  const [sugar, setSugar] = useState(params.sugar ?? '');
  const [satFat, setSatFat] = useState(params.satFat ?? '');
  const [transFat, setTransFat] = useState(params.transFat ?? '');
  const [cholesterol, setCholesterol] = useState(params.cholesterol ?? '');
  const [potassium, setPotassium] = useState(params.potassium ?? '');
  const [calcium, setCalcium] = useState(params.calcium ?? '');
  const [iron, setIron] = useState(params.iron ?? '');

  const [servingUnit, setServingUnit] = useState('g');
  const [saving, setSaving] = useState(false);

  // Camera state for OCR
  const [showCamera, setShowCamera] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraRef, setCameraRef] = useState<CameraView | null>(null);

  const toNum = (val: string): number | null => {
    if (!val.trim()) return null;
    const n = Number(val);
    return isNaN(n) ? null : n;
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Name Required', 'Please enter a product name.');
      return;
    }
    setSaving(true);

    try {
      const db = await getDatabase();
      const now = new Date().toISOString();
      const servingSizeNum = toNum(servingSize) ?? 100;

      // Nutrition values from the form are per serving. We store per 100g in the database, so convert it
      const mult = servingSizeNum > 0 ? 100 / servingSizeNum : 1;

      const result = await db.runAsync(
        `INSERT INTO food (
          name, brand, serving_size, serving_unit, source, created_at,
          calories, total_fat_g, sat_fat_g, trans_fat_g, cholesterol_mg, sodium_mg,
          total_carbs_g, fiber_g, total_sugars_g, added_sugars_g, protein_g,
          vitamin_d_ug, calcium_mg, iron_mg, potassium_mg
        ) VALUES (?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          name.trim(),
          brand.trim() || null,
          servingSizeNum,
          servingUnit,
          now,
          toNum(calories) != null ? toNum(calories)! * mult : null,
          toNum(fat) != null ? toNum(fat)! * mult : null,
          toNum(satFat) != null ? toNum(satFat)! * mult : null,
          toNum(transFat) != null ? toNum(transFat)! * mult : null,
          toNum(cholesterol) != null ? toNum(cholesterol)! * mult : null,
          toNum(sodium) != null ? toNum(sodium)! * mult : null,
          toNum(carbs) != null ? toNum(carbs)! * mult : null,
          toNum(fiber) != null ? toNum(fiber)! * mult : null,
          toNum(sugar) != null ? toNum(sugar)! * mult : null,
          null, 
          toNum(protein) != null ? toNum(protein)! * mult : null,
          null, 
          toNum(calcium) != null ? toNum(calcium)! * mult : null,
          toNum(iron) != null ? toNum(iron)! * mult : null,
          toNum(potassium) != null ? toNum(potassium)! * mult : null,
        ]
      );

      if (isRecipeMode) {
        router.replace({
          pathname: '/diary/create-recipe',
          params: { scannedFoodId: String(result.lastInsertRowId), meal: selectedMeal, date: entryDate },
        });
        return;
      }

      await db.runAsync(
        `INSERT INTO diary_entries (food_id, entry_date, meal_type, quantity, serving_unit, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [result.lastInsertRowId, entryDate, selectedMeal, servingSizeNum, servingUnit, now]
      );

      router.dismissAll();
    } catch {
      Alert.alert('Error', 'Could not save food. Please try again.');
      setSaving(false);
    }
  };

  const handleScanLabel = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) return;
    }
    setShowCamera(true);
  };

  const handleTakePhoto = async () => {
    if (!cameraRef || scanning) return;
    setScanning(true);

    try {
      const photo = await cameraRef.takePictureAsync({ base64: true, quality: 0.7 });
      setShowCamera(false);

      if (!photo?.base64) {
        Alert.alert('Error', 'Could not capture photo.');
        setScanning(false);
        return;
      }

      const parsed = await parseNutritionLabel(photo.base64);

      if (!parsed) {
        Alert.alert('Could Not Read Label', 'The nutrition label could not be read. Please try again with better lighting or enter the values manually.');
        setScanning(false);
        return;
      }

      // Fill form fields with parsed values
      if (parsed.name) setName(String(parsed.name));
      if (parsed.brand) setBrand(String(parsed.brand));
      if (parsed.servingSize) setServingSize(String(parsed.servingSize));
      if (parsed.calories) setCalories(String(parsed.calories));
      if (parsed.protein) setProtein(String(parsed.protein));
      if (parsed.totalCarbs) setCarbs(String(parsed.totalCarbs));
      if (parsed.totalFat) setFat(String(parsed.totalFat));
      if (parsed.fiber) setFiber(String(parsed.fiber));
      if (parsed.sodium) setSodium(String(parsed.sodium));
      if (parsed.totalSugars) setSugar(String(parsed.totalSugars));
      if (parsed.saturatedFat) setSatFat(String(parsed.saturatedFat));
      if (parsed.transFat) setTransFat(String(parsed.transFat));
      if (parsed.cholesterol) setCholesterol(String(parsed.cholesterol));
      if (parsed.potassium) setPotassium(String(parsed.potassium));
      if (parsed.calcium) setCalcium(String(parsed.calcium));
      if (parsed.iron) setIron(String(parsed.iron));

      setScanning(false);
    } catch {
      Alert.alert('Error', 'Something went wrong. Please try again.');
      setShowCamera(false);
      setScanning(false);
    }
  };

  // Camera view for scanning nutrition label
  if (showCamera) {
    return (
      <View style={styles.cameraContainer}>
        <CameraView
          style={styles.camera}
          facing="back"
          ref={(ref) => setCameraRef(ref)}
        />
        <View style={styles.cameraOverlay}>
          <View style={styles.cameraTopBar}>
            <TouchableOpacity onPress={() => { setShowCamera(false); setScanning(false); }} style={styles.cameraCloseButton}>
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.cameraTitle}>Scan Nutrition Label</Text>
            <View style={{ width: 40 }} />
          </View>

          <View style={styles.cameraHint}>
            <Text style={styles.cameraHintText}>Position the nutrition facts label in the frame</Text>
          </View>

          <View style={styles.cameraBottomBar}>
            <TouchableOpacity
              style={styles.captureButton}
              onPress={handleTakePhoto}
              disabled={scanning}
            >
              {scanning ? (
                <ActivityIndicator size="small" color={Colors.accent} />
              ) : (
                <View style={styles.captureButtonInner} />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
        <Text style={styles.backText}>{'\u2190'} Back</Text>
      </TouchableOpacity>

      <Text style={styles.title}>Nutrition Details</Text>
      <Text style={styles.subtitle}>Review and edit — then save to your log.</Text>

      {/* Scan Label Button */}
      <TouchableOpacity style={styles.scanButton} onPress={handleScanLabel} disabled={scanning}>
        {scanning ? (
          <>
            <ActivityIndicator size="small" color={Colors.accent} />
            <Text style={styles.scanButtonText}>Reading label...</Text>
          </>
        ) : (
          <>
            <Ionicons name="camera-outline" size={20} color={Colors.accent} />
            <Text style={styles.scanButtonText}>Scan Nutrition Label</Text>
          </>
        )}
      </TouchableOpacity>

      {/* Name */}
      <FormField label="NAME" placeholder="Product name" value={name} onChangeText={setName} fullWidth />

      {/* Brand */}
      <FormField label="BRAND" placeholder="Brand" value={brand} onChangeText={setBrand} fullWidth />

      {/* Serving */}
      <View style={styles.servingRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.fieldLabel}>SERVING SIZE</Text>
          <TextInput
            style={styles.fieldInput}
            placeholder="100"
            placeholderTextColor={Colors.textMuted}
            keyboardType="decimal-pad"
            value={servingSize}
            onChangeText={setServingSize}
          />
        </View>
        <View style={styles.unitToggle}>
          <Text style={styles.fieldLabel}>UNIT</Text>
          <View style={styles.unitButtons}>
            {['g', 'ml'].map((u) => (
              <TouchableOpacity
                key={u}
                style={[styles.unitButton, servingUnit === u && styles.unitButtonActive]}
                onPress={() => setServingUnit(u)}
              >
                <Text style={[styles.unitButtonText, servingUnit === u && styles.unitButtonTextActive]}>{u}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>

      {/* Nutrition per serving */}
      <Text style={styles.sectionLabel}>NUTRITION PER SERVING</Text>

      <FormField label="Calories (cal)" placeholder="0" value={calories} onChangeText={setCalories} keyboardType="decimal-pad" fullWidth />

      <View style={styles.row}>
        <FormField label="Protein (g)" placeholder="0" value={protein} onChangeText={setProtein} keyboardType="decimal-pad" />
        <FormField label="Carbs (g)" placeholder="0" value={carbs} onChangeText={setCarbs} keyboardType="decimal-pad" />
      </View>

      <View style={styles.row}>
        <FormField label="Fat (g)" placeholder="0" value={fat} onChangeText={setFat} keyboardType="decimal-pad" />
        <FormField label="Fiber (g)" placeholder="0" value={fiber} onChangeText={setFiber} keyboardType="decimal-pad" />
      </View>

      <View style={styles.row}>
        <FormField label="Sodium (mg)" placeholder="0" value={sodium} onChangeText={setSodium} keyboardType="decimal-pad" />
        <FormField label="Sugar (g)" placeholder="0" value={sugar} onChangeText={setSugar} keyboardType="decimal-pad" />
      </View>

      <View style={styles.row}>
        <FormField label="Sat. Fat (g)" placeholder="0" value={satFat} onChangeText={setSatFat} keyboardType="decimal-pad" />
        <FormField label="Trans Fat (g)" placeholder="0" value={transFat} onChangeText={setTransFat} keyboardType="decimal-pad" />
      </View>

      <View style={styles.row}>
        <FormField label="Cholesterol (mg)" placeholder="0" value={cholesterol} onChangeText={setCholesterol} keyboardType="decimal-pad" />
        <FormField label="Potassium (mg)" placeholder="0" value={potassium} onChangeText={setPotassium} keyboardType="decimal-pad" />
      </View>

      <View style={styles.row}>
        <FormField label="Calcium (mg)" placeholder="0" value={calcium} onChangeText={setCalcium} keyboardType="decimal-pad" />
        <FormField label="Iron (mg)" placeholder="0" value={iron} onChangeText={setIron} keyboardType="decimal-pad" />
      </View>

      {!isRecipeMode && (
        <View style={styles.mealSection}>
          <Text style={styles.sectionLabel}>ADD TO MEAL</Text>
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
        style={[styles.saveButton, saving && styles.saveButtonDisabled]}
        onPress={handleSave}
        disabled={saving}
      >
        <Text style={styles.saveButtonText}>
          {saving ? 'Saving...' : isRecipeMode ? 'Save & Add to Recipe' : `Save & Add to ${selectedMeal.charAt(0).toUpperCase() + selectedMeal.slice(1)}`}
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
  backButton: {
    marginBottom: 16,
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
  },
  subtitle: {
    fontSize: 15,
    color: Colors.textMuted,
    marginTop: 4,
    marginBottom: 20,
  },

  // Scan button
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accentLight,
    borderRadius: 12,
    paddingVertical: 14,
    marginBottom: 24,
    gap: 8,
  },
  scanButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.accent,
  },

  // Section label
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: 0.5,
    marginTop: 12,
    marginBottom: 16,
  },

  // Fields
  fieldFull: {
    marginBottom: 16,
  },
  fieldHalf: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: 0.3,
    marginBottom: 6,
  },
  fieldInput: {
    backgroundColor: Colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    color: Colors.text,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  servingRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
    alignItems: 'flex-end',
  },
  unitToggle: {
    width: 90,
  },
  unitButtons: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.accent,
    overflow: 'hidden',
  },
  unitButton: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: Colors.surface,
  },
  unitButtonActive: {
    backgroundColor: Colors.accent,
  },
  unitButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.accent,
  },
  unitButtonTextActive: {
    color: Colors.white,
  },

  // Meal selector
  mealSection: {
    marginTop: 16,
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

  // Save button
  saveButton: {
    backgroundColor: Colors.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 12,
  },
  saveButtonDisabled: {
    opacity: 0.5,
  },
  saveButtonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '700',
  },

  // Camera
  cameraContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  camera: {
    flex: 1,
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'space-between',
  },
  cameraTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 60,
    paddingHorizontal: 20,
  },
  cameraCloseButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#fff',
  },
  cameraHint: {
    alignItems: 'center',
  },
  cameraHintText: {
    fontSize: 15,
    color: '#fff',
    fontWeight: '500',
    backgroundColor: 'rgba(0,0,0,0.4)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  cameraBottomBar: {
    alignItems: 'center',
    paddingBottom: 50,
  },
  captureButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  captureButtonInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#fff',
  },
});
