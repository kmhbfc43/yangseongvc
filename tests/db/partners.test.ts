import { beforeAll, describe, expect, it } from "vitest";
import { as, asErr, freshDb, type Db } from "./harness";

// 2026-12-16 참여 사무소 구조: 수임 신청 → 관리자 배정 (자동 배정은 설정), 운영 사무소, 약관 동의, 동료 초대
const U = {
  citizen: "00000000-0000-0000-0000-00000000000c",
  admin: "00000000-0000-0000-0000-0000000000ad",
  ours: "00000000-0000-0000-0000-0000000000b0",   // 운영 사무소 (대표 건축사)
  p1: "00000000-0000-0000-0000-0000000000b1",     // 참여 사무소 1
  p2: "00000000-0000-0000-0000-0000000000b2",     // 참여 사무소 2
  colleague: "00000000-0000-0000-0000-0000000000b3",
  stranger: "00000000-0000-0000-0000-0000000000b4",
};

let db: Db;
let opOffice: string, o1: string, o2: string;
const TERMS = "2026-12-draft";

const submit = async (addr = "서울특별시 마포구 연남로 12-3") =>
  (await as<{ id: string }>(db, U.citizen,
    `select public.submit_case($1,'서울특별시','마포구','multi_unit','옥상 증축',12,'yes',$2,'홍길동','010-1111-2222',true,true) as id`,
    [addr, JSON.stringify({ selfCheck: { result: { eligibility: { verdict: "eligible" }, estimate: { total: 5370000 } } } })]))[0]!.id;
const reg = async (uid: string, name: string, no: string) =>
  (await as<{ id: string }>(db, uid, `select public.register_office($1,'대표','LIC-${no}',$2,'서울','02','{}') as id`, [name, `R-${no}`]))[0]!.id;
const apply = (uid: string, c: string, o: string, note = "다음 주 방문 가능", fee: number | null = 1500000) =>
  as<{ application_id: string; assigned: boolean }>(db, uid, `select * from public.apply_for_case($1,$2,$3,$4,'2026-12-22')`, [c, o, note, fee]);
const caseRow = async (id: string) =>
  (await db.query<{ office_id: string | null; stage: string; assigned_architect_id: string | null }>(`select office_id, stage, assigned_architect_id from public.cases where id=$1`, [id])).rows[0]!;

beforeAll(async () => {
  db = await freshDb();
  for (const id of Object.values(U)) await db.query(`insert into auth.users (id) values ($1)`, [id]);
  await db.exec(`select set_config('app.bypass_guard','on',false); update public.profiles set role='admin' where id='${U.admin}'; select set_config('app.bypass_guard','',false);`);
  opOffice = await reg(U.ours, "우리건축", "0");
  o1 = await reg(U.p1, "참여일건축", "1");
  o2 = await reg(U.p2, "참여이건축", "2");
  for (const o of [opOffice, o1, o2]) await as(db, U.admin, `select public.admin_review_office($1,'approved',true)`, [o]);
  await as(db, U.admin, `select public.admin_set_operator($1)`, [opOffice]);
});

describe("설정 기본값", () => {
  it("수동 배정이 기본, 약관 버전 공개", async () => {
    const s = (await as<{ s: Record<string, unknown> }>(db, null, `select public.public_settings() as s`))[0]!.s;
    expect(s.case_auto_assign).toBe(false);
    expect(s.partner_terms_version).toBe(TERMS);
  });
});

describe("약관 동의 전에는 수임 신청 불가", () => {
  it("미동의 참여 사무소 → partner_terms_required", async () => {
    const c = await submit();
    expect(await asErr(db, U.p1, `select * from public.apply_for_case($1,$2,null,null,null)`, [c, o1])).toMatch(/partner_terms_required/);
  });
  it("다른 버전에는 동의할 수 없음, 남의 사무소 대신 동의 불가", async () => {
    expect(await asErr(db, U.p1, `select public.accept_partner_terms($1,'old')`, [o1])).toMatch(/terms_version_mismatch/);
    expect(await asErr(db, U.p2, `select public.accept_partner_terms($1,$2)`, [o1, TERMS])).toMatch(/forbidden/);
  });
  it("동의 후 신청 가능", async () => {
    await as(db, U.p1, `select public.accept_partner_terms($1,$2)`, [o1, TERMS]);
    await as(db, U.p2, `select public.accept_partner_terms($1,$2)`, [o2, TERMS]);
    const c = await submit("서울특별시 마포구 연남로 20");
    const r = (await apply(U.p1, c, o1))[0]!;
    expect(r.assigned).toBe(false);
  });
  it("사무소가 약관 컬럼을 직접 바꿀 수 없음", async () => {
    expect(await asErr(db, U.p1, `update public.offices set partner_terms_version='x' where id=$1`, [o1])).toMatch(/permission denied/);
  });
});

describe("열린 요청: 개인정보 없음, 내 신청 표시", () => {
  it("주소 가림, 연락처 없음, 자가진단 금액, 내 신청 상태", async () => {
    const c = await submit("서울특별시 마포구 연남로 33-1");
    await apply(U.p1, c, o1);
    const mine = (await as<Record<string, unknown>>(db, U.p1, `select * from public.list_open_calls() where case_id=$1`, [c]))[0]!;
    expect(mine.address_public).toBe("서울특별시 마포구 연남로");
    expect(JSON.stringify(mine)).not.toMatch(/홍길동|010-1111/);
    expect(Number(mine.self_check_total)).toBe(5370000);
    expect(mine.self_check_verdict).toBe("eligible");
    expect(mine.my_application_status).toBe("pending");
    const theirs = (await as<Record<string, unknown>>(db, U.p2, `select * from public.list_open_calls() where case_id=$1`, [c]))[0]!;
    expect(theirs.my_application_id).toBeNull();
  });
  it("배정 전 참여 사무소는 사건 행·연락처를 못 봄", async () => {
    const c = await submit("서울특별시 마포구 연남로 40");
    await apply(U.p1, c, o1);
    expect(await as(db, U.p1, `select * from public.cases where id=$1`, [c])).toHaveLength(0);
    expect(await as(db, U.p1, `select * from public.case_contacts where case_id=$1`, [c])).toHaveLength(0);
  });
  it("신청 내역에 접수번호·가린 주소 보관", async () => {
    const c = await submit("서울특별시 마포구 연남로 39");
    await apply(U.p1, c, o1);
    const r = (await as<{ case_no: string; address_public: string }>(db, U.p1, `select case_no, address_public from public.case_applications where case_id=$1`, [c]))[0]!;
    expect(r.case_no).toMatch(/^SP-/);
    expect(r.address_public).toBe("서울특별시 마포구 연남로");
  });
  it("다른 사무소의 신청은 안 보임, 관리자는 전부 봄", async () => {
    const c = await submit("서울특별시 마포구 연남로 41");
    await apply(U.p1, c, o1); await apply(U.p2, c, o2);
    expect(await as(db, U.p1, `select office_id from public.case_applications where case_id=$1`, [c])).toEqual([{ office_id: o1 }]);
    expect(await as(db, U.admin, `select id from public.case_applications where case_id=$1`, [c])).toHaveLength(2);
  });
  it("신청은 직접 INSERT 불가 (함수로만)", async () => {
    const c = await submit("서울특별시 마포구 연남로 42");
    expect(await asErr(db, U.p1, `insert into public.case_applications (case_id, office_id, applied_by) values ($1,$2,$3)`, [c, o1, U.p1])).toMatch(/permission denied/);
  });
  it("같은 사건에 다시 신청하면 메모만 갱신 (중복 없음)", async () => {
    const c = await submit("서울특별시 마포구 연남로 43");
    await apply(U.p1, c, o1, "첫 메모"); await apply(U.p1, c, o1, "수정 메모");
    const rows = await as<{ note: string }>(db, U.p1, `select note from public.case_applications where case_id=$1`, [c]);
    expect(rows).toEqual([{ note: "수정 메모" }]);
  });
});

describe("관리자 배정", () => {
  it("신청자 중 하나에 배정 → 나머지는 거절, 배정 사무소만 연락처 열람", async () => {
    const c = await submit("서울특별시 마포구 연남로 50");
    await apply(U.p1, c, o1); await apply(U.p2, c, o2);
    expect(await asErr(db, U.p1, `select public.admin_assign_case($1,$2)`, [c, o1])).toMatch(/admin_only/);
    await as(db, U.admin, `select public.admin_assign_case($1,$2)`, [c, o2]);
    const r = await caseRow(c);
    expect(r).toMatchObject({ office_id: o2, stage: "claimed", assigned_architect_id: U.p2 });
    expect(await as(db, U.p2, `select owner_name from public.case_contacts where case_id=$1`, [c])).toEqual([{ owner_name: "홍길동" }]);
    expect(await as(db, U.p1, `select * from public.case_contacts where case_id=$1`, [c])).toHaveLength(0);
    expect(await as(db, U.p1, `select status from public.case_applications where case_id=$1`, [c])).toEqual([{ status: "declined" }]);
    expect(await as(db, U.p2, `select status from public.case_applications where case_id=$1`, [c])).toEqual([{ status: "accepted" }]);
  });
  it("신청 없이 운영 사무소로 바로 배정", async () => {
    const c = await submit("서울특별시 마포구 연남로 51");
    await as(db, U.admin, `select public.admin_assign_case($1,$2)`, [c, opOffice]);
    expect(await caseRow(c)).toMatchObject({ office_id: opOffice, stage: "claimed" });
    expect(await as(db, U.ours, `select owner_phone from public.case_contacts where case_id=$1`, [c])).toEqual([{ owner_phone: "010-1111-2222" }]);
  });
  it("계약 서명 전에는 재배정 가능 (이전 사무소의 계약 제안 삭제), 서명 후에는 불가", async () => {
    const c = await submit("서울특별시 마포구 연남로 52");
    await as(db, U.admin, `select public.admin_assign_case($1,$2)`, [c, o1]);
    await as(db, U.p1, `select public.propose_contract($1, 800000, '현장조사·도면·신고 대행', 'v1')`, [c]);
    await as(db, U.admin, `select public.admin_assign_case($1,$2)`, [c, o2]);
    expect(await caseRow(c)).toMatchObject({ office_id: o2 });
    expect((await db.query(`select * from public.contracts where case_id=$1`, [c])).rows).toHaveLength(0);
    expect(await as(db, U.p1, `select * from public.cases where id=$1`, [c])).toHaveLength(0);

    await as(db, U.p2, `select public.propose_contract($1, 900000, '현장조사·도면·신고 대행', 'v1')`, [c]);
    await as(db, U.citizen, `select public.sign_contract($1, 900000)`, [c]);
    expect(await asErr(db, U.admin, `select public.admin_assign_case($1,$2)`, [c, o1])).toMatch(/already_claimed/);
  });
  it("미승인·정지 사무소에는 배정 불가", async () => {
    const c = await submit("서울특별시 마포구 연남로 53");
    const pend = await reg(U.stranger, "대기건축", "9");
    expect(await asErr(db, U.admin, `select public.admin_assign_case($1,$2)`, [c, pend])).toMatch(/office_not_dispatchable/);
  });
  it("관리자 신청 거절, 사무소 신청 취소", async () => {
    const c = await submit("서울특별시 마포구 연남로 54");
    const a1 = (await apply(U.p1, c, o1))[0]!.application_id;
    const a2 = (await apply(U.p2, c, o2))[0]!.application_id;
    await as(db, U.admin, `select public.admin_decline_application($1)`, [a1]);
    expect(await asErr(db, U.p1, `select public.withdraw_application($1)`, [a2])).toMatch(/cannot_withdraw_application/);
    await as(db, U.p2, `select public.withdraw_application($1)`, [a2]);
    expect(await as(db, U.admin, `select status from public.case_applications where case_id=$1 order by status`, [c]))
      .toEqual([{ status: "declined" }, { status: "withdrawn" }]);
  });
  it("배정된 사무소가 반환하면 다시 열린 요청으로", async () => {
    const c = await submit("서울특별시 마포구 연남로 55");
    await apply(U.p1, c, o1);
    await as(db, U.admin, `select public.admin_assign_case($1,$2)`, [c, o1]);
    await as(db, U.p1, `select public.release_case($1)`, [c]);
    expect(await caseRow(c)).toMatchObject({ office_id: null, stage: "submitted" });
    expect(await as(db, U.p1, `select status from public.case_applications where case_id=$1`, [c])).toEqual([{ status: "withdrawn" }]);
    expect(await as(db, U.p2, `select case_id from public.list_open_calls() where case_id=$1`, [c])).toHaveLength(1);
  });
});

describe("자동 배정 설정", () => {
  it("켜면 먼저 신청한 사무소에 바로 배정, 다음 신청은 already_claimed", async () => {
    await as(db, U.admin, `select public.admin_set_setting('case_auto_assign','true')`);
    const c = await submit("서울특별시 마포구 연남로 60");
    expect((await apply(U.p2, c, o2))[0]!.assigned).toBe(true);
    expect(await asErr(db, U.p1, `select * from public.apply_for_case($1,$2,null,null,null)`, [c, o1])).toMatch(/already_claimed/);
    expect(await caseRow(c)).toMatchObject({ office_id: o2, stage: "claimed" });
    await as(db, U.admin, `select public.admin_set_setting('case_auto_assign','false')`);
  });
  it("수동 모드에서 claim_case는 거절", async () => {
    const c = await submit("서울특별시 마포구 연남로 61");
    expect(await asErr(db, U.p1, `select public.claim_case($1,$2)`, [c, o1])).toMatch(/manual_assignment/);
  });
  it("자동 모드에서도 남의 배정 사건은 가로챌 수 없음", async () => {
    await as(db, U.admin, `select public.admin_set_setting('case_auto_assign','true')`);
    const c = await submit("서울특별시 마포구 연남로 62");
    await apply(U.p1, c, o1);
    expect(await asErr(db, U.p2, `select public.claim_case($1,$2)`, [c, o2])).toMatch(/already_claimed/);
    expect(await caseRow(c)).toMatchObject({ office_id: o1 });
    await as(db, U.admin, `select public.admin_set_setting('case_auto_assign','false')`);
  });
});

describe("운영 사무소", () => {
  it("한 곳만, 관리자만 지정, 사무소가 직접 못 바꿈", async () => {
    await as(db, U.admin, `select public.admin_set_operator($1)`, [o1]);
    expect((await db.query(`select id from public.offices where is_operator`)).rows).toEqual([{ id: o1 }]);
    await as(db, U.admin, `select public.admin_set_operator($1)`, [opOffice]);
    expect((await db.query(`select id from public.offices where is_operator`)).rows).toEqual([{ id: opOffice }]);
    expect(await asErr(db, U.p1, `select public.admin_set_operator($1)`, [o1])).toMatch(/admin_only/);
    expect(await asErr(db, U.p1, `update public.offices set is_operator=true where id=$1`, [o1])).toMatch(/permission denied/);
  });
  it("운영 사무소는 약관 동의 없이 신청 가능", async () => {
    const c = await submit("서울특별시 마포구 연남로 70");
    expect((await apply(U.ours, c, opOffice))[0]!.assigned).toBe(false);
  });
});

describe("사무소 정보·동료", () => {
  it("소속 건축사는 연락처·지역·소개 수정, 이름·번호는 못 바꿈", async () => {
    await as(db, U.p1, `update public.offices set phone='02-999-9999', intro='연남동 다세대 전문' where id=$1`, [o1]);
    expect((await db.query(`select phone, intro from public.offices where id=$1`, [o1])).rows).toEqual([{ phone: "02-999-9999", intro: "연남동 다세대 전문" }]);
    expect(await asErr(db, U.p1, `update public.offices set office_reg_no='X' where id=$1`, [o1])).toMatch(/permission denied/);
    // 다른 사무소는 수정 불가 (행이 안 보여 0건)
    await as(db, U.p2, `update public.offices set phone='hack' where id=$1`, [o1]);
    expect((await db.query(`select phone from public.offices where id=$1`, [o1])).rows[0]).toEqual({ phone: "02-999-9999" });
  });
  it("초대 코드로 동료 합류 → 같은 권한, 코드는 한 번만", async () => {
    expect(await asErr(db, U.p2, `select public.create_office_invite($1)`, [o1])).toMatch(/forbidden/);
    const code = (await as<{ code: string }>(db, U.p1, `select public.create_office_invite($1) as code`, [o1]))[0]!.code;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect((await as<{ id: string }>(db, U.colleague, `select public.join_office($1) as id`, [code.toLowerCase()]))[0]!.id).toBe(o1);
    expect(await asErr(db, U.stranger, `select public.join_office($1)`, [code])).toMatch(/invite_invalid/);
    expect((await db.query(`select role from public.profiles where id=$1`, [U.colleague])).rows[0]).toEqual({ role: "architect" });
    // 동료도 초대 코드 발급 가능 (대표·직원 구분 없음), 서로 이름이 보임
    const code2 = (await as<{ code: string }>(db, U.colleague, `select public.create_office_invite($1) as code`, [o1]))[0]!.code;
    expect(code2).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(code2).not.toBe(code);
    expect(await as(db, U.colleague, `select id from public.profiles where id=$1`, [U.p1])).toHaveLength(1);
    expect(await as(db, U.p2, `select id from public.profiles where id=$1`, [U.p1])).toHaveLength(0);
  });
  it("나가기: 본인만, 마지막 한 명은 못 나감", async () => {
    expect(await asErr(db, U.colleague, `select public.leave_office($1,$2)`, [o1, U.p1])).toMatch(/forbidden/);
    await as(db, U.colleague, `select public.leave_office($1)`, [o1]);
    expect(await asErr(db, U.p1, `select public.leave_office($1)`, [o1])).toMatch(/last_member/);
  });
  it("자격 서류: 소속 사무소 폴더에만 업로드, 관리자 열람", async () => {
    await as(db, U.p1, `insert into storage.objects (bucket_id, name) values ('office-docs', $1)`, [`${o1}/license.pdf`]);
    expect(await asErr(db, U.p2, `insert into storage.objects (bucket_id, name) values ('office-docs', $1)`, [`${o1}/x.pdf`])).toMatch(/row-level security/);
    expect(await as(db, U.p2, `select name from storage.objects where bucket_id='office-docs'`)).toHaveLength(0);
    expect(await as(db, U.admin, `select name from storage.objects where bucket_id='office-docs'`)).toHaveLength(1);
  });
});

describe("공개 사무소 목록 (제3자 제공 받는 곳 안내)", () => {
  it("로그인 없이 승인 사무소만, 사업자 공개 정보만", async () => {
    const rows = await as<Record<string, unknown>>(db, null, `select * from public.public_offices()`);
    const names = rows.map((r) => r.name);
    expect(names).toContain("우리건축");
    expect(names).not.toContain("대기건축");
    expect(rows[0]!.is_operator).toBe(true);
    expect(Object.keys(rows[0]!).sort()).toEqual(["address", "is_operator", "name", "phone", "representative_name", "service_sigungu"]);
  });
});

describe("이전 단계로 되돌리기 (2026-12-17)", () => {
  const at = async (c: string, stage: string, filed: string | null = null) =>
    db.exec(`select set_config('app.bypass_guard','on',false); update public.cases set office_id='${opOffice}', stage='${stage}', filed_at=${filed ? `'${filed}'` : "null"} where id='${c}'; select set_config('app.bypass_guard','',false);`);
  it("신고 → 현장조사로 되돌리면 신고일이 지워지고, 기록에 back 표시", async () => {
    const c = await submit("서울특별시 마포구 연남로 77");
    await at(c, "filed", "2026-12-20");
    await as(db, U.ours, `select public.transition_case($1,'surveying','신고서 보완')`, [c]);
    const r = (await db.query<{ stage: string; filed_at: string | null }>(`select stage, filed_at from public.cases where id=$1`, [c])).rows[0]!;
    expect(r.stage).toBe("surveying");
    expect(r.filed_at).toBeNull();
    const log = (await db.query<{ detail: { back: boolean; from: string; note: string } }>(`select detail from public.audit_log where case_id=$1 and action='stage_changed' order by at desc limit 1`, [c])).rows[0]!;
    expect(log.detail).toMatchObject({ back: true, from: "filed", note: "신고서 보완" });
  });
  it("계약 체결은 되돌릴 수 없고, 소유자는 되돌릴 수 없음", async () => {
    const c = await submit("서울특별시 마포구 연남로 78");
    await at(c, "contracted");
    expect(await asErr(db, U.ours, `select public.transition_case($1,'claimed')`, [c])).toMatch(/use_dedicated_function|transition_not_allowed/);
    await at(c, "under_review");
    expect(await asErr(db, U.citizen, `select public.transition_case($1,'filed')`, [c])).toMatch(/transition_not_allowed|forbidden/);
    await as(db, U.ours, `select public.transition_case($1,'filed')`, [c]);
  });
});
