import type { AppSettings } from '../types/appSettings';

export function parseAppSettings(value: unknown): AppSettings {
  const terminalTrainSetting = (
    typeof value === 'object'
    && value !== null
    && 'showTerminalTrainsInStationTimetable' in value
  )
    ? value.showTerminalTrainsInStationTimetable
    : undefined;
  const passingTrainSetting = (
    typeof value === 'object'
    && value !== null
    && 'showPassingTrainsInStationTimetable' in value
  )
    ? value.showPassingTrainsInStationTimetable
    : undefined;

  if (
    typeof value !== 'object'
    || value === null
    || !('showTrackInStationTimetable' in value)
    || typeof value.showTrackInStationTimetable !== 'boolean'
    || (terminalTrainSetting !== undefined && typeof terminalTrainSetting !== 'boolean')
    || (passingTrainSetting !== undefined && typeof passingTrainSetting !== 'boolean')
  ) {
    throw new Error('保存されたアプリ設定の形式が正しくありません。');
  }

  return {
    showTrackInStationTimetable: value.showTrackInStationTimetable,
    showTerminalTrainsInStationTimetable: terminalTrainSetting ?? true,
    showPassingTrainsInStationTimetable: passingTrainSetting ?? true,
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

export function filterPassingStationTimetableTrains<
  T extends { isPass: boolean },
>(trains: T[], showPassingTrains: boolean): T[] {
  return showPassingTrains
    ? trains
    : trains.filter((train) => !train.isPass);
}
