import { describe, expect, it } from 'vitest';

import type { AppSettings } from '../../types/appSettings';
import {
  parseAppSettings,
  shouldDisplayStationTimetableTrack,
} from '../appSettings';

describe('appSettings', () => {
  it('restores a valid saved setting', () => {
    expect(parseAppSettings({ showTrackInStationTimetable: false })).toEqual({
      showTrackInStationTimetable: false,
    });
  });

  it('rejects invalid saved settings', () => {
    expect(() => parseAppSettings({ showTrackInStationTimetable: 'false' })).toThrow();
  });

  it('uses the setting to determine whether tracks should be displayed', () => {
    const settings: AppSettings = { showTrackInStationTimetable: false };

    expect(shouldDisplayStationTimetableTrack(settings)).toBe(false);
    expect(shouldDisplayStationTimetableTrack({
      showTrackInStationTimetable: true,
    })).toBe(true);
  });
});
