import type { AppSettings } from '../types/appSettings';

export function parseAppSettings(value: unknown): AppSettings {
  if (
    typeof value !== 'object'
    || value === null
    || !('showTrackInStationTimetable' in value)
    || typeof value.showTrackInStationTimetable !== 'boolean'
  ) {
    throw new Error('保存されたアプリ設定の形式が正しくありません。');
  }

  return {
    showTrackInStationTimetable: value.showTrackInStationTimetable,
  };
}

export function shouldDisplayStationTimetableTrack(settings: AppSettings): boolean {
  return settings.showTrackInStationTimetable;
}
