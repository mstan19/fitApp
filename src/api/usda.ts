const BASE_URL = 'https://api.nal.usda.gov/fdc/v1';
const API_KEY = process.env.EXPO_PUBLIC_USDA_API_KEY ?? '';

//Different types

export interface USDASearchResult {
  fdcId: number;
  name: string;
  brand: string;
  dataType: string;
  servingSize: number | null;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

export interface USDAProduct {
  fdcId: number;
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

// Nutrient Identifiers which are different per system
// USDA uses two different ID systems depending on the endpoint:
//   - Search endpoint: uses "nutrientId" 
//   - Detail endpoint: uses "number" 

// Used by the search endpoint
const NUTRIENT_IDS = {
  calories: 1008,
  protein: 1003,
  fat: 1004,
  carbs: 1005,
  fiber: 1079,
  sugars: 1063,
  addedSugars: 1235,
  satFat: 1258,
  transFat: 1257,
  cholesterol: 1253,
  sodium: 1093,
  calcium: 1087,
  iron: 1089,
  potassium: 1092,
  vitaminD: 1114,
};

// Used by the detail endpoint 
const NUTRIENT_NUMBERS = {
  calories: '208',
  protein: '203',
  fat: '204',
  carbs: '205',
  fiber: '291',
  sugars: '269',
  addedSugars: '539',
  satFat: '606',
  transFat: '605',
  cholesterol: '601',
  sodium: '307',
  calcium: '301',
  iron: '303',
  potassium: '306',
  vitaminD: '328',
};


// The search endpoint returns nutrients as: { nutrientId: 1008, value: 165 }
function findInSearchResults(nutrients: any[], id: number): number | null {
  const match = nutrients.find((n: any) => n.nutrientId === id);
  if (!match || match.value === null || match.value === undefined) return null;
  return Number(match.value);
}

// The abridged detail endpoint returns nutrients as: { number: "208", amount: 165 }
function findInAbridgedResults(nutrients: any[], nutrientNumber: string): number | null {
  const match = nutrients.find((n: any) => n.number === nutrientNumber);
  if (!match || match.amount === null || match.amount === undefined) return null;
  return Number(match.amount);
}

// API Functions Section

export async function searchFoods(
  query: string,
  page: number = 1
): Promise<USDASearchResult[]> {
  if (!query.trim() || !API_KEY) return [];

  try {
    const params = new URLSearchParams({
      api_key: API_KEY,
      query: query.trim(),
      pageSize: '25',
      pageNumber: String(page),
      dataType: 'SR Legacy,Branded',
    });

    const res = await fetch(`${BASE_URL}/foods/search?${params}`);
    if (!res.ok) return [];

    const data = await res.json();
    const foods: any[] = data.foods ?? [];

    return foods.map((food) => {
      const n = food.foodNutrients ?? [];
      return {
        fdcId: food.fdcId,
        name: food.description ?? 'Unknown',
        brand: food.brandName ?? food.brandOwner ?? '',
        dataType: food.dataType ?? '',
        servingSize: food.servingSize ?? null,
        calories: findInSearchResults(n, NUTRIENT_IDS.calories),
        proteinG: findInSearchResults(n, NUTRIENT_IDS.protein),
        carbsG: findInSearchResults(n, NUTRIENT_IDS.carbs),
        fatG: findInSearchResults(n, NUTRIENT_IDS.fat),
      };
    });
  } catch {
    return [];
  }
}

// Search USDA for a food by name and return just the serving size. Used as a fallback when OFF doesn't have serving size info
export async function lookupServingSize(
  name: string
): Promise<{ size: number; unit: string } | null> {
  if (!name.trim() || !API_KEY) return null;

  try {
    const params = new URLSearchParams({
      api_key: API_KEY,
      query: name.trim(),
      pageSize: '1',
    });

    const res = await fetch(`${BASE_URL}/foods/search?${params}`);
    if (!res.ok) return null;

    const data = await res.json();
    const food = data.foods?.[0];
    if (!food?.servingSize) return null;

    return {
      size: food.servingSize,
      unit: food.servingSizeUnit ?? 'g',
    };
  } catch {
    return null;
  }
}

export async function getFoodById(
  fdcId: number
): Promise<USDAProduct | null> {
  if (!API_KEY) return null;

  try {
    // Use abridged format where it returns nutrient "number"
    const res = await fetch(
      `${BASE_URL}/food/${fdcId}?api_key=${API_KEY}&format=abridged`
    );
    if (!res.ok) return null;

    const food = await res.json();
    const n = food.foodNutrients ?? [];

    return {
      fdcId: food.fdcId,
      name: food.description ?? 'Unknown',
      brand: food.brandName ?? food.brandOwner ?? '',
      servingSize: food.servingSize ?? null,
      servingUnit: food.servingSizeUnit ?? 'g',
      calories: findInAbridgedResults(n, NUTRIENT_NUMBERS.calories),
      totalFatG: findInAbridgedResults(n, NUTRIENT_NUMBERS.fat),
      satFatG: findInAbridgedResults(n, NUTRIENT_NUMBERS.satFat),
      transFatG: findInAbridgedResults(n, NUTRIENT_NUMBERS.transFat),
      cholesterolMg: findInAbridgedResults(n, NUTRIENT_NUMBERS.cholesterol),
      sodiumMg: findInAbridgedResults(n, NUTRIENT_NUMBERS.sodium),
      totalCarbsG: findInAbridgedResults(n, NUTRIENT_NUMBERS.carbs),
      fiberG: findInAbridgedResults(n, NUTRIENT_NUMBERS.fiber),
      totalSugarsG: findInAbridgedResults(n, NUTRIENT_NUMBERS.sugars),
      addedSugarsG: findInAbridgedResults(n, NUTRIENT_NUMBERS.addedSugars),
      proteinG: findInAbridgedResults(n, NUTRIENT_NUMBERS.protein),
      vitaminDUg: findInAbridgedResults(n, NUTRIENT_NUMBERS.vitaminD),
      calciumMg: findInAbridgedResults(n, NUTRIENT_NUMBERS.calcium),
      ironMg: findInAbridgedResults(n, NUTRIENT_NUMBERS.iron),
      potassiumMg: findInAbridgedResults(n, NUTRIENT_NUMBERS.potassium),
    };
  } catch {
    return null;
  }
}
