/* eslint-disable @typescript-eslint/no-explicit-any */
import { checkEligibility, estimateCase } from "@/domain";
import { easyCheck, type EasyAnswers } from "@/domain/easyCheck";

/** 데모 상태: 이 브라우저(localStorage)에만 저장. /demo에서 시작할 때마다 처음 상태로 */
const KEY = "demo-state-v1";
/** 저장 형식 버전: 바뀌면 예전 데모 데이터는 버리고 새로 만듦 (3: 공시지가, 4: 배정 요청·보수 조정 추가) */
const VERSION = 4;
export const DEMO_UID = "00000000-0000-4000-8000-00000000d001";
const OTHER_UID = "00000000-0000-4000-8000-00000000d002";
export const O1 = "00000000-0000-4000-8000-0000000000a1";
const O2 = "00000000-0000-4000-8000-0000000000a2";
const O3 = "00000000-0000-4000-8000-0000000000a3";
export const PARTNER_TERMS = "2026-12-draft";

export interface DemoFile { id: string; kind: string; storage_path: string; file_name: string; mime_type: string | null; size_bytes: number | null; uploaded_by: string; created_at: string }
export interface DemoState {
  v: 4; seq: number;
  settings: Record<string, boolean | string>;
  offices: any[];
  cases: any[];
  applications: any[];
  offers: any[];
  officeDocs: Record<string, { name: string; created_at: string; size: number }[]>;
}

const ago = (days: number, hours = 0) => new Date(Date.now() - (days * 24 + hours) * 3600_000).toISOString();
const kstToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

function office(id: string, name: string, rep: string, n: number, sigungu: string[], extra: Partial<any> = {}) {
  return {
    id, name, representative_name: rep, architect_license_no: `예시-${n}`, office_reg_no: `인천-예시-00${n}`,
    address: `인천광역시 강화군 강화읍 예시로 ${n}0`, phone: `032-000-000${n}`, service_sigungu: sigungu,
    intro: "데모용 예시 사무소입니다.", status: "approved", dispatch_enabled: true, is_operator: false,
    partner_terms_version: PARTNER_TERMS, partner_terms_accepted_at: ago(9), created_at: ago(10 - n),
    members: [], ...extra,
  };
}

/** 데모 예시 필지의 개별공시지가 (router의 대장·토지 예시와 같음) */
export const DEMO_LAND_PRICE = { pricePerSqm: 182_000, year: 2026 };

/** 1분 자가진단 엔진으로 예시 사건의 계산값을 만듦 (실제 화면과 같은 숫자) */
function engineFor(a: Partial<EasyAnswers>) {
  // 예시 필지의 공시지가로 위치지수까지 계산 (데모 대장 조회와 같은 값)
  const ans: EasyAnswers = { violations: ["rooftop"], building: "multi_household", completed: "yes", size: "s660", residentialHalf: null, area: "a20", paid: "never",
    std: { structure: "rc", landPricePerSqm: DEMO_LAND_PRICE.pricePerSqm }, ...a } as EasyAnswers;
  const r = easyCheck(ans, kstToday());
  const elig = r.engine.eligibility;
  const est = r.engine.estimate ? { ...r.engine.estimate, asOfDate: kstToday() } : null;
  return { elig, est, eligRes: checkEligibility(elig), estRes: est ? estimateCase(est) : null };
}

function makeCase(n: number, p: {
  stage: string; office: string | null; mine?: boolean; days: number; address: string; sigungu: string;
  building: string; summary: string; area: number; answers: Partial<EasyAnswers>; surveyed?: boolean;
  contract?: { fee: number; citizen: boolean } | null; filedAt?: string | null; owner: string;
}) {
  const e = engineFor(p.answers);
  const id = `00000000-0000-4000-8000-0000000c00${String(n).padStart(2, "0")}`;
  const caseNo = `D-2026-${String(n).padStart(4, "0")}`;
  const log: any[] = [{ at: ago(p.days), action: "case_submitted", detail: {} }];
  if (p.office) log.unshift({ at: ago(p.days - 1), action: "case_assigned", detail: {} });
  if (p.contract) log.unshift({ at: ago(p.days - 2), action: "contract_proposed", detail: { fee_krw: p.contract.fee } });
  if (p.contract?.citizen) log.unshift({ at: ago(p.days - 3), action: "contract_signed", detail: {} });
  if (p.surveyed) log.unshift({ at: ago(Math.max(0, p.days - 4)), action: "survey_saved", detail: {} });
  return {
    id, case_no: caseNo, stage: p.stage, address: p.address, address_public: p.address.replace(/\s\d[\d-]*(\s.*)?$/, " ***"),
    sido: "인천광역시", sigungu: p.sigungu, building_type: p.building, violation_summary: p.summary,
    est_violation_area: p.area, completed_by_cutoff: "yes", locked: false, submitted_anonymously: false,
    filed_at: p.filedAt ?? null, office_id: p.office, created_at: ago(p.days), updated_at: ago(Math.max(0, p.days - 4)),
    parcel: null, pnu: null, mine: !!p.mine,
    intake: { note: "데모 사건입니다.", selfCheck: { input: { eligibility: e.elig, estimate: e.est }, result: { eligibility: e.eligRes, estimate: e.estRes } } },
    building: {},
    eligibility: p.surveyed ? { input: e.elig, result: e.eligRes } : null,
    estimate_inputs: p.surveyed ? e.est : null,
    estimate: p.surveyed ? e.estRes : null,
    contact: { owner_name: p.owner, owner_phone: "010-0000-0000", owner_address: null },
    contract: p.contract ? { fee_krw: p.contract.fee, scope: "1. 현장조사 및 위반 부분 실측\n2. 현황도면 작성\n3. 특정건축물 신고서 작성 및 신고 대행", terms_version: "2026-12-v1", architect_signed_at: ago(p.days - 2), citizen_signed_at: p.contract.citizen ? ago(p.days - 3) : null } : null,
    files: [] as DemoFile[],
    fee_requests: [] as any[],
    log,
  };
}

export function freshState(): DemoState {
  const offices = [
    office(O1, "예시 건축사사무소 A", "건축사 A", 1, ["강화군"], { is_operator: true, members: [{ user_id: DEMO_UID, profiles: { full_name: "데모 사용자" } }] }),
    // 데모 사용자는 B 사무소에도 소속 → 사무소를 바꿔 '배정 요청 수락' 화면을 볼 수 있음
    office(O2, "예시 건축사사무소 B", "건축사 B", 2, ["강화군", "옹진군"], { members: [{ user_id: OTHER_UID, profiles: { full_name: "건축사 B" } }, { user_id: DEMO_UID, profiles: { full_name: "데모 사용자" } }] }),
    office(O3, "예시 건축사사무소 C", "건축사 C", 3, ["강화군", "김포시"], { status: "pending", dispatch_enabled: false, partner_terms_accepted_at: ago(1) }),
  ];
  const cases = [
    makeCase(1, { stage: "submitted", office: null, days: 1, address: "인천광역시 강화군 강화읍 예시로 11 (데모)", sigungu: "강화군", building: "multi_household", summary: "옥상 위 방(옥탑) 증축", area: 18, answers: { violations: ["rooftop"], area: "a20" }, owner: "소유자 A" }),
    makeCase(2, { stage: "submitted", office: null, days: 2, address: "인천광역시 강화군 길상면 예시길 22 (데모)", sigungu: "강화군", building: "multi_unit", summary: "베란다·발코니 확장", area: 6, answers: { building: "villa", size: "s60", violations: ["balcony"], area: "a10" }, owner: "소유자 B" }),
    makeCase(3, { stage: "claimed", office: O1, mine: true, days: 4, address: "인천광역시 강화군 선원면 예시로 33 (데모)", sigungu: "강화군", building: "multi_household", summary: "방 나눠 세대 늘림, 옥탑", area: 25, answers: { violations: ["split_units", "rooftop"], area: "a33" }, contract: { fee: 3_300_000, citizen: false }, owner: "데모 사용자" }),
    makeCase(4, { stage: "surveying", office: O1, days: 9, address: "인천광역시 강화군 화도면 예시로 44 (데모)", sigungu: "강화군", building: "detached", summary: "마당에 별채 증축", area: 14, answers: { building: "detached", size: "s165", violations: ["whole_building"], area: "a20" }, contract: { fee: 2_750_000, citizen: true }, surveyed: true, owner: "소유자 C" }),
    makeCase(5, { stage: "filed", office: O2, days: 14, address: "인천광역시 강화군 불은면 예시대로 55 (데모)", sigungu: "강화군", building: "multi_household", summary: "근린생활시설을 주택으로 사용", area: 40, answers: { building: "ngs_building", residentialHalf: "yes", violations: ["ngs_housing"], area: "a66" }, contract: { fee: 4_400_000, citizen: true }, surveyed: true, filedAt: kstToday(), owner: "소유자 D" }),
    makeCase(6, { stage: "approved", office: O1, mine: true, days: 40, address: "인천광역시 강화군 송해면 예시로 66 (데모)", sigungu: "강화군", building: "multi_unit", summary: "베란다 확장", area: 5, answers: { building: "villa", size: "s60", violations: ["balcony"], area: "a10" }, contract: { fee: 1_650_000, citizen: true }, surveyed: true, filedAt: ago(30).slice(0, 10), owner: "데모 사용자" }),
  ];
  const applications = [
    { id: "00000000-0000-4000-8000-0000000ap001", case_id: cases[0]!.id, office_id: O2, case_no: cases[0]!.case_no, address_public: cases[0]!.address_public, note: "이번 주 목요일 현장 방문 가능합니다.", est_fee_krw: 3_000_000, earliest_visit: kstToday(), status: "pending", created_at: ago(0, 5), decided_at: null },
  ];
  // 사건 2: 운영 사무소가 B 사무소에 배정 요청 (수락 대기)
  const offers = [
    { id: "00000000-0000-4000-8000-0000000of001", case_id: cases[1]!.id, office_id: O2, case_no: cases[1]!.case_no, address_public: cases[1]!.address_public,
      note: "길상면 현장입니다. 이번 주 안에 방문 가능하실까요?", expires_at: new Date(Date.now() + 40 * 3600_000).toISOString(), status: "pending", created_at: ago(0, 8), decided_at: null, decline_reason: null },
  ];
  cases[1]!.log.unshift({ at: ago(0, 8), action: "offer_sent", detail: {} });
  // 사건 3: 소유자가 계약 금액 조정을 요청 (건축사 답 대기)
  cases[2]!.fee_requests = [{ round: 1, proposed_fee_krw: 3_300_000, requested_fee_krw: 2_800_000, reason: "다른 사무소 견적이 280만 원 정도였습니다. 조정 가능할까요?", status: "open", created_at: ago(0, 3), answered_at: null, answer_fee_krw: null, answer_note: null }];
  cases[2]!.log.unshift({ at: ago(0, 3), action: "fee_change_requested", detail: { round: 1 } });
  return {
    v: VERSION, seq: 7,
    settings: { case_auto_assign: false, office_auto_approve: false, office_auto_dispatch: true, link_anonymous_cases_on_login: true, partner_terms_version: PARTNER_TERMS },
    offices, cases, applications, offers,
    officeDocs: { [O1]: [{ name: "license-예시.pdf", created_at: ago(9), size: 180_000 }, { name: "officereg-예시.pdf", created_at: ago(9), size: 220_000 }] },
  };
}

export function load(): DemoState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = JSON.parse(raw) as DemoState; if (s.v === VERSION) return s; }
  } catch { /* 새로 만듦 */ }
  const s = freshState(); save(s); return s;
}
export function save(s: DemoState) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장 못 해도 화면은 동작 */ } }
export function reset() { save(freshState()); }
export const nowIso = () => new Date().toISOString();
export const newId = (s: DemoState, kind: string) => `00000000-0000-4000-8000-${kind.padEnd(4, "0").slice(0, 4)}${String(++s.seq).padStart(8, "0")}`;
