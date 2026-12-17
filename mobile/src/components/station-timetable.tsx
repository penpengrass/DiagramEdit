import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { formatTime } from '@shared/utils/Time';
import { toOudDisplayColor } from '@shared/utils/timetableDisplay';

export type StationTimetableTrain = {
  id: string;
  trainNumber: string;
  trainType: string;
  typeColor?: string;
  direction: '上り' | '下り' | 0 | 1;
  arrival?: string;
  departure?: string;
  terminal: string;
  track?: string;
  note?: string;
  isEstimatedTime?: boolean;
};

type StationTimetableProps = {
  stationName?: string;
  trains?: StationTimetableTrain[];
  showTrack?: boolean;
};

export function StationTimetable({
  stationName = '新大阪',
  trains = [],
  showTrack = true,
}: StationTimetableProps) {
  return (
    <ThemedView style={styles.container}>
      <ThemedText type="subtitle" style={[styles.headerTitle, styles.fixedText]}>
        {stationName}駅
      </ThemedText>
      <ThemedText type="small" style={[styles.headerSubtitle, styles.fixedText]}>
        発車時刻表
      </ThemedText>

      <ThemedView style={styles.tableHeader}>
        <ThemedText type="smallBold" style={[styles.columnTrain, styles.fixedText]}>
          列車番号
        </ThemedText>
        <ThemedText type="smallBold" style={[styles.columnType, styles.fixedText]}>
          種別
        </ThemedText>
        <ThemedText type="smallBold" style={[styles.columnTime, styles.fixedText]}>
          時刻
        </ThemedText>
        <ThemedView style={styles.columnDestination}>
          <ThemedText type="smallBold" style={[styles.destinationHeaderLabel, styles.fixedText]}>
            行先
          </ThemedText>
          {showTrack ? (
            <ThemedText type="smallBold" style={[styles.trackHeaderLabel, styles.fixedText]}>
              番線
            </ThemedText>
          ) : null}
        </ThemedView>
      </ThemedView>

      {trains && trains.length > 0 ? trains.map((train) => {
        const direction = train.direction === 0 ? '下り' : train.direction === 1 ? '上り' : train.direction;
        const displayTime = train.departure || train.arrival;
        const formattedTime = formatTime(displayTime);
        const displayTimeText = train.isEstimatedTime ? `(${formattedTime})` : formattedTime;

        return (
          <ThemedView key={train.id} style={styles.row}>
            <ThemedView style={styles.trainSummary}>
              <ThemedText type="smallBold" style={[styles.trainNumber, styles.fixedText]}>
                {train.trainNumber}
              </ThemedText>
            </ThemedView>
            <ThemedView style={styles.trainSummary}>
              <ThemedText
                type="small"
                style={[styles.trainType, styles.fixedText, { color: toOudDisplayColor(train.typeColor ?? '') || '#000000' }]}
              >
                {train.trainType}
              </ThemedText>
            </ThemedView>
            <ThemedView style={styles.timeSummary}>
              <ThemedText type="small" style={[styles.directionText, styles.fixedText]}>
                {direction}
              </ThemedText>
              <ThemedText type="smallBold" style={[styles.timeValue, styles.fixedText]}>
                {displayTime ? displayTimeText : '---'}
              </ThemedText>
            </ThemedView>

            <ThemedView style={styles.detailSummary}>
              <ThemedView style={styles.destinationSummary}>
                <ThemedText type="small" style={[styles.terminalText, styles.fixedText]}>
                  {train.terminal}
                </ThemedText>
                {showTrack && train.track ? (
                  <ThemedText type="small" style={[styles.trackText, styles.fixedText]}>
                    {train.track}番線
                  </ThemedText>
                ) : null}
              </ThemedView>
              {train.note ? <ThemedText type="small" style={[styles.noteText, styles.fixedText]}>{train.note}</ThemedText> : null}
            </ThemedView>
          </ThemedView>
        );
      }) : (
        <ThemedText type="small" style={[styles.emptyText, styles.fixedText]}>
          表示できる列車がありません。
        </ThemedText>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: Spacing.three,
    gap: Spacing.two,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  headerTitle: {
    marginTop: Spacing.one,
  },
  fixedText: {
    color: '#000000',
  },
  headerSubtitle: {
    opacity: 0.7,
  },
  tableHeader: {
    backgroundColor: '#ffffff',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.one,
    borderBottomWidth: 1,
    borderBottomColor: '#d1d5db',
  },
  columnTrain: {
    flex: 1.2,
  },
  columnType: {
    flex: 1.2,
  },
  columnTime: {
    flex: 1.4,
  },
  columnDestination: {
    backgroundColor: '#ffffff',
    flex: 1.6,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.half,
  },
  destinationHeaderLabel: {
    textAlign: 'right',
  },
  trackHeaderLabel: {
    minWidth: 48,
    textAlign: 'right',
  },
  row: {
    backgroundColor: '#ffffff',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.one,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
    gap: Spacing.one,
  },
  trainSummary: {
    backgroundColor: '#ffffff',
    flex: 1.2,
    gap: Spacing.half,
  },
  trainBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.half,
    borderRadius: 999,
    overflow: 'hidden',
  },
  trainNumber: {
    fontWeight: '700',
  },
  trainType: {
    opacity: 1,
    fontSize: 16,
  },
  timeSummary: {
    backgroundColor: '#ffffff',
    flex: 1.4,
    flexDirection: 'row',
    gap: Spacing.one,
  },
  timeBox: {
    minWidth: 48,
  },
  timeLabel: {
    opacity: 0.6,
    marginBottom: 2,
  },
  timeValue: {
    fontSize: 16,
  },
  detailSummary: {
    backgroundColor: '#ffffff',
    flex: 1.6,
    alignItems: 'flex-end',
    gap: 2,
  },
  destinationSummary: {
    backgroundColor: '#ffffff',
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.half,
  },
  directionText: {
    display: 'none',
    fontSize: 10,
  },
  terminalText: {
    fontSize: 16,
    textAlign: 'right',
  },
  trackText: {
    minWidth: 48,
    fontSize: 16,
    opacity: 0.7,
    textAlign: 'right',
  },
  noteText: {
    fontSize: 11,
    opacity: 0.8,
  },
  emptyText: {
    paddingVertical: Spacing.two,
    opacity: 0.7,
  },
});
