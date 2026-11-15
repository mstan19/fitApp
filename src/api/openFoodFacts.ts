const BASE_URL = 'https://world.openfoodfacts.org';
const USER_AGENT = 'ScanTrack/1.0 (student project)';

export interface OFFProduct {
  barcode: string;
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
}

// Helpers Functions Section

// Convert any value to a number, or null if it can't be converted
function toNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  return isNaN(num) ? null : num;
}

// OFF stores some nutrients in grams, but we store them in milligrams
function gramsToMilligrams(value: unknown): number | null {
  const grams = toNumber(value);
  if (grams === null) return null;
  return Math.round(grams * 1000);
}

// Map OFF nutriment keys to our product fields. All OFF values are per 100g
function mapNutriments(nutriments: Record<string, unknown>) {
  return {
    calories: toNumber(nutriments['energy-kcal_100g']),
    totalFatG: toNumber(nutriments['fat_100g']),
    satFatG: toNumber(nutriments['saturated-fat_100g']),
    transFatG: toNumber(nutriments['trans-fat_100g']),
    cholesterolMg: gramsToMilligrams(nutriments['cholesterol_100g']),
    sodiumMg: gramsToMilligrams(nutriments['sodium_100g']),
    totalCarbsG: toNumber(nutriments['carbohydrates_100g']),
    fiberG: toNumber(nutriments['fiber_100g']),
    totalSugarsG: toNumber(nutriments['sugars_100g']),
    addedSugarsG: toNumber(nutriments['added-sugars_100g']),
    proteinG: toNumber(nutriments['proteins_100g']),
    vitaminDUg: toNumber(nutriments['vitamin-d_100g']),
    calciumMg: gramsToMilligrams(nutriments['calcium_100g']),
    ironMg: gramsToMilligrams(nutriments['iron_100g']),
    potassiumMg: gramsToMilligrams(nutriments['potassium_100g']),
  };
}

// OFF rate-limits requests and sometimes returns 503. This retries up to 2 times with increasing delays
async function fetchWithRetry(url: string, maxRetries = 2): Promise<Response | null> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });

    if (response.ok) return response;

    // If rate-limited and we have retries left, thne wait and try again
    if (response.status === 503 && attempt < maxRetries) {
      const delayMs = 1000 * (attempt + 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }

    return null;
  }
  return null;
}

// API Functions Section

// Look up a single product by its barcode using OFF v3 API
export async function getProductByBarcode(
  barcode: string
): Promise<OFFProduct | null> {
  if (!barcode.trim()) return null;

  try {
    const fields = 'product_name,brands,serving_quantity,serving_size,nutriments';
    const response = await fetchWithRetry(
      `${BASE_URL}/api/v3/product/${barcode}?fields=${fields}`
    );
    if (!response) return null;

    const data = await response.json();
    const product = data.product;
    if (!product) return null;

    // serving_quantity is numeric but often missing;
    // serving_size is a text field. Parse it as fallback
    let servingSize = toNumber(product.serving_quantity);
    if (servingSize === null && product.serving_size) {
      const match = String(product.serving_size).match(/(\d+\.?\d*)\s*g/i);
      if (match) servingSize = parseFloat(match[1]);
    }

    return {
      barcode,
      name: product.product_name ?? 'Unknown',
      brand: product.brands ?? '',
      servingSize,
      servingUnit: 'g',
      ...mapNutriments(product.nutriments ?? {}),
    };
  } catch {
    return null;
  }
}
