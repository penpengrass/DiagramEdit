import { describe, expect, it } from 'vitest';

import type { Station, TrainData, TrainType } from '../../types/timetable';
import { Time } from '../Time';
import {
  formatStationTimetableDestination,
  getStationTimetable,
  TERMINAL_TRAIN_DESTINATION_PLACEHOLDER,
  TERMINAL_TRAIN_DESTINATION_TEMPLATE,
} from '../stationTimetable';

const stations: Station[] = [0, 1, 2].map((id) => ({
  id,
  name: `駅${id}`,
  main: '',
  layout: '',
  railnumber: [],
  OuterTerminal: [],
}));

const types: TrainType[] = [];

function makeTrain(id: number, timeIndexes: number[], direction: number): TrainData {
  const time = Array.from({ length: 3 }, () => ({ stop: '1', railNumberID: 0 }));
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

function getRows(train: TrainData, selectedStation: number, direction: 'down' | 'up') {
  return getStationTimetable({
    kudariTrainData: direction === 'down' ? [train] : [],
    noboriTrainData: direction === 'up' ? [train] : [],
    types,
    stations,
    selectedStation,
    selectedDia: 1,
    direction,
  });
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

describe('formatStationTimetableDestination', () => {
  it('formats the destination using the configurable template', () => {
    expect(TERMINAL_TRAIN_DESTINATION_PLACEHOLDER).toBe('{destination}');
    expect(TERMINAL_TRAIN_DESTINATION_TEMPLATE).toBe('{destination}(当駅止め)');
    expect(formatStationTimetableDestination('A', true)).toBe('A(当駅止め)');
  });

  it('leaves non-terminal and empty destinations unchanged', () => {
    expect(formatStationTimetableDestination('A', false)).toBe('A');
    expect(formatStationTimetableDestination('', true)).toBe('');
  });
});
