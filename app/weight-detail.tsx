import { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  TextInput,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import { LineChart } from 'react-native-chart-kit';
import { Colors } from '../src/constants/colors';
import { getDatabase } from '../src/database/schema';

const RANGES = [
  { label: '2W', days: 14 },
  { label: '1M', days: 30 },
  { label: '3M', days: 90 },
  { label: '6M', days: 180 },
  { label: '1Y', days: 365 },
];

function getLabelInterval(count: number): number {
  if (count <= 7) return 1;
  if (count <= 14) return 2;
  if (count <= 30) return 5;
  if (count <= 90) return 14;
  return 30;
}

export default function WeightDetailScreen() {
  const router = useRouter();
  const [selectedRange, setSelectedRange] = useState(14);
  const [weightHistory, setWeightHistory] = useState<{ date: string; weight: number }[]>([]);
  const [latestWeight, setLatestWeight] = useState<number | null>(null);
  const [avgWeight, setAvgWeight] = useState<number | null>(null);
  const [minWeight, setMinWeight] = useState<number | null>(null);
  const [maxWeight, setMaxWeight] = useState<number | null>(null);
  const [weightText, setWeightText] = useState('');
  const [dateText, setDateText] = useState(new Date().toISOString().split('T')[0]);

  const loadData = useCallback(async () => {
    try {
      const db = await getDatabase();
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - selectedRange);
      const cutoffStr = cutoff.toISOString().split('T')[0];

      const rows = await db.getAllAsync<{ weight_lbs: number; entry_date: string }>(
        `SELECT weight_lbs, entry_date FROM weight_log
         WHERE entry_date >= ?
         ORDER BY entry_date ASC`,
        [cutoffStr]
      );

      const history = rows.map((r) => ({ date: r.entry_date, weight: r.weight_lbs }));
      setWeightHistory(history);

      if (rows.length > 0) {
        setLatestWeight(rows[rows.length - 1].weight_lbs);
        const weights = rows.map((r) => r.weight_lbs);
        const sum = weights.reduce((a, w) => a + w, 0);
        setAvgWeight(Math.round((sum / weights.length) * 10) / 10);
        setMinWeight(Math.min(...weights));
        setMaxWeight(Math.max(...weights));
      } else {
        setLatestWeight(null);
        setAvgWeight(null);
        setMinWeight(null);
        setMaxWeight(null);
      }
    } catch {
      // ignore
    }
  }, [selectedRange]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const logWeight = useCallback(async () => {
    const lbs = parseFloat(weightText);
    if (!lbs || lbs <= 0) {
      Alert.alert('Invalid weight', 'Please enter a valid weight in pounds.');
      return;
    }
    try {
      const db = await getDatabase();
      // Validate date format which needs to follow format: YYYY-MM-DD
      const dateMatch = dateText.match(/^\d{4}-\d{2}-\d{2}$/);
      if (!dateMatch) {
        Alert.alert('Invalid date', 'Please enter a date in YYYY-MM-DD format.');
        return;
      }

      const now = new Date().toISOString();
      await db.runAsync(
        `INSERT INTO weight_log (weight_lbs, entry_date, created_at) VALUES (?, ?, ?)
         ON CONFLICT(entry_date) DO UPDATE SET weight_lbs = ?, created_at = ?`,
        [lbs, dateText, now, lbs, now]
      );
      setWeightText('');
      setDateText(new Date().toISOString().split('T')[0]);
      loadData();
    } catch {
      Alert.alert('Error', 'Could not log weight.');
    }
  }, [weightText, dateText, loadData]);

  const labelInterval = getLabelInterval(weightHistory.length);
  const change = weightHistory.length >= 2
    ? Math.round((weightHistory[weightHistory.length - 1].weight - weightHistory[0].weight) * 10) / 10
    : null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
        <Text style={styles.backText}>{'\u2190'} Dashboard</Text>
      </TouchableOpacity>
      <Text style={styles.title}>Weight Trend</Text>

      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{latestWeight !== null ? latestWeight.toFixed(1) : '--'}</Text>
          <Text style={styles.statLabel}>Current</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{avgWeight !== null ? avgWeight.toFixed(1) : '--'}</Text>
          <Text style={styles.statLabel}>Average</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{minWeight !== null ? minWeight.toFixed(1) : '--'}</Text>
          <Text style={styles.statLabel}>Low</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{maxWeight !== null ? maxWeight.toFixed(1) : '--'}</Text>
          <Text style={styles.statLabel}>High</Text>
        </View>
        {change !== null && (
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: change < 0 ? Colors.progress : change > 0 ? Colors.danger : Colors.text }]}>
              {change > 0 ? '+' : ''}{change}
            </Text>
            <Text style={styles.statLabel}>Change</Text>
          </View>
        )}
      </View>

      {/* Range selector */}
      <View style={styles.rangeRow}>
        {RANGES.map((r) => (
          <TouchableOpacity
            key={r.days}
            style={[styles.rangeButton, selectedRange === r.days && styles.rangeButtonActive]}
            onPress={() => setSelectedRange(r.days)}
          >
            <Text style={[styles.rangeText, selectedRange === r.days && styles.rangeTextActive]}>
              {r.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Chart */}
      {weightHistory.length >= 2 ? (
        <View style={styles.chartContainer}>
          <LineChart
            data={{
              labels: weightHistory.map((w, i) => {
                if (i % labelInterval !== 0 && i !== weightHistory.length - 1) return '';
                const d = new Date(w.date + 'T00:00:00');
                return `${d.getMonth() + 1}/${d.getDate()}`;
              }),
              datasets: [{ data: weightHistory.map((w) => w.weight) }],
            }}
            width={Dimensions.get('window').width - 40}
            height={250}
            yAxisSuffix=""
            chartConfig={{
              backgroundColor: Colors.surface,
              backgroundGradientFrom: Colors.surface,
              backgroundGradientTo: Colors.surface,
              decimalPlaces: 1,
              color: (opacity = 1) => `rgba(14, 165, 233, ${opacity})`,
              labelColor: (opacity = 1) => `rgba(100, 116, 139, ${opacity})`,
              propsForBackgroundLines: {
                strokeDasharray: '',
                stroke: Colors.border,
              },
            }}
            bezier
            withDots={false}
            withVerticalLines={false}
            style={{ borderRadius: 12 }}
          />
        </View>
      ) : (
        <View style={styles.emptyChart}>
          <Text style={styles.emptyText}>
            {weightHistory.length === 1 ? 'Log one more day to see the chart' : 'No weight data for this period'}
          </Text>
        </View>
      )}

      {/* Log weight */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>LOG WEIGHT</Text>
        <TextInput
          style={styles.input}
          placeholder="Weight (lbs)"
          placeholderTextColor={Colors.textMuted}
          keyboardType="decimal-pad"
          value={weightText}
          onChangeText={setWeightText}
        />
        <TextInput
          style={[styles.input, { marginTop: 10 }]}
          placeholder="Date (YYYY-MM-DD)"
          placeholderTextColor={Colors.textMuted}
          value={dateText}
          onChangeText={setDateText}
        />
        <TouchableOpacity style={[styles.logButton, { marginTop: 12 }]} onPress={logWeight}>
          <Text style={styles.logButtonText}>+ Log Weight</Text>
        </TouchableOpacity>
      </View>

      {/* History list */}
      {weightHistory.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>HISTORY</Text>
          {[...weightHistory].reverse().map((w) => {
            const d = new Date(w.date + 'T00:00:00');
            const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
            return (
              <View key={w.date} style={styles.historyRow}>
                <Text style={styles.historyDate}>{label}</Text>
                <Text style={styles.historyWeight}>{w.weight} lbs</Text>
              </View>
            );
          })}
        </View>
      )}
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
    marginBottom: 4,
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
    marginBottom: 20,
  },

  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.text,
  },
  statLabel: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 2,
  },

  rangeRow: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: 10,
    padding: 4,
    marginBottom: 20,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  rangeButton: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  rangeButtonActive: {
    backgroundColor: Colors.accent,
  },
  rangeText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textMuted,
  },
  rangeTextActive: {
    color: Colors.white,
  },

  chartContainer: {
    alignItems: 'center',
    marginBottom: 20,
  },
  emptyChart: {
    height: 150,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    marginBottom: 20,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  emptyText: {
    fontSize: 14,
    color: Colors.textMuted,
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
    marginBottom: 12,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 12,
  },
  input: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.text,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  logButton: {
    backgroundColor: Colors.accent,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logButtonText: {
    color: Colors.white,
    fontWeight: '700',
    fontSize: 15,
  },

  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 0.5,
    borderTopColor: Colors.border,
  },
  historyDate: {
    fontSize: 15,
    color: Colors.text,
  },
  historyWeight: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
  },
});
