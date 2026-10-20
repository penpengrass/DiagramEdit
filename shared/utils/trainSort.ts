import type { Station, TrainData } from "../types/timetable";
import { getDiagramMinutes, getDiagramStationIndex } from "./diagram";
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
  | { outcome: "before" | "after"; stationId: number; field: "arrival" | "departure" | "arrivalDeparture" }
  | { outcome: "same" | "incomparable" };

const getScopeKey = (diagramId: number, direction: TrainSortDirection): string =>
  `${diagramId}:${direction}`;

const toMinutes = (time: Time | undefined, kitenJikoku = 0): number | undefined =>
  time instanceof Time ? getDiagramMinutes(time, kitenJikoku) : undefined;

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
  kitenJikoku: number,
): number | undefined => {
  const entry = train.time[timeIndex];
  const arrival = toMinutes(entry?.arrive, kitenJikoku);
  if (arrival !== undefined) return arrival;
  if (timeIndex === terminals.first || timeIndex === terminals.last) return undefined;
  return toMinutes(entry?.departure, kitenJikoku);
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
  kitenJikoku = 0,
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
    if (leftStop === "0" || rightStop === "0") continue;

    // 基準駅の優先順位を先に評価する。より優先度の高い駅に停車する列車は、
    // そこでの時刻比較を終えてから、後順位駅の通過判定へ進む。
    const leftPasses = leftStop === "2";
    const rightPasses = rightStop === "2";
    let comparedAtThisStation = false;

    const leftArrivalAtStation = toMinutes(leftEntry.arrive, kitenJikoku);
    const rightArrivalAtStation = toMinutes(rightEntry.arrive, kitenJikoku);
    const leftDepartureAtStation = toMinutes(leftEntry.departure, kitenJikoku);
    const rightDepartureAtStation = toMinutes(rightEntry.departure, kitenJikoku);
    const leftStartsAtStation = timeIndex === leftTerminals.first && timeIndex !== leftTerminals.last;
    const leftEndsAtStation = timeIndex === leftTerminals.last && timeIndex !== leftTerminals.first;
    const rightStartsAtStation = timeIndex === rightTerminals.first && timeIndex !== rightTerminals.last;
    const rightEndsAtStation = timeIndex === rightTerminals.last && timeIndex !== rightTerminals.first;

    // One train terminates here and the other starts here: compare arrival with departure.
    if (leftEndsAtStation && rightStartsAtStation &&
        leftArrivalAtStation !== undefined && rightDepartureAtStation !== undefined) {
      comparedAtThisStation = true;
      comparedAtLeastOneTime = true;
      const order = compareMinutes(leftArrivalAtStation, rightDepartureAtStation);
      if (order !== 0) {
        return {
          outcome: order < 0 ? "before" : "after",
          stationId,
          field: "arrivalDeparture",
        };
      }
    } else if (rightEndsAtStation && leftStartsAtStation &&
        rightArrivalAtStation !== undefined && leftDepartureAtStation !== undefined) {
      comparedAtThisStation = true;
      comparedAtLeastOneTime = true;
      const order = compareMinutes(leftDepartureAtStation, rightArrivalAtStation);
      if (order !== 0) {
        return {
          outcome: order < 0 ? "before" : "after",
          stationId,
          field: "arrivalDeparture",
        };
      }
    }

    const leftArrival = getComparableArrival(left, timeIndex, leftTerminals, kitenJikoku);
    const rightArrival = getComparableArrival(right, timeIndex, rightTerminals, kitenJikoku);
    if (leftArrival !== undefined && rightArrival !== undefined) {
      comparedAtThisStation = true;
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

    const leftDeparture = toMinutes(leftEntry.departure, kitenJikoku);
    const rightDeparture = toMinutes(rightEntry.departure, kitenJikoku);
    if (leftDeparture !== undefined && rightDeparture !== undefined) {
      comparedAtThisStation = true;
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

    // 通過列車側の比較時刻がない場合、停車・通過の区別だけでは順序を決めず次駅へ進む。
    if (leftPasses !== rightPasses) {
      if (!comparedAtThisStation) continue;
      return {
        outcome: leftPasses ? "after" : "before",
        stationId,
        field: "arrival",
      };
    }
  }

  return { outcome: comparedAtLeastOneTime ? "same" : "incomparable" };
};

const buildComparisonMatrix = (
  trains: TrainData[],
  stations: Station[],
  direction: TrainSortDirection,
  referenceStationIds: number[],
  kitenJikoku = 0,
): number[][] => {
  const matrix = trains.map(() => trains.map(() => 0));
  const directComparisons: TrainPairComparison[][] = trains.map(() => trains.map(() => ({ outcome: "incomparable" })));
  for (let leftIndex = 0; leftIndex < trains.length; leftIndex++) {
    for (let rightIndex = leftIndex + 1; rightIndex < trains.length; rightIndex++) {
      const comparison = compareTrainsAtReferenceStations(
        trains[leftIndex]!,
        trains[rightIndex]!,
        stations,
        direction,
        referenceStationIds,
        kitenJikoku,
      );
      directComparisons[leftIndex]![rightIndex] = comparison;
      directComparisons[rightIndex]![leftIndex] = comparison.outcome === "before"
        ? { outcome: "after", stationId: comparison.stationId, field: comparison.field }
        : comparison.outcome === "after"
          ? { outcome: "before", stationId: comparison.stationId, field: comparison.field }
          : comparison;
      const order = comparison.outcome === "before" ? -1 : comparison.outcome === "after" ? 1 : 0;
      matrix[leftIndex]![rightIndex] = order;
      matrix[rightIndex]![leftIndex] = -order;
    }
  }

  const beforeNeighbors = trains.map(() => new Set<number>());
  const afterNeighbors = trains.map(() => new Set<number>());
  for (let leftIndex = 0; leftIndex < trains.length; leftIndex++) {
    for (let rightIndex = 0; rightIndex < trains.length; rightIndex++) {
      const order = matrix[leftIndex]![rightIndex]!;
      if (order < 0) beforeNeighbors[leftIndex]!.add(rightIndex);
      if (order > 0) afterNeighbors[leftIndex]!.add(rightIndex);
    }
  }

  // For pairs without a direct comparison, infer their order through one train that
  // has direct, consistent comparisons with both. Prefer evidence closest to origin.
  for (let leftIndex = 0; leftIndex < trains.length; leftIndex++) {
    for (let rightIndex = leftIndex + 1; rightIndex < trains.length; rightIndex++) {
      if (directComparisons[leftIndex]![rightIndex]!.outcome !== "incomparable") continue;

      const candidates: Array<{ order: -1 | 1; originPosition: number }> = [];
      const addBridgeCandidate = (bridgeIndex: number, order: -1 | 1): void => {
        const leftToBridge = directComparisons[leftIndex]![bridgeIndex]!;
        const bridgeToRight = directComparisons[bridgeIndex]![rightIndex]!;
        if ((leftToBridge.outcome !== "before" && leftToBridge.outcome !== "after") ||
            (bridgeToRight.outcome !== "before" && bridgeToRight.outcome !== "after")) return;

        const leftToBridgeOrder = leftToBridge.outcome === "before" ? -1 : 1;
        const bridgeToRightOrder = bridgeToRight.outcome === "before" ? -1 : 1;
        if (leftToBridgeOrder !== order || bridgeToRightOrder !== order) return;
        if (leftToBridge.stationId === undefined || bridgeToRight.stationId === undefined) return;

        const firstConnectionPosition = getStationTimeIndex(
          leftToBridge.stationId,
          stations.length,
          direction === "Nobori",
        );
        const secondConnectionPosition = getStationTimeIndex(
          bridgeToRight.stationId,
          stations.length,
          direction === "Nobori",
        );
        candidates.push({
          order,
          originPosition: Math.min(firstConnectionPosition, secondConnectionPosition),
        });
      };

      for (const bridgeIndex of beforeNeighbors[leftIndex]!) {
        if (afterNeighbors[rightIndex]!.has(bridgeIndex)) addBridgeCandidate(bridgeIndex, -1);
      }
      for (const bridgeIndex of beforeNeighbors[rightIndex]!) {
        if (afterNeighbors[leftIndex]!.has(bridgeIndex)) addBridgeCandidate(bridgeIndex, 1);
      }

      if (candidates.length === 0) continue;
      const nearestOriginPosition = Math.min(...candidates.map(({ originPosition }) => originPosition));
      const nearestCandidates = candidates.filter(({ originPosition }) => originPosition === nearestOriginPosition);
      const inferredOrders = new Set(nearestCandidates.map(({ order }) => order));
      if (inferredOrders.size !== 1) continue;

      const inferredOrder = nearestCandidates[0]!.order;
      matrix[leftIndex]![rightIndex] = inferredOrder;
      matrix[rightIndex]![leftIndex] = -inferredOrder;
    }
  }

  return matrix;
};

const findComparisonCycleIndexes = (matrix: number[][]): number[] => {
  const outgoing = matrix.map(() => [] as number[]);
  const incoming = matrix.map(() => [] as number[]);
  for (let leftIndex = 0; leftIndex < matrix.length; leftIndex++) {
    for (let rightIndex = leftIndex + 1; rightIndex < matrix.length; rightIndex++) {
      const order = matrix[leftIndex]![rightIndex]!;
      if (order === 0) continue;
      const from = order < 0 ? leftIndex : rightIndex;
      const to = order < 0 ? rightIndex : leftIndex;
      outgoing[from]!.push(to);
      incoming[to]!.push(from);
    }
  }

  // Kosaraju法で強連結成分を求め、循環に含まれる列車だけを返す。
  const visited = matrix.map(() => false);
  const finishOrder: number[] = [];
  for (let start = 0; start < matrix.length; start++) {
    if (visited[start]) continue;
    visited[start] = true;
    const stack = [{ node: start, nextIndex: 0 }];
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const next = outgoing[frame.node]![frame.nextIndex];
      if (next === undefined) {
        finishOrder.push(frame.node);
        stack.pop();
        continue;
      }
      frame.nextIndex++;
      if (!visited[next]) {
        visited[next] = true;
        stack.push({ node: next, nextIndex: 0 });
      }
    }
  }

  const assigned = matrix.map(() => false);
  const cycleIndexes: number[] = [];
  for (let index = finishOrder.length - 1; index >= 0; index--) {
    const start = finishOrder[index]!;
    if (assigned[start]) continue;
    const component: number[] = [];
    const stack = [start];
    assigned[start] = true;
    while (stack.length > 0) {
      const node = stack.pop()!;
      component.push(node);
      for (const previous of incoming[node]!) {
        if (assigned[previous]) continue;
        assigned[previous] = true;
        stack.push(previous);
      }
    }
    if (component.length > 1) cycleIndexes.push(...component);
  }
  return cycleIndexes.sort((left, right) => left - right);
};

/** 比較グラフから、辺が連続する実際の循環経路を1つ返す。 */
const findComparisonCycleWitness = (matrix: number[][]): number[] => {
  const outgoing = matrix.map(() => [] as number[]);
  for (let leftIndex = 0; leftIndex < matrix.length; leftIndex++) {
    for (let rightIndex = leftIndex + 1; rightIndex < matrix.length; rightIndex++) {
      const order = matrix[leftIndex]![rightIndex]!;
      if (order === 0) continue;
      const from = order < 0 ? leftIndex : rightIndex;
      const to = order < 0 ? rightIndex : leftIndex;
      outgoing[from]!.push(to);
    }
  }

  const state = matrix.map(() => 0); // 0: 未訪問、1: 探索中、2: 探索完了
  const path: number[] = [];
  const pathPosition = matrix.map(() => -1);

  for (let start = 0; start < matrix.length; start++) {
    if (state[start] !== 0) continue;
    state[start] = 1;
    pathPosition[start] = path.length;
    path.push(start);
    const stack = [{ node: start, nextIndex: 0 }];

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const next = outgoing[frame.node]![frame.nextIndex];
      if (next === undefined) {
        state[frame.node] = 2;
        pathPosition[frame.node] = -1;
        path.pop();
        stack.pop();
        continue;
      }
      frame.nextIndex++;

      if (state[next] === 1) {
        return path.slice(pathPosition[next]);
      }
      if (state[next] === 2) continue;

      state[next] = 1;
      pathPosition[next] = path.length;
      path.push(next);
      stack.push({ node: next, nextIndex: 0 });
    }
  }

  return [];
};

const MAX_CYCLE_SEARCH_TRAIN_COUNT = 4;

const getPermutations = (indexes: number[]): number[][] => {
  if (indexes.length < 2) return [indexes];
  return indexes.flatMap((index, position) =>
    getPermutations([...indexes.slice(0, position), ...indexes.slice(position + 1)])
      .map((rest) => [index, ...rest]),
  );
};

/** 循環経路上の列車を最大4列車ずつ、基準駅の優先順を使って並べ替える。 */
const resolveCycleByStationPriority = (
  trains: TrainData[],
  cyclePath: number[],
  stations: Station[],
  direction: TrainSortDirection,
  referenceStationIds: number[],
  kitenJikoku: number,
): TrainData[] => {
  const result = [...trains];
  const searchGroups = trains.length <= MAX_CYCLE_SEARCH_TRAIN_COUNT
    ? [trains.map((_, index) => index)]
    : Array.from(
      { length: Math.ceil(cyclePath.length / MAX_CYCLE_SEARCH_TRAIN_COUNT) },
      (_, groupIndex) => cyclePath.slice(
        groupIndex * MAX_CYCLE_SEARCH_TRAIN_COUNT,
        (groupIndex + 1) * MAX_CYCLE_SEARCH_TRAIN_COUNT,
      ),
    );

  for (const group of searchGroups) {
    if (group.length < 2) continue;

    const stationViolationCounts = (order: number[]): number[] =>
      referenceStationIds.map((stationId) => {
        if (!stations[stationId]) return 0;
        let violations = 0;
        for (let leftPosition = 0; leftPosition < order.length; leftPosition++) {
          for (let rightPosition = leftPosition + 1; rightPosition < order.length; rightPosition++) {
            const comparison = compareTrainsAtReferenceStations(
              trains[order[leftPosition]!]!,
              trains[order[rightPosition]!]!,
              stations,
              direction,
              [stationId],
              kitenJikoku,
            );
            if (comparison.outcome === "after") violations++;
          }
        }
        return violations;
      });

    const originalOrder = [...group].sort((left, right) => left - right);
    const originalInversionCount = (order: number[]): number => {
      let count = 0;
      for (let left = 0; left < order.length; left++) {
        for (let right = left + 1; right < order.length; right++) {
          if (order[left]! > order[right]!) count++;
        }
      }
      return count;
    };
    const compareScores = (left: number[], right: number[]): number => {
      for (let index = 0; index < Math.max(left.length, right.length); index++) {
        const difference = (left[index] ?? 0) - (right[index] ?? 0);
        if (difference !== 0) return difference;
      }
      return 0;
    };

    let bestOrder = originalOrder;
    let bestStationViolations = stationViolationCounts(bestOrder);
    let bestOriginalInversions = originalInversionCount(bestOrder);
    for (const candidate of getPermutations(group)) {
      const violations = stationViolationCounts(candidate);
      const scoreOrder = compareScores(violations, bestStationViolations);
      const inversions = originalInversionCount(candidate);
      if (scoreOrder < 0 || (scoreOrder === 0 && inversions < bestOriginalInversions)) {
        bestOrder = candidate;
        bestStationViolations = violations;
        bestOriginalInversions = inversions;
      }
    }

    group.forEach((slot, index) => {
      const replacement = trains[bestOrder[index]!];
      if (replacement) result[slot] = replacement;
    });
  }

  return result;
};

interface InsertionSortAttempt {
  trains: TrainData[];
  conflictTrainIndexes: number[];
}

const tryInsertionSort = (
  trains: TrainData[],
  comparisonMatrix: number[][],
  trainIndexes: number[] = trains.map((_, index) => index),
): InsertionSortAttempt => {
  const sortedIndexes: number[] = [];
  const conflictTrainIndexes = new Set<number>();

  for (const trainIndex of trainIndexes) {
    let selectedPosition = sortedIndexes.length;
    let selectedViolationCount = Number.POSITIVE_INFINITY;
    let selectedInversionCount = Number.POSITIVE_INFINITY;
    let selectedViolationSources: number[] = [];

    for (let position = 0; position <= sortedIndexes.length; position++) {
      let violationCount = 0;
      let inversionCount = 0;
      const violationSources: number[] = [];

      sortedIndexes.forEach((existingIndex, existingPosition) => {
        const order = comparisonMatrix[trainIndex]![existingIndex]!;
        const isBeforeExisting = position <= existingPosition;
        if ((order < 0 && !isBeforeExisting) || (order > 0 && isBeforeExisting)) {
          violationCount++;
          violationSources.push(existingIndex);
        }

        const shouldBeBeforeExisting = trainIndex < existingIndex;
        if (isBeforeExisting !== shouldBeBeforeExisting) inversionCount++;
      });

      const isBetter = violationCount < selectedViolationCount ||
        (violationCount === selectedViolationCount && inversionCount < selectedInversionCount) ||
        (violationCount === selectedViolationCount && inversionCount === selectedInversionCount &&
          position > selectedPosition);
      if (isBetter) {
        selectedPosition = position;
        selectedViolationCount = violationCount;
        selectedInversionCount = inversionCount;
        selectedViolationSources = violationSources;
      }
    }

    if (selectedViolationCount > 0) {
      conflictTrainIndexes.add(trainIndex);
      selectedViolationSources.forEach((sourceIndex) => conflictTrainIndexes.add(sourceIndex));
    }
    sortedIndexes.splice(selectedPosition, 0, trainIndex);
  }

  return {
    trains: sortedIndexes.map((index) => trains[index]!),
    conflictTrainIndexes: [...conflictTrainIndexes].sort((left, right) => left - right),
  };
};

const sortEligibleTrains = (
  trains: TrainData[],
  stations: Station[],
  direction: TrainSortDirection,
  referenceStationIds: number[],
  continueAfterCycle: boolean,
  kitenJikoku: number,
): {
  trains: TrainData[];
  cycleFallback: boolean;
  insertionFallback: boolean;
  conflictTrainIndexes: number[];
} => {
  if (trains.length < 2) {
    return { trains: [...trains], cycleFallback: false, insertionFallback: false, conflictTrainIndexes: [] };
  }
  const comparisonMatrix = buildComparisonMatrix(trains, stations, direction, referenceStationIds, kitenJikoku);
  const cycleTrainIndexes = findComparisonCycleIndexes(comparisonMatrix);
  if (cycleTrainIndexes.length > 0 && !continueAfterCycle) {
    const cycleWitnessIndexes = findComparisonCycleWitness(comparisonMatrix);
    const cyclePath = cycleWitnessIndexes.length > 0 ? cycleWitnessIndexes : cycleTrainIndexes;
    return {
      trains: resolveCycleByStationPriority(
        trains,
        cyclePath,
        stations,
        direction,
        referenceStationIds,
        kitenJikoku,
      ),
      cycleFallback: true,
      insertionFallback: false,
      conflictTrainIndexes: cyclePath,
    };
  }
  const attempt = tryInsertionSort(trains, comparisonMatrix);
  return {
    trains: attempt.trains,
    cycleFallback: cycleTrainIndexes.length > 0,
    insertionFallback: attempt.conflictTrainIndexes.length > 0,
    conflictTrainIndexes: [...new Set([...cycleTrainIndexes, ...attempt.conflictTrainIndexes])]
      .sort((left, right) => left - right),
  };
};

const sortDirection = (
  trains: TrainData[],
  stations: Station[],
  direction: TrainSortDirection,
  referenceStations: TrainSortReferenceStations,
  continueAfterCycle: boolean,
  kitenJikoku: number,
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
    const sortedEligible = sortEligibleTrains(
      eligible,
      stations,
      direction,
      referenceStationIds,
      continueAfterCycle,
      kitenJikoku,
    );
    if (sortedEligible.cycleFallback) cycleFallbackGroupCount++;
    if (sortedEligible.insertionFallback) insertionFallbackGroupCount++;
    if (sortedEligible.cycleFallback || sortedEligible.insertionFallback) {
      const conflictTrains = sortedEligible.conflictTrainIndexes.map((index) => {
        const train = eligible[index]!;
        return {
          DiaLine: train.DiaLine,
          direction,
          id: train.id,
          trainNumber: train.number,
          originalIndex: diagramTrains.indexOf(train),
        };
      });

      let singleRemovalResolutionCandidates: Array<{
        DiaLine: number;
        direction: TrainSortDirection;
        id: TrainData["id"];
        trainNumber: TrainData["number"];
        originalIndex: number;
      }> = [];
      if (sortedEligible.insertionFallback) {
        const comparisonMatrix = buildComparisonMatrix(
          eligible,
          stations,
          direction,
          referenceStationIds,
          kitenJikoku,
        );
        singleRemovalResolutionCandidates = eligible.flatMap((candidate, candidateIndex) => {
          const remainingIndexes = eligible
            .map((_, index) => index)
            .filter((index) => index !== candidateIndex);
          const trial = tryInsertionSort(eligible, comparisonMatrix, remainingIndexes);
          const reducedComparisonMatrix = remainingIndexes.map((leftIndex) =>
            remainingIndexes.map((rightIndex) => comparisonMatrix[leftIndex]![rightIndex]!),
          );
          return trial.conflictTrainIndexes.length === 0 &&
            findComparisonCycleIndexes(reducedComparisonMatrix).length === 0
            ? [{
              DiaLine: candidate.DiaLine,
              direction,
              id: candidate.id,
              trainNumber: candidate.number,
              originalIndex: diagramTrains.indexOf(candidate),
            }]
            : [];
        });
      }
      console.warn("[trainSort] 並び替えの矛盾を検出", {
        diagramId,
        direction,
        fallbackType: sortedEligible.cycleFallback ? "comparison_cycle" : "insertion_position_conflict",
        eligibleTrainCount: eligible.length,
        ...(sortedEligible.cycleFallback && !continueAfterCycle ? {
          cycleResolutionPolicy: "reference_station_priority_then_original_order",
          maxSimultaneousCycleSearchTrains: MAX_CYCLE_SEARCH_TRAIN_COUNT,
        } : {}),
        conflictTrainCount: sortedEligible.conflictTrainIndexes.length,
        loggedConflictTrainCount: conflictTrains.length,
        conflictTrains,
        ...(sortedEligible.cycleFallback && !continueAfterCycle && conflictTrains.length > 0
          ? { cyclePath: [...conflictTrains, conflictTrains[0]] }
          : {}),
        ...(sortedEligible.insertionFallback ? {
          singleRemovalResolutionCandidates,
          singleRemovalResolves: singleRemovalResolutionCandidates.length > 0,
        } : {}),
      });
    }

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
  options: { continueAfterCycle?: boolean; kitenJikoku?: number } = {},
): TrainSortResult {
  const continueAfterCycle = options.continueAfterCycle ?? false;
  const kitenJikoku = options.kitenJikoku ?? 0;
  const kudari = sortDirection(kudariTrains, stations, "Kudari", referenceStations, continueAfterCycle, kitenJikoku);
  const nobori = sortDirection(noboriTrains, stations, "Nobori", referenceStations, continueAfterCycle, kitenJikoku);

  return {
    kudariTrains: kudari.trains,
    noboriTrains: nobori.trains,
    eligibleTrainCount: kudari.eligibleCount + nobori.eligibleCount,
    fixedTrainCount: kudari.fixedCount + nobori.fixedCount,
    cycleFallbackGroupCount: kudari.cycleFallbackGroupCount + nobori.cycleFallbackGroupCount,
    insertionFallbackGroupCount: kudari.insertionFallbackGroupCount + nobori.insertionFallbackGroupCount,
  };
}
