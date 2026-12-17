import { describe, expect, it } from 'vitest';

import type { Station, TimeEntry, TrainData, TrainType } from '../../types/timetable';
import { Time } from '../Time';
import { filterPassingStationTimetableTrains } from '../appSettings';
import {
  formatStationTimetableDestination,
  formatStationTimetableTime,
  formatStationTimetableTypeName,
  getStationTimetable,
  TERMINAL_TRAIN_DESTINATION_PLACEHOLDER,
  TERMINAL_TRAIN_DESTINATION_TEMPLATE,
} from '../stationTimetable';

const stations: Station[] = [0, 1, 2].map((id) => ({
  id,
  name: `駅${id}`,
  main: '',
  layout: '',
  railnumber: [{
    id: 0,
    station_id: id,
    rail_id: 0,
    name: '1番線',
    ryakushou: '1',
  }],
  OuterTerminal: [],
}));

const types: TrainType[] = [];

function makeTrain(id: number, timeIndexes: number[], direction: number): TrainData {
  const time: TimeEntry[] = Array.from(
    { length: 3 },
    () => ({ stop: '1', railNumberID: 0 }),
  );
  for (const index of timeIndexes) {
    time[index] = {
      stop: '1',
      arrive: new Time(9, index),
      railNumberID: 0,
    };
  }

  return {
    DiaLine: 1,
    id,
    dir: direction,
    type: 0,
    number: String(id),
    name: '',
    time,
    outerdep: [],
    outerarrive: [],
  };
}

function getRowsForTrains(
  trains: TrainData[],
  selectedStation: number,
  direction: 'down' | 'up',
) {
  return getStationTimetable({
    kudariTrainData: direction === 'down' ? trains : [],
    noboriTrainData: direction === 'up' ? trains : [],
    types,
    stations,
    selectedStation,
    selectedDia: 1,
    direction,
  });
}

function getRows(train: TrainData, selectedStation: number, direction: 'down' | 'up') {
  return getRowsForTrains([train], selectedStation, direction);
}

describe('getStationTimetable terminal classification', () => {
  it('marks a train that terminates at the selected down station', () => {
    expect(getRows(makeTrain(1, [0, 1], 0), 2, 'down')[0]?.isTerminal).toBe(true);
    expect(getRows(makeTrain(2, [0, 1, 2], 0), 2, 'down')[0]?.isTerminal).toBe(false);
  });

  it('marks a train that terminates at the selected up station', () => {
    const train = makeTrain(1, [1], 1);
    train.time[0] = {
      stop: '1',
      departure: new Time(8, 0),
      railNumberID: 0,
    };

    const row = getRows(train, 2, 'up')[0];
    expect(row?.isTerminal).toBe(true);
    expect(row?.terminal).toBe('駅1');
  });

  it('marks an up terminal when the terminal entry has only a departure time', () => {
    const train = makeTrain(1, [], 1);
    train.time[2] = {
      stop: '1',
      departure: new Time(9, 0),
      railNumberID: 0,
    };

    expect(getRows(train, 1, 'up')[0]?.isTerminal).toBe(true);
  });

  it('does not classify a train starting at the selected up station as a terminal train', () => {
    const train = makeTrain(1, [1], 1);
    train.time[0] = {
      stop: '1',
      departure: new Time(9, 0),
      railNumberID: 0,
    };

    expect(getRows(train, 3, 'up')[0]?.isTerminal).toBe(false);
  });

  it('classifies a local terminal even when the train arrives from outside the line', () => {
    const train = makeTrain(1, [1], 1);
    train.time[0] = {
      stop: '1',
      departure: new Time(8, 0),
      railNumberID: 0,
    };
    train.outerarrive = [{
      pointStationID: 2,
      terminalStationID: 1,
      terminalTime: new Time(9, 0),
      pointTime: new Time(9, 0),
    }];

    expect(getRows(train, 2, 'up')[0]?.isTerminal).toBe(true);
  });

  it('does not classify a down station with an outer departure as a terminal', () => {
    const train = makeTrain(1, [0, 1], 0);
    train.outerdep = [{
      pointStationID: 1,
      terminalStationID: 1,
      terminalTime: new Time(9, 0),
      pointTime: new Time(9, 0),
    }];

    expect(getRows(train, 2, 'down')[0]?.isTerminal).toBe(false);
  });

  it('marks a train with a passing time as a passing train', () => {
    const train = makeTrain(1, [1], 0);
    train.time[1] = {
      stop: '2',
      arrive: new Time(9, 1),
      railNumberID: 0,
    };

    expect(getRows(train, 2, 'down')[0]).toMatchObject({
      isPass: true,
      isTerminal: false,
    });
  });

  it('does not mark a stopping train as passing', () => {
    expect(getRows(makeTrain(1, [1], 0), 2, 'down')[0]?.isPass).toBe(false);
  });

  it('hides passing-time rows when passing trains are disabled', () => {
    const passingTrain = makeTrain(1, [1], 0);
    passingTrain.time[1] = {
      stop: '2',
      arrive: new Time(9, 1),
      railNumberID: 0,
    };
    const stoppingTrain = makeTrain(2, [1], 0);

    const filteredRows = filterPassingStationTimetableTrains([
      ...getRows(passingTrain, 2, 'down'),
      ...getRows(stoppingTrain, 2, 'down'),
    ], false);

    expect(filteredRows.map((row) => row.trainNumber)).toEqual(['2']);
  });

  it('does not classify an up station with an outer arrival as a terminal', () => {
    const train = makeTrain(1, [1, 2], 1);
    train.outerarrive = [{
      pointStationID: 2,
      terminalStationID: 1,
      terminalTime: new Time(9, 0),
      pointTime: new Time(9, 0),
    }];

    expect(getRows(train, 1, 'up')[0]?.isTerminal).toBe(false);
  });
});

describe('getStationTimetable estimated passing times', () => {
  it('interpolates a missing passing time between timed stations on the same train', () => {
    const train = makeTrain(1, [], 0);
    train.time[0] = {
      stop: '1',
      departure: new Time(9, 0),
      railNumberID: 0,
    };
    train.time[1] = {
      stop: '2',
      railNumberID: 0,
    };
    train.time[2] = {
      stop: '1',
      arrive: new Time(9, 10),
      railNumberID: 0,
    };

    const row = getRows(train, 2, 'down')[0];
    expect(row).toMatchObject({
      hour: 9,
      minutes: 5,
      isPass: true,
      isEstimatedTime: true,
      track: '1',
    });
  });

  it('interpolates passing times in up direction and across midnight', () => {
    const train = makeTrain(1, [], 1);
    train.time[0] = {
      stop: '1',
      departure: new Time(23, 58),
      railNumberID: 0,
    };
    train.time[1] = {
      stop: '2',
      railNumberID: 0,
    };
    train.time[2] = {
      stop: '1',
      arrive: new Time(0, 8),
      railNumberID: 0,
    };

    expect(getRows(train, 2, 'up')[0]).toMatchObject({
      hour: 0,
      minutes: 3,
      isPass: true,
      isEstimatedTime: true,
    });
  });

  it('estimates a missing passing time from other trains on the same section', () => {
    const targetTrain = makeTrain(1, [0], 0);
    targetTrain.time[0] = {
      stop: '1',
      departure: new Time(9, 0),
      railNumberID: 0,
    };
    targetTrain.time[1] = {
      stop: '2',
      railNumberID: 0,
    };

    const referenceTrain = makeTrain(2, [0, 1], 0);
    referenceTrain.time[0] = {
      stop: '1',
      departure: new Time(10, 0),
      railNumberID: 0,
    };
    referenceTrain.time[1] = {
      stop: '1',
      arrive: new Time(10, 6),
      railNumberID: 0,
    };

    const row = getRowsForTrains([targetTrain, referenceTrain], 2, 'down')[0];
    expect(row).toMatchObject({
      trainNumber: '1',
      hour: 9,
      minutes: 6,
      isPass: true,
      isEstimatedTime: true,
    });
  });

  it('leaves a passing train out when no time reference is available', () => {
    const train = makeTrain(1, [], 0);
    train.time[1] = {
      stop: '2',
      railNumberID: 0,
    };

    expect(getRows(train, 2, 'down')).toEqual([]);
  });

  it('keeps a recorded passing time unmarked as estimated', () => {
    const train = makeTrain(1, [], 0);
    train.time[1] = {
      stop: '2',
      arrive: new Time(9, 5),
      railNumberID: 0,
    };

    expect(getRows(train, 2, 'down')[0]).toMatchObject({
      hour: 9,
      minutes: 5,
      isPass: true,
      isEstimatedTime: false,
    });
  });
});

describe('station timetable formatters', () => {
  it('formats the destination using the configurable template', () => {
    expect(TERMINAL_TRAIN_DESTINATION_PLACEHOLDER).toBe('{destination}');
    expect(TERMINAL_TRAIN_DESTINATION_TEMPLATE).toBe('{destination}(当駅止め)');
    expect(formatStationTimetableDestination('A', true)).toBe('A(当駅止め)');
  });

  it('leaves non-terminal and empty destinations unchanged', () => {
    expect(formatStationTimetableDestination('A', false)).toBe('A');
    expect(formatStationTimetableDestination('', true)).toBe('');
  });

  it('adds a passing label to the actual train type', () => {
    expect(formatStationTimetableTypeName('特急', true)).toBe('特急(通過)');
    expect(formatStationTimetableTypeName('特急', false)).toBe('特急');
  });

  it('formats confirmed and estimated times as zero-padded HH:mm', () => {
    expect(formatStationTimetableTime(9, 0)).toBe('09:00');
    expect(formatStationTimetableTime(10, 5)).toBe('10:05');
  });
});
