import { beforeAll, describe, expect, it } from "vitest";
import { as, asErr, freshDb, legacyFirstCome, type Db } from "./harness";
import { TRANSITIONS } from "@/domain";

const U = {
  citizenA: "00000000-0000-0000-0000-00000000000a",
  citizenB: "00000000-0000-0000-0000-00000000000b",
  archX: "00000000-0000-0000-0000-0000000000a1",
  archY: "00000000-0000-0000-0000-0000000000a2",
  archPending: "00000000-0000-0000-0000-0000000000a3",
  admin: "00000000-0000-0000-0000-0000000000ad",
};

let db: Db;
let officeX: string, officeY: string, officePending: string, caseId: string;

const submit = (uid: string, addr = "서울특별시 서초구 언남로11길 7-19") =>
  as<{ id: string }>(db, uid,
    `select public.submit_case($1,'서울특별시','서초구','multi_unit','옥상 판넬 증축',14.94,'yes','{}','홍길동','010-0000-0000',true,true) as id`,
    [addr]);

beforeAll(async () => {
  db = await freshDb();
  for (const id of Object.values(U)) await db.query(`insert into auth.users (id) values ($1)`, [id]);
  await db.exec(`select set_config('app.bypass_guard','on',false); update public.profiles set role='admin' where id='${U.admin}'; select set_config('app.bypass_guard','',false);`);

  officeX = (await as<{ id: string }>(db, U.archX, `select public.register_office('알파건축','김건축','11111','서초-0001','서초구','02-000-0000','{서초구}') as id`))[0]!.id;
  officeY = (await as<{ id: string }>(db, U.archY, `select public.register_office('베타건축','이건축','22222','동작-0002','동작구','02-000-0001','{동작구}') as id`))[0]!.id;
  officePending = (await as<{ id: string }>(db, U.archPending, `select public.register_office('감마건축','박건축','33333','마포-0003','마포구','02-000-0002','{마포구}') as id`))[0]!.id;
  await as(db, U.admin, `select public.admin_review_office($1,'approved',true)`, [officeX]);
  await as(db, U.admin, `select public.admin_review_office($1,'approved',true)`, [officeY]);
  await legacyFirstCome(db);

  caseId = (await submit(U.citizenA))[0]!.id;
});

describe("접수와 열람 권한", () => {
  it("anon은 아무것도 못 읽음", async () => {
    expect(await asErr(db, null, `select * from public.cases`)).toMatch(/permission denied/);
  });
  it("동의 없으면 접수 불가", async () => {
    const e = await asErr(db, U.citizenB, `select public.submit_case('서울 어딘가 1-1','서울','서초','multi_unit','x',1,'yes','{}','a','010-1111-1111',false,true)`);
    expect(e).toMatch(/consent_required/);
  });
  it("다른 민원인은 남의 사건을 볼 수 없음", async () => {
    expect(await as(db, U.citizenB, `select id from public.cases`)).toHaveLength(0);
    expect(await as(db, U.citizenB, `select * from public.case_contacts`)).toHaveLength(0);
  });
  it("민원인은 자기 사건을 봄", async () => {
    expect(await as(db, U.citizenA, `select id from public.cases`)).toHaveLength(1);
  });
  it("민원인은 자기 역할을 admin으로 바꿀 수 없음", async () => {
    expect(await asErr(db, U.citizenA, `update public.profiles set role='admin' where id=auth.uid()`)).toMatch(/role_change_forbidden/);
  });
  it("건축사는 수임 전 사건 행·개인정보에 접근 불가", async () => {
    expect(await as(db, U.archX, `select id from public.cases`)).toHaveLength(0);
    expect(await as(db, U.archX, `select * from public.case_contacts`)).toHaveLength(0);
  });
});

describe("배차 대기열과 선착순 수임", () => {
  it("대기열에는 마스킹된 주소만, 개인정보 없음", async () => {
    const rows = await as<Record<string, unknown>>(db, U.archX, `select * from public.list_open_calls()`);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.address_public).toBe("서울특별시 서초구 언남로11길");
    expect(Object.keys(rows[0]!)).not.toContain("owner_name");
    expect(Object.keys(rows[0]!)).not.toContain("address");
  });
  it("미승인 사무소는 대기열이 비어 있고 수임 불가", async () => {
    expect(await as(db, U.archPending, `select * from public.list_open_calls()`)).toHaveLength(0);
    expect(await asErr(db, U.archPending, `select public.claim_case($1,$2)`, [caseId, officePending])).toMatch(/office_not_dispatchable/);
  });
  it("다른 사무소 명의로 수임 불가", async () => {
    expect(await asErr(db, U.archX, `select public.claim_case($1,$2)`, [caseId, officeY])).toMatch(/office_not_dispatchable/);
  });
  it("X가 먼저 수임 → Y는 already_claimed", async () => {
    await as(db, U.archX, `select public.claim_case($1,$2)`, [caseId, officeX]);
    expect(await asErr(db, U.archY, `select public.claim_case($1,$2)`, [caseId, officeY])).toMatch(/already_claimed/);
  });
  it("수임 후 X는 사건·연락처 열람, Y는 불가", async () => {
    expect(await as(db, U.archX, `select owner_name from public.case_contacts`)).toEqual([{ owner_name: "홍길동" }]);
    expect(await as(db, U.archY, `select * from public.case_contacts`)).toHaveLength(0);
    expect(await as(db, U.archY, `select * from public.list_open_calls()`)).toHaveLength(0);
  });
});

describe("작업 데이터·단계 변경", () => {
  it("건축사는 stage를 직접 UPDATE할 수 없음 (컬럼 권한)", async () => {
    expect(await asErr(db, U.archX, `update public.cases set stage='approved' where id=$1`, [caseId])).toMatch(/permission denied/);
  });
  it("건축사는 조사 데이터는 수정 가능", async () => {
    const r = await as(db, U.archX, `update public.cases set building='{"roadWidthM":6}' where id=$1 returning id`, [caseId]);
    expect(r).toHaveLength(1);
  });
  it("계약 단계는 전용 함수로만", async () => {
    expect(await asErr(db, U.archX, `select public.transition_case($1,'contracted')`, [caseId])).toMatch(/use_dedicated_function/);
  });
  it("계약: 금액이 바뀌었으면 서명 거부, 일치하면 contracted", async () => {
    await as(db, U.archX, `select public.propose_contract($1, 4400000, '양성화 설계·현장조사·신고 대행', 'terms-v1')`, [caseId]);
    expect(await asErr(db, U.citizenA, `select public.sign_contract($1, 3000000)`, [caseId])).toMatch(/contract_changed/);
    expect(await asErr(db, U.citizenB, `select public.sign_contract($1, 4400000)`, [caseId])).toMatch(/cannot_sign/);
    await as(db, U.citizenA, `select public.sign_contract($1, 4400000)`, [caseId]);
    expect((await as<{ stage: string }>(db, U.citizenA, `select stage from public.cases where id=$1`, [caseId]))[0]!.stage).toBe("contracted");
  });
  it("단계 순서 강제 + 신고기간 검증", async () => {
    expect(await asErr(db, U.archX, `select public.transition_case($1,'filed',null,'2026-12-20')`, [caseId])).toMatch(/transition_not_allowed/);
    await as(db, U.archX, `select public.transition_case($1,'surveying')`, [caseId]);
    expect(await asErr(db, U.archX, `select public.transition_case($1,'filed')`, [caseId])).toMatch(/filed_at_required/);
    expect(await asErr(db, U.archX, `select public.transition_case($1,'filed',null,'2026-12-10')`, [caseId])).toMatch(/outside_filing_window/);
    await as(db, U.archX, `select public.transition_case($1,'filed',null,'2026-12-17')`, [caseId]);
  });
  it("신고 후 민원인은 철회 불가", async () => {
    expect(await asErr(db, U.citizenA, `select public.transition_case($1,'withdrawn')`, [caseId])).toMatch(/transition_not_allowed/);
  });
  it("관리자 잠금 시 건축사 수정·단계변경 불가", async () => {
    await as(db, U.admin, `select public.admin_set_lock($1,true)`, [caseId]);
    expect(await as(db, U.archX, `update public.cases set building='{}' where id=$1 returning id`, [caseId])).toHaveLength(0);
    expect(await asErr(db, U.archX, `select public.transition_case($1,'under_review')`, [caseId])).toMatch(/case_locked/);
    await as(db, U.admin, `select public.admin_set_lock($1,false)`, [caseId]);
  });
  it("감사 로그: 당사자는 자기 사건 로그만", async () => {
    const mine = await as<{ action: string }>(db, U.citizenA, `select action from public.audit_log order by id`);
    expect(mine.map((r) => r.action)).toEqual(
      expect.arrayContaining(["case_submitted", "case_assigned", "contract_proposed", "contract_signed", "stage_changed"]),
    );
    expect(await as(db, U.citizenB, `select * from public.audit_log`)).toHaveLength(0);
    expect(await asErr(db, U.citizenA, `insert into public.audit_log(action) values ('fake')`)).toMatch(/permission denied/);
  });
});

describe("파일 저장소", () => {
  it("담당 사무소만 해당 사건 폴더에 업로드", async () => {
    expect(await asErr(db, U.archY, `insert into storage.objects(bucket_id,name) values ('case-files',$1)`, [`${caseId}/x.png`])).toMatch(/row-level security/);
    await as(db, U.archX, `insert into storage.objects(bucket_id,name) values ('case-files',$1)`, [`${caseId}/plan.png`]);
    expect(await as(db, U.citizenA, `select name from storage.objects`)).toHaveLength(1);
    expect(await as(db, U.citizenB, `select name from storage.objects`)).toHaveLength(0);
  });
});

describe("수임 포기", () => {
  it("계약 전에는 대기열로 반환 가능, 계약 후에는 불가", async () => {
    const c2 = (await submit(U.citizenB, "서울특별시 동작구 상도로47길 18"))[0]!.id;
    await as(db, U.archY, `select public.claim_case($1,$2)`, [c2, officeY]);
    await as(db, U.archY, `select public.release_case($1)`, [c2]);
    expect(await as(db, U.archX, `select case_id from public.list_open_calls()`)).toEqual([{ case_id: c2 }]);
    expect(await asErr(db, U.archX, `select public.release_case($1)`, [caseId])).toMatch(/cannot_release/);
  });
});

describe("TS ↔ DB 단계 전이표 일치", () => {
  it("동일", async () => {
    const rows = await db.query<{ from_stage: string; to_stage: string; roles: string[] }>(
      `select from_stage::text, to_stage::text, roles from private.transitions`,
    );
    const dbSet = rows.rows.map((r) => `${r.from_stage}>${r.to_stage}:${[...r.roles].sort().join(",")}`).sort();
    const tsSet = TRANSITIONS.map(([f, t, r]) => `${f}>${t}:${[...r].sort().join(",")}`).sort();
    expect(dbSet).toEqual(tsSet);
  });
});
