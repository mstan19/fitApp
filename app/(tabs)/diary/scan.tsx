import { useState, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../../src/constants/colors';
import { getProductByBarcode } from '../../../src/api/openFoodFacts';
import { searchFoods, getFoodById } from '../../../src/api/usda';
import { getDatabase } from '../../../src/database/schema';

export default function ScanScreen() {
  const { meal, date, mode } = useLocalSearchParams<{ meal: string; date?: string; mode?: string }>();
  const router = useRouter();
  const entryDate = date || new Date().toISOString().split('T')[0];
  const isRecipeMode = mode === 'recipe';

  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [loading, setLoading] = useState(false);
  const addedRef = useRef(false);

  // A helper func that saves an OFF product to local DB and return its food ID
  const saveOffProduct = async (barcode: string, product: any): Promise<number> => {
    const db = await getDatabase();
    const existing = await db.getFirstAsync<{ id: number; serving_size: number | null }>(
      'SELECT id, serving_size FROM food WHERE barcode = ? LIMIT 1', [barcode]
    );
    if (existing) {
      // Updating the serving size if it was missing
      if (existing.serving_size == null && product.servingSize != null) {
        await db.runAsync('UPDATE food SET serving_size = ? WHERE id = ?', [product.servingSize, existing.id]);
      }
      return existing.id;
    }
    const now = new Date().toISOString();
    const r = await db.runAsync(
      `INSERT INTO food (barcode, name, brand, serving_size, serving_unit, source, created_at,
        calories, total_fat_g, protein_g, total_carbs_g)
       VALUES (?, ?, ?, ?, ?, 'off', ?, ?, ?, ?, ?)`,
      [barcode, product.name, product.brand || null,
       product.servingSize, product.servingUnit || 'g', now,
       product.calories, product.totalFatG, product.proteinG, product.totalCarbsG]
    );
    return r.lastInsertRowId;
  };

  // A helper func that tries to search by product name in USDA and save to local database
  const tryUsdaFallback = async (barcode: string, productName: string): Promise<number | null> => {
    try {
      const results = await searchFoods(productName);
      const match = results.find(r => r.calories != null && r.calories > 0);
      if (!match) return null;
      const detail = await getFoodById(match.fdcId);
      if (!detail || !detail.calories || detail.calories <= 0) return null;
      const db = await getDatabase();
      const now = new Date().toISOString();
      const r = await db.runAsync(
        `INSERT INTO food (barcode, name, brand, serving_size, serving_unit, source, created_at,
          calories, total_fat_g, sat_fat_g, trans_fat_g, cholesterol_mg, sodium_mg,
          total_carbs_g, fiber_g, total_sugars_g, added_sugars_g, protein_g,
          vitamin_d_ug, calcium_mg, iron_mg, potassium_mg)
         VALUES (?, ?, ?, ?, ?, 'usda', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [barcode, detail.name, detail.brand || null,
         detail.servingSize, detail.servingUnit || 'g', now,
         detail.calories, detail.totalFatG, detail.satFatG, detail.transFatG,
         detail.cholesterolMg, detail.sodiumMg, detail.totalCarbsG, detail.fiberG,
         detail.totalSugarsG, detail.addedSugarsG, detail.proteinG,
         detail.vitaminDUg, detail.calciumMg, detail.ironMg, detail.potassiumMg]
      );
      return r.lastInsertRowId;
    } catch {
      return null;
    }
  };

  const resetScan = () => {
    setLoading(false);
    setTimeout(() => setScanned(false), 1500);
  };

  // Handle a barcode being scanned
  const handleBarcodeScan = async (result: BarcodeScanningResult) => {
    // Prevent multiple scans while processing
    if (scanned || loading) return;
    setScanned(true);
    setLoading(true);

    // Converting the UPC-A (12 digits) to EAN-13 (13 digits) by adding a leading zero. The OFF stores all barcodes as EAN-13
    const barcode = result.data.length === 12 ? '0' + result.data : result.data;

    // First, check with local DB first (i.e., previously scanned with valid calories)
    try {
      const db = await getDatabase();
      const localFood = await db.getFirstAsync<{ id: number; name: string; calories: number | null; serving_size: number | null }>(
        'SELECT id, name, calories, serving_size FROM food WHERE barcode = ? AND calories IS NOT NULL AND calories > 0 LIMIT 1',
        [barcode]
      );

      if (localFood) {
        // If serving size is missing, then try to fetch it from OFF and update it
        if (localFood.serving_size == null) {
          try {
            const offProduct = await getProductByBarcode(barcode);
            if (offProduct?.servingSize != null && offProduct.servingSize > 0) {
              await db.runAsync('UPDATE food SET serving_size = ? WHERE id = ?', [offProduct.servingSize, localFood.id]);
            }
          } catch {
            // ignore. Proceed with what we have
           }
        }

        router.replace({
          pathname: '/diary/food-detail',
          params: {
            foodId: String(localFood.id),
            meal: meal ?? 'breakfast',
            date: entryDate,
            ...(isRecipeMode ? { mode: 'recipe' } : {}),
          },
        });
        return;
      }
    } catch {
      // continue to API lookup
     }

    // Second, look up on Open Food Facts
    const product = await getProductByBarcode(barcode);
    const hasValidCalories = product && product.calories != null && product.calories > 0;

    if (product && hasValidCalories) {
      if (isRecipeMode) {
        try {
          const foodId = await saveOffProduct(barcode, product);
          router.replace({
            pathname: '/diary/food-detail',
            params: { foodId: String(foodId), meal: meal ?? 'breakfast', date: entryDate, mode: 'recipe' },
          });
        } catch {
          resetScan();
        }
        return;
      }
      router.replace({
        pathname: '/diary/food-detail',
        params: { barcode, meal: meal ?? 'breakfast', date: entryDate },
      });
      return;
    }

    // Third, OFF found the product but calories are 0/null. Now switch to try USDA by product name
    const nameForSearch = product?.name && product.name !== 'Unknown' ? product.name : null;
    if (nameForSearch) {
      const usdaFoodId = await tryUsdaFallback(barcode, nameForSearch);
      if (usdaFoodId) {
        router.replace({
          pathname: '/diary/food-detail',
          params: {
            foodId: String(usdaFoodId),
            meal: meal ?? 'breakfast',
            date: entryDate,
            ...(isRecipeMode ? { mode: 'recipe' } : {}),
          },
        });
        return;
      }
    }

    // In the case, it couldn't find the food item, then offer manual creation
    Alert.alert(
      'Product Not Found',
      `No nutrition data found for barcode ${barcode}. Would you like to add it manually?`,
      [
        { text: 'Cancel', style: 'cancel', onPress: resetScan },
        {
          text: 'Create Manually',
          onPress: () => {
            router.replace({
              pathname: '/diary/create-food',
              params: {
                meal: meal ?? 'breakfast',
                date: entryDate,
                ...(nameForSearch ? { name: nameForSearch } : {}),
                ...(product?.brand ? { brand: product.brand } : {}),
              },
            });
          },
        },
      ]
    );
    setLoading(false);
  };

  // Permissions still loading
  if (!permission) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={Colors.accent} />
      </View>
    );
  }

  // Permission not granted so show the request button
  if (!permission.granted) {
    return (
      <View style={styles.centered}>
        <Ionicons name="camera-outline" size={48} color={Colors.textMuted} />
        <Text style={styles.permissionText}>Camera access is needed to scan barcodes</Text>
        <TouchableOpacity style={styles.permissionButton} onPress={requestPermission}>
          <Text style={styles.permissionButtonText}>Allow Camera</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.backLink} onPress={() => router.back()}>
          <Text style={styles.backLinkText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={styles.camera}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
        onBarcodeScanned={scanned ? undefined : handleBarcodeScan}
      />

      {/* Overlay with scanning guide */}
      <View style={styles.overlay}>
        {/* Top bar with back button */}
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.closeButton}>
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>Scan Barcode</Text>
          <View style={{ width: 40 }} />
        </View>

        {/* Center scanning frame */}
        <View style={styles.scanFrame}>
          <View style={styles.scanBox}>
            {/* Corner markers */}
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
          </View>
        </View>

        {/* Bottom hint */}
        <View style={styles.bottomBar}>
          {loading ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.hintText}>Point the camera at a barcode</Text>
          )}
        </View>
      </View>
    </View>
  );
}

const SCAN_BOX_SIZE = 250;
const CORNER_SIZE = 30;
const CORNER_WIDTH = 4;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  camera: {
    flex: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    padding: 40,
  },
  permissionText: {
    fontSize: 16,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 24,
  },
  permissionButton: {
    backgroundColor: Colors.accent,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 32,
  },
  permissionButtonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: '700',
  },
  backLink: {
    marginTop: 16,
  },
  backLinkText: {
    fontSize: 15,
    color: Colors.accent,
    fontWeight: '600',
  },

  // Overlay on top of camera
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 60,
    paddingHorizontal: 20,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  topBarTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#fff',
  },

  // Scanning frame in the center
  scanFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanBox: {
    width: SCAN_BOX_SIZE,
    height: SCAN_BOX_SIZE,
    position: 'relative',
  },

  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderColor: Colors.accent,
    borderTopLeftRadius: 8,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderColor: Colors.accent,
    borderTopRightRadius: 8,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderColor: Colors.accent,
    borderBottomLeftRadius: 8,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderColor: Colors.accent,
    borderBottomRightRadius: 8,
  },

  bottomBar: {
    alignItems: 'center',
    paddingBottom: 60,
  },
  hintText: {
    fontSize: 15,
    color: '#fff',
    fontWeight: '500',
  },
});
