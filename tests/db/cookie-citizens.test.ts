import { beforeAll, describe, expect, it } from "vitest";
import { as, asErr, freshDb, type Db, legacyFirstCome } from "./harness";

const U = {
  citizen: "00000000-0000-0000-0000-00000000000c",
  archX: "00000000-0000-0000-0000-0000000000b1",
  archAuto: "00000000-0000-0000-0000-0000000000b2",
  admin: "00000000-0000-0000-0000-0000000000ae",
};
let db: Db, officeX: string;
const submitAnon = (addr = "서울특별시 마포구 연남로5길 24") =>
  as<{ case_id: string; case_no: string; access_token: string }>(db, null,
    `select * from public.submit_case_anon($1,'서울특별시','마포구','multi_unit','옥탑 증축',14.9,'yes','{}','홍길동','010-0000-0000',true,true)`, [addr]);

beforeAll(async () => {
  db = await freshDb();
  for (const id of Object.values(U)) await db.query(`insert into auth.users (id) values ($1)`, [id]);
  await db.exec(`select set_config('app.bypass_guard','on',false); update public.profiles set role='admin' where id='${U.admin}'; select set_config('app.bypass_guard','',false);`);
  officeX = (await as<{ id: string }>(db, U.archX, `select public.register_office('알파','김','1','R-1','서울','02','{마포구}') as id`))[0]!.id;
  await as(db, U.admin, `select public.admin_review_office($1,'approved',true)`, [officeX]);
  await legacyFirstCome(db);
});

describe("쿠키(토큰) 민원인", () => {
  it("로그인 없이 접수하고 토큰을 받음, 토큰 원문은 저장 안 함", async () => {
    const [r] = await submitAnon();
    expect(r!.access_token).toMatch(/^[0-9a-f]{64}$/);
    const raw = await db.query<{ n: number }>(`select count(*)::int n from public.cases where access_token_hash::text like '%' || $1 || '%'`, [r!.access_token]);
    expect(raw.rows[0]!.n).toBe(0);
  });
  it("동의 없으면 거부", async () => {
    expect(await asErr(db, null, `select * from public.submit_case_anon('서울 어딘가 1-1','서울','마포','multi_unit','x',1,'yes','{}','a','010-1111-1111',false,true)`)).toMatch(/consent_required/);
  });
  it("anon은 테이블을 직접 읽을 수 없음", async () => {
    expect(await asErr(db, null, `select * from public.cases`)).toMatch(/permission denied/);
  });
  it("토큰으로 본인 사건만 조회, 틀린 토큰은 빈 결과", async () => {
    const [a] = await submitAnon("서울특별시 마포구 연남로 1");
    const mine = await as<{ case_id: string }>(db, null, `select * from public.get_cases_by_tokens($1)`, [[a!.access_token]]);
    expect(mine.map((x) => x.case_id)).toEqual([a!.case_id]);
    expect(await as(db, null, `select * from public.get_cases_by_tokens($1)`, [["0".repeat(64)]])).toHaveLength(0);
  });
  it("토큰 21개 이상은 거부", async () => {
    expect(await asErr(db, null, `select * from public.get_cases_by_tokens($1)`, [Array.from({ length: 21 }, (_, i) => String(i))])).toMatch(/too_many_tokens/);
  });
  it("대기열에 보이고 건축사가 수임, 연락처는 수임 후에만", async () => {
    const [a] = await submitAnon("서울특별시 마포구 연남로 2");
    const calls = await as<{ case_id: string }>(db, U.archX, `select case_id from public.list_open_calls()`);
    expect(calls.map((c) => c.case_id)).toContain(a!.case_id);
    await as(db, U.archX, `select public.claim_case($1,$2)`, [a!.case_id, officeX]);
    expect(await as(db, U.archX, `select owner_name from public.case_contacts where case_id=$1`, [a!.case_id])).toEqual([{ owner_name: "홍길동" }]);
  });
  it("토큰으로 계약 서명: 금액이 다르면 거부, 맞으면 contracted", async () => {
    const [a] = await submitAnon("서울특별시 마포구 연남로 3");
    await as(db, U.archX, `select public.claim_case($1,$2)`, [a!.case_id, officeX]);
    await as(db, U.archX, `select public.propose_contract($1, 3300000, '양성화 신고 대행 일체', 'terms-v1')`, [a!.case_id]);
    expect(await asErr(db, null, `select public.sign_contract_by_token($1,$2,1000)`, [a!.case_id, a!.access_token])).toMatch(/contract_changed/);
    expect(await asErr(db, null, `select public.sign_contract_by_token($1,$2,3300000)`, [a!.case_id, "wrong"])).toMatch(/cannot_sign/);
    await as(db, null, `select public.sign_contract_by_token($1,$2,3300000)`, [a!.case_id, a!.access_token]);
    const [c] = await as<{ stage: string; citizen_signed: boolean }>(db, null, `select stage, citizen_signed from public.get_cases_by_tokens($1)`, [[a!.access_token]]);
    expect(c).toMatchObject({ stage: "contracted", citizen_signed: true });
  });
  it("철회: 계약 전에는 가능, 계약 후에는 불가", async () => {
    const [a] = await submitAnon("서울특별시 마포구 연남로 4");
    await as(db, null, `select public.withdraw_case_by_token($1,$2)`, [a!.case_id, a!.access_token]);
    const [c] = await as<{ stage: string }>(db, null, `select stage from public.get_cases_by_tokens($1)`, [[a!.access_token]]);
    expect(c!.stage).toBe("withdrawn");
    expect(await asErr(db, null, `select public.withdraw_case_by_token($1,$2)`, [a!.case_id, a!.access_token])).toMatch(/cannot_withdraw/);
  });
});

describe("쿠키 사건 → 로그인 계정 연결 (설정으로 켬)", () => {
  it("기본값(꺼짐)이면 거부, 관리자가 켜면 연결됨", async () => {
    const [a] = await submitAnon("서울특별시 마포구 연남로 5");
    expect(await asErr(db, U.citizen, `select public.link_cases_to_me($1)`, [[a!.access_token]])).toMatch(/linking_disabled/);
    expect(await asErr(db, U.citizen, `select public.admin_set_setting('link_anonymous_cases_on_login','true')`)).toMatch(/admin_only/);
    await as(db, U.admin, `select public.admin_set_setting('link_anonymous_cases_on_login','true')`);
    expect(await as(db, U.citizen, `select public.link_cases_to_me($1) as n`, [[a!.access_token]])).toEqual([{ n: 1 }]);
    expect((await as<{ id: string }>(db, U.citizen, `select id from public.cases`)).map((x) => x.id)).toContain(a!.case_id);
    expect(await as(db, U.citizen, `select public.link_cases_to_me($1) as n`, [[a!.access_token]])).toEqual([{ n: 0 }]); // already linked
  });
  it("공개 설정은 누구나 읽음, 설정 표는 관리자만", async () => {
    expect((await as<{ s: Record<string, boolean> }>(db, null, `select public.public_settings() as s`))[0]!.s).toMatchObject({ link_anonymous_cases_on_login: true });
    expect(await as(db, U.citizen, `select * from public.app_settings`)).toHaveLength(0);
    expect((await as(db, U.admin, `select * from public.app_settings`)).length).toBeGreaterThanOrEqual(3);
  });
  it("없는 설정 키는 거부", async () => {
    expect(await asErr(db, U.admin, `select public.admin_set_setting('nope','true')`)).toMatch(/setting_unknown/);
  });
});

describe("건축사사무소 승인 방식 전환", () => {
  it("기본: 관리자 확인 전에는 pending, 대기열 안 보임", async () => {
    const id = (await as<{ id: string }>(db, U.archAuto, `select public.register_office('베타','이','2','R-2','서울','02','{}') as id`))[0]!.id;
    const [o] = await as<{ status: string }>(db, U.archAuto, `select status from public.offices where id=$1`, [id]);
    expect(o!.status).toBe("pending");
    expect(await as(db, U.archAuto, `select * from public.list_open_calls()`)).toHaveLength(0);
  });
  it("자동 승인 켜면 등록 즉시 승인·배차 허용·건축사 역할", async () => {
    await as(db, U.admin, `select public.admin_set_setting('office_auto_approve','true')`);
    const user = "00000000-0000-0000-0000-0000000000b3";
    await db.query(`insert into auth.users (id) values ($1)`, [user]);
    const id = (await as<{ id: string }>(db, user, `select public.register_office('감마','박','3','R-3','서울','02','{}') as id`))[0]!.id;
    const [o] = await as<{ status: string; dispatch_enabled: boolean }>(db, user, `select status, dispatch_enabled from public.offices where id=$1`, [id]);
    expect(o).toEqual({ status: "approved", dispatch_enabled: true });
    expect(await as(db, user, `select role from public.profiles where id=auth.uid()`)).toEqual([{ role: "architect" }]);
    expect((await as(db, user, `select * from public.list_open_calls()`)).length).toBeGreaterThan(0);
    await as(db, U.admin, `select public.admin_set_setting('office_auto_approve','false')`);
  });
  it("건축사는 자기 사무소를 직접 승인할 수 없음 (자동 승인 꺼진 상태)", async () => {
    const user = "00000000-0000-0000-0000-0000000000b4";
    await db.query(`insert into auth.users (id) values ($1)`, [user]);
    const id = (await as<{ id: string }>(db, user, `select public.register_office('델타','최','4','R-4','서울','02','{}') as id`))[0]!.id;
    expect(await asErr(db, user, `update public.offices set status='approved' where id=$1`, [id])).toMatch(/office_status_change_forbidden|permission denied/);
  });
});

describe("anon 권한 경계", () => {
  it("anon은 관리자 설정·계정 연결 함수를 실행할 수 없음", async () => {
    expect(await asErr(db, null, `select public.admin_set_setting('office_auto_approve','true')`)).toMatch(/permission denied/);
    expect(await asErr(db, null, `select public.link_cases_to_me('{}')`)).toMatch(/permission denied/);
  });
});
