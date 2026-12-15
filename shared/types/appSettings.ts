export interface AppSettings {
  showTrackInStationTimetable: boolean;
  showTerminalTrainsInStationTimetable: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  showTrackInStationTimetable: true,
  showTerminalTrainsInStationTimetable: true,
};
