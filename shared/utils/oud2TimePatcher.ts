import type { Station, TrainData } from "../types/timetable";
import { getDiagramStationIndex } from "./diagram";
import { Time } from "./Time";

export interface Oud2TimePatchResult {
  content: string;
  appliedCount: number;
  skippedCount: number;
}

type Direction = "Kudari" | "Nobori";

const getTimeValue = (time: Time | undefined): string | undefined =>
  time instanceof Time
    ? `${String(time.getHours()).padStart(2, "0")}${String(time.getMinutes()).padStart(2, "0")}`
    : undefined;

const hasDepartureAddition = (before: TrainData, after: TrainData): boolean =>
  before.time.some((entry, index) =>
    entry?.stop === "1" &&
    entry.departure == null &&
    getTimeValue(after.time[index]?.departure) !== undefined,
  );

const serializeUpdatedEntry = (
  rawEntry: string,
  before: TrainData["time"][number],
  after: TrainData["time"][number],
): string | undefined => {
  if (!before || !after || before.stop !== "1" || after.stop !== "1") return undefined;
  if (before.departure != null || after.departure == null) return undefined;

  const departure = getTimeValue(after.departure);
  if (!departure) return undefined;

  const trackSeparator = rawEntry.lastIndexOf("$");
  const core = trackSeparator < 0 ? rawEntry : rawEntry.slice(0, trackSeparator);
  const trackSuffix = trackSeparator < 0 ? "" : rawEntry.slice(trackSeparator);
  const match = core.match(/^(\d+)(?:;(.*))?$/);
  if (!match || match[1] !== "1") return undefined;

  const rawTimes = match[2] ?? "";
  const arrivalOnlyMatch = rawTimes.match(/^(\d+)\/$/);
  if (rawTimes !== "" && rawTimes !== "/" && !arrivalOnlyMatch) return undefined;

  const arrival = arrivalOnlyMatch?.[1] ?? getTimeValue(after.arrive);
  const updatedTimes = arrival ? `${arrival}/${departure}` : departure;
  return `${match[1]};${updatedTimes}${trackSuffix}`;
};

/**
 * Writes only newly completed departure times into the original OUD2 text.
 * All untouched lines, fields, BOM, and line endings are preserved verbatim.
 */
export function applyCompletedTimesToOud2(
  originalContent: string,
  fileName: string,
  stations: Station[],
  originalKudariTrains: TrainData[],
  originalNoboriTrains: TrainData[],
  completedKudariTrains: TrainData[],
  completedNoboriTrains: TrainData[],
): Oud2TimePatchResult {
  if (!fileName.toLowerCase().endsWith(".oud2")) {
    throw new Error("一括編集の対象は .oud2 ファイルです。");
  }

  const parts = originalContent.split(/(\r\n|\n|\r)/);
  const sourceLines = parts.filter((_, index) => index % 2 === 0);
  const header = sourceLines[0]?.replace(/^\uFEFF/, "").trim() ?? "";
  if (!header.startsWith("FileType=OuDiaSecond")) {
    throw new Error("OuDiaSecond形式のoud2ファイルではありません。");
  }

  const trainsByDirection: Record<Direction, {
    original: TrainData[];
    completed: TrainData[];
    nextIndex: number;
  }> = {
    Kudari: {
      original: originalKudariTrains,
      completed: completedKudariTrains,
      nextIndex: 0,
    },
    Nobori: {
      original: originalNoboriTrains,
      completed: completedNoboriTrains,
      nextIndex: 0,
    },
  };
  let appliedCount = 0;
  let skippedCount = 0;

  for (let lineIndex = 0; lineIndex < sourceLines.length; lineIndex++) {
    if (!sourceLines[lineIndex]?.trim().startsWith("Ressya.")) continue;

    const blockStart = lineIndex;
    let blockEnd = blockStart + 1;
    while (blockEnd < sourceLines.length && sourceLines[blockEnd]?.trim() !== ".") {
      blockEnd++;
    }

    let direction: Direction = "Kudari";
    let timeLineIndex = -1;
    let timeLineCount = 0;
    for (let index = blockStart + 1; index < blockEnd; index++) {
      const line = sourceLines[index]?.trim() ?? "";
      if (line.startsWith("Houkou=Nobori")) direction = "Nobori";
      else if (line.startsWith("Houkou=Kudari")) direction = "Kudari";
      if (line.startsWith("EkiJikoku=")) {
        timeLineIndex = index;
        timeLineCount++;
      }
    }

    const directionTrains = trainsByDirection[direction];
    const trainIndex = directionTrains.nextIndex++;
    const before = directionTrains.original[trainIndex];
    const after = directionTrains.completed[trainIndex];
    if (!before || !after || !hasDepartureAddition(before, after)) {
      lineIndex = blockEnd;
      continue;
    }

    if (timeLineCount !== 1 || timeLineIndex < 0) {
      skippedCount++;
      lineIndex = blockEnd;
      continue;
    }

    const originalLine = sourceLines[timeLineIndex] ?? "";
    const lineMatch = originalLine.match(/^(\s*)EkiJikoku=(.*?)(\s*)$/);
    if (!lineMatch) {
      skippedCount++;
      lineIndex = blockEnd;
      continue;
    }

    const rawEntries = lineMatch[2].split(",");
    const updatedEntries = [...rawEntries];
    let trainAppliedCount = 0;
    let trainSkipped = false;
    const count = Math.min(before.time.length, after.time.length, stations.length);

    for (let timeIndex = 0; timeIndex < count; timeIndex++) {
      const beforeEntry = before.time[timeIndex];
      const afterEntry = after.time[timeIndex];
      if (
        beforeEntry?.stop !== "1" ||
        beforeEntry.departure != null ||
        getTimeValue(afterEntry?.departure) === undefined
      ) {
        continue;
      }

      const stationIndex = getDiagramStationIndex(
        timeIndex,
        stations.length,
        direction === "Nobori",
      );
      if (!stations[stationIndex] || rawEntries[timeIndex] === undefined) {
        trainSkipped = true;
        continue;
      }

      const serialized = serializeUpdatedEntry(
        rawEntries[timeIndex],
        beforeEntry,
        afterEntry,
      );
      if (serialized === undefined) {
        trainSkipped = true;
        continue;
      }

      updatedEntries[timeIndex] = serialized;
      trainAppliedCount++;
    }

    if (trainAppliedCount > 0) {
      sourceLines[timeLineIndex] =
        `${lineMatch[1]}EkiJikoku=${updatedEntries.join(",")}${lineMatch[3]}`;
      appliedCount += trainAppliedCount;
    }
    if (trainSkipped) skippedCount++;
    lineIndex = blockEnd;
  }

  return {
    content: parts.map((part, index) => index % 2 === 0 ? sourceLines[index / 2] ?? part : part).join(""),
    appliedCount,
    skippedCount,
  };
}
