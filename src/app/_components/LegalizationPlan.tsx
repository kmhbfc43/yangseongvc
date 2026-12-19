"use client";
/**
 * 변경 후 양성화 내역 (대표 건축사 요청 2026-12-19).
 * 불러온 대장 값(변경 전) 옆에 양성화할 부분을 적으면 변경 후 개요(연면적·건축면적·건폐율·용적률·층수·구조·용도)를 계산.
 * 현장조사 전: 예비 입력 → 저장. 현장조사를 처음 열면 이 내역으로 위반 항목이 채워짐.
 * 현장조사 뒤: 실측값으로 같은 표를 보여 주고, 고칠 때는 현장조사에서 구조·면적을 고침.
 */
import "./legalization-plan.css";
import { useMemo, useState } from "react";
import { summarizePlan, type BuildingBefore, type Plan, type PlanItem, type PlanKind } from "@/domain";
import { api, fmtDateTime } from "./api";
import { KIND_LABEL } from "./labels";
import type { FormState } from "./selfCheckForm";
import { violationsToPlan } from "./selfCheckForm";
import { StructOptions, UsageOptions } from "./StdValueEditor";
import { STRUCTURES } from "@/domain/stdValueTables";

const blank = (): PlanItem => ({ floor: "", label: "", kind: "unpermitted", area: 0, structure: "", usage: "", createsFloorArea: true, addsFootprint: false, addsStorey: false });
const FLOORS = ["옥탑", "지하1층", "1층", "2층", "3층", "4층", "마당", "별동"];

export default function LegalizationPlan({ caseId, before, plan, survey, canEdit, onSaved, onOpenSurvey }: {
  caseId: string;
  before: BuildingBefore | null;
  plan: Plan | null;
  /** 저장된 현장조사 (있으면 실측값 기준) */
  survey: FormState | null;
  canEdit: boolean;
  onSaved: () => void;
  onOpenSurvey?: () => void;
}) {
  const measuredItems = useMemo(() => (survey ? violationsToPlan(survey.violations).filter((x) => x.area > 0) : []), [survey]);
  const measured = measuredItems.length > 0;
  const [items, setItems] = useState<PlanItem[]>(() => (plan?.items.length ? plan.items : [blank()]));
  const [areaText, setAreaText] = useState<string[]>(() => (plan?.items.length ? plan.items.map((x) => (x.area ? String(x.area) : "")) : [""]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState(plan?.updatedAt ?? "");
  const [dirty, setDirty] = useState(false);

  const opts = { nfHousing: survey?.nfHousing, unitIncrease: survey?.unitIncrease };
  const shown = measured ? measuredItems : items;
  const sum = summarizePlan(before, shown, opts);
  const prelim = measured && plan?.items.length ? summarizePlan(before, plan.items, opts) : null;
  const editable = canEdit && !measured;

  const set = (i: number, p: Partial<PlanItem>) => { setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x))); setDirty(true); };
  const setArea = (i: number, t: string) => {
    setAreaText((xs) => xs.map((x, j) => (j === i ? t : x)));
    const v = Number(t.replace(/,/g, ""));
    set(i, { area: Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0 });
  };
  const add = () => { setItems((xs) => [...xs, blank()]); setAreaText((xs) => [...xs, ""]); setDirty(true); };
  const remove = (i: number) => { setItems((xs) => xs.filter((_, j) => j !== i)); setAreaText((xs) => xs.filter((_, j) => j !== i)); setDirty(true); };

  async function save() {
    setBusy(true); setError("");
    try {
      const keep = items.filter((x) => x.area > 0 || x.label.trim() || x.floor.trim());
      const r = await api<Plan>(`/api/cases/${caseId}/plan`, { method: "PUT", body: { items: keep } });
      setSavedAt(r.updatedAt); setDirty(false); onSaved();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="lplan">
      <div className="lp-head">
        <h3 style={{ margin: 0 }}>변경 후 양성화 내역</h3>
        {measured ? <span className="pill ok">현장조사 실측 반영</span>
          : plan?.items.length ? <span className="pill warn">예비 입력 · 실측 전</span>
          : <span className="pill">아직 입력 없음</span>}
      </div>
      <p className="sub" style={{ margin: "4px 0 10px" }}>
        {measured
          ? "현장조사에서 실측한 값으로 계산했습니다. 구조·면적은 현장조사에서 고칩니다."
          : "양성화할 부분을 적으면 불러온 대장 값(변경 전) 옆에 변경 후 개요를 계산합니다. 도면·항공사진·소유자 설명으로 먼저 적고, 현장조사에서 실측한 뒤 구조·면적을 고치면 됩니다."}
      </p>

      <table className="t lp-cmp">
        <thead><tr><th>항목</th><th>변경 전 (대장)</th><th>변경 후{measured ? " (실측)" : ""}</th>{prelim && <th>예비 입력</th>}</tr></thead>
        <tbody>
          {sum.rows.map((r, i) => (
            <tr key={r.label} className={r.changed && r.after ? "chg" : ""}>
              <th>{r.label}{r.note && <div className="small muted lp-note">{r.note}</div>}</th>
              <td>{r.before ?? "-"}</td>
              <td><strong>{r.after ?? "-"}</strong></td>
              {prelim && <td className="muted">{prelim.rows[i]?.after ?? "-"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!before && <p className="small muted">건축물대장 값이 없어 변경 전 칸이 비어 있습니다. 위에서 공공자료를 불러오면 채워집니다.</p>}

      <h4 className="lp-sub">양성화할 부분 {measured && <span className="small muted">(현장조사 위반 항목)</span>}</h4>
      {editable ? (
        <>
          <datalist id="lp-floors">{FLOORS.map((f) => <option key={f} value={f} />)}</datalist>
          {items.map((x, i) => (
            <div className="lp-item" key={i}>
              <div className="lp-grid">
                <label className="f"><span>위치</span><input type="text" list="lp-floors" maxLength={20} value={x.floor} placeholder="옥탑, 3층, 마당" onChange={(e) => set(i, { floor: e.target.value })} /></label>
                <label className="f lp-wide"><span>내용</span><input type="text" maxLength={100} value={x.label} placeholder="예: 옥탑방 증축, 발코니 확장" onChange={(e) => set(i, { label: e.target.value })} /></label>
                <label className="f"><span>면적 (㎡)</span><input type="number" inputMode="decimal" min={0} step="any" value={areaText[i] ?? ""} onChange={(e) => setArea(i, e.target.value)} /></label>
              </div>
              <div className="lp-grid lp-grid3">
                <label className="f"><span>종류</span>
                  <select value={x.kind} onChange={(e) => set(i, { kind: e.target.value as PlanKind, createsFloorArea: e.target.value !== "other" })}>
                    {(Object.keys(KIND_LABEL) as PlanKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                  </select>
                </label>
                <label className="f"><span>구조</span>
                  <select value={x.structure} onChange={(e) => set(i, { structure: e.target.value as PlanItem["structure"] })}>
                    <option value="">건물과 같음{before?.structure ? ` (${before.structure})` : ""}</option>
                    <StructOptions />
                  </select>
                </label>
                <label className="f"><span>용도</span>
                  <select value={x.usage} onChange={(e) => set(i, { usage: e.target.value as PlanItem["usage"] })}>
                    <option value="">건물과 같음{before?.mainPurpose ? ` (${before.mainPurpose})` : ""}</option>
                    <UsageOptions />
                  </select>
                </label>
              </div>
              <div className="lp-checks">
                <label className="check"><input type="checkbox" checked={x.createsFloorArea} onChange={(e) => set(i, { createsFloorArea: e.target.checked })} />바닥면적 증가 (연면적)</label>
                <label className="check"><input type="checkbox" checked={x.addsFootprint} onChange={(e) => set(i, { addsFootprint: e.target.checked })} />건축면적 증가 (1층·별동)</label>
                <label className="check"><input type="checkbox" checked={x.addsStorey} onChange={(e) => set(i, { addsStorey: e.target.checked })} />층수 증가</label>
                {items.length > 1 && <button className="btn link" onClick={() => remove(i)}>삭제</button>}
              </div>
            </div>
          ))}
          <div className="lp-actions">
            <button className="btn ghost small" onClick={add}>+ 항목 추가</button>
            <span style={{ flex: 1 }} />
            {savedAt && !dirty && <span className="small muted">저장 {fmtDateTime(savedAt)}</span>}
            <button className="btn" disabled={busy || !dirty} onClick={save}>{busy ? "저장 중…" : "예비 내역 저장"}</button>
          </div>
          <p className="small muted" style={{ margin: "6px 0 0" }}>현장조사를 처음 열면 이 내역으로 위반 항목이 채워지고, 실측한 뒤 구조·면적을 고칠 수 있습니다. 금액은 현장조사 저장 때 계산합니다.</p>
        </>
      ) : shown.some((x) => x.area > 0 || x.label) ? (
        <table className="t lp-list">
          <thead><tr><th>위치</th><th>내용</th><th>종류</th><th>구조</th><th className="num">면적</th></tr></thead>
          <tbody>
            {shown.map((x, i) => (
              <tr key={i}>
                <td>{x.floor || "-"}</td>
                <td>{x.label || "-"}</td>
                <td>{KIND_LABEL[x.kind].replace(/ \(.*\)$/, "")}</td>
                <td>{x.structure ? <StructName k={x.structure} /> : "건물과 같음"}</td>
                <td className="num">{x.area ? `${x.area.toLocaleString("ko-KR")}㎡` : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="small muted">아직 적은 내역이 없습니다.</p>}
      {measured && canEdit && onOpenSurvey && <button className="btn ghost small" style={{ marginTop: 8 }} onClick={onOpenSurvey}>현장조사에서 구조·면적 고치기</button>}

      {sum.hints.length > 0 && (editable || measured) && <div className="note warn" style={{ marginTop: 10 }}><ul>{sum.hints.map((h) => <li key={h}>{h}</li>)}</ul></div>}
      {error && <div className="note bad">{error}</div>}
    </div>
  );
}

/** 신고서처럼 건축물대장 구조 이름으로 */
function StructName({ k }: { k: Exclude<PlanItem["structure"], ""> }) {
  return <>{STRUCTURES[k].building}</>;
}
