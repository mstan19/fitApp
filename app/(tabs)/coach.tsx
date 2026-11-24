import { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TextInput,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../src/constants/colors';
import { getDatabase } from '../../src/database/schema';
import { ChatMessage, buildSystemPrompt, sendChatMessage, analyzeFoodPhoto, FoodPhotoResult } from '../../src/api/groq';
import { getTodayHealthSummary } from '../../src/services/health';

// A message displayed in the chat UI
interface DisplayMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  imageUri?: string; // local URI for photo preview
}

export default function CoachScreen() {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [typing, setTyping] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState('');
  const scrollRef = useRef<ScrollView>(null);
  const nextId = useRef(0);
  const messagesRef = useRef<DisplayMessage[]>([]);
  const pendingFoodRef = useRef<FoodPhotoResult['nutrition']>(null);
  const lastLoggedRef = useRef<string | null>(null); // This helps to prevent double-logging
  const pendingPhotoRef = useRef<string | null>(null); // base64 of photo awaiting description
  const [pendingPhotoUri, setPendingPhotoUri] = useState<string | null>(null); // preview URI for staged photo

  // Keep ref in sync so callbacks always see latest messages
  const updateMessages = useCallback((updater: DisplayMessage[] | ((prev: DisplayMessage[]) => DisplayMessage[])) => {
    setMessages((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      messagesRef.current = next;
      return next;
    });
  }, []);

  const typewriterEffect = useCallback((aiId: number, fullText: string): Promise<void> => {
    return new Promise((resolve) => {
      let i = 0;
      const speed = 15; // ms per character
      const step = () => {
        // reveal 2 chars at a time for smoother feel
        i += 2; 
        const visible = fullText.slice(0, i);
        updateMessages((prev) => prev.map((m) => m.id === aiId ? { ...m, content: visible } : m));
        scrollRef.current?.scrollToEnd({ animated: false });
        if (i < fullText.length) {
          setTimeout(step, speed);
        } else {
          updateMessages((prev) => prev.map((m) => m.id === aiId ? { ...m, content: fullText } : m));
          resolve();
        }
      };
      step();
    });
  }, []);

  // Save food to diary
  const saveFoodToDiary = useCallback(async (name: string, calories: number, protein: number, carbs: number, fat: number, meal: string, sodium?: number, fiber?: number, sugar?: number): Promise<string> => {
    const db = await getDatabase();
    const today = new Date().toISOString().split('T')[0];
    const now = new Date().toISOString();

    // Always create a new food entry for AI-estimated food. AI estimates are for the specific portion described and are stored per serving. Multiply by 100 so the app's per 100g.  displayed = stored * (quantity / 100)
    // With quantity=1 serving: displayed = (value*100) * (1/100) = value
    const result = await db.runAsync(
      `INSERT INTO food (barcode, name, brand, serving_size, serving_unit, calories, protein_g, total_carbs_g, total_fat_g, sodium_mg, fiber_g, total_sugars_g, source, created_at)
       VALUES (NULL, ?, NULL, 1, 'serving', ?, ?, ?, ?, ?, ?, ?, 'coach', ?)`,
      [name, calories * 100, protein * 100, carbs * 100, fat * 100, sodium != null ? sodium * 100 : null, fiber != null ? fiber * 100 : null, sugar != null ? sugar * 100 : null, now]
    );

    await db.runAsync(
      `INSERT INTO diary_entries (food_id, entry_date, meal_type, quantity, serving_unit, created_at)
       VALUES (?, ?, ?, 1, 'serving', ?)`,
      [result.lastInsertRowId, today, meal, now]
    );

    const mealLabel = meal.charAt(0).toUpperCase() + meal.slice(1);
    return `Added "${name}" to your ${mealLabel} diary (${calories} cal, ${protein}g P, ${carbs}g C, ${fat}g F).`;
  }, []);

  // Check if any message mentions salt/salty condiments and estimate sodium
  const estimateSodiumFromContext = useCallback((msgs: DisplayMessage[]): number => {
    const allText = msgs.map(m => m.content).join(' ').toLowerCase();
    let sodium = 0;
    // Check for salt mentions
    if (/\bsalt\b/.test(allText)) sodium += 580; 
    if (/\bsoy\s*sauce\b/.test(allText)) sodium += 900;
    if (/\bketchup\b/.test(allText)) sodium += 160;
    if (/\bmustard\b/.test(allText)) sodium += 170;
    if (/\bpickle/.test(allText)) sodium += 300;
    return sodium;
  }, []);

  // Load today's diary data to give the AI context
  const loadContext = useCallback(async () => {
    try {
      const db = await getDatabase();
      const today = new Date().toISOString().split('T')[0];

      // Get user goals
      const user = await db.getFirstAsync<{
        calorie_target: number;
        protein_target: number;
        carb_target: number;
        fat_target: number;
        goal_type: string | null;
        sex: string | null;
        age: number | null;
        height_cm: number | null;
        current_weight_kg: number | null;
        activity_level: string | null;
        body_fat_pct: number | null;
      }>('SELECT calorie_target, protein_target, carb_target, fat_target, goal_type, sex, age, height_cm, current_weight_kg, activity_level, body_fat_pct FROM user LIMIT 1');

      // Get today's logged foods
      const rows = await db.getAllAsync<{
        name: string;
        quantity: number;
        calories: number | null;
        protein_g: number | null;
        total_carbs_g: number | null;
        total_fat_g: number | null;
      }>(
        `SELECT f.name, de.quantity, f.calories, f.protein_g, f.total_carbs_g, f.total_fat_g
         FROM diary_entries de
         JOIN food f ON f.id = de.food_id
         WHERE de.entry_date = ?`,
        [today]
      );

      // Get recent weight entries
      const weightRows = await db.getAllAsync<{ weight_lbs: number; entry_date: string }>(
        `SELECT weight_lbs, entry_date FROM weight_log ORDER BY entry_date ASC`
      );
      const weightLog = weightRows.map((r) => ({ date: r.entry_date, lbs: r.weight_lbs }));

      const todaysMeals = rows.map((r) => {
        const mult = r.quantity / 100;
        return {
          name: r.name,
          calories: r.calories !== null ? Math.round(r.calories * mult) : 0,
          proteinG: r.protein_g !== null ? Math.round(r.protein_g * mult) : 0,
          carbsG: r.total_carbs_g !== null ? Math.round(r.total_carbs_g * mult) : 0,
          fatG: r.total_fat_g !== null ? Math.round(r.total_fat_g * mult) : 0,
        };
      });

      // Get health data from Apple Health
      let healthSummary;
      try {
        healthSummary = await getTodayHealthSummary();
      } catch {
        healthSummary = null;
      }

      const prompt = buildSystemPrompt({
        calorieGoal: user?.calorie_target ?? 2100,
        proteinTarget: user?.protein_target ?? 150,
        carbTarget: user?.carb_target ?? 250,
        fatTarget: user?.fat_target ?? 70,
        todaysMeals,
        steps: healthSummary?.steps ?? null,
        activeCalories: healthSummary?.activeCalories ?? null,
        restingEnergy: healthSummary?.restingEnergy ?? null,
        sleepHours: healthSummary?.sleepHours ?? null,
        exerciseMinutes: healthSummary?.exerciseMinutes ?? null,
        goalType: user?.goal_type,
        sex: user?.sex,
        age: user?.age,
        heightCm: user?.height_cm,
        weightKg: user?.current_weight_kg,
        activityLevel: user?.activity_level,
        bodyFatPct: user?.body_fat_pct,
        weightLog,
      });

      setSystemPrompt(prompt);
    } catch {
      // Use defaults if database fails
      setSystemPrompt(buildSystemPrompt({
        calorieGoal: 2100,
        proteinTarget: 150,
        carbTarget: 250,
        fatTarget: 70,
        todaysMeals: [],
      }));
    }
  }, []);

  // Check if the AI response contains a food log command and create diary entry
  const processLogCommand = useCallback(async (response: string, recentMessages?: DisplayMessage[]): Promise<string> => {
    console.log('AI response:', response);

    // First, check for explicit food log command
    const match = response.match(/LOG_FOOD:\s*(\{[\s\S]*?\})/);
    if (match) {
      try {
        const food = JSON.parse(match[1]);
        let { name, calories, protein, carbs, fat, meal, sodium, fiber, sugar } = food;
        if (name && meal) {
          // Need to prevent double logging the same food
          const logKey = `${name}-${calories}-${meal}`;
          if (lastLoggedRef.current === logKey) {
            const cleanResponse = response.replace(/LOG_FOOD:\s*\{[\s\S]*?\}/, '').trim();
            return cleanResponse || 'Already logged!';
          }

          pendingFoodRef.current = null;
          if ((!sodium || sodium === 0) && recentMessages) {
            sodium = estimateSodiumFromContext(recentMessages);
          }
          const cleanResponse = response.replace(/LOG_FOOD:\s*\{[\s\S]*?\}/, '').trim();
          const confirmation = await saveFoodToDiary(name, calories, protein, carbs, fat, meal, sodium, fiber, sugar);
          lastLoggedRef.current = logKey;
          // Refresh context so subsequent messages reflect the newly logged food
          loadContext();
          return (cleanResponse ? cleanResponse + '\n\n' : '') + confirmation;
        }
      } catch (e) {
        console.warn('Failed to parse LOG_FOOD:', e);
      }
    }

    return response;
  }, [saveFoodToDiary, estimateSodiumFromContext, loadContext]);

  // Load saved chat messages on mount. Need to auto-clear if from a previous day
  const loadMessages = useCallback(async () => {
    try {
      const db = await getDatabase();
      const today = new Date().toISOString().split('T')[0];

      // Check if the latest message is from before today
      const latest = await db.getFirstAsync<{ created_at: string }>(
        'SELECT created_at FROM chat_messages ORDER BY id DESC LIMIT 1'
      );
      if (latest && latest.created_at && !latest.created_at.startsWith(today)) {
        await db.runAsync('DELETE FROM chat_messages');
        return;
      }

      const rows = await db.getAllAsync<{ id: number; role: string; content: string }>(
        'SELECT id, role, content FROM chat_messages ORDER BY id ASC'
      );
      if (rows.length > 0) {
        updateMessages(rows.map((r) => ({ id: r.id, role: r.role as 'user' | 'assistant', content: r.content })));
        nextId.current = rows[rows.length - 1].id + 1;
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 200);
      }
    } catch {
      // table may not exist yet
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (messages.length === 0) loadMessages();
    }, [loadMessages])
  );

  const saveMessage = useCallback(async (role: string, content: string) => {
    try {
      const db = await getDatabase();
      await db.runAsync(
        'INSERT INTO chat_messages (role, content, created_at) VALUES (?, ?, ?)',
        [role, content, new Date().toISOString()]
      );
    } catch {
      // ignore save errors
    }
  }, []);

  // Refresh context when the screen is focused
  useFocusEffect(
    useCallback(() => {
      loadContext();
    }, [loadContext])
  );

  const sendMessage = async () => {
    const text = input.trim();
    if (loading || typing) return;
    setInput('');
    await loadContext();

    // If there's a pending photo, send it with the text as description (text can be empty)
    if (pendingPhotoRef.current) {
      const base64 = pendingPhotoRef.current;
      const photoUri = pendingPhotoUri;
      pendingPhotoRef.current = null;
      setPendingPhotoUri(null);
      // Show photo + text together as one user message
      const displayText = text ? `Analyze my food photo: ${text}` : 'Analyze my food photo';
      const userMsg: DisplayMessage = { id: nextId.current++, role: 'user', content: displayText, imageUri: photoUri ?? undefined };
      updateMessages((prev) => [...prev, userMsg]);
      saveMessage('user', displayText);
      setLoading(true);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

      const result = await analyzeFoodPhoto(base64, text || undefined);
      pendingFoodRef.current = result.nutrition;
      lastLoggedRef.current = null;

      setLoading(false);
      setTyping(true);
      const aiId = nextId.current++;
      updateMessages((prev) => [...prev, { id: aiId, role: 'assistant', content: '' }]);
      await typewriterEffect(aiId, result.displayText);
      saveMessage('assistant', result.displayText);
      setTyping(false);
      return;
    }

    if (!text) return;

    // If there's pending food from a photo and user replies with just a meal name, log it directly. If user adds context like "40%", "half", a number, etc., send to Qwen so it can adjust.
    const isSimpleMealReply = /^\s*(breakfast|lunch|dinner|snack)\s*[.!]?\s*$/i.test(text);
    if (isSimpleMealReply && pendingFoodRef.current) {
      const food = pendingFoodRef.current;
      const meal = text.trim().toLowerCase().replace(/[.!]/g, '');
      pendingFoodRef.current = null;

      const userMsg: DisplayMessage = { id: nextId.current++, role: 'user', content: text };
      updateMessages((prev) => [...prev, userMsg]);
      saveMessage('user', text);

      try {
        const confirmation = await saveFoodToDiary(food.name, food.calories, food.protein, food.carbs, food.fat, meal, food.sodium, food.fiber, food.sugar);
        // Refresh context so subsequent messages reflect the newly logged food
        loadContext();
        const aiId = nextId.current++;
        updateMessages((prev) => [...prev, { id: aiId, role: 'assistant', content: '' }]);
        await typewriterEffect(aiId, confirmation);
        saveMessage('assistant', confirmation);
        return;
      } catch (e) {
        console.warn('Direct meal save failed:', e);
      }
    }

    // Add user message to chat
    const userMsg: DisplayMessage = { id: nextId.current++, role: 'user', content: text };
    updateMessages((prev) => [...prev, userMsg]);
    saveMessage('user', text);
    setLoading(true);

    // Scroll to bottom
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    // Build the full message history for the API
    const currentMessages = messagesRef.current;
    const chatHistory: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...currentMessages.map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content })),
      { role: 'user', content: text },
    ];

    const rawResponse = await sendChatMessage(chatHistory);
    const response = await processLogCommand(rawResponse, currentMessages);

    // Typewriter reveal
    setLoading(false);
    setTyping(true);
    const aiId = nextId.current++;
    updateMessages((prev) => [...prev, { id: aiId, role: 'assistant', content: '' }]);
    await typewriterEffect(aiId, response);

    saveMessage('assistant', response);
    setTyping(false);
  };

  const handleInsight = async () => {
    if (loading || typing) return;
    setLoading(true);

    const userMsg: DisplayMessage = { id: nextId.current++, role: 'user', content: 'How am I doing today?' };
    updateMessages((prev) => [...prev, userMsg]);
    saveMessage('user', 'How am I doing today?');
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    const chatHistory: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: 'Give me a quick summary of my nutrition today. What am I doing well and what should I improve?' },
    ];

    const response = await sendChatMessage(chatHistory);

    setLoading(false);
    setTyping(true);
    const aiId = nextId.current++;
    updateMessages((prev) => [...prev, { id: aiId, role: 'assistant', content: '' }]);
    await typewriterEffect(aiId, response);

    saveMessage('assistant', response);
    setTyping(false);
  };

  const stagePhoto = (base64: string, uri: string) => {
    pendingPhotoRef.current = base64;
    setPendingPhotoUri(uri);
  };

  const handleScanFood = async () => {
    if (loading || typing) return;

    Alert.alert('Add Photo', 'Choose a source', [
      {
        text: 'Camera',
        onPress: async () => {
          try {
            const result = await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              quality: 0.5,
              base64: true,
            });
            if (result.canceled || !result.assets?.[0]?.base64) return;
            stagePhoto(result.assets[0].base64, result.assets[0].uri);
          } catch (e: any) {
            updateMessages((prev) => [...prev, {
              id: nextId.current++, role: 'assistant',
              content: `Sorry, I couldn't process that photo: ${e?.message ?? 'Unknown error'}. Please try again.`,
            }]);
          }
        },
      },
      {
        text: 'Photo Library',
        onPress: async () => {
          try {
            const result = await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              quality: 0.5,
              base64: true,
            });
            if (result.canceled || !result.assets?.[0]?.base64) return;
            stagePhoto(result.assets[0].base64, result.assets[0].uri);
          } catch (e: any) {
            updateMessages((prev) => [...prev, {
              id: nextId.current++, role: 'assistant',
              content: `Sorry, I couldn't process that photo: ${e?.message ?? 'Unknown error'}. Please try again.`,
            }]);
          }
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleClearChat = useCallback(async () => {
    try {
      const db = await getDatabase();
      await db.runAsync('DELETE FROM chat_messages');
    } catch {
      // ignore
    }
    updateMessages([]);
    nextId.current = 0;
    pendingFoodRef.current = null;
    lastLoggedRef.current = null;
    pendingPhotoRef.current = null;
    setPendingPhotoUri(null);
  }, []);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={0}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Nutrition Coach</Text>
            <Text style={styles.subtitle}>Powered by Qwen AI</Text>
          </View>
          {messages.length > 0 && (
            <TouchableOpacity
              onPress={() => {
                Alert.alert(
                  'Clear Chat',
                  'Are you sure you want to clear your chat history?',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Clear', style: 'destructive', onPress: handleClearChat },
                  ]
                );
              }}
            >
              <Ionicons name="trash-outline" size={22} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Messages */}
      <ScrollView
        ref={scrollRef}
        style={styles.messagesContainer}
        contentContainerStyle={styles.messagesContent}
        keyboardShouldPersistTaps="handled"
      >
        {messages.length === 0 && (
          <View style={styles.emptyState}>
            <Ionicons name="chatbubbles-outline" size={48} color={Colors.border} />
            <Text style={styles.emptyTitle}>Ask me anything about nutrition</Text>
            <Text style={styles.emptySubtext}>
              I can see your food diary and give personalized advice
            </Text>

            <View style={styles.actionButtons}>
              <TouchableOpacity style={styles.insightButton} onPress={handleInsight}>
                <Ionicons name="sparkles-outline" size={18} color={Colors.accent} />
                <Text style={styles.insightButtonText}>Get today's insight</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.insightButton} onPress={handleScanFood}>
                <Ionicons name="camera-outline" size={18} color={Colors.accent} />
                <Text style={styles.insightButtonText}>Scan my food</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.suggestions}>
              {[
                'Am I eating enough protein?',
                'What should I eat for dinner?',
                'How can I hit my calorie goal?',
              ].map((suggestion) => (
                <TouchableOpacity
                  key={suggestion}
                  style={styles.suggestionChip}
                  onPress={() => {
                    setInput(suggestion);
                  }}
                >
                  <Text style={styles.suggestionText}>{suggestion}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {messages.map((msg) => (
          <View
            key={msg.id}
            style={[
              styles.messageBubble,
              msg.role === 'user' ? styles.userBubble : styles.aiBubble,
            ]}
          >
            {msg.imageUri && (
              <Image
                source={{ uri: msg.imageUri }}
                style={styles.chatImage}
                resizeMode="cover"
              />
            )}
            {msg.content ? (
              <Text
                style={[
                  styles.messageText,
                  msg.role === 'user' ? styles.userText : styles.aiText,
                ]}
              >
                {msg.content}
              </Text>
            ) : null}
          </View>
        ))}

        {loading && (
          <View style={[styles.messageBubble, styles.aiBubble]}>
            <ActivityIndicator size="small" color={Colors.accent} />
          </View>
        )}
      </ScrollView>

      {/* Photo preview */}
      {pendingPhotoUri && (
        <View style={styles.photoPreviewBar}>
          <Image source={{ uri: pendingPhotoUri }} style={styles.photoPreviewThumb} resizeMode="cover" />
          <Text style={styles.photoPreviewHint}>Add a description or tap send</Text>
          <TouchableOpacity
            onPress={() => { pendingPhotoRef.current = null; setPendingPhotoUri(null); }}
            style={styles.photoPreviewClose}
          >
            <Ionicons name="close-circle" size={22} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>
      )}

      {/* Input bar */}
      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          placeholder="Ask about your nutrition..."
          placeholderTextColor={Colors.textMuted}
          value={input}
          onChangeText={setInput}
          multiline
          maxLength={500}
          editable={!loading && !typing}
        />
        <TouchableOpacity
          style={[styles.cameraButton, (loading || typing) && styles.sendButtonDisabled]}
          onPress={handleScanFood}
          disabled={loading || typing}
        >
          <Ionicons name="camera" size={20} color={Colors.accent} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.sendButton, (!input.trim() && !pendingPhotoUri || loading || typing) && styles.sendButtonDisabled]}
          onPress={sendMessage}
          disabled={(!input.trim() && !pendingPhotoUri) || loading || typing}
        >
          <Ionicons name="send" size={20} color={Colors.white} />
        </TouchableOpacity>
      </View>

    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: Colors.textMuted,
    marginTop: 2,
  },

  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    padding: 20,
    paddingBottom: 10,
  },

  emptyState: {
    alignItems: 'center',
    paddingTop: 40,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.text,
    marginTop: 16,
  },
  emptySubtext: {
    fontSize: 14,
    color: Colors.textMuted,
    marginTop: 4,
    textAlign: 'center',
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 24,
  },
  insightButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.accentLight,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  insightButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.accent,
    marginLeft: 8,
  },
  suggestions: {
    marginTop: 24,
    width: '100%',
  },
  suggestionChip: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  suggestionText: {
    fontSize: 14,
    color: Colors.text,
  },

  messageBubble: {
    maxWidth: '80%',
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    overflow: 'hidden',
  },
  chatImage: {
    width: 200,
    height: 200,
    borderRadius: 10,
    marginBottom: 6,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: Colors.accent,
    borderBottomRightRadius: 4,
  },
  aiBubble: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surface,
    borderBottomLeftRadius: 4,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 22,
  },
  userText: {
    color: Colors.white,
  },
  aiText: {
    color: Colors.text,
  },

  photoPreviewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: Colors.white,
    borderTopWidth: 0.5,
    borderTopColor: Colors.border,
  },
  photoPreviewThumb: {
    width: 48,
    height: 48,
    borderRadius: 8,
  },
  photoPreviewHint: {
    flex: 1,
    fontSize: 13,
    color: Colors.textMuted,
    marginLeft: 10,
  },
  photoPreviewClose: {
    padding: 4,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    paddingBottom: 30,
    backgroundColor: Colors.white,
    borderTopWidth: 0.5,
    borderTopColor: Colors.border,
  },
  input: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.text,
    borderWidth: 0.5,
    borderColor: Colors.border,
    maxHeight: 100,
  },
  cameraButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.accentLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  sendButtonDisabled: {
    opacity: 0.4,
  },
});
