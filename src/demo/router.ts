/* eslint-disable @typescript-eslint/no-explicit-any */
import { checkEligibility, estimateCase, registryBundle, type Prefill, type RegistryProfile } from "@/domain";
import { canTransition, type Stage } from "@/domain/workflow";
import { DEMO_LAND_PRICE, DEMO_UID, load, newId, nowIso, O1, save, type DemoState } from "./store";

/**
 * 데모 모드의 가짜 서버. 화면이 부르는 /api 경로를 이 브라우저 안의 예시 데이터로 처리한다.
 * 실제 서버로 보내는 것은 개인정보가 없는 공공데이터 조회(주소·대장·지도·계산)뿐.
 */
const PASS_THROUGH = [/^\/api\/address(\?|$)/, /^\/api\/lookup$/, /^\/api\/estimate\/preview$/, /^\/api\/parcel\//, /^\/api\/settings$/];
export const passThrough = (path: string) => PASS_THROUGH.some((r) => r.test(path));

class DemoError extends Error { constructor(msg: string) { super(msg); } }
const fail = (m: string): never => { throw new DemoError(m); };
const kstToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

const me = (s: DemoState) => ({
  user: { id: DEMO_UID, email: "demo@example.com", name: "데모 사용자" },
  role: "admin" as const,
  offices: s.offices.filter((o) => o.members.some((m: any) => m.user_id === DEMO_UID))
    .map((o) => ({ id: o.id, name: o.name, status: o.status, dispatchEnabled: o.dispatch_enabled, isOperator: o.is_operator, memberRole: "owner" })),
});
const myOfficeIds = (s: DemoState) => me(s).offices.map((o) => o.id);
const caseById = (s: DemoState, id: string) => s.cases.find((c) => c.id === id) ?? fail("사건을 찾을 수 없습니다.");
const officeById = (s: DemoState, id: string) => s.offices.find((o) => o.id === id) ?? fail("사무소를 찾을 수 없습니다.");
const log = (c: any, action: string, detail: any = {}) => { c.log.unshift({ at: nowIso(), action, detail }); c.updated_at = nowIso(); };
const stripOffice = ({ members: _m, ...o }: any) => o;

function assign(s: DemoState, c: any, officeId: string) {
  if (c.contract?.citizen_signed_at) fail("민원인이 계약에 서명한 뒤에는 배정을 바꿀 수 없습니다.");
  if (c.office_id !== officeId) closeFeeRequests(c);
  c.office_id = officeId; c.stage = "claimed"; c.contract = null;
  for (const a of s.applications.filter((x) => x.case_id === c.id && x.status === "pending")) {
    a.status = a.office_id === officeId ? "accepted" : "declined"; a.decided_at = nowIso();
  }
  for (const f of s.offers.filter((x) => x.case_id === c.id && x.status === "pending")) {
    f.status = f.office_id === officeId ? "accepted" : "cancelled"; f.decided_at = nowIso();
  }
  log(c, "case_assigned", { office: officeById(s, officeId).name });
}

const closeFeeRequests = (c: any) => { for (const r of c.fee_requests ?? []) if (r.status === "open") { r.status = "closed"; r.answered_at = nowIso(); } };
const openFeeRequest = (c: any) => (c.fee_requests ?? []).find((r: any) => r.status === "open");
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

function citizenView(s: DemoState, c: any) {
  const o = c.office_id ? s.offices.find((x) => x.id === c.office_id) : null;
  return {
    id: c.id, caseNo: c.case_no, stage: c.stage, address: c.address, buildingType: c.building_type,
    officeName: o?.name ?? null, officePhone: o?.phone ?? null, contractFee: c.contract?.fee_krw ?? null, contractScope: c.contract?.scope ?? null,
    architectSigned: !!c.contract?.architect_signed_at, citizenSigned: !!c.contract?.citizen_signed_at, filedAt: c.filed_at, locked: c.locked,
    createdAt: c.created_at, via: "account", estimateTotal: typeof c.estimate?.total === "number" ? c.estimate.total : null,
    feeRequests: c.fee_requests ?? [],
  };
}

type Handler = (s: DemoState, m: RegExpMatchArray, body: any) => unknown;
const routes: [string, RegExp, Handler][] = [
  ["GET", /^\/api\/me$/, (s) => me(s)],
  ["POST", /^\/api\/me\/link-cases$/, () => ({ linked: 0 })],

  // ── 관리 ──
  ["GET", /^\/api\/admin\/overview$/, (s) => ({
    settings: Object.entries(s.settings).map(([key, value]) => ({ key, value, description: "", updated_at: nowIso() })),
    offices: s.offices.map(stripOffice),
    cases: [...s.cases].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((c) => ({
      ...c, offices: c.office_id ? { name: officeById(s, c.office_id).name } : null,
      case_contacts: { owner_name: c.contact.owner_name, owner_phone: c.contact.owner_phone },
      contracts: c.contract ? { citizen_signed_at: c.contract.citizen_signed_at } : null,
    })),
    applications: s.applications,
    offers: s.offers,
    feeRequests: s.cases.flatMap((c) => (c.fee_requests ?? []).filter((r: any) => r.status === "open").map((r: any) => ({ case_id: c.id, round: r.round, requested_fee_krw: r.requested_fee_krw, created_at: r.created_at }))),
  })],
  ["GET", /^\/api\/admin\/settings$/, (s) => Object.entries(s.settings).map(([key, value]) => ({ key, value, description: "", updated_at: nowIso() }))],
  ["POST", /^\/api\/admin\/settings$/, (s, _m, b) => { s.settings[b.key] = b.value; return b; }],
  ["POST", /^\/api\/admin\/offices\/([^/]+)$/, (s, m, b) => { const o = officeById(s, m[1]!); o.status = b.status; o.dispatch_enabled = b.dispatchEnabled; return null; }],
  ["POST", /^\/api\/admin\/operator$/, (s, _m, b) => { for (const o of s.offices) o.is_operator = o.id === b.officeId; return null; }],
  ["POST", /^\/api\/admin\/cases\/([^/]+)\/assign$/, (s, m, b) => { assign(s, caseById(s, m[1]!), b.officeId); return null; }],
  ["POST", /^\/api\/admin\/cases\/([^/]+)\/offer$/, (s, m, b) => {
    const c = caseById(s, m[1]!); const o = officeById(s, b.officeId);
    if (c.stage !== "submitted" || c.office_id) fail("이미 배정된 사건입니다.");
    if (o.is_operator || s.applications.some((a) => a.case_id === c.id && a.office_id === o.id && a.status === "pending")) { assign(s, c, o.id); return { offerId: null, assigned: true }; }
    for (const f of s.offers.filter((x) => x.case_id === c.id && x.status === "pending")) { f.status = "cancelled"; f.decided_at = nowIso(); }
    const f = { id: newId(s, "of"), case_id: c.id, office_id: o.id, case_no: c.case_no, address_public: c.address_public, note: b.note ?? null,
      expires_at: new Date(Date.now() + 48 * 3600_000).toISOString(), status: "pending", created_at: nowIso(), decided_at: null, decline_reason: null };
    s.offers.unshift(f); log(c, "offer_sent", { office: o.name });
    return { offerId: f.id, assigned: false };
  }],
  ["POST", /^\/api\/admin\/offers\/([^/]+)\/cancel$/, (s, m) => {
    const f = s.offers.find((x) => x.id === m[1] && x.status === "pending") ?? fail("이미 처리되었거나 취소된 배정 요청입니다.");
    f.status = "cancelled"; f.decided_at = nowIso(); log(caseById(s, f.case_id), "offer_cancelled"); return null;
  }],
  ["POST", /^\/api\/admin\/cases\/([^/]+)\/lock$/, (s, m, b) => { const c = caseById(s, m[1]!); c.locked = b.locked; log(c, b.locked ? "case_locked" : "case_unlocked"); return null; }],
  ["POST", /^\/api\/admin\/applications\/([^/]+)\/decline$/, (s, m) => { const a = s.applications.find((x) => x.id === m[1]) ?? fail("신청을 찾을 수 없습니다."); a.status = "declined"; a.decided_at = nowIso(); return null; }],

  // ── 건축사사무소 ──
  ["GET", /^\/api\/partner\/overview$/, (s) => {
    const ids = myOfficeIds(s);
    const settings = { case_auto_assign: !!s.settings.case_auto_assign, partner_terms_version: String(s.settings.partner_terms_version), office_auto_approve: !!s.settings.office_auto_approve };
    const calls = s.cases.filter((c) => c.stage === "submitted" && !c.locked).map((c) => {
      const mine = s.applications.find((a) => a.case_id === c.id && ids.includes(a.office_id) && a.status !== "withdrawn");
      return {
        case_id: c.id, case_no: c.case_no, address_public: c.address_public, sido: c.sido, sigungu: c.sigungu, building_type: c.building_type,
        violation_summary: c.violation_summary, est_violation_area: c.est_violation_area, completed_by_cutoff: c.completed_by_cutoff, created_at: c.created_at,
        self_check_total: c.intake?.selfCheck?.result?.estimate?.total ?? null, self_check_verdict: c.intake?.selfCheck?.result?.eligibility?.verdict ?? null,
        my_application_id: mine?.id ?? null, my_application_status: mine?.status ?? null,
      };
    });
    return {
      me: me(s), settings,
      offices: s.offices.filter((o) => ids.includes(o.id)).map(({ members, ...o }: any) => ({ ...o, office_members: members })),
      calls,
      applications: s.applications.filter((a) => ids.includes(a.office_id)),
      offers: s.offers.filter((f) => ids.includes(f.office_id)),
      cases: s.cases.filter((c) => ids.includes(c.office_id)).map((c) => ({ ...c, contracts: c.contract ? { citizen_signed_at: c.contract.citizen_signed_at } : null, fee_change_requests: (c.fee_requests ?? []).map((r: any) => ({ status: r.status })) })),
    };
  }],
  ["POST", /^\/api\/partner\/apply$/, (s, _m, b) => {
    const c = caseById(s, b.caseId);
    if (c.stage !== "submitted") fail("이미 배정된 사건입니다.");
    const a = { id: newId(s, "ap"), case_id: c.id, office_id: b.officeId, case_no: c.case_no, address_public: c.address_public, note: b.note ?? null, est_fee_krw: b.estFeeKrw ?? null, earliest_visit: b.earliestVisit ?? null, status: "pending", created_at: nowIso(), decided_at: null };
    s.applications.unshift(a);
    log(c, "application_submitted", { office: officeById(s, b.officeId).name });
    if (s.settings.case_auto_assign) { assign(s, c, b.officeId); return { application_id: a.id, assigned: true }; }
    return { application_id: a.id, assigned: false };
  }],
  ["POST", /^\/api\/partner\/offers\/([^/]+)$/, (s, m, b) => {
    const f = s.offers.find((x) => x.id === m[1]) ?? fail("배정 요청을 찾을 수 없습니다.");
    if (f.status !== "pending") fail("이미 처리되었거나 취소된 배정 요청입니다.");
    if (new Date(f.expires_at).getTime() < Date.now()) fail("수락 기한이 지난 배정 요청입니다.");
    const c = caseById(s, f.case_id);
    if (b.accept) { assign(s, c, f.office_id); }
    else { f.status = "declined"; f.decided_at = nowIso(); f.decline_reason = b.reason ?? null; log(c, "offer_declined", { office: officeById(s, f.office_id).name }); }
    return null;
  }],
  ["POST", /^\/api\/partner\/applications\/([^/]+)\/withdraw$/, (s, m) => { const a = s.applications.find((x) => x.id === m[1]) ?? fail("신청을 찾을 수 없습니다."); a.status = "withdrawn"; a.decided_at = nowIso(); return null; }],
  ["POST", /^\/api\/partner\/terms$/, (s, _m, b) => { const o = officeById(s, b.officeId); o.partner_terms_version = b.version; o.partner_terms_accepted_at = nowIso(); return null; }],
  ["POST", /^\/api\/partner\/offices\/([^/]+)$/, (s, m, b) => { const o = officeById(s, m[1]!); Object.assign(o, { address: b.address, phone: b.phone, service_sigungu: b.serviceSigungu, intro: b.intro }); return null; }],
  ["POST", /^\/api\/partner\/offices\/([^/]+)\/invite$/, () => ({ code: "DEMO-2026" })],
  ["POST", /^\/api\/partner\/offices\/([^/]+)\/leave$/, () => fail("데모에서는 사무소를 나갈 수 없습니다.")],
  ["POST", /^\/api\/partner\/join$/, () => fail("데모에서는 초대 코드 합류를 쓸 수 없습니다.")],
  ["POST", /^\/api\/offices$/, () => fail("데모 계정은 이미 예시 사무소에 소속되어 있습니다.")],

  // ── 사건 ──
  ["GET", /^\/api\/cases\/([^/]+)$/, (s, m) => {
    const c = caseById(s, m[1]!);
    const { contact, contract, files, log: lg, mine: _x, fee_requests, ...row } = c;
    return { case: row, contact, contract, files, log: lg, feeRequests: fee_requests ?? [] };
  }],
  ["POST", /^\/api\/cases\/([^/]+)\/contract$/, (s, m, b) => {
    const c = caseById(s, m[1]!);
    if (c.stage !== "claimed") fail("수임한 사건에만 계약을 제안할 수 있습니다.");
    c.contract = { fee_krw: b.feeKrw, scope: b.scope, terms_version: b.termsVersion, architect_signed_at: nowIso(), citizen_signed_at: null };
    const r = openFeeRequest(c); if (r) { r.status = "answered"; r.answered_at = nowIso(); r.answer_fee_krw = b.feeKrw; }
    log(c, "contract_proposed", { fee_krw: b.feeKrw }); return null;
  }],
  ["POST", /^\/api\/cases\/([^/]+)\/contract\/adjust$/, (s, m, b) => {
    const c = caseById(s, m[1]!);
    if (c.stage !== "claimed" || !c.contract || c.contract.citizen_signed_at) fail("건축사가 계약을 제안한 뒤, 서명 전에만 보수 조정을 요청할 수 있습니다.");
    if (openFeeRequest(c)) fail("이미 보낸 조정 요청에 건축사가 아직 답하지 않았습니다.");
    c.fee_requests ??= [];
    c.fee_requests.push({ round: c.fee_requests.length + 1, proposed_fee_krw: c.contract.fee_krw, requested_fee_krw: b.feeKrw ?? null, reason: b.reason ?? null, status: "open", created_at: nowIso(), answered_at: null, answer_fee_krw: null, answer_note: null });
    log(c, "fee_change_requested", { round: c.fee_requests.length }); return null;
  }],
  ["POST", /^\/api\/cases\/([^/]+)\/contract\/answer$/, (s, m, b) => {
    const c = caseById(s, m[1]!);
    const r = openFeeRequest(c) ?? fail("답할 조정 요청이 없습니다.");
    if (b.newFeeKrw != null && b.newFeeKrw !== c.contract.fee_krw) {
      c.contract.fee_krw = b.newFeeKrw; c.contract.architect_signed_at = nowIso();
      log(c, "contract_proposed", { fee_krw: b.newFeeKrw, note: `조정 ${won(b.newFeeKrw)}` });
    }
    Object.assign(r, { status: "answered", answered_at: nowIso(), answer_fee_krw: c.contract.fee_krw, answer_note: b.note ?? null });
    log(c, "fee_change_answered", { round: r.round }); return null;
  }],
  ["POST", /^\/api\/cases\/([^/]+)\/contract\/sign$/, (s, m, b) => {
    const c = caseById(s, m[1]!);
    if (!c.contract) fail("제안된 계약이 없습니다.");
    if (c.contract.fee_krw !== b.feeSeen) fail("계약 금액이 바뀌었습니다. 새로 고침 후 다시 확인해 주세요.");
    c.contract.citizen_signed_at = nowIso(); c.stage = "contracted"; closeFeeRequests(c); log(c, "contract_signed"); return null;
  }],
  ["POST", /^\/api\/cases\/([^/]+)\/stage$/, (s, m, b) => {
    const c = caseById(s, m[1]!);
    if (!canTransition(c.stage as Stage, b.to as Stage, "admin")) fail("이 단계로 바꿀 수 없습니다.");
    const order = ["submitted", "claimed", "contracted", "surveying", "filed", "under_review", "fine_issued", "approved"];
    const back = order.indexOf(b.to) >= 0 && order.indexOf(c.stage) > order.indexOf(b.to);
    log(c, "stage_changed", { from: c.stage, to: b.to, note: b.note ?? null, back });
    if (b.to === "filed" && c.stage === "surveying") c.filed_at = b.filedAt ?? kstToday();
    if (b.to === "surveying" && c.stage === "filed") c.filed_at = null;
    c.stage = b.to;
    return null;
  }],
  ["POST", /^\/api\/cases\/([^/]+)\/release$/, (s, m) => { const c = caseById(s, m[1]!); closeFeeRequests(c); c.office_id = null; c.stage = "submitted"; c.contract = null; log(c, "case_released"); return null; }],
  ["POST", /^\/api\/cases\/([^/]+)\/withdraw$/, (s, m) => { const c = caseById(s, m[1]!); c.stage = "withdrawn"; log(c, "stage_changed", { to: "withdrawn" }); return null; }],
  // 데모: 건축물대장·토지 정보 대신 예시 값 (강화군, 철근콘크리트구조·1998년 사용승인·공시지가 182,000원/㎡)
  ["GET", /^\/api\/cases\/([^/]+)\/registry$/, (s, m) => caseById(s, m[1]!).registry ?? null],
  ["POST", /^\/api\/cases\/([^/]+)\/registry$/, (s, m) => {
    const c = caseById(s, m[1]!);
    const t = c.building_type === "multi_unit" ? "multi_unit" : c.building_type === "detached" ? "detached" : "multi_household";
    const total = t === "detached" ? 118.6 : t === "multi_unit" ? 412.5 : 386.2;
    const purpose = t === "detached" ? "단독주택" : t === "multi_unit" ? "다세대주택" : "다가구주택";
    const prefill: Prefill = {
        eligibility: { buildingType: t, totalFloorArea: total, residentialFloorArea: total, ...(t === "multi_unit" ? { unitExclusiveAreas: [{ unit: "201호", area: 59.8 }, { unit: "202호", area: 59.8 }] } : {}), zones: [] },
        fields: [], reviewHints: ["데모 예시 값입니다. 실제 사건에서는 건축물대장과 토지 정보를 불러옵니다."],
        forms: { jibunAddr: c.address, roadAddr: c.address, sidoName: "인천광역시", sigunguName: "강화군", siteArea: 264.5, legalFloorArea: total,
          structure: "철근콘크리트구조", mainPurpose: purpose, floors: "지상 3층", zoneText: "계획관리지역", useApprovalDate: "19980512",
          households: null, families: null, units: null, parkingSpaces: 2, height: null, seismicDesign: null, registerDataDate: null },
        estimateHints: { landPricePerSqm: DEMO_LAND_PRICE.pricePerSqm, landPriceYear: DEMO_LAND_PRICE.year, roadSide: null },
        completeness: 1,
    };
    const profile = demoProfile(c.address, purpose, total);
    const out = { fetchedAt: profile.fetchedAt, prefill, sources: profile.sources, bundle: registryBundle(profile, prefill) };
    c.registry = out; log(c, "registry_pulled");
    return out;
  }],
  ["PUT", /^\/api\/cases\/([^/]+)\/plan$/, (s, m, b) => {
    const c = caseById(s, m[1]!);
    const plan = { items: Array.isArray(b?.items) ? b.items.slice(0, 50) : [], updatedAt: nowIso() };
    c.building = { ...(c.building ?? {}), plan };
    return plan;
  }],
  ["PUT", /^\/api\/cases\/([^/]+)\/survey$/, (s, m, b) => {
    const c = caseById(s, m[1]!);
    const eligibility = checkEligibility(b.eligibility);
    let est = b.estimate ? { ...b.estimate, asOfDate: b.estimate.asOfDate ?? c.filed_at ?? kstToday() } : null;
    // 서버와 같게: 공시지가가 비면 (예시) 필지 공시지가로 위치지수
    const sv = est?.stdValue;
    if (est && sv?.mode === "computed" && !(sv.landPricePerSqm > 0) && sv.overrides?.location == null)
      est = { ...est, stdValue: { ...sv, landPricePerSqm: DEMO_LAND_PRICE.pricePerSqm, landPriceYear: DEMO_LAND_PRICE.year } };
    const estimate = est ? estimateCase(est) : null;
    c.eligibility = { input: b.eligibility, result: eligibility }; c.building_type = b.eligibility.buildingType;
    if (b.building) c.building = { ...(c.building ?? {}), ...b.building };
    if (est) { c.estimate_inputs = est; c.estimate = estimate; c.est_violation_area = est.items.reduce((a: number, x: any) => a + x.areaSqm, 0); }
    log(c, "survey_saved"); return { eligibility, estimate };
  }],

  // ── 민원인 ──
  ["GET", /^\/api\/my-cases$/, (s) => ({ signedIn: true, cookieCases: [], accountCases: s.cases.filter((c) => c.mine).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((c) => citizenView(s, c)), canLinkCookieCases: false })],
  ["POST", /^\/api\/cases$/, (s, _m, b) => {
    const n = s.cases.length + 1;
    const sc = b.selfCheck && (b.selfCheck.eligibility || b.selfCheck.estimate) ? {
      input: b.selfCheck,
      result: {
        eligibility: b.selfCheck.eligibility ? checkEligibility(b.selfCheck.eligibility) : null,
        estimate: b.selfCheck.estimate ? estimateCase({ ...b.selfCheck.estimate, asOfDate: b.selfCheck.estimate.asOfDate ?? kstToday() }) : null,
      },
    } : undefined;
    const c: any = {
      id: newId(s, "c"), case_no: `D-2026-${String(n).padStart(4, "0")}`, stage: "submitted", address: b.address,
      address_public: String(b.address).replace(/\s\d[\d-]*(\s.*)?$/, " ***"), sido: b.sido ?? b.parcel?.sidoName ?? null, sigungu: b.sigungu ?? b.parcel?.sigunguName ?? null,
      building_type: b.buildingType ?? null, violation_summary: b.violationSummary ?? "", est_violation_area: b.estViolationArea ?? null,
      completed_by_cutoff: b.completedByCutoff ?? "unknown", locked: false, submitted_anonymously: false, filed_at: null, office_id: null,
      created_at: nowIso(), updated_at: nowIso(), parcel: b.parcel ?? null, pnu: b.parcel?.pnu ?? null, mine: true,
      intake: { note: b.note ?? null, ...(b.parcel ? { parcel: b.parcel } : {}), ...(sc ? { selfCheck: sc } : {}) },
      building: {}, eligibility: null, estimate_inputs: null, estimate: null,
      contact: { owner_name: b.ownerName, owner_phone: b.ownerPhone, owner_address: null }, contract: null, files: [], fee_requests: [], log: [],
    };
    log(c, "case_submitted");
    s.cases.unshift(c);
    return { id: c.id, caseNo: c.case_no, via: "account" };
  }],
];

/** 데모 공공자료 예시 (인천 강화군, 가상의 값) */
function demoProfile(address: string, purpose: string, total: number): RegistryProfile {
  const at = nowIso();
  const ok = (count = 1) => ({ status: "ok" as const, count, fetchedAt: at });
  const multi = purpose === "다세대주택";
  return {
    parcel: { sigunguCd: "28710", bjdongCd: "25021", platGbCd: "0", bun: "0123", ji: "0004", pnu: "2871025021101230004",
      jibunAddr: address, roadAddr: address, sidoName: "인천광역시", sigunguName: "강화군", bdMgtSn: null } as RegistryProfile["parcel"],
    fetchedAt: at,
    sources: { "hub.title": ok(), "hub.recap": { status: "empty", count: 0, fetchedAt: at }, "hub.floors": ok(3), "hub.exposArea": multi ? ok(2) : { status: "skipped", fetchedAt: at },
      "hub.zones": ok(), "vworld.landUse": ok(3), "vworld.landPrice": ok(), "vworld.landChar": ok(), "vworld.landRegister": ok(),
      "vworld.housePrice": multi ? { status: "skipped", fetchedAt: at } : ok(), "vworld.apartPrice": multi ? ok(2) : { status: "skipped", fetchedAt: at },
      "hub.housePrice": { status: "empty", count: 0, fetchedAt: at }, "vworld.cadastral": ok() },
    titles: [{ pk: null, dongName: null, isMain: true, registerKind: multi ? "collective" : "general", mainPurpose: purpose, etcPurpose: null,
      structure: "철근콘크리트구조", etcStructure: null, siteArea: 264.5, buildingArea: 132.2, bcr: 49.98, far: total / 2.645, totalFloorArea: total,
      floorsAbove: 3, floorsBelow: 0, households: multi ? 6 : null, families: purpose === "다가구주택" ? 5 : null, units: null,
      useApprovalDate: "1998-05-12", permitDate: "1997-09-03", startDate: "1997-10-01", jibunAddr: address, roadAddr: address,
      height: 9.6, seismicDesign: null, seismicCapacity: null, parkingSpaces: 2, registerDataDate: null } as RegistryProfile["titles"][number]],
    recap: [],
    floors: [1, 2, 3].map((f) => ({ dongName: null, underground: false, floorNo: f, floorLabel: `${f}층`, mainPurpose: purpose, etcPurpose: null, structure: "철근콘크리트구조", area: Math.round((total / 3) * 100) / 100, excludedFromTotal: false })),
    exposAreas: multi ? [{ dongName: null, unitName: "201호", underground: false, floorNo: 2, exclusive: true, mainPurpose: "다세대주택", etcPurpose: null, area: 59.8 },
      { dongName: null, unitName: "202호", underground: false, floorNo: 2, exclusive: true, mainPurpose: "다세대주택", etcPurpose: null, area: 59.8 }] : [],
    hubZones: [{ kind: "용도지역", name: "계획관리지역", etc: null, representative: true }],
    landUse: [{ name: "계획관리지역", code: "UQA310", relation: "included" }, { name: "가축사육제한구역", code: null, relation: "included" }, { name: "소로2류(폭 8M~10M)", code: null, relation: "adjacent" }],
    landPrices: [{ year: DEMO_LAND_PRICE.year, month: 1, pricePerSqm: DEMO_LAND_PRICE.pricePerSqm }],
    landChar: [{ landCategory: "대", area: 264.5, roadSide: "세로한면(가)", useSituation: multi ? "다세대" : "단독", terrainHeight: "평지", terrainShape: "세로장방", year: DEMO_LAND_PRICE.year }],
    landRegister: [{ landCategory: "대", area: 264.5, registerKind: "토지대장", ownerKind: "개인", coOwners: 1, updatedAt: "2026-11-30" }],
    housePrices: multi ? [] : [{ year: 2026, month: 1, price: 214_000_000, landArea: 264.5, buildingArea: total }],
    apartPrices: multi ? [{ year: 2026, complex: "예시빌라", dong: null, ho: "201", exclusiveArea: 59.8, price: 98_500_000 }, { year: 2026, complex: "예시빌라", dong: null, ho: "202", exclusiveArea: 59.8, price: 98_500_000 }] : [],
    hubHousePrices: [],
    parcelGeo: { center: [37.7468, 126.4878], area: 268.1, jibun: "123-4대" },
  };
}

/** 데모 상태로 요청을 처리. 처리할 수 없는 경로는 실제 서버로 보내지 않고 오류로 끝냄 (실수로 실제 DB에 쓰지 않도록) */
export async function demoApi(url: string, method: string, body: unknown): Promise<unknown> {
  const path = url.split("#")[0]!;
  const p = path.split("?")[0]!;
  const s = load();
  // 대장 조회: 지번이 있는 사건이면 공공데이터 조회를 그대로 씀 (없으면 아래 예시 값)
  const reg = p.match(/^\/api\/cases\/([^/]+)\/registry$/);
  const regParcel = reg ? ((body as any)?.parcel ?? caseById(s, reg[1]!).parcel) : null;
  if (reg && regParcel) {
    const c = caseById(s, reg[1]!);
    const parcel = regParcel;
    const res = await fetch("/api/lookup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ parcel }) });
    const j = await res.json();
    if (!j.ok) fail(j.message ?? "대장을 불러오지 못했습니다.");
    c.parcel = parcel; c.pnu = parcel.pnu; c.registry = { ...j.data, fetchedAt: nowIso() }; log(c, "registry_pulled"); save(s);
    return c.registry;
  }
  for (const [m, re, h] of routes) {
    if (m !== method) continue;
    const mm = p.match(re);
    if (!mm) continue;
    const out = h(s, mm, body ?? {});
    if (method !== "GET") save(s);
    return JSON.parse(JSON.stringify(out ?? null));
  }
  return fail("데모에서는 이 기능을 쓸 수 없습니다.");
}

/** 파일 목록 (사건 첨부·사무소 서류): 데모에서는 이름만 기록하고 실제로 올리지 않음 */
export function demoAddFile(caseId: string, f: { name: string; type: string; size: number }, kind: string) {
  const s = load(); const c = caseById(s, caseId);
  c.files.push({ id: newId(s, "f"), kind, storage_path: `demo/${f.name}`, file_name: f.name.slice(0, 200), mime_type: f.type || null, size_bytes: f.size, uploaded_by: DEMO_UID, created_at: nowIso() });
  save(s);
}
export function demoRemoveFile(caseId: string, fileId: string) { const s = load(); const c = caseById(s, caseId); c.files = c.files.filter((f: any) => f.id !== fileId); save(s); }
export function demoOfficeDocs(officeId: string) { return load().officeDocs[officeId] ?? []; }
export function demoAddOfficeDoc(officeId: string, f: { name: string; size: number }) { const s = load(); (s.officeDocs[officeId] ??= []).push({ name: f.name, size: f.size, created_at: nowIso() }); save(s); }
export function demoRemoveOfficeDoc(officeId: string, name: string) { const s = load(); s.officeDocs[officeId] = (s.officeDocs[officeId] ?? []).filter((d) => d.name !== name); save(s); }
export { O1 };
