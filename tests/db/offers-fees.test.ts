import { beforeAll, describe, expect, it } from "vitest";
import { as, asErr, freshDb, type Db } from "./harness";

// 2026-12-19 대표 건축사 요청: 관리자 배정 요청 → 사무소 수락/거절, 계약 전 보수 조정 요청
const U = {
  citizen: "00000000-0000-0000-0000-00000000010c",
  other: "00000000-0000-0000-0000-00000000010d",
  admin: "00000000-0000-0000-0000-0000000001ad",
  ours: "00000000-0000-0000-0000-0000000001b0",
  p1: "00000000-0000-0000-0000-0000000001b1",
  p2: "00000000-0000-0000-0000-0000000001b2",
};
let db: Db;
let opOffice: string, o1: string, o2: string;
const TERMS = "2026-12-draft";

const submit = async (addr: string) =>
  (await as<{ id: string }>(db, U.citizen,
    `select public.submit_case($1,'서울특별시','마포구','multi_unit','옥상 증축',12,'yes','{}','홍길동','010-1111-2222',true,true) as id`, [addr]))[0]!.id;
const reg = async (uid: string, name: string, no: string) =>
  (await as<{ id: string }>(db, uid, `select public.register_office($1,'대표','LIC-${no}',$2,'서울','02','{}') as id`, [name, `R-${no}`]))[0]!.id;
const offer = (c: string, o: string, note: string | null = "강화군 현장, 이번 주 가능하신지요") =>
  as<{ offer_id: string | null; assigned: boolean }>(db, U.admin, `select * from public.admin_offer_case($1,$2,$3)`, [c, o, note]);
const caseRow = async (id: string) =>
  (await db.query<{ office_id: string | null; stage: string }>(`select office_id, stage from public.cases where id=$1`, [id])).rows[0]!;
const offerRow = async (id: string) =>
  (await db.query<{ status: string; decline_reason: string | null }>(`select status, decline_reason from public.assignment_offers where id=$1`, [id])).rows[0]!;

beforeAll(async () => {
  db = await freshDb();
  for (const id of Object.values(U)) await db.query(`insert into auth.users (id) values ($1)`, [id]);
  await db.exec(`select set_config('app.bypass_guard','on',false); update public.profiles set role='admin' where id='${U.admin}'; select set_config('app.bypass_guard','',false);`);
  opOffice = await reg(U.ours, "우리건축", "0");
  o1 = await reg(U.p1, "참여일건축", "1");
  o2 = await reg(U.p2, "참여이건축", "2");
  for (const o of [opOffice, o1, o2]) await as(db, U.admin, `select public.admin_review_office($1,'approved',true)`, [o]);
  await as(db, U.admin, `select public.admin_set_operator($1)`, [opOffice]);
  await as(db, U.p1, `select public.accept_partner_terms($1,$2)`, [o1, TERMS]);
  await as(db, U.p2, `select public.accept_partner_terms($1,$2)`, [o2, TERMS]);
});

describe("배정 요청 → 수락", () => {
  it("요청만으로는 배정되지 않고, 받은 사무소만 봄 (연락처 없음)", async () => {
    const c = await submit("서울특별시 마포구 연남로 101");
    const r = (await offer(c, o1))[0]!;
    expect(r.assigned).toBe(false);
    expect(await caseRow(c)).toMatchObject({ office_id: null, stage: "submitted" });
    const seen = await as<Record<string, unknown>>(db, U.p1, `select * from public.assignment_offers where case_id=$1`, [c]);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.address_public).toBe("서울특별시 마포구 연남로");
    expect(JSON.stringify(seen)).not.toMatch(/홍길동|010-1111/);
    expect(await as(db, U.p2, `select * from public.assignment_offers where case_id=$1`, [c])).toHaveLength(0);
    expect(await as(db, U.citizen, `select * from public.assignment_offers where case_id=$1`, [c])).toHaveLength(0);
  });
  it("수락하면 배정, 다른 사무소는 대신 수락할 수 없음", async () => {
    const c = await submit("서울특별시 마포구 연남로 102");
    const id = (await offer(c, o1))[0]!.offer_id!;
    expect(await asErr(db, U.p2, `select public.respond_to_offer($1,true,null)`, [id])).toMatch(/forbidden/);
    await as(db, U.p1, `select public.respond_to_offer($1,true,null)`, [id]);
    expect(await caseRow(c)).toMatchObject({ office_id: o1, stage: "claimed" });
    expect((await offerRow(id)).status).toBe("accepted");
    expect(await asErr(db, U.p1, `select public.respond_to_offer($1,true,null)`, [id])).toMatch(/offer_not_pending/);
  });
  it("거절하면 사건은 열린 요청에 남고 사유 기록", async () => {
    const c = await submit("서울특별시 마포구 연남로 103");
    const id = (await offer(c, o1))[0]!.offer_id!;
    await as(db, U.p1, `select public.respond_to_offer($1,false,'이번 달 일정이 찼습니다')`, [id]);
    expect(await caseRow(c)).toMatchObject({ office_id: null, stage: "submitted" });
    expect(await offerRow(id)).toMatchObject({ status: "declined", decline_reason: "이번 달 일정이 찼습니다" });
  });
  it("기한이 지나면 수락 불가", async () => {
    const c = await submit("서울특별시 마포구 연남로 104");
    const id = (await offer(c, o1))[0]!.offer_id!;
    await db.query(`update public.assignment_offers set expires_at = now() - interval '1 minute' where id=$1`, [id]);
    expect(await asErr(db, U.p1, `select public.respond_to_offer($1,true,null)`, [id])).toMatch(/offer_expired/);
    expect((await caseRow(c)).office_id).toBeNull();
  });
  it("새 요청을 보내면 이전 요청은 취소, 다른 경로로 배정되면 대기 요청도 취소", async () => {
    const c = await submit("서울특별시 마포구 연남로 105");
    const first = (await offer(c, o1))[0]!.offer_id!;
    const second = (await offer(c, o2))[0]!.offer_id!;
    expect((await offerRow(first)).status).toBe("cancelled");
    // o1이 수임 신청 → 관리자가 신청을 보고 배정 → 대기 중이던 o2 요청은 취소
    await as(db, U.p1, `select * from public.apply_for_case($1,$2,'가능합니다',null,null)`, [c, o1]);
    await as(db, U.admin, `select public.admin_assign_case($1,$2)`, [c, o1]);
    expect((await offerRow(second)).status).toBe("cancelled");
    expect((await caseRow(c)).office_id).toBe(o1);
  });
  it("이미 수임 신청한 사무소나 운영 사무소에는 바로 배정", async () => {
    const c1 = await submit("서울특별시 마포구 연남로 106");
    await as(db, U.p2, `select * from public.apply_for_case($1,$2,null,null,null)`, [c1, o2]);
    expect((await offer(c1, o2))[0]).toMatchObject({ assigned: true, offer_id: null });
    expect((await caseRow(c1)).office_id).toBe(o2);
    const c2 = await submit("서울특별시 마포구 연남로 107");
    expect((await offer(c2, opOffice))[0]!.assigned).toBe(true);
    expect((await caseRow(c2)).office_id).toBe(opOffice);
  });
  it("관리자만 요청·취소, 배정된 사건에는 요청 불가", async () => {
    const c = await submit("서울특별시 마포구 연남로 108");
    expect(await asErr(db, U.p1, `select * from public.admin_offer_case($1,$2,null)`, [c, o1])).toMatch(/admin_only/);
    const id = (await offer(c, o1))[0]!.offer_id!;
    await as(db, U.admin, `select public.admin_cancel_offer($1)`, [id]);
    expect((await offerRow(id)).status).toBe("cancelled");
    await offer(c, opOffice);
    expect(await asErr(db, U.admin, `select * from public.admin_offer_case($1,$2,null)`, [c, o1])).toMatch(/already_claimed/);
  });
  it("사무소·민원인은 표를 직접 고칠 수 없음", async () => {
    expect(await asErr(db, U.p1, `insert into public.assignment_offers (case_id, office_id, case_no, address_public, offered_by, expires_at) values (gen_random_uuid(), gen_random_uuid(), 'x','x', $1, now())`, [U.p1])).toMatch(/permission denied/);
  });
});

describe("계약 전 보수 조정", () => {
  let c: string;
  const propose = (fee: number) => as(db, U.p1, `select public.propose_contract($1,$2,'현장조사·도면·신고서','2026-12-v1')`, [c, fee]);
  const requests = () => db.query<{ round: number; status: string; requested_fee_krw: string | null; answer_fee_krw: string | null; answer_note: string | null; proposed_fee_krw: string }>(
    `select round, status, requested_fee_krw, answer_fee_krw, answer_note, proposed_fee_krw from public.fee_change_requests where case_id=$1 order by round`, [c]).then((r) => r.rows);
  const fee = async () => Number((await db.query<{ fee_krw: string }>(`select fee_krw from public.contracts where case_id=$1`, [c])).rows[0]!.fee_krw);

  beforeAll(async () => {
    c = await submit("서울특별시 마포구 연남로 201");
    const id = (await offer(c, o1))[0]!.offer_id!;
    await as(db, U.p1, `select public.respond_to_offer($1,true,null)`, [id]);
  });

  it("제안 전에는 요청 불가, 소유자 본인만", async () => {
    expect(await asErr(db, U.citizen, `select public.request_fee_change($1,2500000,'조금 낮춰 주세요')`, [c])).toMatch(/fee_request_not_allowed/);
    await propose(3_300_000);
    expect(await asErr(db, U.other, `select public.request_fee_change($1,2500000,null)`, [c])).toMatch(/forbidden/);
    expect(await asErr(db, U.citizen, `select public.request_fee_change($1,null,'  ')`, [c])).toMatch(/fee_request_empty/);
  });
  it("요청 → 금액을 고쳐 답함 → 다시 요청 → 현재 금액 유지로 답함", async () => {
    await as(db, U.citizen, `select public.request_fee_change($1,2500000,'다른 곳 견적이 250만 원입니다')`, [c]);
    expect(await asErr(db, U.citizen, `select public.request_fee_change($1,2400000,null)`, [c])).toMatch(/fee_request_open/);
    // 건축사·관리자는 보고, 다른 사무소는 못 봄
    expect(await as(db, U.p1, `select id from public.fee_change_requests where case_id=$1`, [c])).toHaveLength(1);
    expect(await as(db, U.admin, `select id from public.fee_change_requests where case_id=$1`, [c])).toHaveLength(1);
    expect(await as(db, U.p2, `select id from public.fee_change_requests where case_id=$1`, [c])).toHaveLength(0);

    expect(await asErr(db, U.p2, `select public.answer_fee_request($1,2800000,null)`, [c])).toMatch(/forbidden/);
    await as(db, U.p1, `select public.answer_fee_request($1,2800000,'도면 범위를 줄여 280만 원으로 조정합니다')`, [c]);
    expect(await fee()).toBe(2_800_000);

    await as(db, U.citizen, `select public.request_fee_change($1,null,'구조안전확인이 꼭 필요한가요?')`, [c]);
    await as(db, U.p1, `select public.answer_fee_request($1,null,'신고 요건이라 빼기 어렵습니다')`, [c]);
    expect(await fee()).toBe(2_800_000);
    const rs = await requests();
    expect(rs.map((r) => [r.round, r.status, Number(r.proposed_fee_krw), r.answer_fee_krw && Number(r.answer_fee_krw)])).toEqual([
      [1, "answered", 3_300_000, 2_800_000],
      [2, "answered", 2_800_000, 2_800_000],
    ]);
    expect(await asErr(db, U.p1, `select public.answer_fee_request($1,null,null)`, [c])).toMatch(/no_open_fee_request/);
  });
  it("계약 제안 화면에서 다시 제안해도 열린 요청은 답함으로 닫힘", async () => {
    await as(db, U.citizen, `select public.request_fee_change($1,2600000,null)`, [c]);
    await propose(2_700_000);
    const last = (await requests()).at(-1)!;
    expect(last).toMatchObject({ status: "answered" });
    expect(Number(last.answer_fee_krw)).toBe(2_700_000);
  });
  it("횟수 상한 설정", async () => {
    await as(db, U.admin, `select public.admin_set_setting('fee_change_max_requests', '3'::jsonb)`);
    expect(await asErr(db, U.citizen, `select public.request_fee_change($1,2000000,null)`, [c])).toMatch(/fee_request_limit/);
    await as(db, U.admin, `select public.admin_set_setting('fee_change_max_requests', '0'::jsonb)`);
  });
  it("서명하면 열린 요청은 닫히고, 서명 뒤에는 요청 불가", async () => {
    await as(db, U.citizen, `select public.request_fee_change($1,2500000,null)`, [c]);
    await as(db, U.citizen, `select public.sign_contract($1,2700000)`, [c]);
    expect((await requests()).at(-1)!.status).toBe("closed");
    expect(await asErr(db, U.citizen, `select public.request_fee_change($1,2500000,null)`, [c])).toMatch(/fee_request_not_allowed/);
  });
});

describe("비로그인(쿠키) 소유자 보수 조정", () => {
  it("토큰으로 요청·조회, 토큰이 틀리면 거부", async () => {
    const a = (await as<{ case_id: string; access_token: string }>(db, null,
      `select * from public.submit_case_anon('서울특별시 마포구 연남로 301','서울특별시','마포구','multi_unit','옥탑 증축',14.9,'yes','{}','김소유','010-0000-0000',true,true)`))[0]!;
    await offer(a.case_id, opOffice);
    await as(db, U.ours, `select public.propose_contract($1,3000000,'범위','2026-12-v1')`, [a.case_id]);
    expect(await asErr(db, null, `select public.request_fee_change_by_token($1,'wrong',2500000,null)`, [a.case_id])).toMatch(/forbidden/);
    await as(db, null, `select public.request_fee_change_by_token($1,$2,2500000,'조정 부탁드립니다')`, [a.case_id, a.access_token]);
    const mine = await as<{ round: number; status: string; requested_fee_krw: string }>(db, null, `select * from public.get_fee_requests_by_tokens($1)`, [[a.access_token]]);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ round: 1, status: "open" });
    expect(Number(mine[0]!.requested_fee_krw)).toBe(2_500_000);
    expect(await as(db, null, `select * from public.get_fee_requests_by_tokens($1)`, [["0".repeat(64)]])).toHaveLength(0);
    // 반환(계약 삭제)되면 열린 요청은 닫힘
    await as(db, U.ours, `select public.release_case($1)`, [a.case_id]);
    expect((await as<{ status: string }>(db, null, `select status from public.get_fee_requests_by_tokens($1)`, [[a.access_token]]))[0]!.status).toBe("closed");
  });
});
