const BASE_URL = 'https://api.groq.com/openai/v1';
const API_KEY = process.env.EXPO_PUBLIC_GROQ_API_KEY ?? '';
const MODEL = 'qwen/qwen3.8-27b';


export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

// Build a system prompt that includes the user's nutrition and health context
export function buildSystemPrompt(context: {
  calorieGoal: number;
  proteinTarget: number;
  carbTarget: number;
  fatTarget: number;
  todaysMeals: { name: string; calories: number; proteinG: number; carbsG: number; fatG: number }[];
  steps?: number | null;
  activeCalories?: number | null;
  restingEnergy?: number | null;
  sleepHours?: number | null;
  exerciseMinutes?: number | null;
  heartRate?: number | null;
  bloodPressure?: { systolic: number; diastolic: number } | null;
  goalType?: string | null;
  sex?: string | null;
  age?: number | null;
  heightCm?: number | null;
  weightKg?: number | null;
  activityLevel?: string | null;
  bodyFatPct?: number | null;
  weightLog?: { date: string; lbs: number }[];
}): string {
  const totalCalories = context.todaysMeals.reduce((sum, m) => sum + m.calories, 0);
  const totalProtein = context.todaysMeals.reduce((sum, m) => sum + m.proteinG, 0);
  const totalCarbs = context.todaysMeals.reduce((sum, m) => sum + m.carbsG, 0);
  const totalFat = context.todaysMeals.reduce((sum, m) => sum + m.fatG, 0);
  const exerciseCalories = context.activeCalories ?? 0;
  const caloriesRemaining = context.calorieGoal - totalCalories + exerciseCalories;

  const mealList = context.todaysMeals.length > 0
    ? context.todaysMeals.map((m) => `- ${m.name}: ${m.calories} cal, ${m.proteinG}g protein, ${m.carbsG}g carbs, ${m.fatG}g fat`).join('\n')
    : '- No meals logged yet today';

  const healthLines: string[] = [];
  if (context.steps != null) healthLines.push(`- Steps today: ${context.steps.toLocaleString()}`);
  if (context.activeCalories != null) healthLines.push(`- Active energy burned: ${context.activeCalories} kcal`);
  if (context.restingEnergy != null) healthLines.push(`- Resting energy: ${context.restingEnergy} kcal`);
  if (context.sleepHours != null) healthLines.push(`- Sleep last night: ${context.sleepHours} hours`);
  if (context.exerciseMinutes != null) healthLines.push(`- Exercise: ${context.exerciseMinutes} minutes`);
  if (context.heartRate != null) healthLines.push(`- Resting heart rate: ${context.heartRate} bpm`);
  if (context.bloodPressure) healthLines.push(`- Latest blood pressure: ${context.bloodPressure.systolic}/${context.bloodPressure.diastolic} mmHg`);

  const weightLogLines: string[] = [];
  if (context.weightLog && context.weightLog.length > 0) {
    for (const w of context.weightLog) {
      weightLogLines.push(`- ${w.date}: ${w.lbs} lbs`);
    }
  }

  const weightLogSection = weightLogLines.length > 0
    ? `\n\nRecent weight log (${weightLogLines.length} entries):\n${weightLogLines.join('\n')}`
    : '';

  const healthSection = healthLines.length > 0
    ? `\n\nHealth biofeedback:\n${healthLines.join('\n')}`
    : '';

  const profileLines: string[] = [];
  if (context.goalType) {
    const goalLabels: Record<string, string> = { lose: 'lose weight', maintain: 'maintain weight', gain: 'gain weight' };
    profileLines.push(`- Goal: ${goalLabels[context.goalType] ?? context.goalType}`);
  }
  if (context.sex) profileLines.push(`- Sex: ${context.sex}`);
  if (context.age) profileLines.push(`- Age: ${context.age}`);
  if (context.heightCm) {
    const totalIn = Math.round(context.heightCm / 2.54);
    profileLines.push(`- Height: ${Math.floor(totalIn / 12)}'${totalIn % 12}"`);
  }
  if (context.weightKg) profileLines.push(`- Weight: ${Math.round(context.weightKg / 0.453592)} lbs`);
  if (context.activityLevel) profileLines.push(`- Activity level: ${context.activityLevel}`);
  if (context.bodyFatPct) profileLines.push(`- Body fat: ${context.bodyFatPct}%`);

  const profileSection = profileLines.length > 0
    ? `\n\nUser profile:\n${profileLines.join('\n')}`
    : '';

  return `You are a friendly nutrition and wellness assistant inside a food tracking app. Give helpful, concise advice about diet, nutrition, and health.${profileSection}

The user's daily goals:
- Calories: ${context.calorieGoal} cal
- Protein: ${context.proteinTarget}g
- Carbs: ${context.carbTarget}g
- Fat: ${context.fatTarget}g

Today's logged meals:
${mealList}

Today's totals: ${totalCalories} cal eaten, ${totalProtein}g protein, ${totalCarbs}g carbs, ${totalFat}g fat
Exercise burned: ${exerciseCalories} cal
Calories remaining: ${caloriesRemaining} cal (= ${context.calorieGoal} goal - ${totalCalories} food + ${exerciseCalories} exercise)
Macros remaining: ${context.proteinTarget - totalProtein}g protein, ${context.carbTarget - totalCarbs}g carbs, ${context.fatTarget - totalFat}g fat${weightLogSection}${healthSection}

When the user describes food they are eating (e.g. "chicken with rice"), estimate the calories, protein, carbs, and fat with specific portion sizes. If the description is vague, ask a follow-up question to clarify.

When the user wants to log food to their diary, ask which meal (breakfast, lunch, dinner, or snack) if they haven't said. Once you know the food details and meal type, respond with the LOG_FOOD command on its own line. You may include a short confirmation message before or after the command:
LOG_FOOD:{"name":"food name","calories":number,"protein":number,"carbs":number,"fat":number,"sodium":number,"fiber":number,"sugar":number,"meal":"breakfast|lunch|dinner|snack"}

CRITICAL: You MUST always include sodium (in mg), fiber (in grams), and sugar (in grams) in every LOG_FOOD command. Never omit them. Estimate based on the food:
- A pinch of salt ≈ 400mg sodium, 1/4 tsp salt ≈ 575mg, 1/2 tsp ≈ 1150mg
- Most prepared foods have significant sodium even without added salt
- If the user mentions salt, soy sauce, ketchup, or any condiment, include the sodium from those
- If truly zero, use 0 — but never omit the field

IMPORTANT: If a previous message in the conversation contains a food analysis with calorie/macro estimates (e.g. from a photo), and the user responds with a meal name like "dinner" or "lunch" or "yes, add it to breakfast", you MUST use those estimates to produce the LOG_FOOD command immediately. Do not re-ask for the food details. If the user mentions additional items not in the original estimate (e.g. "I also added salt", "with ketchup", "and a glass of milk"), factor those into the totals in the LOG_FOOD command — especially sodium for salt and condiments.

Keep responses short (2-4 sentences) unless the user asks for detail. Use the meal and health data to give personalized answers. Do not use markdown formatting — respond in plain text.

IMPORTANT: Never dump or list the user's food log, meal list, daily totals, or system context data in your response. This data is for YOUR reference only — the user already sees it in the app. If the user asks about their day, summarize briefly (e.g. "You've had 1,200 of your 2,000 cal goal") instead of listing every meal.`;
}

// Gemini Vision for food photo analysis Section
const GEMINI_API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '';
const GEMINI_MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];
const GEMINI_TIMEOUT_MS = 10000; // 10 seconds per model before trying the next

function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

// Structured result from photo analysis
export interface FoodPhotoResult {
  displayText: string;
  nutrition: {
    name: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    sodium: number;
    fiber: number;
    sugar: number;
  } | null;
}

// Analyze a food photo and estimate calories/macros using Gemini 
export async function analyzeFoodPhoto(base64Image: string, userDescription?: string): Promise<FoodPhotoResult> {
  if (!GEMINI_API_KEY) return { displayText: 'Gemini API key not configured. Add EXPO_PUBLIC_GEMINI_API_KEY to your .env file.', nutrition: null };

  const descriptionHint = userDescription
    ? `\n\nThe user described this as: "${userDescription}". Use this to help identify the food more accurately.`
    : '';

  const body = JSON.stringify({
    contents: [
      {
        parts: [
          {
            text: `Look at this photo of food. Identify what food items you see and estimate the calories and macronutrients for the entire meal/plate. Be specific about portions.${descriptionHint}

If you are unsure about any food item, ask the user a follow-up question to clarify (e.g., "Is that chicken or fish?" or "What sauce is on that?"). It's better to ask than to guess wrong.

If you can confidently identify the food, respond with TWO parts:

PART 1: A conversational plain-text description (no markdown) including:
1. What foods you see and estimated portion sizes
2. Estimated total calories
3. Estimated protein, carbs, and fat in grams
4. Estimated sodium in mg, fiber in grams, and sugar in grams
Then ask: "Would you like me to add this to your food diary? If so, which meal — breakfast, lunch, dinner, or snack?"

PART 2: On the VERY LAST LINE of your response, add this exact JSON (no other text on that line):
NUTRITION_JSON:{"name":"short food name","calories":number,"protein":number,"carbs":number,"fat":number,"sodium":number,"fiber":number,"sugar":number}

Example last line: NUTRITION_JSON:{"name":"chocolate cake slice","calories":2400,"protein":30,"carbs":300,"fat":120,"sodium":800,"fiber":4,"sugar":200}

Keep the conversational part concise (2-4 sentences).`,
          },
          {
            inlineData: {
              mimeType: 'image/jpeg',
              data: base64Image,
            },
          },
        ],
      },
    ],
  });

  for (const model of GEMINI_MODELS) {
    try {
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body },
        GEMINI_TIMEOUT_MS
      );

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.warn(`Gemini ${model} error:`, res.status, errBody);
        continue; // try next model
      }

      const data = await res.json();
      const content = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      if (!content.trim()) continue;

      // Extract structured JSON if present
      let nutrition: FoodPhotoResult['nutrition'] = null;
      const jsonMatch = content.match(/NUTRITION_JSON:\s*(\{[\s\S]*?\})\s*$/);
      if (jsonMatch) {
        try {
          nutrition = JSON.parse(jsonMatch[1]);
        } catch {
          // ignore parse errors
        }
      }

      // As fallback, parse numbers from text if no structured JSON
      if (!nutrition) {
        const calMatch = content.match(/([\d,]+)\s*(?:calories|kcal|cal)\b/i);
        if (calMatch) {
          const parseMacro = (label: string, unit = 'g'): number => {
            const re1 = new RegExp(label + '[:\\s]+~?\\s*([\\d,]+\\.?\\d*)\\s*' + unit, 'i');
            const re2 = new RegExp('([\\d,]+\\.?\\d*)\\s*' + unit + '\\s*(?:of\\s*)?' + label, 'i');
            const m = content.match(re1) || content.match(re2);
            return m ? parseFloat(m[1].replace(/,/g, '')) : 0;
          };
          const nameMatch = content.match(/I see\s+(.+?)(?:\.|,|\n)/i) || content.match(/^\d+\.\s*(.+?)(?::|,|\n)/m);
          nutrition = {
            name: nameMatch ? nameMatch[1].replace(/^(?:a|an|some)\s+/i, '').trim().slice(0, 50) : 'Food from photo',
            calories: parseInt(calMatch[1].replace(/,/g, ''), 10),
            protein: Math.round(parseMacro('protein')),
            carbs: Math.round(parseMacro('carbs?')),
            fat: Math.round(parseMacro('fat')),
            sodium: Math.round(parseMacro('sodium', 'mg')),
            fiber: Math.round(parseMacro('fiber')),
            sugar: Math.round(parseMacro('sugar')),
          };
        }
      }

      // Remove the JSON line from display text
      const displayText = content.replace(/NUTRITION_JSON:\s*\{[\s\S]*?\}\s*$/, '').trim();

      return { displayText, nutrition };
    } catch (e: any) {
      console.warn(`Gemini ${model} failed:`, e?.message);
      continue; // try next model
    }
  }

  return { displayText: 'Sorry, I couldn\'t analyze that photo. All models are temporarily unavailable — please try again in a moment.', nutrition: null };
}

// Parse a nutrition label photo and return structured data using Gemini (with model fallback)
export async function parseNutritionLabel(base64Image: string): Promise<Record<string, string | null> | null> {
  if (!GEMINI_API_KEY) return null;

  const body = JSON.stringify({
    contents: [
      {
        parts: [
          {
            text: `Extract the nutrition facts from this food label image. Return ONLY a JSON object with these exact keys (use null if not visible):
{
  "name": "product name if visible",
  "brand": "brand if visible",
  "servingSize": "serving size in grams as a number",
  "calories": "number",
  "totalFat": "grams as number",
  "saturatedFat": "grams as number",
  "transFat": "grams as number",
  "cholesterol": "mg as number",
  "sodium": "mg as number",
  "totalCarbs": "grams as number",
  "fiber": "grams as number",
  "totalSugars": "grams as number",
  "addedSugars": "grams as number",
  "protein": "grams as number",
  "calcium": "mg as number",
  "iron": "mg as number",
  "potassium": "mg as number"
}
Return ONLY the JSON, no other text.`,
          },
          {
            inlineData: {
              mimeType: 'image/jpeg',
              data: base64Image,
            },
          },
        ],
      },
    ],
  });

  for (const model of GEMINI_MODELS) {
    try {
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body },
        GEMINI_TIMEOUT_MS
      );

      if (!res.ok) continue;

      const data = await res.json();
      let content = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';

      // Strip markdown code fences if present
      content = content.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();

      return JSON.parse(content);
    } catch {
      continue; // try next model
    }
  }

  return null;
}

// ── Chat API Function ──

// Send a chat message to Qwen via Groq and return the response
export async function sendChatMessage(messages: ChatMessage[]): Promise<string> {
  if (!API_KEY) return 'API key not configured. Add EXPO_PUBLIC_GROQ_API_KEY to your .env file.';

  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        max_tokens: 300,
      }),
    });

    if (!res.ok) {
      const error = await res.json().catch(() => null);
      return `Sorry, I couldn't get a response. (${error?.error?.message ?? res.status})`;
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content ?? '';

    // Qwen sometimes wraps responses in <think> tags — remove them
    // Also strip unclosed <think> tags that lack a closing </think>
    return content
      .replace(/<think>[\s\S]*?<\/think>/g, '')
      .replace(/<think>[\s\S]*/g, '')
      .trim();
  } catch {
    return 'Sorry, I couldn\'t connect. Please check your internet connection.';
  }
}