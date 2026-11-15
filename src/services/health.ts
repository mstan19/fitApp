import { Platform } from 'react-native';
import { getDatabase } from '../database/schema';

// Lazy load the HealthKit since it tends to crash at import in Expo Go where native modules aren't available
let HK: typeof import('@kingstinct/react-native-healthkit') | null = null;
let HK_ERROR: string | null = null;
try {
  HK = require('@kingstinct/react-native-healthkit');
} catch (e: any) {
  HK_ERROR = e?.message ?? 'Unknown error loading HealthKit module';
}

export interface HealthSummary {
  steps: number | null;
  activeCalories: number | null;
  restingEnergy: number | null;
  sleepHours: number | null;
  exerciseMinutes: number | null;
  connected: boolean;
}

// Store connection flag in SQLite user table
async function getHealthFlag(): Promise<boolean> {
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ health_connected: number | null }>(
      'SELECT health_connected FROM user LIMIT 1'
    );
    return row?.health_connected === 1;
  } catch {
    return false;
  }
}

async function setHealthFlag(value: boolean): Promise<void> {
  try {
    const db = await getDatabase();
    await db.runAsync('UPDATE user SET health_connected = ? WHERE id = 1', [value ? 1 : 0]);
  } catch {
    // ignore
  }
}

export function isHealthAvailable(): boolean {
  try {
    return HK?.isHealthDataAvailable() ?? false;
  } catch {
    return false;
  }
}

export async function requestHealthPermissions(): Promise<{ success: boolean; error?: string }> {
  if (!HK) {
    return { success: false, error: HK_ERROR ?? 'HealthKit module not available' };
  }
  try {
    await HK.requestAuthorization({
      toRead: [
        'HKQuantityTypeIdentifierStepCount',
        'HKQuantityTypeIdentifierActiveEnergyBurned',
        'HKQuantityTypeIdentifierBasalEnergyBurned',
        'HKCategoryTypeIdentifierSleepAnalysis',
        'HKQuantityTypeIdentifierAppleExerciseTime',
      ],
      toShare: [],
    });
    await setHealthFlag(true);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message ?? 'Failed to request permissions' };
  }
}

export async function isHealthConnected(): Promise<boolean> {
  return getHealthFlag();
}

export async function getTodaySteps(): Promise<number | null> {
  if (!HK) return null;
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const { sumQuantity } = await HK.queryStatisticsForQuantity(
      'HKQuantityTypeIdentifierStepCount',
      ['cumulativeSum'],
      { filter: { date: { startDate: startOfDay } } }
    );
    return sumQuantity?.quantity ?? null;
  } catch {
    return null;
  }
}

export async function getTodayActiveCalories(): Promise<number | null> {
  if (!HK) return null;
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const { sumQuantity } = await HK.queryStatisticsForQuantity(
      'HKQuantityTypeIdentifierActiveEnergyBurned',
      ['cumulativeSum'],
      { filter: { date: { startDate: startOfDay } } }
    );
    return sumQuantity ? Math.round(sumQuantity.quantity) : null;
  } catch {
    return null;
  }
}

export async function getTodayRestingEnergy(): Promise<number | null> {
  if (!HK) return null;
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const result = await HK.queryStatisticsForQuantity(
      'HKQuantityTypeIdentifierBasalEnergyBurned',
      ['cumulativeSum'],
      { filter: { date: { startDate: startOfDay } } }
    );
    return result?.sumQuantity ? Math.round(result.sumQuantity.quantity) : null;
  } catch (e) {
    console.warn('HealthKit resting energy error:', e);
    return null;
  }
}

export async function getLastNightSleep(): Promise<number | null> {
  if (!HK) return null;
  try {
    const now = new Date();
    const sleepStart = new Date(now);
    sleepStart.setDate(sleepStart.getDate() - 1);
    sleepStart.setHours(20, 0, 0, 0);

    const sleepEnd = new Date(now);
    sleepEnd.setHours(12, 0, 0, 0);

    const samples = await HK.queryCategorySamples(
      'HKCategoryTypeIdentifierSleepAnalysis',
      {
        limit: 0,
        filter: { date: { startDate: sleepStart, endDate: sleepEnd } },
      }
    );

    const sleepValues = [
      HK.CategoryValueSleepAnalysis.asleepCore,
      HK.CategoryValueSleepAnalysis.asleepDeep,
      HK.CategoryValueSleepAnalysis.asleepREM,
      HK.CategoryValueSleepAnalysis.asleepUnspecified,
    ];

    let totalMs = 0;
    for (const s of samples) {
      if (sleepValues.includes(s.value as any)) {
        const start = new Date(s.startDate).getTime();
        const end = new Date(s.endDate).getTime();
        totalMs += end - start;
      }
    }

    if (totalMs === 0) return null;
    return Math.round((totalMs / (1000 * 60 * 60)) * 10) / 10;
  } catch {
    return null;
  }
}

export async function getTodayExerciseMinutes(): Promise<number | null> {
  if (!HK) return null;
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const result = await HK.queryStatisticsForQuantity(
      'HKQuantityTypeIdentifierAppleExerciseTime',
      ['cumulativeSum'],
      { filter: { date: { startDate: startOfDay } } }
    );
    return result?.sumQuantity ? Math.round(result.sumQuantity.quantity) : null;
  } catch (e) {
    console.warn('HealthKit exercise error:', e);
    return null;
  }
}

export async function getActiveCaloriesForDate(date: Date): Promise<number | null> {
  if (!HK) return null;
  const connected = await isHealthConnected();
  if (!connected || Platform.OS !== 'ios') return null;
  try {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const { sumQuantity } = await HK.queryStatisticsForQuantity(
      'HKQuantityTypeIdentifierActiveEnergyBurned',
      ['cumulativeSum'],
      { filter: { date: { startDate: startOfDay, endDate: endOfDay } } }
    );
    return sumQuantity ? Math.round(sumQuantity.quantity) : null;
  } catch {
    return null;
  }
}

export async function getTodayHealthSummary(): Promise<HealthSummary> {
  const connected = await isHealthConnected();
  if (!connected || Platform.OS !== 'ios' || !HK) {
    return {
      steps: null,
      activeCalories: null,
      restingEnergy: null,
      sleepHours: null,
      exerciseMinutes: null,
      connected: false,
    };
  }

  const [steps, activeCalories, restingEnergy, sleepHours, exerciseMinutes] =
    await Promise.all([
      getTodaySteps(),
      getTodayActiveCalories(),
      getTodayRestingEnergy(),
      getLastNightSleep(),
      getTodayExerciseMinutes(),
    ]);

  return { steps, activeCalories, restingEnergy, sleepHours, exerciseMinutes, connected: true };
}
