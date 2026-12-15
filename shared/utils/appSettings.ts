import type { AppSettings } from '../types/appSettings';

export function parseAppSettings(value: unknown): AppSettings {
  const terminalTrainSetting = (
    typeof value === 'object'
    && value !== null
    && 'showTerminalTrainsInStationTimetable' in value
  )
    ? value.showTerminalTrainsInStationTimetable
    : undefined;

  if (
    typeof value !== 'object'
    || value === null
    || !('showTrackInStationTimetable' in value)
    || typeof value.showTrackInStationTimetable !== 'boolean'
    || (terminalTrainSetting !== undefined && typeof terminalTrainSetting !== 'boolean')
  ) {
    throw new Error('保存されたアプリ設定の形式が正しくありません。');
  }

  return {
    showTrackInStationTimetable: value.showTrackInStationTimetable,
    showTerminalTrainsInStationTimetable: terminalTrainSetting ?? true,
  };
}

export function shouldDisplayStationTimetableTrack(settings: AppSettings): boolean {
  return settings.showTrackInStationTimetable;
}

export function filterTerminalStationTimetableTrains<
  T extends { isTerminal: boolean },
>(trains: T[], showTerminalTrains: boolean): T[] {
  return showTerminalTrains
    ? trains
    : trains.filter((train) => !train.isTerminal);
}
