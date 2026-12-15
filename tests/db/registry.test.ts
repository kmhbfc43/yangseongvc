import { beforeAll, describe, expect, it } from "vitest";
import { as, asErr, freshDb, legacyFirstCome, type Db } from "./harness";

const U = {
  citizenA: "00000000-0000-0000-0000-00000000000a",
  citizenB: "00000000-0000-0000-0000-00000000000b",
  archX: "00000000-0000-0000-0000-0000000000a1",
  admin: "00000000-0000-0000-0000-0000000000ad",
};
const PARCEL = {
  sigunguCd: "11650", bjdongCd: "10200", platGbCd: "0", bun: "0275", ji: "0004", pnu: "1165010200102750004",
  jibunAddr: "서울특별시 서초구 양재동 275-4", roadAddr: "서울특별시 서초구 언남로11길 7-19", sidoName: "서울특별시", sigunguName: "서초구", bdMgtSn: null,
};

let db: Db, officeX: string, caseId: string;
const snap = (uid: string, id = caseId) =>
  as(db, uid, `insert into public.registry_snapshots (case_id, pnu, source_status, profile, prefill, completeness, rules_version)
               values ($1, '1165010200102750004', '{}', '{}', '{}', 0.75, 'test') returning id`, [id]);

beforeAll(async () => {
  db = await freshDb();
  for (const id of Object.values(U)) await db.query(`insert into auth.users (id) values ($1)`, [id]);
  await db.exec(`select set_config('app.bypass_guard','on',false); update public.profiles set role='admin' where id='${U.admin}'; select set_config('app.bypass_guard','',false);`);
  officeX = (await as<{ id: string }>(db, U.archX, `select public.register_office('알파건축','김건축','11111','서초-0001','서초구','02','{서초구}') as id`))[0]!.id;
  await as(db, U.admin, `select public.admin_review_office($1,'approved',true)`, [officeX]);
  await legacyFirstCome(db);
  caseId = (await as<{ id: string }>(db, U.citizenA,
    `select public.submit_case('서울특별시 서초구 언남로11길 7-19','서울특별시','서초구','multi_unit','옥상 증축',14.94,'yes',$1,'홍길동','010-0000-0000',true,true) as id`,
    [JSON.stringify({ note: null, parcel: PARCEL })]))[0]!.id;
});

describe("필지 정보", () => {
  it("접수 시 intake.parcel이 cases.parcel·pnu로 복사됨", async () => {
    const [c] = await as<{ pnu: string; parcel: { bun: string } }>(db, U.citizenA, `select pnu, parcel from public.cases where id=$1`, [caseId]);
    expect(c!.pnu).toBe("1165010200102750004");
    expect(c!.parcel.bun).toBe("0275");
  });
  it("배차 대기열에는 PNU·지번이 노출되지 않음", async () => {
    const rows = await as<Record<string, unknown>>(db, U.archX, `select * from public.list_open_calls()`);
    expect(Object.keys(rows[0]!)).not.toContain("pnu");
    expect(Object.keys(rows[0]!)).not.toContain("parcel");
  });
  it("민원인은 접수 후 필지를 직접 수정할 수 없음 (수임 사무소만)", async () => {
    expect(await as(db, U.citizenA, `update public.cases set pnu='1165010200102750005' where id=$1 returning id`, [caseId])).toHaveLength(0);
  });
});

describe("대장 조회 스냅샷", () => {
  it("수임 전 건축사는 기록 불가, 수임 후 기록 가능", async () => {
    expect(await asErr(db, U.archX, `insert into public.registry_snapshots (case_id, pnu, source_status, profile, prefill, completeness, rules_version) values ($1,'1165010200102750004','{}','{}','{}',0.5,'t')`, [caseId])).toMatch(/row-level security/);
    await as(db, U.archX, `select public.claim_case($1,$2)`, [caseId, officeX]);
    expect(await snap(U.archX)).toHaveLength(1);
  });
  it("수임 사무소는 필지를 정정할 수 있음", async () => {
    expect(await as(db, U.archX, `update public.cases set pnu='1165010200102750004' where id=$1 returning id`, [caseId])).toHaveLength(1);
  });
  it("당사자만 열람, 다른 민원인 불가", async () => {
    expect(await as(db, U.citizenA, `select id from public.registry_snapshots`)).toHaveLength(1);
    expect(await as(db, U.citizenB, `select id from public.registry_snapshots`)).toHaveLength(0);
  });
  it("스냅샷은 수정·삭제 불가 (증거 보존)", async () => {
    expect(await asErr(db, U.archX, `update public.registry_snapshots set completeness=1`)).toMatch(/permission denied/);
    expect(await asErr(db, U.archX, `delete from public.registry_snapshots`)).toMatch(/permission denied/);
  });
  it("다른 사람 명의(fetched_by)로 기록 불가", async () => {
    expect(await asErr(db, U.archX, `insert into public.registry_snapshots (case_id, fetched_by, pnu, source_status, profile, prefill, completeness, rules_version) values ($1,$2,'1165010200102750004','{}','{}','{}',0.5,'t')`, [caseId, U.citizenA])).toMatch(/row-level security/);
  });
  it("잠긴 사건에는 기록 불가", async () => {
    await as(db, U.admin, `select public.admin_set_lock($1,true)`, [caseId]);
    expect(await asErr(db, U.archX, `insert into public.registry_snapshots (case_id, pnu, source_status, profile, prefill, completeness, rules_version) values ($1,'1165010200102750004','{}','{}','{}',0.5,'t')`, [caseId])).toMatch(/row-level security/);
    await as(db, U.admin, `select public.admin_set_lock($1,false)`, [caseId]);
  });
  it("PNU 형식 검증", async () => {
    expect(await asErr(db, U.archX, `insert into public.registry_snapshots (case_id, pnu, source_status, profile, prefill, completeness, rules_version) values ($1,'12345','{}','{}','{}',0.5,'t')`, [caseId])).toMatch(/check constraint/);
  });
});
