export interface User {
  id: number;
  email: string;
  firstName?: string;
  lastName?: string;
  sex?: 'male' | 'female';
  age?: number;
  heightCm?: number;
  currentWeightKg?: number;
  activityLevel?: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
  goalWeightKg?: number;
  goalType?: 'lose' | 'maintain' | 'gain';
  calorieTarget: number;
  proteinTarget: number;
  carbTarget: number;
  fatTarget: number;
  units: 'imperial' | 'metric';
}

export interface Food {
  id: number;
  barcode?: string;
  name: string;
  brand?: string;
  servingSize?: number;
  servingUnit: string;
  ingredientsText?: string;
  source: 'off' | 'custom';
  offStatus?: 'pending' | 'submitted' | 'failed' | null;
  createdAt: string;

  // Macros (per 100g) — NULL = not reported, 0 = genuinely zero
  calories?: number;
  totalFatG?: number;
  satFatG?: number;
  transFatG?: number;
  cholesterolMg?: number;
  sodiumMg?: number;
  totalCarbsG?: number;
  fiberG?: number;
  totalSugarsG?: number;
  addedSugarsG?: number;
  proteinG?: number;

  // Micros (per 100g)
  vitaminDUg?: number;
  calciumMg?: number;
  ironMg?: number;
  potassiumMg?: number;
}

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface DiaryEntry {
  id: number;
  foodId: number;
  entryDate: string;
  mealType: MealType;
  quantity: number;
  servingUnit: string;
  createdAt: string;
}
