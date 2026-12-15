import { STAGE_LABEL, type Stage } from "@/domain/workflow";

const MAIN: Stage[] = ["submitted", "claimed", "contracted", "surveying", "filed", "under_review", "fine_issued", "approved"];

export function StagePill({ stage }: { stage: string }) {
  const s = stage as Stage;
  const cls = s === "approved" ? "ok" : s === "rejected" || s === "withdrawn" ? "bad" : "";
  return <span className={`pill ${cls}`} style={{ marginLeft: 0 }}>{STAGE_LABEL[s] ?? stage}</span>;
}

export function StageBar({ stage }: { stage: string }) {
  const i = MAIN.indexOf(stage as Stage);
  if (i < 0) return null;
  return (
    <div className="stagebar" aria-label={`${i + 1} / ${MAIN.length} 단계`}>
      {MAIN.map((s, j) => <span key={s} className={j <= i ? "on" : ""} title={STAGE_LABEL[s]} />)}
    </div>
  );
}
