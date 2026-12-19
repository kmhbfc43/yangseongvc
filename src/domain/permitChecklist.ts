/**
 * 「특정건축물 양성화 인허가 종합 검토 체크리스트」 (시·군·구청 검토 서식, 2026.12).
 * Ⅰ 적용 범위·제외(제3조) → Ⅱ 신고 단계(제6조·제7조) → Ⅲ 사용승인 단계(제6조).
 *
 * 항목·기준 문구는 서식을 그대로 옮기고, 숫자는 rules.ts에서 가져옵니다.
 * 사건 입력으로 고를 수 있는 칸은 미리 골라 두고(suggest), 건축사가 확인·변경합니다.
 */
import { RULES } from "./rules";

export type Part = "scope" | "report" | "approval";
export const PART_TITLE: Record<Part, string> = {
  scope: "Ⅰ. [공통] 적용 범위 및 적용 제외 대상 판단 (제3조)",
  report: "Ⅱ. [신고 단계] 증축 · 대수선 · 용도변경 (제6조·제7조)",
  approval: "Ⅲ. [사용승인 단계] 현장 실사, 건축위원회 심의 및 사용승인 (제6조)",
};
export const PART_PURPOSE: Record<Part, string> = {
  scope: "신청 건이 법 제3조의 대상 건축물(완공 시점·용도·규모)에 해당하고, 같은 조 제2항·제3항의 적용 제외 사유에 해당하지 않는지 1차 판정",
  report: "행위 구분(증축·대수선·용도변경)별로 건축·대지·피난·방화·주차·과태료 기준 충족 여부 심사",
  approval: `현장 실사로 신고서류와 일치하는지 점검하고 건축위원회 심의(신고일부터 ${RULES.reviewDays.value}일 이내) 후 사용승인서 교부`,
};

/** 행위 구분 */
export type Work = "extension" | "repair" | "useChange";
export const WORK_LABEL: Record<Work, string> = { extension: "1. 증축", repair: "2. 대수선", useChange: "3. 용도변경" };

export type Tone = "ok" | "bad" | "warn";
export interface Option { id: string; label: string; tone: Tone }

export interface PermitFacts {
  buildingType: "multi_unit" | "detached" | "multi_household" | "";
  completed: "yes" | "no" | "unknown";
  /** 주거용 면적 ÷ 연면적 (모르면 null) */
  residentialRatio: number | null;
  /** 면적 판정 (eligibility의 area 결과): ok / bad / partial(일부 세대만 초과) / unknown */
  areaVerdict: "ok" | "bad" | "partial" | "unknown";
  /** 적용 제외 구역: 입력 안 함(null), 해당 없음([]), 해당 구역 목록 */
  zones: { exceptionApplies: boolean }[] | null;
  landRight: "owned" | "consent" | "public_land_ok" | "none" | "unknown";
  roadWidthM: number | null;
  works: Record<Work, boolean>;
  /** 세대·가구·호수 증가 대수선 */
  unitIncrease: boolean;
  /** 근린생활시설을 주택으로 사용 (제3조 제1항 제3호) */
  nfHousing: boolean;
  parkingRequired: boolean;
  unpaid: "yes" | "no" | "unknown";
  /** 단독주택 면적 상한 (조례, 모르면 null) */
  detachedMax: number | null;
}

export interface PermitItem {
  id: string;
  part: Part;
  /** 구분 칸: 공통 / 1. 증축 / … */
  group: string;
  title: string;
  basis: string;
  criteria: (f: PermitFacts) => string[];
  options: Option[];
  /** 이 사건에 해당하는 항목인지 (없으면 항상) */
  applies?: (f: PermitFacts) => boolean;
  /** 입력으로 고를 수 있는 답 (없으면 건축사가 고름) */
  suggest?: (f: PermitFacts) => string | null;
}

const OK_BAD: Option[] = [{ id: "ok", label: "적합", tone: "ok" }, { id: "bad", label: "부적합", tone: "bad" }];
const OK_FIX: Option[] = [{ id: "ok", label: "적합", tone: "ok" }, { id: "fix", label: "보완", tone: "warn" }];
const OK_MISSING: Option[] = [{ id: "ok", label: "적합", tone: "ok" }, { id: "missing", label: "미비", tone: "bad" }];
const m2 = (n: number) => `${n}㎡`;
const fireTriggered = (f: PermitFacts) => f.unitIncrease || f.nfHousing;

export const PERMIT_ITEMS: PermitItem[] = [
  // ── Ⅰ. 적용 범위 ────────────────────────────────────────────────
  {
    id: "s.completion", part: "scope", group: "공통", title: "1. 완공 시점", basis: "제3조 제1항 본문",
    criteria: () => ["2023년 12월 31일 당시 사실상 완공된 주거용 특정건축물 여부", "증빙: 항공사진, 과세대장, 이행강제금 부과 내역 등"],
    options: OK_BAD,
    suggest: (f) => (f.completed === "yes" ? "ok" : f.completed === "no" ? "bad" : null),
  },
  {
    id: "s.ratio", part: "scope", group: "공통", title: "2. 주거용 비율", basis: "제2조 제1항 제2호",
    criteria: () => [`해당 건축물 연면적의 ${RULES.residentialRatioMin.value * 100}% 이상이 주거용인 건축물일 것`],
    options: OK_BAD,
    suggest: (f) => (f.residentialRatio == null ? null : f.residentialRatio >= RULES.residentialRatioMin.value ? "ok" : "bad"),
  },
  {
    id: "s.area", part: "scope", group: "공통", title: "3. 대상 용도 및 면적 (위반 부분 포함)", basis: "제3조 제1항 제1호~제3호",
    criteria: (f) => [
      `다세대주택: 세대당 전용면적 ${m2(RULES.multiUnitExclusiveAreaMax.value)} 이하 (주택법 제2조제6호 주거전용면적)`,
      `단독주택: 연면적 ${f.detachedMax ? `${m2(f.detachedMax)} 이하 (조례)` : `${m2(RULES.detachedFloorAreaMax.value)} 이하 (조례로 ${m2(RULES.detachedFloorAreaOrdinanceCeiling.value)}까지)`}`,
      `다가구주택: 연면적 ${m2(RULES.multiHouseholdFloorAreaMax.value)} 이하`,
      "근린생활시설 용도변경: 근생으로 허가받고 2023. 12. 31. 이전부터 사실상 주택으로 사용한 건",
    ],
    options: OK_BAD,
    suggest: (f) => (f.areaVerdict === "ok" ? "ok" : f.areaVerdict === "bad" ? "bad" : null),
  },
  {
    id: "s.zones", part: "scope", group: "공통", title: "4. 적용 제외 구역·부지", basis: "제3조 제2항 제1호~제8호",
    criteria: () => [
      "구역·부지 저촉 여부 확인 (저촉 시 양성화 불가)",
      "1) 도시·군계획시설 부지",
      "2) 개발제한구역 (지정 전 건축·대수선 건은 제외)",
      "3) 군사기지 및 군사시설 보호구역 (지정 전 건 및 국방부장관 결정 건 제외)",
      "4) 접도구역",
      "5) 도시개발구역·정비구역(재개발·재건축) (사업에 지장 없는 건 제외)",
      "6) 보전산지",
      "7) 상습재해구역 또는 환경정비구역 (대통령령 지정)",
    ],
    options: [{ id: "none", label: "해당 없음", tone: "ok" }, { id: "hit", label: "저촉(불가)", tone: "bad" }],
    // 예외 주장이 있는 구역은 근거 확인이 필요하므로 고르지 않음
    suggest: (f) => (f.zones == null ? null : f.zones.length === 0 ? "none" : f.zones.some((z) => z.exceptionApplies) ? null : "hit"),
  },
  {
    id: "s.prior", part: "scope", group: "공통", title: "5. 이력 기준 적용 제외", basis: "제3조 제3항",
    criteria: () => ["과거 「준공 미필 기존 건축물 정리에 관한 특별조치법」 또는 「특정건축물정리법」에 따라 사용승인을 받은 후 소유권 변동이 없는 건축물 여부 (해당 시 적용 제외)"],
    options: [{ id: "none", label: "해당 없음", tone: "ok" }, { id: "excluded", label: "적용 제외", tone: "bad" }],
  },

  // ── Ⅱ. 신고 단계 ────────────────────────────────────────────────
  {
    id: "r.land", part: "report", group: "공통", title: "대지 소유권·동의", basis: "제6조 제1항 제1호",
    criteria: () => [
      "자기 소유 대지 또는 국·공유지: 처분이 제한되지 않은 토지",
      "타인 소유 대지: 대지 사용 승낙서 첨부",
      "집합건물 공용부분 변경: 「집합건물법」 제15조제1항에 따른 결의(구분소유자 및 의결권 각 2/3 이상 동의) 증명",
    ],
    options: OK_FIX,
    suggest: (f) => (["owned", "consent", "public_land_ok"].includes(f.landRight) ? "ok" : "fix"),
  },
  {
    id: "r.road", part: "report", group: "공통", title: "도로 및 대지 관계", basis: "제6조 제1항 제2호 · 건축법 제44·46·47조",
    criteria: () => [
      `도로 너비 특례: 최소 너비 ${RULES.minRoadWidthM.value}m 이상 도로에 2m 이상 접할 것 (건축법 4m 규정 완화)`,
      "건축선 및 지정건축선 후퇴 위반 여부 확인",
      "※ 대통령령으로 소방에 지장이 없다고 인정되면 도로·건축선 기준 미적용 가능 — 소방서 협의 필수",
    ],
    options: OK_FIX,
    suggest: (f) => (f.roadWidthM == null ? null : f.roadWidthM >= RULES.minRoadWidthM.value ? "ok" : "fix"),
  },
  {
    id: "r.safety", part: "report", group: "공통", title: "구조·위생·방화·일조", basis: "제6조 제1항 제2호",
    criteria: () => ["구조 안전, 위생, 방화상 중대한 지장이 없을 것", "인근 주민의 일조권 향유, 도시계획사업 시행에 현저한 지장이 없을 것"],
    options: OK_FIX,
  },
  {
    id: "r.structure", part: "report", group: WORK_LABEL.extension, title: "구조 안전 확인", basis: "건축법 제48조",
    criteria: () => ["증축에 따른 하중 증대 및 안전성 검토", "건축구조기술사의 구조 안전 확인서 및 구조 계산서 첨부 여부 (5% 미만 등 경미한 사항은 건축사 가능)"],
    options: OK_FIX,
    applies: (f) => f.works.extension,
  },
  {
    id: "r.fire", part: "report", group: `${WORK_LABEL.repair} · ${WORK_LABEL.useChange}`, title: "피난·방화·소방 준수 (중요)", basis: "제6조 제1항 제3호 · 건축법 제49·50·52조 · 소방시설법 제12조",
    criteria: () => [
      "세대·가구·호수를 증가시키는 대수선 또는 근생을 주택으로 변경(제3조제1항제3호)한 경우 필수 준수:",
      "1) 경계벽 및 피난계단·통로: 건축법 제49조",
      "2) 건축물의 내화구조 및 방화벽: 건축법 제50조",
      "3) 마감재료(방화·불연재): 건축법 제52조",
      "4) 소방시설의 성능기준: 「소방시설 설치 및 관리에 관한 법률」 제12조",
    ],
    options: OK_FIX,
    applies: fireTriggered,
  },
  {
    id: "r.parking", part: "report", group: "1·2·3 공통", title: "부설주차장 설치", basis: "제7조 제1항~제3항 · 주차장법 제19조",
    criteria: () => [
      "일반 증축·용도변경·단순 대수선: 추가 부설주차장 설치 의무 면제 (제7조 제1항 본문)",
      "예외 (주차장 설치 또는 비용 납부 필수): 세대·가구·호수를 증가시키는 대수선, 근생을 주택으로 사용한 용도변경",
    ],
    options: [{ id: "exempt", label: "면제", tone: "ok" }, { id: "required", label: "설치·납부 대상", tone: "warn" }],
    suggest: (f) => (f.parkingRequired ? "required" : "exempt"),
  },
  {
    id: "r.fine", part: "report", group: "공통", title: "과태료 및 이행강제금", basis: "제6조 제1항 제4호 · 제9조 제1항·제2항",
    criteria: () => [
      `과태료 산정 (제9조): 부과 사실이 없으면 이행강제금 ${RULES.fineMultiplier.value}회분에 해당하는 과태료`,
      `${RULES.fineMultiplier.value}회 미만 부과 건: ${RULES.fineMultiplier.value}회분 금액 − 이미 납부한 이행강제금`,
      "※ 전세사기 피해자가 매수한 주택은 과태료 면제",
      "납부 조건: 과태료 및 이행강제금 완납 (1년 이내 납부 조건부 승인 가능)",
    ],
    options: [{ id: "paid", label: "완납", tone: "ok" }, { id: "conditional", label: "1년 조건부", tone: "warn" }],
  },

  // ── Ⅲ. 사용승인 단계 ────────────────────────────────────────────
  {
    id: "a.extension", part: "approval", group: WORK_LABEL.extension, title: "증축 현장", basis: "제4조제1항 · 제6조제1항",
    criteria: () => [`현장 증축 위치, 실측 면적, 도로 접도 너비(${RULES.minRoadWidthM.value}m 이상) 확인`, "구조 안전 확인서상의 보강 시공 여부 확인"],
    options: OK_MISSING,
    applies: (f) => f.works.extension,
  },
  {
    id: "a.repair", part: "approval", group: WORK_LABEL.repair, title: "경계벽 및 방화구조", basis: "제6조제1항제3호",
    criteria: () => ["세대 증가 대수선 건: 세대 간 경계벽(내화구조) 시공", "피난통로 확보 및 내장 마감재 불연성 확인"],
    options: OK_MISSING,
    applies: (f) => f.unitIncrease,
  },
  {
    id: "a.useChange", part: "approval", group: WORK_LABEL.useChange, title: "주택 용도", basis: "제3조제1항제3호 · 제6조제1항제3호",
    criteria: () => ["근생→주택 변경 건: 2023.12.31. 이전부터 주택으로 사용했는지 재확인", "주거 세대별 소방시설(단독경보형 감지기, 소화기 등) 설치"],
    options: OK_MISSING,
    applies: (f) => f.nfHousing,
  },
  {
    id: "a.parking", part: "approval", group: "공통", title: "주차장 완비·납부", basis: "제7조 제1항",
    criteria: () => ["주차장 설치 대상 건: 현장 부설주차장 구획 확인 또는 주차장 설치비용 납부 영수증 확인"],
    options: [{ id: "done", label: "완료", tone: "ok" }, { id: "na", label: "해당 없음", tone: "ok" }],
    suggest: (f) => (f.parkingRequired ? null : "na"),
  },
  {
    id: "a.fine", part: "approval", group: "공통", title: "과태료·이행강제금", basis: "제6조 제1항제4호 · 제9조",
    criteria: () => ["과태료 및 이행강제금 완납 영수증 확인", "1년 이내 분납·납부 확약서 제출 시 조건부 사용승인 교부"],
    options: [{ id: "paid", label: "완납", tone: "ok" }, { id: "pledged", label: "납부 확약", tone: "warn" }],
  },
  {
    id: "a.committee", part: "approval", group: "공통", title: "건축위원회 심의", basis: "제6조 제1항 본문",
    criteria: () => [`신고받은 날부터 ${RULES.reviewDays.value}일 이내 해당 지자체 건축위원회 심의 완료`],
    options: [{ id: "passed", label: "심의 통과", tone: "ok" }],
  },
  {
    id: "a.certificate", part: "approval", group: "공통", title: "사용승인서 교부", basis: "제6조 제1항",
    criteria: () => ["사용승인 공문상의 중요 사항 건축물대장 정리·기재 변경 처리 및 최종 사용승인서 교부"],
    options: [{ id: "issued", label: "교부 완료", tone: "ok" }],
  },
];

/** 이 사건에 해당하는 항목 (행위 구분을 하나도 모르면 모든 행위 항목을 보여 줌) */
export function itemsFor(f: PermitFacts, part?: Part): PermitItem[] {
  const anyWork = f.works.extension || f.works.repair || f.works.useChange;
  return PERMIT_ITEMS.filter((it) => (!part || it.part === part) && (!it.applies || !anyWork || it.applies(f)));
}

export interface ItemState { option: string | null; auto: boolean }

/** 저장된 답이 우선, 없으면 입력으로 고른 답 */
export function itemState(it: PermitItem, f: PermitFacts, saved: string | undefined | null): ItemState {
  if (saved && it.options.some((o) => o.id === saved)) return { option: saved, auto: false };
  const s = it.suggest?.(f) ?? null;
  return { option: s, auto: s != null };
}

/** 단계별 진행: 답이 있는 항목 수, 문제(부적합·저촉·미비·보완) 수 */
export function partSummary(f: PermitFacts, part: Part, saved: Record<string, string | undefined>) {
  const items = itemsFor(f, part);
  let answered = 0, problems = 0;
  for (const it of items) {
    const st = itemState(it, f, saved[it.id]);
    if (!st.option) continue;
    answered++;
    // 부적합·저촉·미비·보완만 문제로 셈 (주차 납부 대상, 조건부 납부는 문제가 아님)
    if (it.options.find((o) => o.id === st.option)?.tone === "bad" || st.option === "fix") problems++;
  }
  return { total: items.length, answered, problems };
}

/** 심의 기한: 신고일 + 30일 (YYYY-MM-DD) */
export function committeeDeadline(filedAt: string | null | undefined): string | null {
  if (!filedAt || !/^\d{4}-\d{2}-\d{2}/.test(filedAt)) return null;
  const d = new Date(`${filedAt.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + RULES.reviewDays.value);
  return d.toISOString().slice(0, 10);
}
