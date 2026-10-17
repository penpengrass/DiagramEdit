import type { Station, TrainData } from "../types/timetable";
import { getDiagramStationIndex } from "./diagram";
import { Time } from "./Time";

export type TrainSortDirection = "Kudari" | "Nobori";

/** 基準駅は優先順位順の駅ID配列としてダイヤ・方向ごとに指定する。 */
export type TrainSortReferenceStations = Record<string, number[]>;

export interface TrainSortResult {
  kudariTrains: TrainData[];
  noboriTrains: TrainData[];
  eligibleTrainCount: number;
  fixedTrainCount: number;
  cycleFallbackGroupCount: number;
  insertionFallbackGroupCount: number;
}

export type TrainPairComparison =
  | { outcome: "before" | "after"; stationId: number; field: "arrival" | "departure" }
  | { outcome: "same" | "incomparable" };

const getScopeKey = (diagramId: number, direction: TrainSortDirection): string =>
  `${diagramId}:${direction}`;

const toMinutes = (time: Time | undefined): number | undefined =>
  time instanceof Time ? time.getHours() * 60 + time.getMinutes() : undefined;

const compareMinutes = (left: number, right: number): number =>
  left < right ? -1 : left > right ? 1 : 0;

const getStationTimeIndex = (
  stationId: number,
  stationCount: number,
  isNobori: boolean,
): number => getDiagramStationIndex(stationId, stationCount, isNobori);

const isPresentAtStation = (train: TrainData, timeIndex: number): boolean => {
  const stop = String(train.time[timeIndex]?.stop ?? "0");
  return stop !== "0";
};

const getTerminalTimeIndexes = (train: TrainData): { first: number; last: number } => {
  let first = -1;
  let last = -1;
  train.time.forEach((entry, index) => {
    if (String(entry?.stop ?? "0") === "0") return;
    if (first < 0) first = index;
    last = index;
  });
  return { first, last };
};

const getComparableArrival = (
  train: TrainData,
  timeIndex: number,
  terminals: { first: number; last: number },
): number | undefined => {
  const entry = train.time[timeIndex];
  const arrival = toMinutes(entry?.arrive);
  if (arrival !== undefined) return arrival;
  if (timeIndex === terminals.first || timeIndex === terminals.last) return undefined;
  return toMinutes(entry?.departure);
};

/**
 * 2列車を優先順位順の共通基準駅で比較する。
 * 到着、発車の順に比較し、同順位なら次の共通基準駅へ進む。
 * 通過駅は比較に使用せず、比較に使える時刻がなければ incomparable を返す。
 */
export const compareTrainsAtReferenceStations = (
  left: TrainData,
  right: TrainData,
  stations: Station[],
  direction: TrainSortDirection,
  referenceStationIds: number[],
): TrainPairComparison => {
  const isNobori = direction === "Nobori";
  const leftTerminals = getTerminalTimeIndexes(left);
  const rightTerminals = getTerminalTimeIndexes(right);
  let comparedAtLeastOneTime = false;

  for (const stationId of referenceStationIds) {
    if (!stations[stationId]) continue;
    const timeIndex = getStationTimeIndex(stationId, stations.length, isNobori);
    const leftEntry = left.time[timeIndex];
    const rightEntry = right.time[timeIndex];
    if (!leftEntry || !rightEntry) continue;

    const leftStop = String(leftEntry.stop);
    const rightStop = String(rightEntry.stop);
    if (leftStop === "0" || rightStop === "0" || leftStop === "2" || rightStop === "2") continue;

    const leftArrival = getComparableArrival(left, timeIndex, leftTerminals);
    const rightArrival = getComparableArrival(right, timeIndex, rightTerminals);
    if (leftArrival !== undefined && rightArrival !== undefined) {
      comparedAtLeastOneTime = true;
      const arrivalOrder = compareMinutes(leftArrival, rightArrival);
      if (arrivalOrder !== 0) {
        return {
          outcome: arrivalOrder < 0 ? "before" : "after",
          stationId,
          field: "arrival",
        };
      }
    }

    const leftDeparture = toMinutes(leftEntry.departure);
    const rightDeparture = toMinutes(rightEntry.departure);
    if (leftDeparture !== undefined && rightDeparture !== undefined) {
      comparedAtLeastOneTime = true;
      const departureOrder = compareMinutes(leftDeparture, rightDeparture);
      if (departureOrder !== 0) {
        return {
          outcome: departureOrder < 0 ? "before" : "after",
          stationId,
          field: "departure",
        };
      }
    }
  }

  return { outcome: comparedAtLeastOneTime ? "same" : "incomparable" };
};

const hasComparisonCycle = (
  trains: TrainData[],
  stations: Station[],
  direction: TrainSortDirection,
  referenceStationIds: number[],
): boolean => {
  const outgoing = trains.map(() => [] as number[]);
  const indegree = trains.map(() => 0);

  for (let leftIndex = 0; leftIndex < trains.length; leftIndex++) {
    for (let rightIndex = leftIndex + 1; rightIndex < trains.length; rightIndex++) {
      const comparison = compareTrainsAtReferenceStations(
        trains[leftIndex]!,
        trains[rightIndex]!,
        stations,
        direction,
        referenceStationIds,
      );
      if (comparison.outcome !== "before" && comparison.outcome !== "after") continue;
      const from = comparison.outcome === "before" ? leftIndex : rightIndex;
      const to = comparison.outcome === "before" ? rightIndex : leftIndex;
      outgoing[from]!.push(to);
      indegree[to] = indegree[to]! + 1;
    }
  }

  const ready = indegree.flatMap((count, index) => count === 0 ? [index] : []);
  let visited = 0;
  while (ready.length > 0) {
    const current = ready.shift()!;
    visited++;
    for (const next of outgoing[current]!) {
      indegree[next] = indegree[next]! - 1;
      if (indegree[next] === 0) ready.push(next);
    }
  }
  return visited !== trains.length;
};

const sortEligibleTrains = (
  trains: TrainData[],
  stations: Station[],
  direction: TrainSortDirection,
  referenceStationIds: number[],
): { trains: TrainData[]; cycleFallback: boolean; insertionFallback: boolean } => {
  if (trains.length < 2) {
    return { trains: [...trains], cycleFallback: false, insertionFallback: false };
  }
  if (hasComparisonCycle(trains, stations, direction, referenceStationIds)) {
    return { trains: [...trains], cycleFallback: true, insertionFallback: false };
  }

  const sorted: TrainData[] = [];
  for (const train of trains) {
    let minimumInsertAt = 0;
    let maximumInsertAt = sorted.length;
    for (let index = 0; index < sorted.length; index++) {
      const comparison = compareTrainsAtReferenceStations(
        train,
        sorted[index]!,
        stations,
        direction,
        referenceStationIds,
      );
      if (comparison.outcome === "before") maximumInsertAt = Math.min(maximumInsertAt, index);
      if (comparison.outcome === "after") minimumInsertAt = Math.max(minimumInsertAt, index + 1);
      // 既に挿入済みの列車は元順で先行するため、同順位・比較不能なら後ろに置く。
      if (comparison.outcome === "same" || comparison.outcome === "incomparable") {
        minimumInsertAt = Math.max(minimumInsertAt, index + 1);
      }
    }

    if (minimumInsertAt > maximumInsertAt) {
      // 全比較条件を満たす位置がない場合、このグループは元順に戻す。
      return { trains: [...trains], cycleFallback: false, insertionFallback: true };
    }
    // 元順を保つため、条件を満たす中で最も後ろの位置を選ぶ。
    sorted.splice(maximumInsertAt, 0, train);
  }
  return { trains: sorted, cycleFallback: false, insertionFallback: false };
};

const sortDirection = (
  trains: TrainData[],
  stations: Station[],
  direction: TrainSortDirection,
  referenceStations: TrainSortReferenceStations,
): {
  trains: TrainData[];
  eligibleCount: number;
  fixedCount: number;
  cycleFallbackGroupCount: number;
  insertionFallbackGroupCount: number;
} => {
  const byDiagram = new Map<number, TrainData[]>();
  for (const train of trains) {
    const diagramTrains = byDiagram.get(train.DiaLine) ?? [];
    diagramTrains.push(train);
    byDiagram.set(train.DiaLine, diagramTrains);
  }

  const sortedByOriginalPosition = new Map<TrainData, TrainData>();
  let eligibleCount = 0;
  let fixedCount = 0;
  let cycleFallbackGroupCount = 0;
  let insertionFallbackGroupCount = 0;

  for (const [diagramId, diagramTrains] of byDiagram) {
    const referenceStationIds = referenceStations[getScopeKey(diagramId, direction)] ?? [];
    const eligible: TrainData[] = [];
    const originalSlots: number[] = [];

    diagramTrains.forEach((train, index) => {
      const visitsReferenceStation = referenceStationIds.some((stationId) => {
        if (!stations[stationId]) return false;
        const timeIndex = getStationTimeIndex(stationId, stations.length, direction === "Nobori");
        return isPresentAtStation(train, timeIndex);
      });
      if (visitsReferenceStation) {
        eligible.push(train);
        originalSlots.push(index);
      } else {
        sortedByOriginalPosition.set(train, train);
        fixedCount++;
      }
    });

    eligibleCount += eligible.length;
    const sortedEligible = sortEligibleTrains(eligible, stations, direction, referenceStationIds);
    if (sortedEligible.cycleFallback) cycleFallbackGroupCount++;
    if (sortedEligible.insertionFallback) insertionFallbackGroupCount++;

    originalSlots.forEach((slot, index) => {
      const sortedTrain = sortedEligible.trains[index];
      if (sortedTrain) sortedByOriginalPosition.set(diagramTrains[slot]!, sortedTrain);
    });
  }

  return {
    trains: trains.map((train) => sortedByOriginalPosition.get(train) ?? train),
    eligibleCount,
    fixedCount,
    cycleFallbackGroupCount,
    insertionFallbackGroupCount,
  };
};

/**
 * 基準駅の優先順位に沿って、ダイヤ・方向単位で列車を並べ替える。
 * 入力配列・列車データは変更せず、元の固定列車の位置を維持した新しい配列を返す。
 */
export function sortTrainsByReferenceStations(
  stations: Station[],
  kudariTrains: TrainData[],
  noboriTrains: TrainData[],
  referenceStations: TrainSortReferenceStations,
): TrainSortResult {
  const kudari = sortDirection(kudariTrains, stations, "Kudari", referenceStations);
  const nobori = sortDirection(noboriTrains, stations, "Nobori", referenceStations);

  return {
    kudariTrains: kudari.trains,
    noboriTrains: nobori.trains,
    eligibleTrainCount: kudari.eligibleCount + nobori.eligibleCount,
    fixedTrainCount: kudari.fixedCount + nobori.fixedCount,
    cycleFallbackGroupCount: kudari.cycleFallbackGroupCount + nobori.cycleFallbackGroupCount,
    insertionFallbackGroupCount: kudari.insertionFallbackGroupCount + nobori.insertionFallbackGroupCount,
  };
}
