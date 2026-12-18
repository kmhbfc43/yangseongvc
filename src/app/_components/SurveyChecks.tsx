"use client";
/**
 * 체크리스트의 「현장조사 항목」: 미리 정한 문구를 고르고 숫자만 고치면
 * 현장조사서(별지 제2호)의 같은 칸이 채워집니다. 이 기기에 사건별로 저장합니다.
 */
import { useCallback, useEffect, useState } from "react";
import {
  checkResult, checkText, fillPreset, presetDefaults, RESULT_LABEL, slotValue, suggestedPreset, SURVEY_CHECKS,
  type CheckItem, type CheckPick, type CheckPicks,
} from "@/domain/surveyChecks";
import type { FormState } from "./selfCheckForm";

const n = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/,/g, "")));

export function checkCtx(form: FormState) {
  const w = n(form.road);
  return { roadWidthM: Number.isFinite(w) && w > 0 ? w : null, hasZones: form.zones.length > 0 };
}

export function useCheckPicks(caseId: string) {
  const key = `checks-${caseId}`;
  const [picks, setPicks] = useState<CheckPicks>({});
  useEffect(() => {
    const load = () => { try { setPicks(JSON.parse(localStorage.getItem(key) ?? "{}")); } catch { setPicks({}); } };
    load();
    // 다른 탭·다른 서식에서 고친 것도 바로 반영
    const on = (e: StorageEvent) => { if (e.key === key) load(); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, [key]);
  const save = useCallback((next: CheckPicks) => {
    setPicks(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* 저장 못 해도 화면은 동작 */ }
  }, [key]);
  const set = useCallback((id: string, p: CheckPick | null) => setPicks((m) => {
    const next = { ...m };
    if (p) next[id] = p; else delete next[id];
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* */ }
    return next;
  }), [key]);
  return { picks, set, save };
}

/** 저장된 선택이 없으면 입력값으로 고를 수 있는 문구를 씀 (자동) */
export function effectivePick(item: CheckItem, picks: CheckPicks, form: FormState): { pick: CheckPick | undefined; auto: boolean } {
  const saved = picks[item.id];
  if (saved && (saved.preset || saved.text?.trim())) return { pick: saved, auto: false };
  const s = suggestedPreset(item, checkCtx(form));
  return s ? { pick: { ...saved, preset: s }, auto: true } : { pick: saved, auto: false };
}

/** 현장조사서 칸 id → 문구 (현장조사서 자동 값) */
export function checkCells(picks: CheckPicks, form: FormState): Record<string, string> {
  const ctx = checkCtx(form);
  const out: Record<string, string> = {};
  for (const it of SURVEY_CHECKS) {
    const t = checkText(it, effectivePick(it, picks, form).pick, ctx);
    if (t) out[it.cell] = t;
  }
  return out;
}

export function SurveyCheckTable({ form, picks, set, save }: { form: FormState } & ReturnType<typeof useCheckPicks>) {
  const ctx = checkCtx(form);
  const open = SURVEY_CHECKS.filter((it) => !effectivePick(it, picks, form).pick?.preset && !picks[it.id]?.text?.trim());
  function allOk() {
    const next = { ...picks };
    for (const it of open) { const ok = it.presets.find((p) => p.result === "ok"); if (ok) next[it.id] = { ...next[it.id], preset: ok.id, done: true }; }
    save(next);
  }
  let group = "";
  return (
    <>
      <div className="no-print ck-bar">
        <span className="small muted">문구를 누르면 현장조사서 「조사 사항」 칸이 채워집니다. 숫자는 바로 고칠 수 있습니다.</span>
        {open.length > 0 && <button type="button" className="btn small line" onClick={allOk}>고르지 않은 {open.length}칸을 「적합」 문구로</button>}
      </div>
      <table className="t sheet-t ck">
        <thead><tr><th style={{ width: "26%" }}>조사 사항</th><th>현장조사서에 들어갈 내용</th><th style={{ width: 54 }}>확인</th></tr></thead>
        <tbody>
          {SURVEY_CHECKS.map((it) => {
            const { pick, auto } = effectivePick(it, picks, form);
            const text = checkText(it, pick, ctx);
            const defs = presetDefaults(it, pick?.preset, ctx);
            const res = checkResult(it, pick);
            const head = it.group !== group ? (group = it.group) : null;
            const done = !!picks[it.id]?.done;
            const upd = (p: Partial<CheckPick>) => set(it.id, { ...picks[it.id], ...(auto ? { preset: pick?.preset } : {}), ...p });
            return [
              head && <tr key={`g-${head}`} className="ck-group"><td colSpan={3}>{head}</td></tr>,
              <tr key={it.id} className={res ? `ck-${res}` : ""}>
                <td>
                  <strong>{it.label}</strong>
                  {it.basis && <div className="small muted">{it.basis}</div>}
                  {res && <span className={`pill ck-pill ${res}`}>{RESULT_LABEL[res]}{auto ? " · 자동" : ""}</span>}
                </td>
                <td>
                  <div className="ck-presets no-print">
                    {it.presets.map((p) => (
                      <button key={p.id} type="button" className={`ck-chip ${p.result}${pick?.preset === p.id && !pick.text?.trim() ? " on" : ""}`}
                        onClick={() => set(it.id, { ...picks[it.id], preset: p.id, text: "", vals: pick?.preset === p.id ? pick.vals : {}, done: true })}>
                        {fillPreset(it, p.id, pick, ctx)}
                      </button>
                    ))}
                  </div>
                  {it.slots && pick?.preset && (
                    <div className="ck-slots no-print">
                      {it.slots.filter((sl) => it.presets.find((p) => p.id === pick.preset)?.text.includes(`{${sl.key}}`)).map((sl) => (
                        <label key={sl.key}>{sl.label}
                          <input type="number" inputMode="decimal" step="0.1" min={0} value={pick.vals?.[sl.key] ?? ""} placeholder={slotValue(it, sl.key, undefined, defs)}
                            onChange={(e) => upd({ vals: { ...pick.vals, [sl.key]: e.target.value }, done: true })} />{sl.unit}
                        </label>
                      ))}
                    </div>
                  )}
                  <input className="ck-text no-print" type="text" value={picks[it.id]?.text ?? ""} placeholder={text ? `직접 쓰기 (지금: ${text})` : "직접 쓰기"}
                    onChange={(e) => upd({ text: e.target.value, done: true })} />
                  <div className="print-only ck-print">{text || "\u00a0"}</div>
                </td>
                <td className="sheet-box">
                  <button type="button" className="ck-box" aria-pressed={done} aria-label={`${it.label} 확인`}
                    onClick={() => upd({ done: !done })}>{done ? "☑" : "☐"}</button>
                </td>
              </tr>,
            ];
          })}
        </tbody>
      </table>
    </>
  );
}

/** 건축사 확인 항목 (현장조사서 칸이 없는 것): 확인 √ + 필요하면 메모 */
export const MANUAL_CHECKS: { id: string; label: string; basis: string }[] = [
  { id: "m.done2023", label: "2023.12.31 이전 완공 증빙 확보 (항공사진·로드뷰 촬영일 등)", basis: "법 제3조 제1항" },
  { id: "m.measure", label: "위반 부분 실측 (발코니 확장 포함, 다세대는 세대별 전용면적)", basis: "법 제3조 제1항 제1호" },
  { id: "m.resi50", label: "주거용 비율 50% 이상 (층별 용도 확인)", basis: "법 제2조 제1항 제2호" },
  { id: "m.landRight", label: "대지 사용 권리 (소유 또는 사용 동의)", basis: "법 제6조" },
  { id: "m.unpaid", label: "체납 과태료·이행강제금 여부 확인", basis: "법 제6조 제1항 제4호" },
  { id: "m.ngsFire", label: "근린생활시설 주택 사용 시 피난·방화·소방 기준", basis: "법 제6조 제1항 제3호" },
  { id: "m.parking", label: "주차장 설치 또는 설치비 납부 대상 여부", basis: "법 제7조" },
];

export function ManualCheckTable({ picks, set }: ReturnType<typeof useCheckPicks>) {
  return (
    <table className="t sheet-t ck">
      <thead><tr><th>항목</th><th>근거 · 메모</th><th style={{ width: 54 }}>확인</th></tr></thead>
      <tbody>
        {MANUAL_CHECKS.map((m) => {
          const p = picks[m.id] ?? {};
          return (
            <tr key={m.id}>
              <td>{m.label}</td>
              <td>
                <div className="small muted">{m.basis}</div>
                <input className="ck-text no-print" type="text" value={p.note ?? ""} placeholder="메모 (필요하면)" onChange={(e) => set(m.id, { ...p, note: e.target.value, done: p.done || !!e.target.value.trim() })} />
                {p.note?.trim() && <div className="print-only ck-print">{p.note}</div>}
              </td>
              <td className="sheet-box"><button type="button" className="ck-box" aria-pressed={!!p.done} aria-label={`${m.label} 확인`} onClick={() => set(m.id, { ...p, done: !p.done })}>{p.done ? "☑" : "☐"}</button></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
