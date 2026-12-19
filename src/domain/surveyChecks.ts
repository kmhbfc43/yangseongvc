/**
 * 현장조사서(시행령 별지 제2호) 「조사 사항」 칸의 미리 정한 문구.
 * 체크리스트에서 문구를 고르고 숫자만 고치면 현장조사서의 같은 칸이 채워집니다.
 * 문구는 대표 건축사가 고칠 수 있도록 여기 한곳에 모아 둡니다 (LEGAL_REVIEW H4).
 */
export type CheckResult = "ok" | "bad" | "cond" | "check";
export const RESULT_LABEL: Record<CheckResult, string> = { ok: "적합", bad: "부적합", cond: "단서 적용", check: "확인 필요" };

/** 문구 속 {key} 자리에 들어갈 숫자·글 */
export interface Slot { key: string; label: string; unit?: string; def?: string }
export interface Preset { id: string; result: CheckResult; text: string; /** 이 문구의 숫자 기본값 */ defs?: Record<string, string> }
export interface CheckItem {
  id: string;
  /** 현장조사서 칸 id (StatutoryForms의 F id) */
  cell: string;
  group: "대지 현황" | "건축물 현황";
  label: string;
  basis?: string;
  slots?: Slot[];
  presets: Preset[];
}

export const SURVEY_CHECKS: CheckItem[] = [
  {
    id: "safe", cell: "s.safe", group: "대지 현황", label: "대지의 안전", basis: "건축법 제40조",
    presets: [
      { id: "ok", result: "ok", text: "대지 안전에 지장 없음 (옹벽·석축·침수 우려 없음)" },
      { id: "wall", result: "check", text: "옹벽·석축 있음 — 균열·배부름 없음 확인" },
      { id: "bad", result: "bad", text: "옹벽·석축 균열 등 안전조치 필요" },
    ],
  },
  {
    id: "road", cell: "s.road", group: "대지 현황", label: "도로와의 관계", basis: "법 제6조 제1항 제2호 · 시행령 제7조 (4m 도로 30m·소화전 20m 이내 등)",
    slots: [{ key: "w", label: "도로 폭", unit: "m", def: "4" }, { key: "d", label: "소화전 직선거리", unit: "m", def: "19" }],
    presets: [
      { id: "ok", result: "ok", text: "전면도로 3m 이상 확보 — 적합 (도로 {w}m)", defs: { w: "4" } },
      { id: "cond", result: "cond", text: "전면도로 3m 미만 — 부적합 (도로 {w}m), 단서: 소화전으로부터 직선거리 {d}m", defs: { w: "2", d: "19" } },
      { id: "bad", result: "bad", text: "전면도로 3m 미만 — 부적합 (도로 {w}m)", defs: { w: "2" } },
    ],
  },
  {
    id: "roadLen", cell: "s.roadLen", group: "대지 현황", label: "3미터 이상 도로에 접하는 길이", basis: "건축법 제44조",
    slots: [{ key: "len", label: "접하는 길이", unit: "m", def: "2" }],
    presets: [
      { id: "ok", result: "ok", text: "{len}m 접함 (2m 이상) — 적합", defs: { len: "2" } },
      { id: "short", result: "bad", text: "{len}m 접함 (2m 미만)", defs: { len: "1.5" } },
      { id: "none", result: "bad", text: "3m 이상 도로에 접하지 않음" },
    ],
  },
  {
    id: "water", cell: "s.water", group: "대지 현황", label: "상수도시설 현황",
    presets: [
      { id: "ok", result: "ok", text: "상수도 공급 — 적합" },
      { id: "well", result: "ok", text: "지하수(관정) 사용" },
      { id: "none", result: "check", text: "상수도 미공급 — 급수 방법 확인 필요" },
    ],
  },
  {
    id: "sewer", cell: "s.sewer", group: "대지 현황", label: "하수도시설 현황",
    presets: [
      { id: "ok", result: "ok", text: "공공하수도 연결 — 적합" },
      { id: "septic", result: "ok", text: "개인하수처리시설(정화조) 설치" },
      { id: "check", result: "check", text: "오수 처리시설 확인 필요 (정화조 용량 등)" },
    ],
  },
  {
    id: "structSafe", cell: "s.structSafe", group: "건축물 현황", label: "구조안전", basis: "건축법 제48조",
    presets: [
      { id: "ok", result: "ok", text: "육안 점검 결과 균열·처짐 없음 — 지장 없음" },
      { id: "doc", result: "ok", text: "구조안전 확인서 첨부" },
      { id: "bad", result: "bad", text: "균열·처짐 등 보강 필요" },
    ],
  },
  {
    id: "fire", cell: "s.fire", group: "건축물 현황", label: "소방상 지장 유무", basis: "법 제6조 제1항 제3호",
    presets: [
      { id: "ok", result: "ok", text: "단독경보형 감지기·소화기 설치 — 지장 없음" },
      { id: "law", result: "ok", text: "「소방시설 설치 및 관리에 관한 법률」 제12조 준수 — 지장 없음" },
      { id: "bad", result: "bad", text: "소방시설 보완 필요 (감지기·소화기 설치)" },
    ],
  },
  {
    id: "hyg", cell: "s.hyg", group: "건축물 현황", label: "위생상 지장 유무",
    presets: [
      { id: "ok", result: "ok", text: "채광·환기·급배수 양호 — 지장 없음" },
      { id: "bad", result: "bad", text: "환기·배수 보완 필요" },
    ],
  },
  {
    id: "evac", cell: "s.evac", group: "건축물 현황", label: "피난상 지장 유무", basis: "건축법 제49조",
    presets: [
      { id: "ok", result: "ok", text: "피난 경로 확보 — 지장 없음" },
      { id: "bad", result: "bad", text: "피난 통로·계단 보완 필요" },
    ],
  },
  {
    id: "plan", cell: "s.plan", group: "건축물 현황", label: "도시계획상 지장 유무", basis: "법 제3조 제2항",
    presets: [
      { id: "ok", result: "ok", text: "적용 제외 구역 해당 없음 — 지장 없음" },
      { id: "check", result: "check", text: "적용 제외 구역 확인 필요 (토지이용계획확인원)" },
      { id: "bad", result: "bad", text: "도시·군계획시설 부지 등 적용 제외 구역에 해당" },
    ],
  },
];

/** 한 칸의 선택: 고른 문구, 숫자, 직접 쓴 문구 */
export interface CheckPick { preset?: string; vals?: Record<string, string>; text?: string; /** 건축사가 확인함 */ done?: boolean; note?: string }
export type CheckPicks = Record<string, CheckPick>;

export interface CheckCtx { roadWidthM?: number | null; hasZones?: boolean }

/**
 * 한 문구의 숫자 기본값: 문구 자체 기본값, 그리고 사건 입력(도로 폭 등)은 그 입력에 맞는 문구에만
 * (도로 2m인 사건의 「3m 이상 적합」 문구에 2m가 들어가지 않도록)
 */
export function presetDefaults(item: CheckItem, presetId: string | undefined, ctx: CheckCtx): Record<string, string> {
  const p = item.presets.find((x) => x.id === presetId);
  const out: Record<string, string> = { ...(p?.defs ?? {}) };
  if (item.id === "road" && presetId && suggestedPreset(item, ctx) === presetId && ctx.roadWidthM != null && ctx.roadWidthM > 0) out.w = String(ctx.roadWidthM);
  return out;
}

/** 입력으로 미리 고를 수 있는 문구 (건축사가 바꿀 수 있음) */
export function suggestedPreset(item: CheckItem, ctx: CheckCtx): string | undefined {
  if (item.id === "road" && ctx.roadWidthM != null && ctx.roadWidthM > 0) return ctx.roadWidthM >= 3 ? "ok" : "cond";
  if (item.id === "plan" && ctx.hasZones != null) return ctx.hasZones ? "check" : "ok";
  return undefined;
}

export function slotValue(item: CheckItem, key: string, pick: CheckPick | undefined, defaults?: Partial<Record<string, string>>): string {
  const v = pick?.vals?.[key];
  if (v != null && v.trim() !== "") return v.trim();
  return defaults?.[key] ?? item.slots?.find((s) => s.key === key)?.def ?? "";
}

/** 문구에 숫자를 채움 (고른 문구면 고친 숫자, 아니면 그 문구의 기본값) */
export function fillPreset(item: CheckItem, presetId: string, pick: CheckPick | undefined, ctx: CheckCtx = {}): string {
  const p = item.presets.find((x) => x.id === presetId);
  if (!p) return "";
  const own = pick?.preset === presetId ? pick : undefined;
  const defs = presetDefaults(item, presetId, ctx);
  return p.text.replace(/\{(\w+)\}/g, (_, k: string) => slotValue(item, k, own, defs) || "□");
}

/** 칸에 들어갈 문구. 직접 쓴 문구가 우선, 없으면 고른 문구에 숫자를 채움 */
export function checkText(item: CheckItem, pick: CheckPick | undefined, ctx: CheckCtx = {}): string {
  if (pick?.text != null && pick.text.trim() !== "") return pick.text.trim();
  return pick?.preset ? fillPreset(item, pick.preset, pick, ctx) : "";
}

export function checkResult(item: CheckItem, pick: CheckPick | undefined): CheckResult | null {
  return item.presets.find((x) => x.id === pick?.preset)?.result ?? null;
}
