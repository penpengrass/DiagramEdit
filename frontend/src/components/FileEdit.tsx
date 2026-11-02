
import React, { useEffect, useMemo, useState } from "react";
import type { OriginalOudFile } from "./DiaUploader.tsx";
import type { Diagrams, Station, TrainData } from "@shared/types/timetable.js";
import { completeMissingStopTimes } from "@shared/utils/fileEditTimeCompletion";
import { applyCompletedTimesToOud2 } from "@shared/utils/oud2TimePatcher";
import { sortTrainsByReferenceStations } from "@shared/utils/trainSort";
import { applyTrainOrderToOud2 } from "@shared/utils/oud2TrainOrderPatcher";
import "../styles/FileEdit.css";

interface Props {
  originalFile: OriginalOudFile | null;
  stations: Station[];
  kudariTrains: TrainData[];
  noboriTrains: TrainData[];
  diagrams: Diagrams[];
  kitenJikoku?: number;
}

type Direction = "Kudari" | "Nobori";
type StationOrderByScope = Record<string, number[]>;
type SortStatus = "idle" | "processing" | "completed" | "failed";

const getScopeKey = (diagramId: number, direction: Direction) => `${diagramId}:${direction}`;

const FileEdit: React.FC<Props> = ({
  originalFile,
  stations,
  kudariTrains,
  noboriTrains,
  diagrams,
  kitenJikoku = 0,
}) => {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sortMessage, setSortMessage] = useState("");
  const [sortError, setSortError] = useState("");
  const [sortStatus, setSortStatus] = useState<SortStatus>("idle");
  const [continueAfterCycle, setContinueAfterCycle] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [direction, setDirection] = useState<Direction>("Kudari");
  const [selectedStationId, setSelectedStationId] = useState("");
  const [stationOrderByScope, setStationOrderByScope] = useState<StationOrderByScope>({});
  // parseOud の TrainData.DiaLine は1始まりなので、基準駅設定も同じIDを使う。
  const [selectedDiagramId, setSelectedDiagramId] = useState((diagrams[0]?.id ?? 0) + 1);

  useEffect(() => {
    setSelectedDiagramId((diagrams[0]?.id ?? 0) + 1);
    setStationOrderByScope({});
    setSelectedStationId("");
    setSettingsOpen(false);
  }, [originalFile, diagrams]);

  const scopeKey = getScopeKey(selectedDiagramId, direction);
  const selectedStationIds = stationOrderByScope[scopeKey] ?? [];
  const availableStations = useMemo(
    () => stations.filter((station) => !selectedStationIds.includes(station.id)),
    [stations, selectedStationIds],
  );
  const selectedStations = selectedStationIds
    .map((stationId) => stations.find((station) => station.id === stationId))
    .filter((station): station is Station => station !== undefined);
  const hasSelectedReferenceStationSettings = selectedStationIds.length > 0;

  const downloadOud2 = (content: string, fileName: string) => {
    const contentWithoutLeadingBom = content.replace(/^\uFEFF+/, "");
    const blob = new Blob([`\uFEFF${contentWithoutLeadingBom}`], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const addReferenceStation = () => {
    const stationId = Number(selectedStationId);
    if (!Number.isInteger(stationId) || selectedStationIds.includes(stationId)) return;
    setStationOrderByScope((current) => ({
      ...current,
      [scopeKey]: [...(current[scopeKey] ?? []), stationId],
    }));
    setSelectedStationId("");
  };

  const removeReferenceStation = (stationId: number) => {
    setStationOrderByScope((current) => ({
      ...current,
      [scopeKey]: (current[scopeKey] ?? []).filter((id) => id !== stationId),
    }));
  };

  const moveReferenceStation = (index: number, offset: -1 | 1) => {
    const targetIndex = index + offset;
    if (targetIndex < 0 || targetIndex >= selectedStationIds.length) return;
    setStationOrderByScope((current) => {
      const next = [...(current[scopeKey] ?? [])];
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return { ...current, [scopeKey]: next };
    });
  };

  const handleBatchEdit = () => {
    if (!originalFile) return;

    setMessage("");
    setError("");
    try {
      const completion = completeMissingStopTimes(stations, kudariTrains, noboriTrains);
      const patched = applyCompletedTimesToOud2(
        originalFile.content,
        originalFile.fileName,
        stations,
        kudariTrains,
        noboriTrains,
        completion.kudariTrains,
        completion.noboriTrains,
      );
      const contentWithoutBom = patched.content.replace(/^\uFEFF/, "");
      const blob = new Blob([`\uFEFF${contentWithoutBom}`], {
        type: "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = originalFile.fileName.replace(/\.oud2$/i, "_一括編集.oud2");
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);

      setMessage(
        `ダウンロードしました。時刻補完: ${patched.appliedCount}件、` +
        `補完できなかった箇所: ${completion.unresolved.length}件、` +
        `原文に反映できなかった箇所: ${patched.skippedCount}件`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "一括編集ファイルの作成に失敗しました。");
    }
  };

  const handleTrainSort = async () => {
    if (!originalFile) return;
    setSortMessage("");
    setSortError("");

    if (!hasSelectedReferenceStationSettings) {
      setSortError("並び替えの前に、基準駅を1駅以上設定してください。");
      setSortStatus("failed");
      return;
    }

    setSortStatus("processing");
    // 画面に処理中表示を描画する機会を作ってから、同期の並べ替え処理を始める。
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    try {
      const selectedDirectionTrains = direction === "Kudari" ? kudariTrains : noboriTrains;
      const selectedScopeTrains = selectedDirectionTrains.filter(
        (train) => train.DiaLine === selectedDiagramId,
      );
      const sorted = sortTrainsByReferenceStations(
        stations,
        direction === "Kudari" ? selectedScopeTrains : [],
        direction === "Nobori" ? selectedScopeTrains : [],
        { [scopeKey]: selectedStationIds },
        { continueAfterCycle, kitenJikoku },
      );
      const sortedSelectedScopeTrains = direction === "Kudari"
        ? sorted.kudariTrains
        : sorted.noboriTrains;
      let sortedScopeIndex = 0;
      const mergedSelectedDirectionTrains = selectedDirectionTrains.map((train) => {
        if (train.DiaLine !== selectedDiagramId) return train;
        const sortedTrain = sortedSelectedScopeTrains[sortedScopeIndex];
        sortedScopeIndex++;
        return sortedTrain ?? train;
      });
      const sortedKudariTrains = direction === "Kudari" ? mergedSelectedDirectionTrains : kudariTrains;
      const sortedNoboriTrains = direction === "Nobori" ? mergedSelectedDirectionTrains : noboriTrains;
      const patched = applyTrainOrderToOud2(
        originalFile.content,
        originalFile.fileName,
        kudariTrains,
        noboriTrains,
        sortedKudariTrains,
        sortedNoboriTrains,
      );
      const fileName = originalFile.fileName.replace(/\.oud2$/i, "_並び替え.oud2");
      downloadOud2(patched.content, fileName);
      setSortMessage(
        `ダウンロードしました。並び替え対象: ${sorted.eligibleTrainCount}本、` +
        `固定した列車: ${sorted.fixedTrainCount}本、` +
        `移動した列車ブロック: ${patched.movedCount}/${patched.blockCount}本、` +
        `循環を優先駅順で調整: ${sorted.cycleFallbackGroupCount}グループ、` +
        `挿入位置の矛盾による元順維持: ${sorted.insertionFallbackGroupCount}グループ。`,
      );
      setSortStatus("completed");
    } catch (cause) {
      setSortError(cause instanceof Error ? cause.message : "並び替えファイルの作成に失敗しました。");
      setSortStatus("failed");
    }
  };

  return (
    <section>
      <h1>oud2ファイル一括編集</h1>
      {originalFile ? (
        <p>読み込みファイル: {originalFile.fileName}</p>
      ) : (
        <p>oud2ファイルを読み込んでください。</p>
      )}
      <section className="file-edit-sort-settings" aria-labelledby="sort-settings-title">
        <h2 id="sort-settings-title">列車並び替えの基準駅設定</h2>
        <p>ダイヤ・方向ごとに基準駅を登録し、並び替えにおける優先順位を設定します。</p>
        <button
          type="button"
          disabled={!originalFile || stations.length === 0 || diagrams.length === 0}
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((open) => !open)}
        >
          {settingsOpen ? "基準駅設定を閉じる" : "基準駅を設定"}
        </button>
        {settingsOpen && (
          <div className="file-edit-sort-panel">
            <div className="file-edit-sort-scope">
              <label>
                ダイヤ
                <select
                  value={selectedDiagramId}
                  onChange={(event) => setSelectedDiagramId(Number(event.target.value))}
                >
                  {diagrams.map((diagram) => (
                    <option key={diagram.id} value={diagram.id + 1}>{diagram.name}</option>
                  ))}
                </select>
              </label>
              <label>
                方向
                <select
                  value={direction}
                  onChange={(event) => setDirection(event.target.value as Direction)}
                >
                  <option value="Kudari">下り</option>
                  <option value="Nobori">上り</option>
                </select>
              </label>
            </div>

            <div className="file-edit-sort-add">
              <label htmlFor="reference-station">追加する駅</label>
              <select
                id="reference-station"
                value={selectedStationId}
                onChange={(event) => setSelectedStationId(event.target.value)}
                disabled={availableStations.length === 0}
              >
                <option value="">駅を選択</option>
                {availableStations.map((station) => (
                  <option key={station.id} value={station.id}>
                    {station.name}{station.branchCoreStationId !== undefined ? "（分岐駅）" : ""}
                  </option>
                ))}
              </select>
              <button type="button" onClick={addReferenceStation} disabled={!selectedStationId}>
                追加
              </button>
            </div>

            <ol className="file-edit-reference-list" aria-label="基準駅の優先順位">
              {selectedStations.map((station, index) => (
                <li key={station.id}>
                  <span>{index + 1}. {station.name}</span>
                  <div className="file-edit-reference-actions">
                    <button type="button" onClick={() => moveReferenceStation(index, -1)} disabled={index === 0} aria-label={`${station.name}を上へ`}>
                      上へ
                    </button>
                    <button type="button" onClick={() => moveReferenceStation(index, 1)} disabled={index === selectedStations.length - 1} aria-label={`${station.name}を下へ`}>
                      下へ
                    </button>
                    <button type="button" onClick={() => removeReferenceStation(station.id)} aria-label={`${station.name}を削除`}>
                      削除
                    </button>
                  </div>
                </li>
              ))}
              {selectedStations.length === 0 && <li>基準駅はまだ設定されていません。</li>}
            </ol>
            <button type="button" onClick={() => setSettingsOpen(false)}>設定を確定</button>
          </div>
        )}
      </section>
      <section className="file-edit-sort-download" aria-labelledby="sort-download-title">
        <h2 id="sort-download-title">列車の並び替え</h2>
        <p>設定した基準駅と優先順位に従って列車を並べ、別oud2ファイルとしてダウンロードします。</p>
        <button
          type="button"
          disabled={!originalFile || !hasSelectedReferenceStationSettings || sortStatus === "processing"}
          onClick={handleTrainSort}
        >
          列車を並び替えてダウンロード
        </button>
        <label className="file-edit-sort-cycle-option">
          <input
            type="checkbox"
            checked={continueAfterCycle}
            onChange={(event) => setContinueAfterCycle(event.target.checked)}
          />
          循環発生後も後続列車の並べ替えを続ける
          (チェックマークを外した場合、循環が発生した時点で並べ替えを中止します)
        </label>
        {sortStatus === "processing" && <p role="status" aria-live="polite">並べ替え処理中です…</p>}
        {sortMessage && <p role="status">{sortMessage}</p>}
        {sortError && <p role="alert">{sortError}</p>}
      </section>
      <section className="file-edit-batch-download" aria-labelledby="batch-download-title">
        <h2 id="batch-download-title">時刻の補完</h2>
        <p>空白となっている時刻を補完を補完します。補完後は別oud2ファイルとしてダウンロードします。</p>
        <button type="button" disabled={!originalFile} onClick={handleBatchEdit}>一括変更</button>
        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    </section>
  );
};

export { FileEdit };
export default FileEdit;
