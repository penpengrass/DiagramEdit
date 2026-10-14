
import React, { useState } from "react";
import type { OriginalOudFile } from "./DiaUploader.tsx";
import type { Station, TrainData } from "@shared/types/timetable.js";
import { completeMissingStopTimes } from "@shared/utils/fileEditTimeCompletion";
import { applyCompletedTimesToOud2 } from "@shared/utils/oud2TimePatcher";

interface Props {
  originalFile: OriginalOudFile | null;
  stations: Station[];
  kudariTrains: TrainData[];
  noboriTrains: TrainData[];
}

const FileEdit: React.FC<Props> = ({ originalFile, stations, kudariTrains, noboriTrains }) => {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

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

  return (
    <section>
      <h1>oud2ファイル一括編集</h1>
      {originalFile ? (
        <p>読み込みファイル: {originalFile.fileName}</p>
      ) : (
        <p>oud2ファイルを読み込んでください。</p>
      )}
      <button type="button" disabled={!originalFile} onClick={handleBatchEdit}>一括変更</button>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
};

export { FileEdit };
export default FileEdit;