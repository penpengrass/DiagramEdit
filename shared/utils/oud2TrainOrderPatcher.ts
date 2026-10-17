import type { TrainData } from "../types/timetable";

export interface Oud2TrainOrderPatchResult {
  content: string;
  blockCount: number;
  movedCount: number;
}

type Direction = "Kudari" | "Nobori";

interface TrainBlock {
  key: string;
  scopeKey: string;
  start: number;
  end: number;
  content: string;
}

const fail = (stage: string, message: string, context: Record<string, unknown> = {}): never => {
  console.error("[oud2TrainOrderPatcher] エラー", { stage, message, ...context });
  throw new Error(message);
};

const countByScope = (groups: Map<string, unknown[]>): Record<string, number> =>
  Object.fromEntries([...groups].map(([scope, items]) => [scope, items.length]));

const getDirection = (train: TrainData): Direction => {
  if (train.dir === 0) return "Kudari";
  if (train.dir === 1) return "Nobori";
  return fail("input_validation", `列車の方向を識別できません。train id: ${train.id}`, {
    trainId: train.id,
    diagramId: train.DiaLine,
    directionValue: train.dir,
  });
};

const getScopeKey = (diagramId: number, direction: Direction): string =>
  `${diagramId}:${direction}`;

const getTrainKey = (train: TrainData): string =>
  `${train.DiaLine}:${getDirection(train)}:${train.id}`;

const getLinesAndOffsets = (parts: string[]) => {
  const lines: string[] = [];
  const lineStartOffsets: number[] = [];
  const partOffsets: number[] = [0];
  let offset = 0;

  for (let partIndex = 0; partIndex < parts.length; partIndex++) {
    const part = parts[partIndex] ?? "";
    if (partIndex % 2 === 0) {
      lines.push(part);
      lineStartOffsets.push(offset);
    }
    offset += part.length;
    partOffsets.push(offset);
  }

  return { lines, lineStartOffsets, partOffsets };
};

/**
 * 並べ替え結果に合わせて、元のoud2テキスト内の列車ブロックを移動する。
 * 対応するブロックが特定できない場合は、部分的なテキストを返さず例外にする。
 */
export function applyTrainOrderToOud2(
  originalContent: string,
  fileName: string,
  originalKudariTrains: TrainData[],
  originalNoboriTrains: TrainData[],
  sortedKudariTrains: TrainData[],
  sortedNoboriTrains: TrainData[],
): Oud2TrainOrderPatchResult {
  console.info("[oud2TrainOrderPatcher] 開始", {
    originalTrainCounts: {
      Kudari: originalKudariTrains.length,
      Nobori: originalNoboriTrains.length,
    },
    sortedTrainCounts: {
      Kudari: sortedKudariTrains.length,
      Nobori: sortedNoboriTrains.length,
    },
  });

  if (!fileName.toLowerCase().endsWith(".oud2")) {
    return fail("input_validation", "列車の並べ替え対象は .oud2 ファイルです。");
  }

  const parts = originalContent.split(/(\r\n|\n|\r)/);
  const { lines, lineStartOffsets, partOffsets } = getLinesAndOffsets(parts);
  const header = lines[0]?.replace(/^\uFEFF/, "").trim() ?? "";
  if (!header.startsWith("FileType=OuDiaSecond")) {
    return fail("input_validation", "OuDiaSecond形式のoud2ファイルではありません。", { header });
  }
  console.info("[oud2TrainOrderPatcher] 入力形式を確認", {
    lineCount: lines.length,
    hasBom: originalContent.startsWith("\uFEFF"),
  });

  const originalByScope = new Map<string, TrainData[]>();
  const allOriginalKeys = new Set<string>();
  for (const train of [...originalKudariTrains, ...originalNoboriTrains]) {
    const key = getTrainKey(train);
    if (allOriginalKeys.has(key)) {
      return fail("input_validation", `列車IDが重複しています: ${key}`, { trainKey: key });
    }
    allOriginalKeys.add(key);
    const scopeKey = getScopeKey(train.DiaLine, getDirection(train));
    const group = originalByScope.get(scopeKey) ?? [];
    group.push(train);
    originalByScope.set(scopeKey, group);
  }

  const nextOriginalIndex = new Map<string, number>();
  const blocks: TrainBlock[] = [];
  // parseOud は最初の Dia. を処理した時点で countDia を 1 にしてから列車を登録する。
  // そのため、列車データの DiaLine に合わせて、原文側も1始まりで数える。
  let diagramId = 0;
  let hasSeenDiagram = false;
  console.info("[oud2TrainOrderPatcher] 原文ブロック解析開始");

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex]?.trim() ?? "";
    if (line.startsWith("Dia.")) {
      diagramId++;
      hasSeenDiagram = true;
      continue;
    }
    if (!line.startsWith("Ressya.")) continue;
    if (!hasSeenDiagram) {
      return fail("source_block_parse", "ダイヤ情報より前に列車ブロックが見つかりました。", {
        line: lineIndex + 1,
      });
    }

    let blockEndLine = lineIndex + 1;
    while (blockEndLine < lines.length && lines[blockEndLine]?.trim() !== ".") {
      blockEndLine++;
    }
    if (blockEndLine >= lines.length) {
      return fail("source_block_parse", `終端「.」がない列車ブロックがあります。行: ${lineIndex + 1}`, {
        line: lineIndex + 1,
        diagramId,
      });
    }

    let direction: Direction | undefined;
    for (let index = lineIndex + 1; index < blockEndLine; index++) {
      const blockLine = lines[index]?.trim() ?? "";
      if (blockLine === "Houkou=Kudari") direction = "Kudari";
      if (blockLine === "Houkou=Nobori") direction = "Nobori";
    }
    if (!direction) {
      return fail("source_block_parse", `方向情報のない列車ブロックがあります。行: ${lineIndex + 1}`, {
        line: lineIndex + 1,
        diagramId,
        blockEndLine: blockEndLine + 1,
      });
    }

    const scopeKey = getScopeKey(diagramId, direction);
    const originalGroup = originalByScope.get(scopeKey) ?? [];
    const nextIndex = nextOriginalIndex.get(scopeKey) ?? 0;
    const originalTrain = originalGroup[nextIndex];
    if (!originalTrain) {
      return fail("source_data_alignment", `解析済み列車と原文ブロック数が一致しません: ${scopeKey}`, {
        scopeKey,
        expectedParsedCount: originalGroup.length,
        sourceBlockIndex: nextIndex + 1,
        sourceLine: lineIndex + 1,
        parsedCountsByScope: countByScope(originalByScope),
        parsedTotal: allOriginalKeys.size,
        sourceBlocksSeen: blocks.length + 1,
      });
    }
    nextOriginalIndex.set(scopeKey, nextIndex + 1);

    const endPartExclusive = Math.min(parts.length, (blockEndLine + 1) * 2);
    const start = lineStartOffsets[lineIndex] ?? 0;
    const end = partOffsets[endPartExclusive] ?? originalContent.length;
    blocks.push({
      key: getTrainKey(originalTrain),
      scopeKey,
      start,
      end,
      content: originalContent.slice(start, end),
    });
    lineIndex = blockEndLine;
  }

  const parsedBlockCounts = new Map<string, unknown[]>();
  for (const block of blocks) {
    const group = parsedBlockCounts.get(block.scopeKey) ?? [];
    group.push(block);
    parsedBlockCounts.set(block.scopeKey, group);
  }
  console.info("[oud2TrainOrderPatcher] 原文ブロック解析完了", {
    sourceBlockCount: blocks.length,
    sourceBlocksByScope: countByScope(parsedBlockCounts),
    sourceDiagramCount: diagramId,
  });

  for (const [scopeKey, trains] of originalByScope) {
    if ((nextOriginalIndex.get(scopeKey) ?? 0) !== trains.length) {
      return fail("source_data_alignment", `解析済み列車と原文ブロック数が一致しません: ${scopeKey}`, {
        scopeKey,
        expectedParsedCount: trains.length,
        actualSourceBlockCount: nextOriginalIndex.get(scopeKey) ?? 0,
        parsedCountsByScope: countByScope(originalByScope),
        sourceBlocksByScope: countByScope(parsedBlockCounts),
        parsedTotal: allOriginalKeys.size,
        sourceBlockTotal: blocks.length,
      });
    }
  }
  if (blocks.length !== allOriginalKeys.size) {
    return fail("source_data_alignment", "解析済み列車数と原文の列車ブロック数が一致しません。", {
      parsedTotal: allOriginalKeys.size,
      sourceBlockTotal: blocks.length,
      parsedCountsByScope: countByScope(originalByScope),
      sourceBlocksByScope: countByScope(parsedBlockCounts),
    });
  }

  console.info("[oud2TrainOrderPatcher] 解析済み列車と原文ブロックの照合完了");
  console.info("[oud2TrainOrderPatcher] 並べ替え結果の検証開始");
  const desiredKeysByScope = new Map<string, string[]>();
  const allSortedKeys = new Set<string>();
  for (const train of [...sortedKudariTrains, ...sortedNoboriTrains]) {
    const key = getTrainKey(train);
    if (allSortedKeys.has(key)) {
      return fail("sorted_data_validation", `並べ替え結果の列車IDが重複しています: ${key}`, {
        trainKey: key,
      });
    }
    allSortedKeys.add(key);
    const scopeKey = getScopeKey(train.DiaLine, getDirection(train));
    const group = desiredKeysByScope.get(scopeKey) ?? [];
    group.push(key);
    desiredKeysByScope.set(scopeKey, group);
  }

  if (allSortedKeys.size !== allOriginalKeys.size ||
      [...allOriginalKeys].some((key) => !allSortedKeys.has(key))) {
    return fail("sorted_data_validation", "並べ替え結果の列車が元データと一致しません。", {
      originalTrainCount: allOriginalKeys.size,
      sortedTrainCount: allSortedKeys.size,
      missingKeys: [...allOriginalKeys].filter((key) => !allSortedKeys.has(key)).slice(0, 20),
      unexpectedKeys: [...allSortedKeys].filter((key) => !allOriginalKeys.has(key)).slice(0, 20),
    });
  }
  console.info("[oud2TrainOrderPatcher] 並べ替え結果の検証完了", {
    sortedCountsByScope: countByScope(desiredKeysByScope),
  });

  const blockByKey = new Map(blocks.map((block) => [block.key, block]));
  const replacements = new Map<TrainBlock, string>();
  for (const [scopeKey, originalGroup] of originalByScope) {
    const originalKeys = new Set(originalGroup.map(getTrainKey));
    const desiredKeys = desiredKeysByScope.get(scopeKey) ?? [];
    if (desiredKeys.length !== originalKeys.size || desiredKeys.some((key) => !originalKeys.has(key))) {
      return fail("scope_validation", `ダイヤ・方向ごとの列車構成が元データと一致しません: ${scopeKey}`, {
        scopeKey,
        originalCount: originalKeys.size,
        sortedCount: desiredKeys.length,
        missingKeys: [...originalKeys].filter((key) => !desiredKeys.includes(key)).slice(0, 20),
        unexpectedKeys: desiredKeys.filter((key) => !originalKeys.has(key)).slice(0, 20),
      });
    }

    const sourceSlots = blocks.filter((block) => block.scopeKey === scopeKey);
    if (sourceSlots.length !== desiredKeys.length) {
      return fail("scope_validation", `原文ブロックと並べ替え結果の件数が一致しません: ${scopeKey}`, {
        scopeKey,
        sourceBlockCount: sourceSlots.length,
        sortedTrainCount: desiredKeys.length,
      });
    }
    sourceSlots.forEach((slot, index) => {
      const desiredBlock = blockByKey.get(desiredKeys[index]!);
      if (!desiredBlock) {
        return fail("block_replacement_mapping", `列車ブロックを特定できません: ${desiredKeys[index]}`, {
          scopeKey,
          slotIndex: index,
          trainKey: desiredKeys[index],
        });
      }
      replacements.set(slot, desiredBlock.content);
    });
  }

  console.info("[oud2TrainOrderPatcher] 原文ブロックの置換開始", { blockCount: blocks.length });
  let output = "";
  let cursor = 0;
  let movedCount = 0;
  for (const block of blocks) {
    output += originalContent.slice(cursor, block.start);
    const replacement = replacements.get(block);
    if (replacement === undefined) {
      return fail("block_replacement", `置換対象の列車ブロックがありません: ${block.key}`, {
        trainKey: block.key,
        scopeKey: block.scopeKey,
      });
    }
    if (replacement !== block.content) movedCount++;
    output += replacement;
    cursor = block.end;
  }
  output += originalContent.slice(cursor);

  console.info("[oud2TrainOrderPatcher] 完了", { blockCount: blocks.length, movedCount });
  return { content: output, blockCount: blocks.length, movedCount };
}
