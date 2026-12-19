"use client";
/**
 * 시·군·구청 서식을 옮긴 세 문서:
 *  - 인허가 종합 검토 체크리스트 (Ⅰ 적용 범위 · Ⅱ 신고 · Ⅲ 사용승인)
 *  - 제출서류 목록 (신고 가~카 · 사용승인 가~마)
 *  - 개인정보 수집·이용·제공 동의서 (신고인이 서명해 구청에 냄)
 * 체크리스트 답은 현장조사 항목과 같은 저장소(useCheckPicks, 이 기기)에 둡니다.
 */
import type { ReactNode } from "react";
import { agencyFor } from "@/domain/agency";
import type { EligibilityResult } from "@/domain/eligibility";
import type { CaseEstimate } from "@/domain/fees";
import {
  committeeDeadline, itemsFor, itemState, PART_PURPOSE, PART_TITLE, partSummary,
  type Part, type PermitFacts,
} from "@/domain/permitChecklist";
import { localOrdinance } from "@/domain/rules";
import { DOC_STAGE_TITLE, docProgress, docRows, FILE_KINDS, isComplete, type DocFacts, type DocStage } from "@/domain/submissionDocs";
import { AGENCY_CONSENT, fillAgency } from "@/content/agencyConsent";
import { SignLine } from "./OfficeSeal";
import type { FormState } from "./selfCheckForm";
import type { useCheckPicks } from "./SurveyChecks";

const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/,/g, "")));

/** 현장조사 입력 + 서버 판정 → 체크리스트가 쓰는 사실 */
export function permitFacts(form: FormState, eligibility: EligibilityResult | null, estimate: CaseEstimate | null, address: string): PermitFacts {
  const vs = form.violations.map((v) => ({ ...v, a: Math.max(0, num(v.area) || 0) })).filter((v) => v.a > 0);
  const legal = num(form.legalTotal) || 0;
  const total = legal + vs.reduce((s, v) => s + v.a, 0);
  const resi = (num(form.legalResi) || 0) + vs.filter((v) => v.residential).reduce((s, v) => s + v.a, 0);
  const area = eligibility?.findings.find((x) => x.code === "area" || x.code === "area_partial");
  const road = num(form.road);
  const detached = num(form.detachedMax);
  return {
    buildingType: form.buildingType,
    completed: form.completed,
    residentialRatio: total > 0 ? resi / total : null,
    areaVerdict: !eligibility || !form.buildingType || !(total > 0) ? "unknown"
      : !area ? "ok" : area.code === "area_partial" ? "partial" : area.verdict === "ineligible" ? "bad" : "unknown",
    zones: form.zones.map((z) => ({ exceptionApplies: z.exceptionApplies })),
    landRight: form.landRight,
    roadWidthM: Number.isFinite(road) && road > 0 ? road : null,
    works: {
      extension: vs.some((v) => v.createsFloorArea && v.kind !== "other"),
      repair: form.unitIncrease || vs.some((v) => v.kind === "other" && !form.nfHousing),
      useChange: form.nfHousing,
    },
    unitIncrease: form.unitIncrease,
    nfHousing: form.nfHousing,
    parkingRequired: estimate ? estimate.parking.obligated : form.unitIncrease || form.nfHousing,
    unpaid: form.unpaid,
    detachedMax: Number.isFinite(detached) && detached > 0 ? detached : localOrdinance(address)?.detachedFloorAreaMax ?? null,
  };
}

export function docFacts(form: FormState, f: PermitFacts): DocFacts {
  return {
    applicantOwnsLand: form.landRight === "owned",
    byAgent: true,
    parkingRequired: f.parkingRequired,
    collective: form.buildingType === "multi_unit",
    finePending: form.unpaid === "yes",
  };
}

const PARTS: Part[] = ["scope", "report", "approval"];
const box = (on: boolean) => (on ? "☑" : "☐");

/* ───────────── 인허가 종합 검토 체크리스트 ───────────── */
export function PermitChecklist({ facts, checks, head, filedAt, seal, children }: {
  facts: PermitFacts; checks: ReturnType<typeof useCheckPicks>; head: ReactNode; filedAt: string | null; seal?: string | null; children?: ReactNode;
}) {
  const saved = Object.fromEntries(Object.entries(checks.picks).map(([k, v]) => [k, v.preset]));
  const deadline = committeeDeadline(filedAt);
  return (
    <section className="card survey-sheet">
      {head}
      <p className="small muted no-print" style={{ marginTop: 0 }}>
        입력한 현장조사로 고를 수 있는 칸은 미리 골라 두었습니다 (<span className="pill" style={{ marginLeft: 0 }}>자동</span>). 눌러서 확인하거나 바꾸세요. 이 기기에 사건별로 저장됩니다.
      </p>
      {PARTS.map((part) => {
        const s = partSummary(facts, part, saved);
        return (
          <div key={part} className="permit-part">
            <h3>{PART_TITLE[part]} <span className="small muted">{s.answered}/{s.total}{s.problems ? ` · 문제 ${s.problems}` : ""}</span></h3>
            <p className="small muted" style={{ margin: "0 0 6px" }}>○ 검토 목적: {PART_PURPOSE[part]}</p>
            <table className="t sheet-t ck">
              <thead><tr><th style={{ width: 74 }}>구분</th><th style={{ width: 120 }}>검토 항목</th><th>법정 기준 및 검토 내용</th><th style={{ width: 104 }}>담당자 확인</th></tr></thead>
              <tbody>
                {itemsFor(facts, part).map((it) => {
                  const p = checks.picks[it.id] ?? {};
                  const st = itemState(it, facts, p.preset);
                  return (
                    <tr key={it.id}>
                      <td className="small">{it.group}</td>
                      <td><strong>{it.title}</strong><div className="small muted">{it.basis}</div></td>
                      <td>
                        <ul className="permit-crit">{it.criteria(facts).map((c) => <li key={c}>{c}</li>)}</ul>
                        {it.id === "a.committee" && deadline && <div className="small"><strong>심의 기한 {deadline}</strong> (신고일 {filedAt?.slice(0, 10)})</div>}
                        <input className="ck-text no-print" type="text" value={p.note ?? ""} placeholder="메모 (필요하면)"
                          onChange={(e) => checks.set(it.id, { ...p, note: e.target.value })} />
                        {p.note?.trim() && <div className="print-only ck-print">{p.note}</div>}
                      </td>
                      <td className="permit-opts">
                        {it.options.map((o) => {
                          const on = st.option === o.id;
                          return (
                            <button key={o.id} type="button" className={`ck-opt ${on ? `on ${o.tone}` : ""}`} aria-pressed={on}
                              onClick={() => checks.set(it.id, { ...p, preset: on && !st.auto ? undefined : o.id, done: true })}>
                              {box(on)} {o.label}
                            </button>
                          );
                        })}
                        {st.auto && <span className="pill no-print" style={{ marginLeft: 0 }}>자동</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
      {children}
      <SignLine label="검토 건축사" seal={seal} />
    </section>
  );
}

/* ───────────── 제출서류 목록 ───────────── */
const NEED_PILL = { required: { cls: "", text: "필수" }, maybe: { cls: "warn", text: "해당 시" }, no: { cls: "", text: "해당 없음" } } as const;

export function SubmissionDocsSheet({ facts, files, head, seal }: { facts: DocFacts; files: { kind: string; file_name: string }[]; head: ReactNode; seal?: string | null }) {
  return (
    <section className="card survey-sheet">
      {head}
      <p className="small muted" style={{ marginTop: 0 }}>
        관할 시·군·구청 안내 목록입니다. 「올린 파일」은 이 사건의 「도면·사진」에 그 종류로 올린 파일입니다. 해당 없는 서류는 흐리게 표시합니다.
      </p>
      {(["report", "approval"] as DocStage[]).map((stage) => {
        const pr = docProgress(stage, facts, files);
        return (
          <div key={stage}>
            <h3>{DOC_STAGE_TITLE[stage]} <span className="small muted">필수 {pr.done}/{pr.required}</span></h3>
            <table className="t sheet-t">
              <thead><tr><th style={{ width: 26 }}></th><th>서류</th><th style={{ width: 70 }}>준비</th><th>올린 파일</th><th style={{ width: 44 }}>확인</th></tr></thead>
              <tbody>
                {docRows(stage, facts, files).map((r) => {
                  const done = isComplete(r);
                  return (
                    <tr key={r.doc.key} style={r.need === "no" ? { opacity: 0.45 } : undefined}>
                      <td>{r.doc.mark}.</td>
                      <td>
                        {r.doc.title} <span className={`pill ${NEED_PILL[r.need].cls}`}>{NEED_PILL[r.need].text}</span>
                        {r.doc.notes?.map((n) => <div key={n} className="small muted">- {n}</div>)}
                        <div className="small muted no-print">올릴 종류: {r.doc.kinds.map((k) => FILE_KINDS[k]).join(" · ")}</div>
                      </td>
                      <td className="small">{r.doc.by}</td>
                      <td>
                        {r.files.length
                          ? <><span className={`pill ${done ? "ok" : "warn"}`} style={{ marginLeft: 0 }}>{done ? `${r.files.length}개` : "일부"}</span> <span className="small muted">{r.files.map((x) => x.file_name).join(", ")}</span></>
                          : r.need === "no" ? <span className="small muted">-</span> : <span className="pill warn" style={{ marginLeft: 0 }}>없음</span>}
                      </td>
                      <td className="sheet-box">{box(done)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
      <SignLine label="확인 건축사" seal={seal} />
    </section>
  );
}

/* ───────────── 개인정보 수집·이용·제공 동의서 (구청 제출용) ───────────── */
export function AgencyConsentForm({ address, owner, officeName }: {
  address: string; owner: { name: string; phone: string; address: string | null } | null; officeName?: string;
}) {
  const ag = agencyFor(address);
  const v = { committee: ag?.committee ?? "[시·군·구]", head: ag?.head ?? "[시장·군수·구청장]" };
  const c = AGENCY_CONSENT;
  const lines = (s: string) => s.split("\n").map((x) => <div key={x}>• {fillAgency(x, v)}</div>);
  return (
    <section className="card survey-sheet consent-form">
      <h2 style={{ textAlign: "center", marginBottom: 2 }}>{c.title}</h2>
      <p style={{ textAlign: "center", marginTop: 0 }}>{c.subtitle}</p>
      <p>{c.intro}</p>
      {c.sections.map((s) => (
        <div key={s.no}>
          <h3>{s.no}. {s.title}</h3>
          <table className="t sheet-t">
            <thead><tr>{s.table.cols.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{s.table.rows.map((r, i) => <tr key={i}>{r.map((cell, j) => <td key={j} className="small">{s.table.cols.length === 4 ? fillAgency(cell, v) : lines(cell)}</td>)}</tr>)}</tbody>
          </table>
          {s.refusal && <p className="small muted" style={{ margin: "4px 0" }}>※ {s.refusal}</p>}
          {s.question && <table className="t sheet-t"><tbody><tr><td><strong>{s.question}</strong></td><td style={{ width: 200 }}>□ 동의함 &nbsp; □ 동의하지 않음</td></tr></tbody></table>}
        </div>
      ))}
      <h3>5. {c.coOwners.title}</h3>
      <p className="small">{c.coOwners.text}</p>
      <table className="t sheet-t">
        <thead><tr>{c.coOwners.cols.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{Array.from({ length: c.coOwners.blankRows }, (_, i) => <tr key={i} style={{ height: 34 }}>{c.coOwners.cols.map((h) => <td key={h}></td>)}</tr>)}</tbody>
      </table>
      <p style={{ textAlign: "center", fontWeight: 600, marginTop: 24 }}>{c.closing}</p>
      <p style={{ textAlign: "center" }}>20&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;년&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;월&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;일</p>
      <table className="t sheet-t">
        <tbody>
          <tr><th style={{ width: 110 }}>건축물 소재지</th><td colSpan={3}>{address}</td></tr>
          <tr><th>동의자(신고인)</th><td>{owner?.name} <span className="small muted" style={{ float: "right" }}>(서명/인)</span></td><th style={{ width: 100 }}>대리인(해당 시)</th><td>{officeName} <span className="small muted" style={{ float: "right" }}>(서명/인)</span></td></tr>
          <tr><th>주민등록번호</th><td></td><th>법인등록번호</th><td></td></tr>
          <tr><th>휴대폰번호</th><td>{owner?.phone}</td><th>이메일주소</th><td></td></tr>
          <tr><th>우편주소</th><td colSpan={3}>{owner?.address ?? ""}</td></tr>
        </tbody>
      </table>
      <p className="small muted">{c.agentNote}</p>
      <p className="small muted no-print">주민등록번호·법인등록번호는 이 사이트에서 받지 않습니다. 인쇄한 뒤 신고인이 직접 적고 동의 칸에 체크·서명합니다.</p>
      <h2 style={{ textAlign: "center", marginTop: 28 }}>{v.head}&nbsp;&nbsp;귀하</h2>
    </section>
  );
}
