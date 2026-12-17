export interface AppSettings {
  showTrackInStationTimetable: boolean;
  showTerminalTrainsInStationTimetable: boolean;
  showPassingTrainsInStationTimetable: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  showTrackInStationTimetable: true,
  showTerminalTrainsInStationTimetable: true,
  showPassingTrainsInStationTimetable: true,
};
