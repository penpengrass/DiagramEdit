import { describe, expect, it } from 'vitest';

import type { AppSettings } from '../../types/appSettings';
import {
  filterPassingStationTimetableTrains,
  filterTerminalStationTimetableTrains,
  parseAppSettings,
  shouldDisplayStationTimetableTrack,
} from '../appSettings';

describe('appSettings', () => {
  it('restores a valid saved setting', () => {
    expect(parseAppSettings({ showTrackInStationTimetable: false })).toEqual({
      showTrackInStationTimetable: false,
      showTerminalTrainsInStationTimetable: true,
      showPassingTrainsInStationTimetable: true,
    });
  });

  it('restores the terminal train visibility setting', () => {
    expect(parseAppSettings({
      showTrackInStationTimetable: true,
      showTerminalTrainsInStationTimetable: false,
    })).toEqual({
      showTrackInStationTimetable: true,
      showTerminalTrainsInStationTimetable: false,
      showPassingTrainsInStationTimetable: true,
    });
  });

  it('restores the passing train visibility setting', () => {
    expect(parseAppSettings({
      showTrackInStationTimetable: true,
      showTerminalTrainsInStationTimetable: true,
      showPassingTrainsInStationTimetable: false,
    })).toEqual({
      showTrackInStationTimetable: true,
      showTerminalTrainsInStationTimetable: true,
      showPassingTrainsInStationTimetable: false,
    });
  });

  it('rejects invalid saved settings', () => {
    expect(() => parseAppSettings({ showTrackInStationTimetable: 'false' })).toThrow();
  });

  it('uses the setting to determine whether tracks should be displayed', () => {
    const settings: AppSettings = {
      showTrackInStationTimetable: false,
      showTerminalTrainsInStationTimetable: true,
      showPassingTrainsInStationTimetable: true,
    };

    expect(shouldDisplayStationTimetableTrack(settings)).toBe(false);
    expect(shouldDisplayStationTimetableTrack({
      showTrackInStationTimetable: true,
      showTerminalTrainsInStationTimetable: true,
      showPassingTrainsInStationTimetable: true,
    })).toBe(true);
  });

  it('filters terminal trains only when the setting is disabled', () => {
    const trains = [
      { trainNumber: '1', isTerminal: true },
      { trainNumber: '2', isTerminal: false },
    ];

    expect(filterTerminalStationTimetableTrains(trains, false)).toEqual([
      { trainNumber: '2', isTerminal: false },
    ]);
    expect(filterTerminalStationTimetableTrains(trains, true)).toEqual(trains);
  });

  it('filters passing trains only when the setting is disabled', () => {
    const trains = [
      { trainNumber: '1', isPass: true },
      { trainNumber: '2', isPass: false },
    ];

    expect(filterPassingStationTimetableTrains(trains, false)).toEqual([
      { trainNumber: '2', isPass: false },
    ]);
    expect(filterPassingStationTimetableTrains(trains, true)).toEqual(trains);
  });
});
