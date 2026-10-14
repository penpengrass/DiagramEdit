import type { Station, TimeEntry, TrainData } from "../types/timetable";
import { getDiagramStationIndex } from "./diagram";
import { getOudStationDisplayModes } from "./timetableDisplay";
import { Time } from "./Time";

export interface UnresolvedStopTime {
  direction: "Kudari" | "Nobori";
  trainNumber: string;
  stationId: number;
  stationName: string;
}

export interface StopTimeCompletionResult {
  kudariTrains: TrainData[];
  noboriTrains: TrainData[];
  completedCount: number;
  unresolved: UnresolvedStopTime[];
}

type DirectionTrains = {
  direction: "Kudari" | "Nobori";
  trains: TrainData[];
};

const MINUTES_PER_DAY = 24 * 60;

const toMinutes = (time: Time | undefined): number | undefined =>
  time instanceof Time ? time.getHours() * 60 + time.getMinutes() : undefined;

const fromMinutes = (minutes: number): Time => {
  const normalized = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return new Time(Math.floor(normalized / 60), normalized % 60);
};

const sectionKey = (from: Station, to: Station): string =>
  `${from.id}>${to.id}:${from.branchCoreStationId ?? "-"}:${to.branchCoreStationId ?? "-"}`;

const getMedian = (values: number[]): number | undefined => {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return values.length % 2 === 1
    ? sorted[middle]
    : Math.floor((sorted[middle - 1] + sorted[middle]) / 2);
};

const getDepartureMinutes = (entry: TimeEntry | undefined): number | undefined =>
  toMinutes(entry?.departure);

const getArrivalMinutes = (
  entry: TimeEntry | undefined,
  stationIndex: number,
): number | undefined =>
  toMinutes(entry?.arrive) ??
  (stationIndex > 0 ? getDepartureMinutes(entry) : undefined);

const getTravelMinutes = (departure: number, arrival: number): number | undefined => {
  const duration = arrival >= departure
    ? arrival - departure
    : arrival + MINUTES_PER_DAY - departure;
  return duration > 0 ? duration : undefined;
};

/**
 * 方向・隣接駅区間ごとの所要時間中央値を使い、未定義の停車時刻を補完する。
 * 入力の列車・時刻オブジェクトは変更しない。
 */
export function completeMissingStopTimes(
  stations: Station[],
  kudariTrains: TrainData[],
  noboriTrains: TrainData[],
): StopTimeCompletionResult {
  const directions: DirectionTrains[] = [
    { direction: "Kudari", trains: kudariTrains },
    { direction: "Nobori", trains: noboriTrains },
  ];
  const durations = new Map<string, { trainKey: string; minutes: number }[]>();

  for (const { direction, trains } of directions) {
    const isNobori = direction === "Nobori";
    for (const train of trains) {
      const count = Math.min(train.time.length, stations.length);
      for (let fromTimeIndex = 0; fromTimeIndex + 1 < count; fromTimeIndex++) {
        const toTimeIndex = fromTimeIndex + 1;
        const fromIndex = getDiagramStationIndex(fromTimeIndex, stations.length, isNobori);
        const toIndex = getDiagramStationIndex(toTimeIndex, stations.length, isNobori);
        const fromStation = stations[fromIndex];
        const toStation = stations[toIndex];
        const fromEntry = train.time[fromTimeIndex];
        const toEntry = train.time[toTimeIndex];
        if (!fromStation || !toStation || !fromEntry || !toEntry) continue;
        if (String(fromEntry.stop) === "0" || String(toEntry.stop) === "0") continue;

        const departure = getDepartureMinutes(fromEntry);
        const arrival = getArrivalMinutes(toEntry, toIndex);
        if (departure === undefined || arrival === undefined) continue;

        const duration = getTravelMinutes(departure, arrival);
        if (duration === undefined) continue;

        const key = `${direction}:${sectionKey(fromStation, toStation)}`;
        const samples = durations.get(key) ?? [];
        samples.push({
          trainKey: `${train.DiaLine}:${train.dir}:${train.id}`,
          minutes: duration,
        });
        durations.set(key, samples);
      }
    }
  }

  const unresolved: UnresolvedStopTime[] = [];
  let completedCount = 0;

  const completeDirection = (
    direction: "Kudari" | "Nobori",
    trains: TrainData[],
  ): TrainData[] =>
    trains.map((train) => {
      const isNobori = direction === "Nobori";
      const trainKey = `${train.DiaLine}:${train.dir}:${train.id}`;
      const count = Math.min(train.time.length, stations.length);
      const entries = train.time.slice();
      let terminalTimeIndex = -1;
      for (let index = 0; index < count; index++) {
        if (String(entries[index]?.stop) !== "1") continue;
        terminalTimeIndex = index;
      }
      const displayModes = stations.map((station) =>
        getOudStationDisplayModes(
          station.layout,
          train.dir,
          direction === "Kudari"
            ? station.customTimetableDisplay?.kudari
            : station.customTimetableDisplay?.nobori,
          true,
        ),
      );
      let previousDeparture: number | undefined;

      for (let timeIndex = 0; timeIndex < count; timeIndex++) {
        const stationIndex = getDiagramStationIndex(timeIndex, stations.length, isNobori);
        const station = stations[stationIndex];
        const entry = entries[timeIndex];
        if (!station || !entry) {
          previousDeparture = undefined;
          continue;
        }

        if (String(entry.stop) === "0") {
          previousDeparture = undefined;
          continue;
        }

        if (timeIndex === terminalTimeIndex) continue;

        const existingDeparture = getDepartureMinutes(entry);
        if (existingDeparture !== undefined) {
          previousDeparture = existingDeparture;
          continue;
        }

        if (String(entry.stop) !== "1") {
          previousDeparture = undefined;
          continue;
        }

        const existingArrival = toMinutes(entry.arrive);
        let completedDeparture = existingArrival;

        if (completedDeparture === undefined && timeIndex > 0 && previousDeparture !== undefined) {
          const previousTimeIndex = timeIndex - 1;
          const fromStationIndex = getDiagramStationIndex(previousTimeIndex, stations.length, isNobori);
          const fromStation = stations[fromStationIndex];
          if (fromStation) {
            const key = `${direction}:${sectionKey(fromStation, station)}`;
            const otherTrainDurations = (durations.get(key) ?? [])
              .filter((sample) => sample.trainKey !== trainKey)
              .map((sample) => sample.minutes);
            const duration = getMedian(otherTrainDurations);
            if (duration !== undefined) completedDeparture = previousDeparture + duration;
          }
        }

        if (completedDeparture === undefined) {
          unresolved.push({
            direction,
            trainNumber: train.number,
            stationId: station.id,
            stationName: station.name,
          });
          previousDeparture = undefined;
          continue;
        }

        const arrivalIsDisplayed = displayModes[stationIndex]?.includes("arrive") ?? false;
        entries[timeIndex] = {
          ...entry,
          departure: fromMinutes(completedDeparture),
          ...(arrivalIsDisplayed && entry.arrive == null
            ? { arrive: fromMinutes(completedDeparture) }
            : {}),
        };
        previousDeparture = completedDeparture;
        completedCount++;
      }

      return entries.some((entry, index) => entry !== train.time[index])
        ? { ...train, time: entries }
        : train;
    });

  return {
    kudariTrains: completeDirection("Kudari", kudariTrains),
    noboriTrains: completeDirection("Nobori", noboriTrains),
    completedCount,
    unresolved,
  };
}
