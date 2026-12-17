import { describe, expect, it } from 'vitest';

import { parseOud } from '../oudParser';

describe('parseOud', () => {
  it('preserves the track number for a passing entry without a time', () => {
    const content = [
      'FileType=OuDiaSecond.1.02',
      'Rosenmei=テスト線',
      'Eki.',
      'Ekimei=駅A',
      'EkijikokuDisplay=0,0',
      'Ekikibo=0',
      'EkiTrack2.',
      'TrackName=1番線',
      'TrackRyakusyou=1',
      '.',
      '',
      '',
      'Dia.',
      'DiaName=平日',
      'Ressya.',
      'Houkou=Kudari',
      'Syubetsu=0',
      'Ressyabangou=1',
      'EkiJikoku=0,2$0,0',
      '.',
    ].join('\n');

    const parsed = parseOud(content, 'test.oud2');

    expect(parsed.KudariData[0]?.time[1]).toMatchObject({
      stop: '2',
      railNumberID: 0,
    });
  });
});
