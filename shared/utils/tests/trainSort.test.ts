import { describe, expect, it, vi } from "vitest";
import type { Station, TimeEntry, TrainData } from "../../types/timetable";
import { Time } from "../Time";

// このテストでは、駅IDと時刻配列のインデックスの対応を固定する。
// 下りは駅IDと同じインデックス、上りは逆順とする。
vi.mock("./diagram", () => ({
  getDiagramStationIndex: (
    stationId: number,
    stationCount: number,
    isNobori: boolean,
  ) => (isNobori ? stationCount - stationId - 1 : stationId),
}));

import {
  compareTrainsAtReferenceStations,
  sortTrainsByReferenceStations,
} from "../trainSort";

const makeTime = (hour: number, minute: number): Time =>
  new Time(hour, minute);

const makeStations = (stationCount = 3): Station[] =>
  Array.from({ length: stationCount }, (_, id) =>
      ({
        id,
        name: `駅${id}`,
        main: "",
        layout: "",
        railnumber: [],
        OuterTerminal: [],
      }) as unknown as Station,
  );

type EntryOptions = {
  stop?: string;
  arrive?: Time;
  departure?: Time;
};

const makeEntry = (options: EntryOptions = {}): TimeEntry => ({
  stop: options.stop ?? "1",
  railNumberID: 0,
  ...(options.arrive !== undefined
    ? { arrive: options.arrive }
    : {}),
  ...(options.departure !== undefined
    ? { departure: options.departure }
    : {}),
});

/**
 * 3駅分の列車データを作成する。
 * 駅0と駅2は、通常は列車の始発駅・終着駅として扱う。
 */
const makeTrain = (
  id: number,
  entries: Record<number, EntryOptions> = {},
  DiaLine = 1,
  stationCount = 3,
): TrainData => {
  const time: TimeEntry[] = Array.from(
    { length: stationCount },
    () => makeEntry(),
  );

  for (const [index, options] of Object.entries(entries)) {
    time[Number(index)] = makeEntry(options);
  }

  return {
    DiaLine,
    id,
    dir: 0,
    type: 0,
    number: String(id),
    name: `列車${id}`,
    time,
    outerdep: [],
    outerarrive: [],
  };
};

const trainIds = (trains: TrainData[]): number[] =>
  trains.map((train) => train.id);

describe("compareTrainsAtReferenceStations", () => {
  const stations = makeStations();

  it("到着時刻を発車時刻より優先する", () => {
    const earlierArrival = makeTrain(1, {
      1: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 30),
      },
    });

    const laterArrival = makeTrain(2, {
      1: {
        arrive: makeTime(9, 10),
        departure: makeTime(9, 0),
      },
    });

    const result = compareTrainsAtReferenceStations(
      earlierArrival,
      laterArrival,
      stations,
      "Kudari",
      [1],
    );

    expect(result).toEqual({
      outcome: "before",
      stationId: 1,
      field: "arrival",
    });
  });

  it("到着時刻が同じ場合は発車時刻を比較する", () => {
    const earlierDeparture = makeTrain(1, {
      1: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 5),
      },
    });

    const laterDeparture = makeTrain(2, {
      1: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 10),
      },
    });

    const result = compareTrainsAtReferenceStations(
      earlierDeparture,
      laterDeparture,
      stations,
      "Kudari",
      [1],
    );

    expect(result).toEqual({
      outcome: "before",
      stationId: 1,
      field: "departure",
    });
  });

  it("途中駅の到着時刻がない場合は発車時刻を比較に使用する", () => {
    const arrivalMissing = makeTrain(1, {
      1: {
        departure: makeTime(9, 10),
      },
    });

    const arrivalPresent = makeTrain(2, {
      1: {
        arrive: makeTime(9, 20),
        departure: makeTime(9, 21),
      },
    });

    const result = compareTrainsAtReferenceStations(
      arrivalMissing,
      arrivalPresent,
      stations,
      "Kudari",
      [1],
    );

    expect(result).toEqual({
      outcome: "before",
      stationId: 1,
      field: "arrival",
    });
  });

  it("優先順位の高い基準駅の結果を先に採用する", () => {
    const trainA = makeTrain(1, {
      0: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 1),
      },
      1: {
        arrive: makeTime(10, 0),
        departure: makeTime(10, 1),
      },
    });

    const trainB = makeTrain(2, {
      0: {
        arrive: makeTime(9, 10),
        departure: makeTime(9, 11),
      },
      1: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 1),
      },
    });

    const result = compareTrainsAtReferenceStations(
      trainA,
      trainB,
      stations,
      "Kudari",
      [0, 1],
    );

    // 駅0で比較が確定するため、駅1の時刻は採用しない。
    expect(result).toEqual({
      outcome: "before",
      stationId: 0,
      field: "arrival",
    });
  });

  it("上位の基準駅で時刻が同じ場合は次の基準駅を比較する", () => {
    const trainA = makeTrain(1, {
      0: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 1),
      },
      1: {
        arrive: makeTime(9, 20),
        departure: makeTime(9, 21),
      },
    });

    const trainB = makeTrain(2, {
      0: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 1),
      },
      1: {
        arrive: makeTime(9, 10),
        departure: makeTime(9, 11),
      },
    });

    const result = compareTrainsAtReferenceStations(
      trainA,
      trainB,
      stations,
      "Kudari",
      [0, 1],
    );

    expect(result).toEqual({
      outcome: "after",
      stationId: 1,
      field: "arrival",
    });
  });
});

describe("sortTrainsByReferenceStations", () => {
  const stations = makeStations();

  it("比較条件が同じ列車は元の順序を維持する", () => {
    const trainA = makeTrain(1, {
      1: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 1),
      },
    });

    const trainB = makeTrain(2, {
      1: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 1),
      },
    });

    const result = sortTrainsByReferenceStations(
      stations,
      [trainB, trainA],
      [],
      { "1:Kudari": [1] },
    );

    expect(trainIds(result.kudariTrains)).toEqual([2, 1]);
  });

  it("基準駅を通らない列車の元の位置を維持する", () => {
    const trainA = makeTrain(1, {
      1: {
        arrive: makeTime(10, 0),
        departure: makeTime(10, 1),
      },
    });

    const fixedTrain = makeTrain(2, {
      1: { stop: "0" },
    });

    const trainC = makeTrain(3, {
      1: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 1),
      },
    });

    const result = sortTrainsByReferenceStations(
      stations,
      [trainA, fixedTrain, trainC],
      [],
      { "1:Kudari": [1] },
    );

    // 並べ替え対象の位置だけを入れ替え、列車2は中央に残す。
    expect(trainIds(result.kudariTrains)).toEqual([3, 2, 1]);
    expect(result.eligibleTrainCount).toBe(2);
    expect(result.fixedTrainCount).toBe(1);
  });

  it("並べ替え後も入力配列の順序を変更しない", () => {
    const trainA = makeTrain(1, {
      1: {
        arrive: makeTime(10, 0),
        departure: makeTime(10, 1),
      },
    });

    const trainB = makeTrain(2, {
      1: {
        arrive: makeTime(9, 0),
        departure: makeTime(9, 1),
      },
    });

    const input = [trainA, trainB];
    const originalOrder = [...input];

    const result = sortTrainsByReferenceStations(
      stations,
      input,
      [],
      { "1:Kudari": [1] },
    );

    expect(trainIds(result.kudariTrains)).toEqual([2, 1]);
    expect(input).toEqual(originalOrder);
    expect(input[0]).toBe(trainA);
    expect(input[1]).toBe(trainB);
  });

  it("異なるダイヤの列車を同じグループとして並べ替えない", () => {
    const diagram1TrainA = makeTrain(
      1,
      {
        1: {
          arrive: makeTime(10, 0),
          departure: makeTime(10, 1),
        },
      },
      1,
    );

    const diagram2Train = makeTrain(
      2,
      {
        1: {
          arrive: makeTime(8, 0),
          departure: makeTime(8, 1),
        },
      },
      2,
    );

    const diagram1TrainB = makeTrain(
      3,
      {
        1: {
          arrive: makeTime(9, 0),
          departure: makeTime(9, 1),
        },
      },
      1,
    );

    const result = sortTrainsByReferenceStations(
      stations,
      [diagram1TrainA, diagram2Train, diagram1TrainB],
      [],
      {
        "1:Kudari": [1],
        "2:Kudari": [1],
      },
    );

    // ダイヤ1の列車だけが時刻順になり、ダイヤ2の列車は元の位置に残る。
    expect(trainIds(result.kudariTrains)).toEqual([3, 2, 1]);
  });
});
describe("cycle fallback diagnostics", () => {
  it("reports all three trains in a cycle formed across reference stations", () => {
    // A precedes B at station 0, B precedes C at station 1, and C precedes A at station 2.
    const trainA = makeTrain(101, {
      0: { arrive: makeTime(9, 0) },
      1: { stop: "0" },
      2: { arrive: makeTime(8, 0) },
    });
    const trainB = makeTrain(102, {
      0: { arrive: makeTime(10, 0) },
      1: { arrive: makeTime(9, 0) },
      2: { stop: "0" },
    });
    const trainC = makeTrain(103, {
      0: { stop: "0" },
      1: { arrive: makeTime(10, 0) },
      2: { arrive: makeTime(7, 0) },
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = sortTrainsByReferenceStations(
      makeStations(),
      [trainA, trainB, trainC],
      [],
      { "1:Kudari": [0, 1, 2] },
    );

    expect(result.cycleFallbackGroupCount).toBe(1);
    expect(trainIds(result.kudariTrains)).toEqual([101, 102, 103]);
    const diagnostic = warn.mock.calls
      .map(([, details]) => details as {
        fallbackType?: string;
        conflictTrains?: Array<{ id: number }>;
      })
      .find(({ fallbackType }) => fallbackType === "comparison_cycle");
    expect(diagnostic?.conflictTrains?.map(({ id }) => id)).toEqual([101, 102, 103]);
    warn.mockRestore();
  });

  it("considers all four trains and minimizes changes from the original order", () => {
    const trainA = makeTrain(111, {
      0: { stop: "0" },
      1: { departure: makeTime(23, 35) },
    });
    const trainB = makeTrain(112, {
      0: { stop: "0" },
      1: { departure: makeTime(23, 47) },
    });
    const trainC = makeTrain(113, {
      0: { departure: makeTime(23, 0) },
      1: { departure: makeTime(23, 43) },
    });
    const trainD = makeTrain(114, {
      0: { departure: makeTime(23, 5) },
      1: { departure: makeTime(23, 24) },
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = sortTrainsByReferenceStations(
      makeStations(),
      [trainA, trainB, trainC, trainD],
      [],
      { "1:Kudari": [0, 1] },
    );

    expect(trainIds(result.kudariTrains)).toEqual([111, 113, 114, 112]);
    warn.mockRestore();
  });
});
describe("multiple reference stations [0, 10]", () => {
  const stations = makeStations(11);
  const referenceStations = { "1:Kudari": [0, 10] };

  it("uses station 0 before the conflicting time at station 10", () => {
    const earlierAtStation0 = makeTrain(201, {
      0: { arrive: makeTime(9, 0) },
      10: { arrive: makeTime(9, 20) },
    }, 1, 11);
    const laterAtStation0 = makeTrain(202, {
      0: { arrive: makeTime(9, 10) },
      10: { arrive: makeTime(9, 0) },
    }, 1, 11);

    const result = sortTrainsByReferenceStations(
      stations,
      [laterAtStation0, earlierAtStation0],
      [],
      referenceStations,
    );

    expect(trainIds(result.kudariTrains)).toEqual([201, 202]);
  });

  it("uses station 10 when both trains do not stop at station 0", () => {
    const laterAtStation10 = makeTrain(203, {
      0: { stop: "0" },
      10: { arrive: makeTime(9, 20) },
    }, 1, 11);
    const earlierAtStation10 = makeTrain(204, {
      0: { stop: "0" },
      10: { arrive: makeTime(9, 0) },
    }, 1, 11);

    const result = sortTrainsByReferenceStations(
      stations,
      [laterAtStation10, earlierAtStation10],
      [],
      referenceStations,
    );

    expect(trainIds(result.kudariTrains)).toEqual([204, 203]);
  });
  it("compares a passage time with a stopping train time", () => {
    const alpha = makeTrain(205, {
      0: { arrive: makeTime(8, 0) },
      10: { stop: "2", arrive: makeTime(8, 11), departure: makeTime(8, 11) },
    }, 1, 11);
    const beta = makeTrain(206, {
      0: { arrive: makeTime(9, 54) },
      10: { arrive: makeTime(10, 16), departure: makeTime(10, 16) },
    }, 1, 11);
    const gamma = makeTrain(207, {
      0: { stop: "0" },
      10: { arrive: makeTime(10, 30), departure: makeTime(10, 30) },
    }, 1, 11);

    const result = sortTrainsByReferenceStations(
      stations,
      [gamma, beta, alpha],
      [],
      referenceStations,
    );

    expect(trainIds(result.kudariTrains)).toEqual([205, 206, 207]);
    expect(result.cycleFallbackGroupCount).toBe(0);
  });

  it("uses station 11 when the passage time at station 10 is missing", () => {
    const stationsWithC = makeStations(12);
    const referencesWithC = { "1:Kudari": [0, 10, 11] };
    const alpha = makeTrain(208, {
      0: { arrive: makeTime(8, 0) },
      10: { stop: "2" },
      11: { arrive: makeTime(10, 0), departure: makeTime(10, 0) },
    }, 1, 12);
    const beta = makeTrain(209, {
      0: { arrive: makeTime(9, 54) },
      10: { arrive: makeTime(10, 16), departure: makeTime(10, 16) },
      11: { arrive: makeTime(10, 10), departure: makeTime(10, 10) },
    }, 1, 12);
    const gamma = makeTrain(210, {
      0: { stop: "0" },
      10: { arrive: makeTime(10, 30), departure: makeTime(10, 30) },
      11: { arrive: makeTime(10, 20), departure: makeTime(10, 20) },
    }, 1, 12);

    const result = sortTrainsByReferenceStations(
      stationsWithC,
      [gamma, beta, alpha],
      [],
      referencesWithC,
    );

    expect(trainIds(result.kudariTrains)).toEqual([208, 209, 210]);
    expect(result.cycleFallbackGroupCount).toBe(0);
  });
});
describe("origin and destination station comparison", () => {
  it("compares a destination arrival with an origin departure", () => {
    const stations = makeStations();
    const trainToStation = makeTrain(301, {
      0: { departure: makeTime(8, 0) },
      1: { arrive: makeTime(9, 0) },
      2: { stop: "0" },
    });
    const trainFromStation = makeTrain(302, {
      0: { stop: "0" },
      1: { departure: makeTime(9, 10) },
      2: { arrive: makeTime(10, 0) },
    });

    expect(compareTrainsAtReferenceStations(
      trainToStation,
      trainFromStation,
      stations,
      "Kudari",
      [1],
    )).toEqual({ outcome: "before", stationId: 1, field: "arrivalDeparture" });
    expect(compareTrainsAtReferenceStations(
      trainFromStation,
      trainToStation,
      stations,
      "Kudari",
      [1],
    )).toEqual({ outcome: "after", stationId: 1, field: "arrivalDeparture" });
  });

});
describe("bridge train comparisons", () => {
  it("orders trains without a shared station through a bridge train", () => {
    const stations = makeStations();
    const referenceStations = { "1:Kudari": [0, 2] };
    const trainA = makeTrain(401, {
      0: { arrive: makeTime(8, 0) },
      1: { stop: "0" },
      2: { stop: "0" },
    });
    const bridgeTrain = makeTrain(402, {
      0: { arrive: makeTime(8, 10) },
      1: { stop: "0" },
      2: { arrive: makeTime(8, 30) },
    });
    const trainB = makeTrain(403, {
      0: { stop: "0" },
      1: { stop: "0" },
      2: { arrive: makeTime(8, 40) },
    });

    const result = sortTrainsByReferenceStations(
      stations,
      [trainB, trainA, bridgeTrain],
      [],
      referenceStations,
    );

    expect(trainIds(result.kudariTrains)).toEqual([401, 402, 403]);
    expect(result.cycleFallbackGroupCount).toBe(0);
  });

  it("continues sorting later trains after a cycle conflict", () => {
    const stations = makeStations();
    const trainA = makeTrain(411, {
      0: { arrive: makeTime(9, 0) },
      1: { stop: "0" },
      2: { arrive: makeTime(8, 0) },
    });
    const trainB = makeTrain(412, {
      0: { arrive: makeTime(10, 0) },
      1: { arrive: makeTime(9, 0) },
      2: { stop: "0" },
    });
    const trainC = makeTrain(413, {
      0: { stop: "0" },
      1: { arrive: makeTime(10, 0) },
      2: { arrive: makeTime(7, 0) },
    });
    const laterTrain = makeTrain(414, {
      0: { arrive: makeTime(8, 30) },
      1: { stop: "0" },
      2: { stop: "0" },
    });

    const result = sortTrainsByReferenceStations(
      stations,
      [trainA, trainB, trainC, laterTrain],
      [],
      { "1:Kudari": [0, 1, 2] },
      { continueAfterCycle: true },
    );

    expect(result.cycleFallbackGroupCount).toBe(1);
    expect(trainIds(result.kudariTrains)).toEqual([414, 411, 412, 413]);
  });
});
