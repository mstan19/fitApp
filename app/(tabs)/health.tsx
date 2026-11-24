import { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  AppState,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../../src/constants/colors';
import {
  getTodayHealthSummary,
  requestHealthPermissions,
  isHealthConnected,
  HealthSummary,
} from '../../src/services/health';

// Format a number with commas 
function formatNumber(n: number): string {
  return n.toLocaleString();
}

// A card for displaying a single health metric
function MetricCard({
  icon,
  label,
  value,
  unit,
  color,
}: {
  icon: string;
  label: string;
  value: string;
  unit: string;
  color: string;
}) {
  return (
    <View style={styles.metricCard}>
      <View style={[styles.metricIcon, { backgroundColor: color + '20' }]}>
        <Ionicons name={icon as any} size={24} color={color} />
      </View>
      <Text style={styles.metricLabel}>{label}</Text>
      <View style={styles.metricValueRow}>
        <Text style={[styles.metricValue, { color }]}>{value}</Text>
        <Text style={styles.metricUnit}>{unit}</Text>
      </View>
    </View>
  );
}

export default function HealthScreen() {
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    const conn = await isHealthConnected();
    setConnected(conn);
    if (conn) {
      await requestHealthPermissions();
      const summary = await getTodayHealthSummary();
      setHealth(summary);
    }
    setLoading(false);
  }, []);

  // Refresh on tab focus
  useFocusEffect(
    useCallback(() => {
      loadHealth();
    }, [loadHealth])
  );

  // Refresh when app returns from background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadHealth();
    });
    return () => sub.remove();
  }, [loadHealth]);

  const handleConnect = async () => {
    const result = await requestHealthPermissions();
    if (result.success) {
      setConnected(true);
      const summary = await getTodayHealthSummary();
      setHealth(summary);
    }
  };

  // Non-iOS fallback
  if (Platform.OS !== 'ios') {
    return (
      <View style={styles.centered}>
        <Ionicons name="heart-outline" size={48} color={Colors.textMuted} />
        <Text style={styles.permissionText}>
          Health data is only available on iOS with Apple Health
        </Text>
      </View>
    );
  }

  // Not connected
  if (!loading && !connected) {
    return (
      <View style={styles.centered}>
        <Ionicons name="heart-outline" size={48} color={Colors.textMuted} />
        <Text style={styles.permissionText}>
          Connect to Apple Health to see your steps, active energy, sleep, and more
        </Text>
        <TouchableOpacity style={styles.permissionButton} onPress={handleConnect}>
          <Text style={styles.permissionButtonText}>Connect Apple Health</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>Health</Text>
        <Text style={styles.subtitle}>Today's biofeedback from Apple Health</Text>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={Colors.accent} style={{ marginTop: 40 }} />
      ) : (
        <>
          <View style={styles.metricsGrid}>
            <MetricCard
              icon="footsteps-outline"
              label="Steps"
              value={health?.steps != null ? formatNumber(Math.floor(health.steps)) : '--'}
              unit=""
              color="#34C759"
            />
            <MetricCard
              icon="flame-outline"
              label="Active Energy"
              value={health?.activeCalories != null ? String(health.activeCalories) : '--'}
              unit="kcal"
              color="#FF9500"
            />
          </View>

          <View style={styles.metricsGrid}>
            <MetricCard
              icon="battery-charging-outline"
              label="Resting Energy"
              value={health?.restingEnergy != null ? String(health.restingEnergy) : '--'}
              unit="kcal"
              color="#AF52DE"
            />
            <MetricCard
              icon="moon-outline"
              label="Sleep"
              value={
                health?.sleepHours != null
                  ? `${Math.floor(health.sleepHours)}h ${Math.round((health.sleepHours % 1) * 60)}m`
                  : '--'
              }
              unit=""
              color="#5856D6"
            />
          </View>

          <View style={styles.metricsGrid}>
            <MetricCard
              icon="fitness-outline"
              label="Exercise"
              value={health?.exerciseMinutes != null ? String(health.exerciseMinutes) : '--'}
              unit="min"
              color="#FF3B30"
            />
            <View style={styles.metricCardSpacer} />
          </View>

          <View style={styles.infoCard}>
            <Ionicons name="information-circle-outline" size={20} color={Colors.textMuted} />
            <Text style={styles.infoText}>
              Data syncs from Apple Health. Wear your Apple Watch for accurate activity and sleep tracking.
            </Text>
          </View>
        </>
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
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    padding: 40,
  },
  header: {
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.textMuted,
    marginTop: 2,
  },
  permissionText: {
    fontSize: 16,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 24,
    lineHeight: 22,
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
  metricsGrid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  metricCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 16,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  metricCardSpacer: {
    flex: 1,
    padding: 16,
  },
  metricIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  metricLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textMuted,
    marginBottom: 4,
  },
  metricValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  metricValue: {
    fontSize: 28,
    fontWeight: '800',
  },
  metricUnit: {
    fontSize: 14,
    color: Colors.textMuted,
    fontWeight: '500',
  },
  infoCard: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 16,
    borderWidth: 0.5,
    borderColor: Colors.border,
    gap: 10,
    marginTop: 4,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: Colors.textMuted,
    lineHeight: 18,
  },
});
