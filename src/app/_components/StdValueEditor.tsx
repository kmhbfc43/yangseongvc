"use client";
/**
 * 시가표준액 지수표 입력 (건축사용).
 * 요소마다 「텍스트(구조·용도·공시지가·연도)」를 고르면 지수가 표에서 자동으로 바뀌고,
 * 오른쪽 칸에 지수를 직접 넣으면 그 값이 우선합니다. 비우면 다시 표 값.
 */
import { basePriceFor, stdBreakdown, type IndexOverrides, type StdBreakdown } from "@/domain/fees";
import { ADJUST_KEYS, ADJUSTMENTS, adjustmentRate, STRUCTURES, taxStructureOptions, USAGE_GROUP_LABEL, USAGE_KEYS, USAGES, type AdjustKey, type StructureKey, type UsageGroup, type UsageKey } from "@/domain/stdValueTables";
import type { StdForm, Violation } from "./selfCheckForm";

const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/,/g, "")));
const pos = (s: string) => { const x = num(s); return Number.isFinite(x) && x > 0 ? x : undefined; };
const year = (s: string) => { const x = Math.round(num(s)); return x >= 1900 && x <= 2100 ? x : null; };
const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const STRUCT_KEYS = Object.keys(STRUCTURES) as StructureKey[];
const GROUPS = Object.keys(USAGE_GROUP_LABEL) as UsageGroup[];

/** 구조 고르기: 과세 분류(별표 4, 계산용) 이름 · 지수, 괄호에 건축물대장 구조 이름 */
export function StructOptions() {
  return <>{STRUCT_KEYS.map((k) => (
    <option key={k} value={k}>{STRUCTURES[k].label} · {STRUCTURES[k].index}{STRUCTURES[k].building !== STRUCTURES[k].label.replace(/조$/, "구조") ? ` (건축: ${STRUCTURES[k].building})` : ""}</option>
  ))}</>;
}

/** 대장 구조 이름이 과세 분류 여럿에 걸리면 (예: 경량철골구조) 후보를 눌러 고르게 */
function RegisterStructHint({ text, value, onPick }: { text: string; value: StructureKey | ""; onPick: (k: StructureKey) => void }) {
  const opts = taxStructureOptions(text);
  if (opts.length <= 1) return <small>건축물대장: {text}</small>;
  return (
    <small className="sv-cands">건축물대장 「{text}」 — 과세 분류는 현장에서 확인해 고르세요:{" "}
      {opts.map((k) => (
        <button key={k} type="button" className={`btn link small${value === k ? " on" : ""}`} onClick={() => onPick(k)}>{STRUCTURES[k].label} {STRUCTURES[k].index}</button>
      ))}
    </small>
  );
}
const pct = (r: number) => `${r > 0 ? "+" : "−"}${Math.round(Math.abs(r) * 100)}%`;

/** 용도 고르기: 주거용·상업용·공업용·농수산용 묶음, 훈령 별표 5 행 번호와 지수 */
export function UsageOptions() {
  return <>{GROUPS.map((g) => (
    <optgroup key={g} label={USAGE_GROUP_LABEL[g]}>
      {USAGE_KEYS.filter((k) => USAGES[k].group === g).map((k) => <option key={k} value={k}>{USAGES[k].label} · {USAGES[k].index}</option>)}
    </optgroup>
  ))}</>;
}

/** 가감산율: 직접 넣은 값이 있으면 그 값, 없으면 고른 별표 8 항목의 합 */
export const stdAdjustment = (std: StdForm): number | undefined => pos(std.adjustment) ?? (std.adjKeys.length ? adjustmentRate(std.adjKeys) : undefined);

/** 구조를 모르면 철근콘크리트조로 계산 (화면에 표시) */
export const stdStructure = (std: StdForm): StructureKey => std.structure || "rc";
export const stdUsage = (std: StdForm, fallback: UsageKey): UsageKey => std.usage || fallback;

export function stdOverrides(std: StdForm): IndexOverrides | undefined {
  const o: IndexOverrides = { structure: pos(std.ov.structure), usage: pos(std.ov.usage), location: pos(std.ov.location), residual: pos(std.ov.residual) };
  if (o.residual != null && o.residual > 1) o.residual = undefined;
  return Object.values(o).some((x) => x != null) ? o : undefined;
}

/** 계산 엔진에 넘길 건물 전체 입력 (mode "computed") */
export function stdPayload(std: StdForm, usageFallback: UsageKey) {
  const ov = stdOverrides(std);
  const adj = stdAdjustment(std);
  const keys = pos(std.adjustment) == null && std.adjKeys.length ? std.adjKeys : null;
  return {
    mode: "computed" as const,
    structure: stdStructure(std),
    usage: stdUsage(std, usageFallback),
    landPricePerSqm: pos(std.landPrice) != null ? Math.round(pos(std.landPrice)!) : null,
    ...(pos(std.landPrice) != null && year(std.landPriceYear ?? "") != null ? { landPriceYear: year(std.landPriceYear ?? "") } : {}),
    builtYear: year(std.builtYear),
    ...(adj != null && adj !== 1 ? { adjustment: adj } : {}),
    ...(keys ? { adjustKeys: keys } : {}),
    ...(ov ? { overrides: ov } : {}),
  };
}

/** 위반 항목별 구조·연도·직접 수정 지수 (비어 있으면 건물과 같음) */
export function itemStdPayload(v: Violation) {
  const s = pos(v.ov.structure);
  const r = pos(v.ov.residual);
  const ov = { ...(s != null ? { structure: s } : {}), ...(r != null && r <= 1 ? { residual: r } : {}) };
  return {
    ...(v.structure ? { structure: v.structure } : {}),
    ...(year(v.builtYear) != null ? { builtYear: year(v.builtYear) } : {}),
    ...(v.usage ? { usage: v.usage } : {}),
    ...(Object.keys(ov).length ? { overrides: ov } : {}),
  };
}

/** 화면 미리보기용 계산 (서버와 같은 함수) */
export function liveBreakdown(std: StdForm, usageFallback: UsageKey, asOfDate: string, item?: Violation): StdBreakdown {
  const p = stdPayload(std, usageFallback);
  if (!item) { const { base, year: y } = basePriceFor(asOfDate || null, USAGES[p.usage].group); return stdBreakdown({ base, year: y, ...p }); }
  const it = itemStdPayload(item);
  const bo = p.overrides ?? {};
  const usage = it.usage ?? p.usage;
  const { base, year: y } = basePriceFor(asOfDate || null, USAGES[usage].group);
  return stdBreakdown({
    base, year: y, structure: it.structure ?? p.structure, usage, landPricePerSqm: p.landPricePerSqm,
    // 용도가 다른 부분에는 건물의 가감을 적용하지 않음 (서버와 같게)
    ...(it.usage && it.usage !== p.usage ? {} : { adjustment: p.adjustment, adjustKeys: p.adjustKeys }),
    builtYear: it.builtYear ?? p.builtYear,
    overrides: {
      usage: it.usage && it.usage !== p.usage ? undefined : bo.usage, location: bo.location,
      structure: it.overrides?.structure ?? (it.structure ? undefined : bo.structure),
      residual: it.overrides?.residual ?? (it.structure || it.builtYear != null ? undefined : bo.residual),
    },
    label: item.label || "위반 부분",
  });
}

/** 항목에 건물과 다른 구조·연도·지수가 있는지 */
export const itemHasOwn = (v: Violation) => !!(v.structure || v.usage || v.builtYear.trim() || v.ov.structure.trim() || v.ov.residual.trim());

function IndexCell({ table, value, onChange, max, label }: { table: number; value: string; onChange: (v: string) => void; max?: number; label: string }) {
  const over = pos(value) != null && pos(value) !== table;
  return (
    <span className={`sv-idx${over ? " over" : ""}`}>
      <span className="sv-table" title="표 지수">{table}</span>
      <input type="number" inputMode="decimal" step="0.01" min={0} max={max} value={value} placeholder="수정" aria-label={`${label} 지수 직접 입력`}
        onChange={(e) => onChange(e.target.value)} />
      {over && <button type="button" className="btn link small" onClick={() => onChange("")}>표 값</button>}
    </span>
  );
}

/** 건물 전체: 기준액 · 구조 · 용도 · 위치 · 연도 · 가감 */
export function StdEditor({ std, setStd, asOfDate, usageFallback, registerStructure, registerPurpose, suggestAdjust }: {
  std: StdForm; setStd: (s: StdForm) => void; asOfDate: string; usageFallback: UsageKey; registerStructure?: string | null;
  /** 건축물대장 주용도 (용도 칸 아래에 보여 줌) */
  registerPurpose?: string | null;
  /** 건물 정보로 해당할 수 있는 가감 항목 (예: 단독주택 연면적 72㎡ → 60~85㎡ 감산) */
  suggestAdjust?: { key: AdjustKey; why: string } | null;
}) {
  const b = liveBreakdown(std, usageFallback, asOfDate);
  const f = Object.fromEntries(b.factors.map((x) => [x.key, x]));
  const set = (patch: Partial<StdForm>) => setStd({ ...std, ...patch });
  const setOv = (k: keyof StdForm["ov"]) => (v: string) => setStd({ ...std, ov: { ...std.ov, [k]: v } });
  return (
    <div className="sv">
      <div className="sv-head"><span>항목</span><span>내용</span><span>표 지수 · 직접 수정</span></div>
      <div className="sv-row">
        <span className="sv-name">기준액</span>
        <span className="sv-text">{f.base!.text}</span>
        <span className="sv-idx"><strong>{won(b.base)}/㎡</strong></span>
      </div>
      <div className="sv-row">
        <span className="sv-name">구조</span>
        <span className="sv-text">
          <select value={std.structure} onChange={(e) => set({ structure: e.target.value as StructureKey | "" })} aria-label="구조">
            <option value="">모름 (철근콘크리트조로 계산)</option>
            <StructOptions />
          </select>
          {std.structure && <small>서류(신고서·현장조사서)에는 「{STRUCTURES[std.structure].building}」</small>}
          {registerStructure && <RegisterStructHint text={registerStructure} value={std.structure} onPick={(k) => set({ structure: k })} />}
        </span>
        <IndexCell label="구조" table={f.structure!.table} value={std.ov.structure} onChange={setOv("structure")} />
      </div>
      <div className="sv-row">
        <span className="sv-name">용도</span>
        <span className="sv-text">
          <select value={std.usage} onChange={(e) => set({ usage: e.target.value as UsageKey | "" })} aria-label="용도">
            <option value="">{USAGES[usageFallback].label} (건물 유형 기준)</option>
            <UsageOptions />
          </select>
          <small>별표 5 {USAGES[stdUsage(std, usageFallback)].row}{registerPurpose ? ` · 건축물대장: ${registerPurpose}` : ""}</small>
          {USAGES[stdUsage(std, usageFallback)].note && <small className="sv-note">{USAGES[stdUsage(std, usageFallback)].note}</small>}
        </span>
        <IndexCell label="용도" table={f.usage!.table} value={std.ov.usage} onChange={setOv("usage")} />
      </div>
      <div className="sv-row">
        <span className="sv-name">위치</span>
        <span className="sv-text">
          <span className="sv-inline"><input type="number" inputMode="numeric" min={0} step={1000} value={std.landPrice} placeholder="개별공시지가" aria-label="㎡당 개별공시지가"
            onChange={(e) => set({ landPrice: e.target.value, landPriceYear: "" })} /> 원/㎡{std.landPriceYear ? ` (${std.landPriceYear}년 공시)` : ""}</span>
          <small>{f.location!.text}</small>
        </span>
        <IndexCell label="위치" table={f.location!.table} value={std.ov.location} onChange={setOv("location")} />
      </div>
      <div className="sv-row">
        <span className="sv-name">연도</span>
        <span className="sv-text">
          <span className="sv-inline"><input type="number" inputMode="numeric" min={1900} max={2100} value={std.builtYear} placeholder="사용승인 연도" aria-label="신축(사용승인) 연도"
            onChange={(e) => set({ builtYear: e.target.value })} /> 년 신축</span>
          <small>{f.residual!.text} · 잔가율</small>
        </span>
        <IndexCell label="잔가율" table={f.residual!.table} value={std.ov.residual} onChange={setOv("residual")} max={1} />
      </div>
      <div className="sv-row">
        <span className="sv-name">가감</span>
        <span className="sv-text">
          <details className="sv-adj" open={std.adjKeys.length > 0 || !!suggestAdjust}>
            <summary>{std.adjKeys.length ? std.adjKeys.map((k) => `${ADJUSTMENTS[k].label} ${pct(ADJUSTMENTS[k].rate)}`).join(", ") : "해당 없음 — 별표 8 가감 항목 보기"}</summary>
            {suggestAdjust && !std.adjKeys.includes(suggestAdjust.key) && (
              <p className="sv-suggest">{suggestAdjust.why} → <button type="button" className="btn link small" onClick={() => set({ adjKeys: [...std.adjKeys, suggestAdjust.key] })}>{ADJUSTMENTS[suggestAdjust.key].label} {pct(ADJUSTMENTS[suggestAdjust.key].rate)} 적용</button></p>
            )}
            {ADJUST_KEYS.map((k) => (
              <label key={k} className="sv-check">
                <input type="checkbox" checked={std.adjKeys.includes(k)}
                  onChange={(e) => set({ adjKeys: e.target.checked ? [...std.adjKeys, k] : std.adjKeys.filter((x) => x !== k) })} />
                <span>{ADJUSTMENTS[k].label} <b>{pct(ADJUSTMENTS[k].rate)}</b>{ADJUSTMENTS[k].note && <small> {ADJUSTMENTS[k].note}</small>}</span>
              </label>
            ))}
            <small>둘 이상이면 증감률을 더합니다. 목록에 없는 가산·감산은 오른쪽 칸에 가감산율을 직접 넣으세요.</small>
          </details>
        </span>
        <IndexCell label="가감산율" table={std.adjKeys.length ? adjustmentRate(std.adjKeys) : 1} value={std.adjustment} onChange={(v) => set({ adjustment: v })} />
      </div>
      <div className="sv-total">
        <span>1㎡당 시가표준액</span><strong>{won(b.perSqm)}</strong>
        <small>{b.factors.map((x) => (x.key === "base" ? x.index.toLocaleString("ko-KR") : `${x.index}${x.overridden ? "*" : ""}`)).join(" × ")} (천원 미만 절사){b.factors.some((x) => x.overridden) ? " · *직접 수정" : ""}</small>
      </div>
      {b.warnings.length > 0 && <p className="small muted" style={{ margin: "6px 0 0" }}>{b.warnings.join(" ")}</p>}
    </div>
  );
}

/** 위반 항목 하나: 구조·증축 연도 (비우면 건물과 같음) → 이 부분 ㎡당 값 × 면적 */
export function ItemStd({ v, std, usageFallback, asOfDate, onChange }: {
  v: Violation; std: StdForm; usageFallback: UsageKey; asOfDate: string; onChange: (p: Partial<Violation>) => void;
}) {
  const b = liveBreakdown(std, usageFallback, asOfDate, v);
  const area = Math.max(0, num(v.area) || 0);
  const s = b.factors.find((x) => x.key === "structure")!;
  const r = b.factors.find((x) => x.key === "residual")!;
  const u = b.factors.find((x) => x.key === "usage")!;
  return (
    <div className="sv-item">
      <div className="grid2">
        <label className="f"><span>이 부분 구조</span>
          <select value={v.structure} onChange={(e) => onChange({ structure: e.target.value as StructureKey | "" })}>
            <option value="">건물과 같음 ({STRUCTURES[stdStructure(std)].label})</option>
            <StructOptions />
          </select>
        </label>
        <label className="f"><span>이 부분 용도</span>
          <select value={v.usage} onChange={(e) => onChange({ usage: e.target.value as UsageKey | "" })}>
            <option value="">건물과 같음 ({USAGES[stdUsage(std, usageFallback)].label})</option>
            <UsageOptions />
          </select>
        </label>
        <label className="f"><span>이 부분 지은(증축) 연도</span>
          <input type="number" inputMode="numeric" min={1900} max={2100} value={v.builtYear} placeholder={std.builtYear ? `건물과 같음 (${std.builtYear})` : "예: 2019"}
            onChange={(e) => onChange({ builtYear: e.target.value })} />
        </label>
      </div>
      <p className="sv-item-line">
        구조 {s.index}{s.overridden ? "*" : ""} ({s.text}){v.usage ? <> · 용도 {u.index} ({u.text}, 기준액 {won(b.base)})</> : null} · 잔가율 {r.index}{r.overridden ? "*" : ""} ({r.text})
        <br /><strong>㎡당 {won(b.perSqm)}</strong>{area > 0 && <> × {area.toLocaleString("ko-KR")}㎡ = <strong>{won(b.perSqm * area)}</strong></>}
      </p>
      <details className="sv-more">
        <summary>이 부분 지수 직접 수정</summary>
        <div className="grid2">
          <label className="f"><span>구조지수</span><input type="number" step="0.01" min={0} value={v.ov.structure} placeholder={String(s.table)} onChange={(e) => onChange({ ov: { ...v.ov, structure: e.target.value } })} /></label>
          <label className="f"><span>잔가율</span><input type="number" step="0.01" min={0} max={1} value={v.ov.residual} placeholder={String(r.table)} onChange={(e) => onChange({ ov: { ...v.ov, residual: e.target.value } })} /></label>
        </div>
      </details>
    </div>
  );
}
