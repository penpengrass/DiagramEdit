import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { OudData, TrainData } from "../../types/timetable";
import { parseOud } from "../../parsers/oudParser";

const readFixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

const getTrainSignature = (train: TrainData): string =>
  JSON.stringify({
    DiaLine: train.DiaLine,
    dir: train.dir,
    type: train.type,
    number: train.number,
    name: train.name,
    time: train.time,
    outerdep: train.outerdep,
    outerarrive: train.outerarrive,
  });

const getTrainGroups = (data: OudData): Map<string, string[]> => {
  const groups = new Map<string, string[]>();
  for (const train of [...data.KudariData, ...data.NoboriData]) {
    const key = `${train.DiaLine}:${train.dir}`;
    const group = groups.get(key) ?? [];
    group.push(getTrainSignature(train));
    groups.set(key, group);
  }
  return groups;
};

describe("oud2 sorted fixtures", () => {
  it("accepts the converted file and verifies sorting preserved all train data", () => {
    const beforeText = readFixture("並べ替えテスト変換前.oud2");
    const afterText = readFixture("並べ替えテスト変換後.oud2");
    const parserLog = vi.spyOn(console, "log").mockImplementation(() => {});

    try {
      expect(beforeText.replace(/^\uFEFF/, "").startsWith("FileType=OuDiaSecond")).toBe(true);
      expect(afterText.replace(/^\uFEFF/, "").startsWith("FileType=OuDiaSecond")).toBe(true);

      const before = parseOud(beforeText, "並べ替えテスト変換前.oud2");
      const after = parseOud(afterText, "並べ替えテスト変換後.oud2");

      // 変換後のoud2自体が解析可能で、路線・駅・列車種別・ダイヤを保持していること。
      expect(after.stations.length).toBeGreaterThan(0);
      expect(after.KudariData.length + after.NoboriData.length).toBeGreaterThan(0);
      expect(after.rosenmei).toBe(before.rosenmei);
      expect(after.stations).toEqual(before.stations);
      expect(after.TrainType).toEqual(before.TrainType);
      expect(after.Diagrams).toEqual(before.Diagrams);

      // IDは解析順に採番されるため比較から外し、列車情報の集合とスコープを比較する。
      const beforeGroups = getTrainGroups(before);
      const afterGroups = getTrainGroups(after);
      expect([...afterGroups.keys()].sort()).toEqual([...beforeGroups.keys()].sort());
      for (const [scope, beforeTrains] of beforeGroups) {
        expect(afterGroups.get(scope)?.length).toBe(beforeTrains.length);
        expect([...afterGroups.get(scope)!].sort()).toEqual([...beforeTrains].sort());
      }

      // 変換後ファイルで少なくとも1つのダイヤ・方向の列車順が変わっていること。
      const changedScopes = [...beforeGroups].filter(([scope, beforeTrains]) =>
        JSON.stringify(beforeTrains) !== JSON.stringify(afterGroups.get(scope)),
      );
      expect(changedScopes.length).toBeGreaterThan(0);
    } finally {
      parserLog.mockRestore();
    }
  });
});
