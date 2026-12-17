import { ScrollView, StyleSheet, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useAppSettings } from '@/context/app-settings-context';

export default function SettingsScreen() {
  const {
    settings,
    isLoading,
    error,
    setShowTrackInStationTimetable,
    setShowTerminalTrainsInStationTimetable,
    setShowPassingTrainsInStationTimetable,
  } = useAppSettings();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="title">設定</ThemedText>
          {error ? <ThemedText type="small">{error}</ThemedText> : null}
          <ThemedView style={styles.setting}>
            <ThemedView style={styles.settingDescription}>
              <ThemedText type="smallBold">駅時刻表で番線を表示</ThemedText>
            </ThemedView>
            <Switch
              accessibilityLabel="駅時刻表で番線を表示"
              value={settings.showTrackInStationTimetable}
              onValueChange={(show) => void setShowTrackInStationTimetable(show)}
              disabled={isLoading}
            />
          </ThemedView>
          <ThemedView style={styles.setting}>
            <ThemedView style={styles.settingDescription}>
              <ThemedText type="smallBold">駅時刻表で当駅止めの列車を表示</ThemedText>
            </ThemedView>
            <Switch
              accessibilityLabel="駅時刻表で当駅止めの列車を表示"
              value={settings.showTerminalTrainsInStationTimetable}
              onValueChange={(show) => void setShowTerminalTrainsInStationTimetable(show)}
              disabled={isLoading}
            />
          </ThemedView>
          <ThemedView style={styles.setting}>
            <ThemedView style={styles.settingDescription}>
              <ThemedText type="smallBold">駅時刻表で通過列車を表示</ThemedText>
            </ThemedView>
            <Switch
              accessibilityLabel="駅時刻表で通過列車を表示"
              value={settings.showPassingTrainsInStationTimetable}
              onValueChange={(show) => void setShowPassingTrainsInStationTimetable(show)}
              disabled={isLoading}
            />
          </ThemedView>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  setting: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  settingDescription: {
    flex: 1,
  },
});
