import type { Station, TimeEntry, TrainData, TrainType } from '../types/timetable';
import { getDiagramStationIndex } from './diagram';
import { Time } from './Time';

export type StationTimetableDirection = 'down' | 'up';
export const PASSING_TRAIN_TYPE_SUFFIX = '(通過)';

export const TERMINAL_TRAIN_DESTINATION_PLACEHOLDER = '{destination}';
export const TERMINAL_TRAIN_DESTINATION_TEMPLATE =
  `${TERMINAL_TRAIN_DESTINATION_PLACEHOLDER}(当駅止め)`;

export interface StationTimetableRow {
  hour: number;
  minutes: number;
  trainNumber: string;
  typeName: string;
  trainType: number;
  terminal: string;
  track?: string;
  isTerminal: boolean;
  isPass: boolean;
  isEstimatedTime: boolean;
}

export function formatStationTimetableDestination(
  destination: string,
  isTerminal: boolean,
): string {
  return isTerminal && destination
    ? TERMINAL_TRAIN_DESTINATION_TEMPLATE.replace(
      TERMINAL_TRAIN_DESTINATION_PLACEHOLDER,
      destination,
    )
    : destination;
}

export function formatStationTimetableTypeName(typeName: string, isPass: boolean): string {
  return isPass ? `${typeName}${PASSING_TRAIN_TYPE_SUFFIX}` : typeName;
}

export function formatStationTimetableTime(hour: number, minutes: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export interface StationTimetableOptions {
  kudariTrainData: TrainData[];
  noboriTrainData: TrainData[];
  types: TrainType[];
  stations: Station[];
  selectedStation: string | number;
  selectedDia: string | number;
  direction: StationTimetableDirection;
}

const isRealTime = (value: unknown): boolean => {
  if (value == null || value === '') return false;
  return !(typeof value === 'string' && ['', '･･･', 'レ', '||'].includes(value.trim()));
};

const getHour = (value: unknown): number | null => {
  if (!isRealTime(value)) return null;
  const match = String(value).trim().match(/^(\d{1,2}):?(\d{2})$/);
  return match ? Number(match[1]) : null;
};

const getMinutes = (value: unknown): number => {
  const match = String(value).match(/(\d{1,2}):?(\d{2})/);
  if (match) return Number(match[2]);
  const valueString = String(value);
  return valueString.length >= 2 ? Number(valueString.slice(-2)) : 0;
};

const MINUTES_PER_DAY = 24 * 60;

const getTimeMinutes = (value: unknown): number | undefined => {
  if (value instanceof Time) {
    return value.getHours() * 60 + value.getMinutes();
  }
  if (!isRealTime(value)) return undefined;

  const match = String(value).trim().match(/^(\d{1,2}):?(\d{2})$/);
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return undefined;
  return hours * 60 + minutes;
};

const getEntryTimeMinutes = (
  entry: TimeEntry | undefined,
  preferredField: 'arrive' | 'departure',
): number | undefined => {
  if (!entry) return undefined;
  const fallbackField = preferredField === 'arrive' ? 'departure' : 'arrive';
  return getTimeMinutes(entry[preferredField]) ?? getTimeMinutes(entry[fallbackField]);
};

const getElapsedMinutes = (start: number, end: number): number => (
  (end - start + MINUTES_PER_DAY) % MINUTES_PER_DAY
);

const getSectionKey = (from: Station, to: Station): string => (
  `${from.id}>${to.id}:${from.branchCoreStationId ?? '-'}:${to.branchCoreStationId ?? '-'}`
);

const getMedian = (values: number[]): number | undefined => {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return values.length % 2 === 1
    ? sorted[middle]
    : Math.floor((sorted[middle - 1] + sorted[middle]) / 2);
};

const getSectionTravelTimes = (
  trains: TrainData[],
  stations: Station[],
  direction: StationTimetableDirection,
): Map<string, number> => {
  const samples = new Map<string, number[]>();
  const isNobori = direction === 'up';

  for (const train of trains) {
    const timeCount = Math.min(train.time.length, stations.length);
    for (let timeIndex = 0; timeIndex + 1 < timeCount; timeIndex += 1) {
      const fromEntry = train.time[timeIndex];
      const toEntry = train.time[timeIndex + 1];
      if (
        !fromEntry
        || !toEntry
        || String(fromEntry.stop) === '0'
        || String(toEntry.stop) === '0'
      ) {
        continue;
      }

      const departure = getEntryTimeMinutes(fromEntry, 'departure');
      const arrival = getEntryTimeMinutes(toEntry, 'arrive');
      if (departure === undefined || arrival === undefined) continue;

      const duration = getElapsedMinutes(departure, arrival);
      if (duration <= 0) continue;

      const fromStationIndex = getDiagramStationIndex(timeIndex, stations.length, isNobori);
      const toStationIndex = getDiagramStationIndex(timeIndex + 1, stations.length, isNobori);
      const fromStation = stations[fromStationIndex];
      const toStation = stations[toStationIndex];
      if (!fromStation || !toStation) continue;

      const key = getSectionKey(fromStation, toStation);
      const sectionSamples = samples.get(key) ?? [];
      sectionSamples.push(duration);
      samples.set(key, sectionSamples);
    }
  }

  return new Map(
    [...samples].flatMap(([key, durations]) => {
      const median = getMedian(durations);
      return median === undefined ? [] : [[key, median] as const];
    }),
  );
};

const estimatePassingTime = (
  train: TrainData,
  targetTimeIndex: number,
  stations: Station[],
  direction: StationTimetableDirection,
  sectionTravelTimes: Map<string, number>,
): number | undefined => {
  let previousAnchor: { index: number; minutes: number } | undefined;
  let nextAnchor: { index: number; minutes: number } | undefined;

  for (let index = targetTimeIndex - 1; index >= 0; index -= 1) {
    const entry = train.time[index];
    if (!entry || String(entry.stop) === '0') break;
    const minutes = getEntryTimeMinutes(entry, 'departure');
    if (minutes !== undefined) {
      previousAnchor = { index, minutes };
      break;
    }
  }

  for (let index = targetTimeIndex + 1; index < train.time.length; index += 1) {
    const entry = train.time[index];
    if (!entry || String(entry.stop) === '0') break;
    const minutes = getEntryTimeMinutes(entry, 'arrive');
    if (minutes !== undefined) {
      nextAnchor = { index, minutes };
      break;
    }
  }

  if (previousAnchor && nextAnchor) {
    const elapsed = getElapsedMinutes(previousAnchor.minutes, nextAnchor.minutes);
    const elapsedPerIndex = (targetTimeIndex - previousAnchor.index)
      / (nextAnchor.index - previousAnchor.index);
    return (previousAnchor.minutes + Math.floor(elapsed * elapsedPerIndex)) % MINUTES_PER_DAY;
  }

  const anchor = previousAnchor ?? nextAnchor;
  if (!anchor) return undefined;

  const step = targetTimeIndex > anchor.index ? 1 : -1;
  let estimate = anchor.minutes;
  for (let index = anchor.index; index !== targetTimeIndex; index += step) {
    const fromIndex = step > 0 ? index : index - 1;
    const fromStationIndex = getDiagramStationIndex(
      fromIndex,
      stations.length,
      direction === 'up',
    );
    const toStationIndex = getDiagramStationIndex(
      fromIndex + 1,
      stations.length,
      direction === 'up',
    );
    const fromStation = stations[fromStationIndex];
    const toStation = stations[toStationIndex];
    if (!fromStation || !toStation) return undefined;

    const travelTime = sectionTravelTimes.get(getSectionKey(fromStation, toStation));
    if (travelTime === undefined) return undefined;
    estimate = (estimate + (step > 0 ? travelTime : -travelTime) + MINUTES_PER_DAY)
      % MINUTES_PER_DAY;
  }

  return estimate;
};

const getTerminalStation = (
  train: TrainData,
  stations: Station[],
  direction: StationTimetableDirection,
): string => {
  const outerArrive = Array.isArray(train.outerarrive) ? train.outerarrive[0] : train.outerarrive;
  if (outerArrive) {
    if (outerArrive.terminalStationID) {
      const stationIndex = direction === 'down'
        ? outerArrive.pointStationID
        : stations.length - outerArrive.pointStationID - 1;
      return stations[stationIndex]?.OuterTerminal?.[outerArrive.terminalStationID]?.name ?? '';
    }
    if (outerArrive.pointStationID != null) {
      return stations[outerArrive.pointStationID]?.name ?? '';
    }
  }

  for (let index = train.time.length - 1; index >= 0; index -= 1) {
    const time = train.time[index];
    if (time && (isRealTime(time.arrive) || isRealTime(time.departure))) {
      const stationIndex = direction === 'down' ? index : stations.length - index - 1;
      return stations[stationIndex]?.name ?? '';
    }
  }
  return '';
};

const isTerminalAtStation = (
  train: TrainData,
  stationIndex: number,
): boolean => {
  if (String(train.time[stationIndex]?.stop) === '2') {
    return false;
  }

  const hasOuterConnectionAtStation = [...(train.outerdep ?? []), ...(train.outerarrive ?? [])]
    .some((outerTime) => outerTime.pointStationID === stationIndex);
  if (hasOuterConnectionAtStation) {
    return false;
  }

  for (let index = train.time.length - 1; index >= 0; index -= 1) {
    const time = train.time[index];
    if (time && (isRealTime(time.arrive) || isRealTime(time.departure))) {
      return index === stationIndex;
    }
  }

  return false;
};

export const getStationTimetable = ({
  kudariTrainData,
  noboriTrainData,
  types,
  stations,
  selectedStation,
  selectedDia,
  direction,
}: StationTimetableOptions): StationTimetableRow[] => {
  const stationNumber = Number(selectedStation);
  const selectedStationIndex = stationNumber - 1;
  const stationIndex = direction === 'down'
    ? selectedStationIndex
    : stations.length - stationNumber;
  const diagramId = String(selectedDia);
  const directionValue = direction === 'down' ? 0 : 1;
  const source = direction === 'down' ? kudariTrainData : noboriTrainData;
  const diagramTrains = source.filter(
    (train) => String(train.DiaLine) === diagramId && (train.dir ?? 0) === directionValue,
  );
  const sectionTravelTimes = getSectionTravelTimes(diagramTrains, stations, direction);

  return diagramTrains
    .flatMap((train) => {
      const time = train.time[stationIndex];
      if (!time) return [];

      const value = isRealTime(time.departure) ? time.departure : time.arrive;
      const isPass = String(time.stop) === '2';
      const actualTimeMinutes = getTimeMinutes(value);
      const timeMinutes = actualTimeMinutes ?? (
        isPass
          ? estimatePassingTime(
            train,
            stationIndex,
            stations,
            direction,
            sectionTravelTimes,
          )
          : undefined
      );
      if (timeMinutes === undefined) return [];

      const isTerminal = isTerminalAtStation(train, stationIndex);
      const terminal = isTerminal
        ? stations[selectedStationIndex]?.name ?? getTerminalStation(train, stations, direction)
        : getTerminalStation(train, stations, direction);

      return [{
        hour: actualTimeMinutes === undefined
          ? Math.floor(timeMinutes / 60)
          : getHour(value)!,
        minutes: actualTimeMinutes === undefined
          ? timeMinutes % 60
          : getMinutes(value),
        trainNumber: String(train.number),
        typeName: types[train.type]?.name || types[train.type]?.ryakushou || '',
        trainType: train.type,
        terminal,
        track: stations[selectedStationIndex]?.railnumber[time.railNumberID]?.ryakushou,
        isTerminal,
        isPass,
        isEstimatedTime: actualTimeMinutes === undefined,
      }];
    })
    .sort((left, right) => left.hour - right.hour || left.minutes - right.minutes);
};

export const getStationTimetableHours = (): number[] => (
  Array.from({ length: 24 }, (_, index) => index).slice(4)
    .concat(Array.from({ length: 4 }, (_, index) => index))
);
