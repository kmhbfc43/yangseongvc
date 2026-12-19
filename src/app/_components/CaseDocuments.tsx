"use client";
/**
 * 사건 단계별 결과물: 현장조사서 · 신고서 작성 자료 · 심의도서 목록 · 양성화 검토 체크리스트.
 * 모두 저장된 현장조사 입력값(FormState)과 서버 계산 결과로 그리며, 인쇄하면 이 문서만 나옵니다.
 * 공식 서식(신고서 등)은 시·군·구청 서식을 쓰고, 여기서는 그 서식에 옮길 값을 정리합니다.
 */
import { compactSiteAddress } from "@/domain/address";
import { useState } from "react";
import type { EligibilityResult } from "@/domain/eligibility";
import { STD_FACTOR_BASIS, type CaseEstimate, type Line } from "@/domain/fees";
import { STRUCTURES, taxStructureOptions } from "@/domain/stdValueTables";
import { KIND_LABEL, TYPE_LABEL, VERDICT_TEXT, ZONE_LABEL } from "./labels";
import { SURVEY_STEPS, type FormState } from "./selfCheckForm";
import { itemHasOwn, liveBreakdown } from "./StdValueEditor";
import { SignLine } from "./OfficeSeal";
import { PaperProvider, ReportForm, SurveyForm, usePaperStore, type OfficeInfo } from "./StatutoryForms";
import { checkCells, ManualCheckTable, SurveyCheckTable, useCheckPicks } from "./SurveyChecks";

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/,/g, "")));
const area = (x: number) => `${(Math.round(x * 100) / 100).toLocaleString("ko-KR")}㎡`;
const fmtTime = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const today = () => new Date().toLocaleDateString("ko-KR");

export interface DocMeta { caseNo?: string; address: string; officeName?: string }
export interface RegistryForms {
  siteArea: number | null; legalFloorArea: number | null; structure: string | null; mainPurpose: string | null; floors: string | null;
  zoneText: string | null; useApprovalDate: string | null; households: number | null; families: number | null; units: number | null; parkingSpaces: number | null;
}

function Head({ title, sub, meta }: { title: string; sub?: string; meta: DocMeta }) {
  return (
    <div className="sheet-head">
      <h2>{title}{sub && <small> {sub}</small>}</h2>
      <p>{meta.caseNo ? `${meta.caseNo} · ` : ""}{compactSiteAddress(meta.address)}<br />작성일 {today()}{meta.officeName ? ` · ${meta.officeName}` : ""}</p>
    </div>
  );
}

function derive(form: FormState) {
  const vs = form.violations.map((v) => ({ ...v, a: Math.max(0, num(v.area) || 0) })).filter((v) => v.a > 0);
  const added = vs.reduce((s, v) => s + v.a, 0);
  const legal = num(form.legalTotal) || 0;
  return { vs, added, legal, total: legal + added, computed: form.stdMode === "computed" };
}

/* ───────────── 현장조사서 ───────────── */
export function SurveySheet({ form, eligibility, estimate, meta, loading, seal }: {
  form: FormState; eligibility: EligibilityResult | null; estimate: CaseEstimate | null; meta: DocMeta; loading?: boolean; seal?: string | null;
}) {
  const { vs, legal, total, computed } = derive(form);
  const bb = computed ? liveBreakdown(form.std, "housing", form.asOfDate) : null;
  let n = 2;
  return (
    <section className="card survey-sheet">
      <Head title="특정건축물 현장조사 결과서" sub="(예비 산정)" meta={meta} />

      <h3>1. 건축물</h3>
      <dl className="kv">
        <dt>유형</dt><dd>{form.buildingType ? TYPE_LABEL[form.buildingType] : "-"}{form.nfHousing ? " · 근린생활시설을 주택으로 사용" : ""}</dd>
        <dt>대장상 연면적</dt><dd>{area(legal)} (주거 {area(num(form.legalResi) || 0)})</dd>
        <dt>위반 포함 연면적</dt><dd>{area(total)}</dd>
        <dt>2023.12.31 이전 완공</dt><dd>{form.completed === "yes" ? "예" : form.completed === "no" ? "아니오" : "확인 필요"}</dd>
      </dl>

      <h3>{n++}. 위반 부분과 시가표준액</h3>
      <table className="t sheet-t">
        <thead><tr><th>내용</th><th>종류</th><th className="num">면적</th><th>구조 · 연도</th><th className="num">㎡당</th><th className="num">시가표준액</th></tr></thead>
        <tbody>
          {vs.map((v, i) => {
            const b = computed ? liveBreakdown(form.std, "housing", form.asOfDate, v) : null;
            const per = b ? b.perSqm : estimate?.stdValue.perSqm ?? 0;
            const st = b?.factors.find((x) => x.key === "structure");
            const rr = b?.factors.find((x) => x.key === "residual");
            const us = v.usage ? b?.factors.find((x) => x.key === "usage") : null;
            return (
              <tr key={v.id}>
                <td>{v.label.trim() || `위반 ${i + 1}`}</td>
                <td>{KIND_LABEL[v.kind].replace(/ \(.*\)$/, "")}</td>
                <td className="num">{area(v.a)}</td>
                <td>{st && rr ? <>{st.text} {st.index}{st.overridden ? "*" : ""}<br /><span className="small muted">{rr.text.split(" (")[0]} · 잔가율 {rr.index}{rr.overridden ? "*" : ""}{us ? ` · 용도 ${us.text} ${us.index}` : ""}</span></> : "-"}{itemHasOwn(v) ? <span className="pill">항목별</span> : null}</td>
                <td className="num">{won(per)}</td>
                <td className="num">{won(per * v.a)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {bb && (
        <>
          <h3>{n++}. 시가표준액 산정 (건물 기준)</h3>
          <table className="t sheet-t">
            <thead><tr><th>항목</th><th>내용</th><th className="num">지수</th></tr></thead>
            <tbody>
              {bb.factors.map((f) => (
                <tr key={f.key}>
                  <td>{f.name}</td><td>{f.text}{f.overridden ? ` (표 ${f.table} → 직접 수정)` : ""}<div className="small muted">{STD_FACTOR_BASIS[f.key]}</div></td>
                  <td className="num">{f.key === "base" ? `${f.index.toLocaleString("ko-KR")}원` : f.index}</td>
                </tr>
              ))}
              <tr><td colSpan={2}><strong>1㎡당 시가표준액</strong> <span className="small muted">(곱한 값, 천원 미만 절사 — 훈령 제417호 제19조 제1항)</span></td><td className="num"><strong>{won(bb.perSqm)}</strong></td></tr>
            </tbody>
          </table>
        </>
      )}
      {form.stdMode === "official" && <p>1㎡당 시가표준액 {won(num(form.official) || 0)} (확인한 값{form.officialYear ? `, ${form.officialYear}년` : ""})</p>}

      <h3>{n++}. 대지·이행강제금</h3>
      <dl className="kv">
        <dt>적용 제외 구역</dt><dd>{form.zones.length ? form.zones.map((z) => `${ZONE_LABEL[z.zone]}${z.exceptionApplies ? "(예외 해당)" : ""}`).join(", ") : "없음"}</dd>
        <dt>도로 폭</dt><dd>{form.road ? `${form.road}m` : "-"}</dd>
        <dt>이행강제금</dt><dd>{form.priorCount || 0}회 · 합계 {won(num(form.priorPaid) || 0)}{form.unpaid === "yes" ? ` · 체납 ${won(num(form.unpaidAmount) || 0)}` : ""}</dd>
      </dl>

      <h3>{n++}. 판정과 예상 부담금</h3>
      {loading && <p className="small muted">계산 중…</p>}
      {eligibility && <p><strong>{VERDICT_TEXT[eligibility.verdict].big}</strong>{eligibility.findings.filter((f) => f.verdict !== "eligible").map((f) => <span key={f.code} className="small" style={{ display: "block" }}>· {f.message}</span>)}</p>}
      {estimate && <Money estimate={estimate} />}

      <h3>{n++}. 건축사 확인</h3>
      <table className="t sheet-t">
        <tbody>
          {SURVEY_STEPS.slice(0, 4).map((x) => (
            <tr key={x.key}><td>{x.title}</td><td>{form.confirmed[x.key] ? `확인 ${fmtTime(form.confirmed[x.key]!)}` : <span className="pill warn">확인 안 함</span>}</td></tr>
          ))}
        </tbody>
      </table>
      <SignLine label="건축사" seal={seal} />
      <p className="small muted">예상 금액은 입력값으로 계산한 예비 산정이며, 최종 금액은 시·군·구청 부과로 정해집니다.</p>
    </section>
  );
}

/** 예상 부담금: 줄마다 산정식과 근거를 함께 (결과서 인쇄용) */
function Money({ estimate: est }: { estimate: CaseEstimate }) {
  const Row = ({ l, strong }: { l: Line; strong?: boolean }) => (
    <tr>
      <td>{strong ? <strong>{l.label}</strong> : l.label}
        <div className="small">{l.formula}</div>
        <div className="small muted">근거: {l.basis}</div>
      </td>
      <td className="num">{won(l.amount)}</td>
    </tr>
  );
  const Head = ({ t, v }: { t: string; v?: number }) => (
    <tr className="sheet-group"><td><strong>{t}</strong></td><td className="num">{v != null ? <strong>{won(v)}</strong> : null}</td></tr>
  );
  return (
    <table className="t sheet-t">
      <tbody>
        <Head t="이행강제금 1회분 (건축법 제80조)" v={est.penaltyPerRound.total} />
        {est.penaltyPerRound.items.flatMap((it) => it.lines.map((l, k) => <Row key={`${it.item.id}-${k}`} l={l} />))}
        <Head t="과태료 (특정건축물법 제9조)" v={est.fine.total} />
        {est.fine.lines.map((l, k) => <Row key={`f${k}`} l={l} />)}
        <Head t="취득세·지방교육세·농어촌특별세" v={est.tax.total} />
        {est.tax.lines.map((l, k) => <Row key={`t${k}`} l={l} />)}
        <Head t="부설주차장 (특정건축물법 제7조)" v={est.parking.cost} />
        {est.parking.lines.map((l, k) => <Row key={`p${k}`} l={l} />)}
        {est.unpaidPenalties > 0 && <Head t="체납 이행강제금 (제6조 제1항 제4호)" v={est.unpaidPenalties} />}
        <tr><td><strong>합계</strong> <span className="small muted">과태료 + 취득세 등{est.parking.cost ? " + 주차장" : ""}{est.unpaidPenalties ? " + 체납" : ""}</span></td><td className="num"><strong>{won(est.total)}</strong></td></tr>
      </tbody>
    </table>
  );
}

/* ───────────── 신고서 작성 자료 ───────────── */
export function ReportDraft({ form, meta, owner, reg, filedAt, seal }: {
  form: FormState; meta: DocMeta; owner: { name: string; phone: string; address: string | null } | null; reg: RegistryForms | null; filedAt: string | null; seal?: string | null;
}) {
  const { vs, legal, added, total } = derive(form);
  const ymd = (s: string | null | undefined) => (s && /^\d{8}$/.test(s) ? `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6)}` : s ?? "");
  const blank = <span className="sheet-blank">현장 확인 후 기재</span>;
  // 신고서 작성 자료: 건축(건축물대장) 구조 이름으로
  const structure = form.std.structure
    ? (reg?.structure && taxStructureOptions(reg.structure).includes(form.std.structure) ? reg.structure : STRUCTURES[form.std.structure].building)
    : reg?.structure;
  return (
    <section className="card survey-sheet">
      <Head title="특정건축물 신고서 작성 자료" sub="(신고서 서식에 옮길 값)" meta={meta} />
      <p className="small muted" style={{ marginTop: 0 }}>신고서는 관할 시·군·구청이 정한 서식으로 제출합니다. 아래 값은 저장된 현장조사·건축물대장에서 가져온 것이며, 빈칸은 현장에서 확인해 채웁니다.</p>
      <h3>신고인 (건축주)</h3>
      <dl className="kv">
        <dt>성명</dt><dd>{owner?.name || blank}</dd>
        <dt>연락처</dt><dd>{owner?.phone || blank}</dd>
        <dt>주소</dt><dd>{owner?.address || blank}</dd>
      </dl>
      <h3>대지</h3>
      <dl className="kv">
        <dt>대지 위치</dt><dd>{compactSiteAddress(meta.address)}</dd>
        <dt>대지면적</dt><dd>{reg?.siteArea != null ? area(reg.siteArea) : blank}</dd>
        <dt>지역·지구</dt><dd>{reg?.zoneText || blank}</dd>
        <dt>적용 제외 구역</dt><dd>{form.zones.length ? form.zones.map((z) => ZONE_LABEL[z.zone]).join(", ") : "해당 없음"}</dd>
        <dt>접한 도로 폭</dt><dd>{form.road ? `${form.road}m` : blank}</dd>
      </dl>
      <h3>건축물</h3>
      <dl className="kv">
        <dt>유형 · 주용도</dt><dd>{form.buildingType ? TYPE_LABEL[form.buildingType] : "-"}{reg?.mainPurpose ? ` (대장: ${reg.mainPurpose})` : ""}</dd>
        <dt>구조</dt><dd>{structure || blank}</dd>
        <dt>층수</dt><dd>{reg?.floors || blank}</dd>
        <dt>사용승인일 (적법 부분)</dt><dd>{ymd(reg?.useApprovalDate) || blank}</dd>
        <dt>세대 · 가구 · 호</dt><dd>{reg ? [reg.households, reg.families, reg.units].map((x) => x ?? "-").join(" · ") : blank}</dd>
        <dt>연면적</dt><dd>대장 {area(legal)} + 위반 {area(added)} = <strong>{area(total)}</strong></dd>
        <dt>주차대수 (대장)</dt><dd>{reg?.parkingSpaces != null ? `${reg.parkingSpaces}대` : blank}</dd>
      </dl>
      <h3>위반(신고) 내용</h3>
      <table className="t sheet-t">
        <thead><tr><th>위치·내용</th><th>종류</th><th className="num">면적</th><th>구조</th><th>시기</th></tr></thead>
        <tbody>
          {vs.map((v, i) => (
            <tr key={v.id}>
              <td>{v.label.trim() || `위반 ${i + 1}`}{v.unit ? ` (${v.unit})` : ""}</td>
              <td>{KIND_LABEL[v.kind].replace(/ \(.*\)$/, "")}</td>
              <td className="num">{area(v.a)}</td>
              <td>{v.structure ? STRUCTURES[v.structure].building : structure || "-"}</td>
              <td>{v.builtYear ? `${v.builtYear}년` : "2023.12.31 이전"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="kv">
        <dt>2023.12.31 이전 완공</dt><dd>{form.completed === "yes" ? "예 (증빙 첨부)" : form.completed === "no" ? "아니오" : "확인 필요"}</dd>
        {filedAt && <><dt>신고 접수일</dt><dd>{filedAt}</dd></>}
      </dl>
      <SignLine label="작성 건축사" seal={seal} />
    </section>
  );
}

/* ───────────── 심의도서 목록 ───────────── */
const REVIEW_DOCS: { key: string; title: string; kinds: string[]; when?: (f: FormState) => boolean; note?: string }[] = [
  { key: "report", title: "특정건축물 신고서", kinds: ["report_form"] },
  { key: "survey", title: "현장조사서", kinds: ["survey_form"] },
  { key: "site", title: "배치도", kinds: ["site_map"] },
  { key: "plan", title: "평면도 (위반 부분 표시)", kinds: ["floor_plan"] },
  { key: "section", title: "단면도·입면도", kinds: ["section_plan"] },
  { key: "photo", title: "현장 사진", kinds: ["site_photo"] },
  { key: "evidence", title: "2023.12.31 이전 완공 증빙 (항공사진·로드뷰·전입 기록 등)", kinds: ["roadview_evidence"] },
  { key: "land", title: "대지 사용 권리 서류 (대지 소유자가 다를 때)", kinds: ["land_right"], when: (f) => f.landRight !== "owned" },
  { key: "fire", title: "피난·방화·소방 기준 확인 자료 (근린생활시설을 주택으로 쓸 때)", kinds: ["other"], when: (f) => f.nfHousing },
  { key: "parking", title: "부설주차장 설치 계획 또는 설치비 납부 자료", kinds: ["other"], when: (f) => f.unitIncrease || f.nfHousing },
  { key: "paid", title: "이행강제금 납부 확인 (체납이 있으면 완납 증명)", kinds: ["other"], when: (f) => (num(f.priorCount) || 0) > 0 || f.unpaid === "yes" },
];

export function ReviewDocs({ form, files, meta, seal }: { form: FormState; files: { kind: string; file_name: string }[]; meta: DocMeta; seal?: string | null }) {
  const rows = REVIEW_DOCS.filter((d) => !d.when || d.when(form));
  return (
    <section className="card survey-sheet">
      <Head title="건축위원회 심의도서 목록" meta={meta} />
      <p className="small muted" style={{ marginTop: 0 }}>일반적인 제출 목록입니다. 관할 시·군·구청 안내에 따라 더하거나 뺍니다. 「올린 파일」은 이 사건의 「도면·사진」에 올린 파일입니다.</p>
      <table className="t sheet-t">
        <thead><tr><th style={{ width: 28 }}></th><th>도서</th><th>올린 파일</th><th style={{ width: 60 }}>확인</th></tr></thead>
        <tbody>
          {rows.map((d, i) => {
            const got = d.kinds.includes("other") ? [] : files.filter((f) => d.kinds.includes(f.kind));
            return (
              <tr key={d.key}>
                <td>{i + 1}</td>
                <td>{d.title}</td>
                <td>{got.length ? <><span className="pill ok">{got.length}개</span> <span className="small muted">{got.map((f) => f.file_name).join(", ")}</span></> : <span className="pill warn">없음</span>}</td>
                <td className="sheet-box">☐</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <SignLine label="확인 건축사" seal={seal} />
    </section>
  );
}

/* ───────────── 양성화 검토 체크리스트 ───────────── */
export function Checklist({ form, eligibility, estimate, meta, seal, checks }: { form: FormState; eligibility: EligibilityResult | null; estimate: CaseEstimate | null; meta: DocMeta; seal?: string | null; checks: ReturnType<typeof useCheckPicks> }) {
  const { total } = derive(form);
  const pill = (v: string) => <span className={`pill ${v === "eligible" ? "ok" : v === "ineligible" ? "bad" : "warn"}`} style={{ marginLeft: 0 }}>{v === "eligible" ? "충족" : v === "ineligible" ? "부적합" : "확인 필요"}</span>;
  let n = 1;
  return (
    <section className="card survey-sheet">
      <Head title="양성화 검토 체크리스트" meta={meta} />
      <dl className="kv">
        <dt>유형</dt><dd>{form.buildingType ? TYPE_LABEL[form.buildingType] : "-"} · 위반 포함 연면적 {area(total)}</dd>
        <dt>판정</dt><dd>{eligibility ? VERDICT_TEXT[eligibility.verdict].big : "현장조사 저장 전"}</dd>
        {estimate && <><dt>예상 법정 비용</dt><dd>{won(estimate.total)} (과태료 {won(estimate.fine.total)} · 세금 {won(estimate.tax.total)})</dd></>}
      </dl>
      {eligibility && eligibility.findings.length > 0 && (
        <>
          <h3>{n++}. 자동 판정 항목 (입력값 기준)</h3>
          <table className="t sheet-t">
            <tbody>
              {eligibility.findings.map((f) => (
                <tr key={f.code}><td style={{ width: 86 }}>{pill(f.verdict)}</td><td>{f.message}<div className="small muted">{f.basis}</div></td><td className="sheet-box">☐</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <h3>{n++}. 현장조사 항목 <span className="small muted">— 현장조사서 「조사 사항」에 그대로 들어갑니다</span></h3>
      <SurveyCheckTable form={form} {...checks} />
      <h3>{n++}. 건축사 확인 항목</h3>
      <ManualCheckTable {...checks} />
      {eligibility && eligibility.conditions.length > 0 && (
        <><h3>승인 조건</h3><ul>{eligibility.conditions.map((c) => <li key={c}>{c}</li>)}</ul></>
      )}
      <SignLine label="검토 건축사" seal={seal} extra={<> &nbsp; 검토일 {today()}</>} />
    </section>
  );
}

/* ───────────── 사건 화면의 「단계별 결과물」 ───────────── */
export type DocKind = "survey" | "reportForm" | "surveyForm" | "review" | "checklist";

export function printOnlySheet() {
  document.body.classList.add("print-sheet");
  const off = () => { document.body.classList.remove("print-sheet"); window.removeEventListener("afterprint", off); };
  window.addEventListener("afterprint", off);
  window.print();
}

export function CaseDocuments({ caseId, form, eligibility, estimate, meta, owner, files, filedAt, loadRegistry, loadOffice, loadPhotos, seal }: {
  form: FormState | null; eligibility: EligibilityResult | null; estimate: CaseEstimate | null; meta: DocMeta;
  owner: { name: string; phone: string; address: string | null } | null; files: { kind: string; file_name: string }[]; filedAt: string | null;
  loadRegistry: () => Promise<RegistryForms | null>; seal?: string | null;
  caseId: string; loadOffice: () => Promise<OfficeInfo | null>; loadPhotos: () => Promise<{ url: string; name: string }[]>;
}) {
  const [office, setOffice] = useState<OfficeInfo | null | undefined>(undefined);
  const [photos, setPhotos] = useState<{ url: string; name: string }[]>([]);
  const [openKind, setOpenKind] = useState<DocKind | null>(null);
  const store = usePaperStore(`paper-${caseId}-${openKind ?? "none"}`);
  const checks = useCheckPicks(caseId);
  const [open, setOpen] = useState<DocKind | null>(null);
  const [stamp, setStamp] = useState(true);
  const useSeal = stamp && seal ? seal : null;
  const [reg, setReg] = useState<RegistryForms | null | undefined>(undefined);
  const [regErr, setRegErr] = useState("");
  const saved = !!(form && (eligibility || estimate));
  const confirmedAll = !!form && SURVEY_STEPS.slice(0, 4).every((x) => form.confirmed[x.key]);
  const reviewRows = form ? REVIEW_DOCS.filter((d) => !d.when || d.when(form)) : [];
  const reviewGot = reviewRows.filter((d) => !d.kinds.includes("other") && files.some((f) => d.kinds.includes(f.kind))).length;
  async function show(k: DocKind) {
    const next = open === k ? null : k;
    setOpen(next); setOpenKind(next);
    if ((k === "reportForm" || k === "surveyForm") && reg === undefined) {
      try { setReg(await loadRegistry()); } catch (e) { setReg(null); setRegErr((e as Error).message); }
    }
    if ((k === "reportForm" || k === "surveyForm") && office === undefined) {
      loadOffice().then(setOffice).catch(() => setOffice(null));
      loadPhotos().then(setPhotos).catch(() => setPhotos([]));
    }
  }
  const rows: { k: DocKind; title: string; stage: string; status: React.ReactNode; ok: boolean }[] = [
    { k: "checklist", title: "양성화 검토 체크리스트", stage: "현장조사 전후", ok: !!form, status: form ? (eligibility ? "판정 반영" : "입력값 기준") : "현장조사 입력 전" },
    { k: "surveyForm", title: "특정건축물 현장조사서", stage: "현장조사 · 별지 제2호서식", ok: saved, status: saved ? (confirmedAll ? "작성 가능 · 단계별 확인 완료" : "작성 가능 · 확인 안 한 단계 있음") : "현장조사 저장 후" },
    { k: "reportForm", title: "특정건축물 신고서", stage: "시·군·구청 신고 · 별지 제1호서식", ok: saved, status: filedAt ? `신고 ${filedAt}` : saved ? "작성 가능" : "현장조사 저장 후" },
    { k: "survey", title: "부담금 산정 내역", stage: "현장조사 (시가표준액·과태료·세금)", ok: saved, status: saved ? "저장됨" : "아직 저장 안 함" },
    { k: "review", title: "심의도서 목록", stage: "건축위원회 심의", ok: !!form, status: form ? `${reviewGot}/${reviewRows.filter((d) => !d.kinds.includes("other")).length}종 올림` : "현장조사 입력 전" },
  ];
  return (
    <>
      <section className="card no-print">
        <h2>단계별 결과물</h2>
        <p className="sub">저장된 현장조사와 올린 파일로 만듭니다. 「보기」를 누르면 아래에 열리고, 인쇄하면 그 문서만 나옵니다.</p>
        <table className="t docs-t">
          <tbody>
            {rows.map((r) => (
              <tr key={r.k}>
                <td><strong>{r.title}</strong><div className="small muted">{r.stage}</div></td>
                <td><span className={`pill ${r.ok ? "ok" : ""}`} style={{ marginLeft: 0 }}>{r.status}</span></td>
                <td className="num"><button className={`btn small ${open === r.k ? "" : "ghost"}`} disabled={!form} onClick={() => show(r.k)}>{open === r.k ? "닫기" : "보기"}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {open && form && (
        <>
          <div className="actions no-print" style={{ justifyContent: "flex-start", margin: "0 0 10px" }}>
            <button className="btn" onClick={printOnlySheet}>인쇄 / PDF 저장</button>
            <button className="btn ghost" onClick={() => setOpen(null)}>닫기</button>
            {seal ? <label className="check" style={{ margin: 0 }}><input type="checkbox" checked={stamp} onChange={(e) => setStamp(e.target.checked)} />도장·서명 넣기</label>
              : <span className="small muted">도장·서명은 「건축사 → 사무소 정보」에서 등록합니다</span>}
            {(open === "reportForm" || open === "surveyForm") && reg === undefined && <span className="small muted">건축물대장 불러오는 중…</span>}
            {(open === "reportForm" || open === "surveyForm") && regErr && <span className="small muted">대장을 불러오지 못해 빈칸으로 둡니다 ({regErr})</span>}
            {(open === "reportForm" || open === "surveyForm") && store.edited > 0 && (
              <button className="btn small ghost" onClick={() => { if (window.confirm("이 서식에서 직접 고친 칸을 모두 지우고 자동 값으로 되돌립니다.")) store.reset(); }}>고친 칸 {store.edited}개 되돌리기</button>
            )}
          </div>
          {open === "survey" && <SurveySheet form={form} eligibility={eligibility} estimate={estimate} meta={meta} seal={useSeal} />}
          {(open === "reportForm" || open === "surveyForm") && (
            <div className="survey-sheet statutory-host">
              <PaperProvider paper={store.paper}>
                {(() => {
                  const sd = { caseId, form, meta, owner, reg: reg ?? null, office: office ?? null, filedAt, estimate, eligibility, photos, seal: useSeal, cells: checkCells(checks.picks, form) };
                  return open === "reportForm" ? <ReportForm {...sd} /> : <SurveyForm {...sd} />;
                })()}
              </PaperProvider>
            </div>
          )}
          {open === "review" && <ReviewDocs form={form} files={files} meta={meta} seal={useSeal} />}
          {open === "checklist" && <Checklist form={form} eligibility={eligibility} estimate={estimate} meta={meta} seal={useSeal} checks={checks} />}
        </>
      )}
    </>
  );
}
