"use client";
/**
 * 법정서식: 특정건축물 정리에 관한 특별조치법 시행령 [별지 제1호서식] 특정건축물 신고서,
 * [별지 제2호서식] 특정건축물 현장조사서 — 원본 칸 배치를 따라 A4로 그림.
 * 가진 값은 자동으로 채우고, 모든 칸은 눌러서 고칠 수 있음 (고친 값은 이 기기에 사건별로 저장).
 */
import { compactSiteAddress } from "@/domain/address";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { EligibilityResult } from "@/domain/eligibility";
import type { CaseEstimate } from "@/domain/fees";
import { STRUCTURES, taxStructureOptions } from "@/domain/stdValueTables";
import type { FormState } from "./selfCheckForm";
import type { DocMeta, RegistryForms } from "./CaseDocuments";

export interface OfficeInfo { name: string; representative_name: string | null; architect_license_no: string | null; office_reg_no: string | null; address: string | null; phone: string | null }
export interface StatutoryData {
  caseId: string; form: FormState; meta: DocMeta; owner: { name: string; phone: string; address: string | null } | null;
  reg: RegistryForms | null; office: OfficeInfo | null; filedAt: string | null;
  estimate: CaseEstimate | null; eligibility: EligibilityResult | null; photos: { url: string; name: string }[]; seal: string | null;
  /** 체크리스트에서 고른 「조사 사항」 문구 (칸 id → 문구) */
  cells?: Record<string, string>;
}

/* ───────── 칸: 자동 값 + 직접 고치기 (이 기기에 저장) ───────── */
type Paper = { get: (id: string) => string | undefined; set: (id: string, v: string) => void };
const PaperCtx = createContext<Paper>({ get: () => undefined, set: () => {} });

export function usePaperStore(key: string) {
  const [map, setMap] = useState<Record<string, string>>({});
  useEffect(() => { try { setMap(JSON.parse(localStorage.getItem(key) ?? "{}")); } catch { setMap({}); } }, [key]);
  const set = useCallback((id: string, v: string) => setMap((m) => {
    const n = { ...m, [id]: v };
    try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* 저장 못 해도 화면은 동작 */ }
    return n;
  }), [key]);
  const reset = useCallback(() => { try { localStorage.removeItem(key); } catch { /* */ } setMap({}); }, [key]);
  return { paper: { get: (id: string) => map[id], set } as Paper, edited: Object.keys(map).length, reset };
}
export function PaperProvider({ paper, children }: { paper: Paper; children: ReactNode }) {
  return <PaperCtx.Provider value={paper}>{children}</PaperCtx.Provider>;
}

/** 고칠 수 있는 칸 */
function F({ id, v = "", unit, block }: { id: string; v?: string | number | null; unit?: string; block?: boolean }) {
  const p = useContext(PaperCtx);
  const saved = p.get(id);
  const auto = v == null ? "" : String(v);
  const text = saved ?? auto;
  return (
    <span className={`fv${block ? " blk" : ""}${saved !== undefined && saved !== auto ? " edited" : ""}`}>
      <span contentEditable suppressContentEditableWarning className="fe" data-ph={text ? "" : " "}
        onBlur={(e) => { const t = e.currentTarget.innerText.replace(/\n+$/, ""); if (t !== text) p.set(id, t); }}>{text}</span>
      {unit && <span className="fu">{unit}</span>}
    </span>
  );
}
/** 눌러서 √ 바꾸는 [ ] */
function B({ id, on = false, children }: { id: string; on?: boolean; children?: ReactNode }) {
  const p = useContext(PaperCtx);
  const saved = p.get(id);
  const checked = saved !== undefined ? saved === "1" : on;
  return (
    <span className="fb" role="checkbox" aria-checked={checked} tabIndex={0}
      onClick={() => p.set(id, checked ? "0" : "1")} onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); p.set(id, checked ? "0" : "1"); } }}>
      [{checked ? "√" : "\u00a0\u00a0"}]{children ? <> {children}</> : null}
    </span>
  );
}
function Sign({ seal }: { seal: string | null }) {
  return <span className="fsign">(서명 또는 인){seal && <img src={seal} alt="" />}</span>;
}

/* ───────── 공통 값 ───────── */
const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/,/g, "")));
const a2 = (x: number | null | undefined) => (x == null || !Number.isFinite(x) || x <= 0 ? "" : (Math.round(x * 100) / 100).toLocaleString("ko-KR"));
const won = (x: number) => (x > 0 ? Math.round(x).toLocaleString("ko-KR") : "");
const kDate = (iso: string | null | undefined) => { const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : ""; };
const KIND_SHORT: Record<string, string> = { unpermitted: "증축", bcr_excess: "증축(건폐율 초과)", far_excess: "증축(용적률 초과)", unreported: "증축(무신고)", other: "용도변경 등" };
const TYPE_PURPOSE: Record<string, string> = { multi_unit: "공동주택(다세대주택)", multi_household: "단독주택(다가구주택)", detached: "단독주택" };

function derive(d: StatutoryData) {
  const f = d.form;
  const vs = f.violations.map((v) => ({ ...v, a: Math.max(0, num(v.area) || 0) })).filter((v) => v.a > 0);
  const legal = num(f.legalTotal) || 0;
  const added = vs.reduce((s, v) => s + v.a, 0);
  // 서류에는 건축(건축물대장) 구조 이름. 대장 구조가 고른 과세 분류와 맞으면 대장 표기를 그대로
  const regStr = d.reg?.structure ?? "";
  const structure = f.std.structure
    ? (regStr && taxStructureOptions(regStr).includes(f.std.structure) ? regStr : STRUCTURES[f.std.structure].building)
    : regStr;
  const purpose = d.reg?.mainPurpose || (f.buildingType ? TYPE_PURPOSE[f.buildingType] : "");
  const floors = d.reg?.floors ?? "";
  const above = floors.match(/지상\s*(\d+)/)?.[1] ?? "";
  const below = floors.match(/지하\s*(\d+)/)?.[1] ?? "";
  const hh = d.reg ? [d.reg.households, d.reg.units, d.reg.families].map((x) => x ?? "").join("/") : "";
  return { vs, legal, added, total: legal + added, structure, purpose, above, below, hh };
}

function Head({ no, title, page, note }: { no: string; title: string; page: string; note?: ReactNode }) {
  return (
    <>
      <div className="fp-top"><span>■ 특정건축물 정리에 관한 특별조치법 시행령 [별지 {no}서식]</span>{no === "제1호" && <span>세움터(www.eais.go.kr)에서도 신청할 수 있습니다.</span>}</div>
      <h1 className="fp-title">{title}</h1>
      <div className="fp-sub"><span>{note}</span><span>({page})</span></div>
    </>
  );
}

/* ═════════════ 별지 제1호서식 특정건축물 신고서 ═════════════ */
export function ReportForm(d: StatutoryData) {
  const f = d.form; const x = derive(d); const o = d.office;
  const anyAdd = x.vs.some((v) => v.createsFloorArea);
  const L = (n: number) => `r.v${n}`;
  const rows = Array.from({ length: 8 }, (_, i) => x.vs[i]);
  const units = f.units.slice(0, 6);
  const unitAfter = (u: { unit: string; legal: string }) => (num(u.legal) || 0) + x.vs.filter((v) => v.unit === u.unit).reduce((s, v) => s + v.a, 0);
  return (
    <div className="statutory">
      {/* ── 1쪽 ── */}
      <section className="fp">
        <Head no="제1호" title="특정건축물 신고서" page="3쪽 중 1쪽" note="어두운 란은 신청인이 작성하지 아니하며, [ ]에는 해당하는 곳에 √ 표시를 합니다." />
        <table className="ft">
          <colgroup><col style={{ width: "15%" }} /><col /><col /><col style={{ width: "23%" }} /></colgroup>
          <tbody>
            <tr className="dark"><td>신고번호</td><td>접수일자</td><td>처리일자</td><td>처리기간 <span style={{ float: "right" }}>30일</span></td></tr>
          </tbody>
        </table>
        <table className="ft">
          <colgroup><col style={{ width: "15%" }} /><col /><col style={{ width: "30%" }} /></colgroup>
          <tbody>
            <tr><th rowSpan={2}>위반구분</th>
              <td><B id="r.k.new">신축</B> <B id="r.k.add" on={anyAdd}>증축</B> <B id="r.k.re">개축</B> <B id="r.k.rb">재축</B></td>
              <td className="c">허가·신고 여부</td></tr>
            <tr><td><B id="r.k.mv">이전</B> <B id="r.k.mj" on={f.unitIncrease}>대수선</B> <B id="r.k.use" on={f.nfHousing}>용도변경</B> <B id="r.k.etc" on={x.vs.some((v) => v.kind === "other") && !f.nfHousing}>기타(<F id="r.k.etcText" />)</B></td>
              <td className="c"><B id="r.pm.y">해당</B>, <B id="r.pm.n">미해당</B></td></tr>
          </tbody>
        </table>
        <table className="ft">
          <colgroup><col style={{ width: "15%" }} /><col /><col style={{ width: "40%" }} /></colgroup>
          <tbody>
            <tr><th rowSpan={2}>건축주<br />(소유자)</th><td><small>성명(법인명)</small><br /><F id="r.ownerName" v={d.owner?.name} /></td><td><small>생년월일(사업자등록번호 또는 법인등록번호)</small><br /><F id="r.ownerBirth" /></td></tr>
            <tr><td colSpan={2}><small>주소</small> <F id="r.ownerAddr" v={d.owner?.address} /><div className="fr">(전화번호 : <F id="r.ownerPhone" v={d.owner?.phone} />)</div></td></tr>
            <tr><th rowSpan={3}>현장조사자<br />(건축사)</th><td><small>성명</small><br /><F id="r.archName" v={o?.representative_name} /><div className="fr"><Sign seal={d.seal} /></div></td><td><small>자격번호</small><br /><F id="r.archLic" v={o?.architect_license_no} /></td></tr>
            <tr><td><small>사무소 명</small><br /><F id="r.office" v={o?.name ?? d.meta.officeName} /></td><td><small>신고번호</small><br /><F id="r.officeReg" v={o?.office_reg_no} /></td></tr>
            <tr><td colSpan={2}><small>사무소 주소</small> <F id="r.officeAddr" v={o?.address} /><div className="fr">(전화번호 : <F id="r.officePhone" v={o?.phone} />)</div></td></tr>
            <tr><th rowSpan={2}>용도</th><td><small>주용도</small> <F id="r.purpose" v={x.purpose} /></td><td><small>착공일</small> <F id="r.start" /></td></tr>
            <tr><td><small>부속용도</small> <F id="r.subPurpose" /></td><td><small>완공일</small> <F id="r.done" v={f.completed === "yes" ? "2023. 12. 31. 이전" : ""} /></td></tr>
            <tr><th rowSpan={5}>대지 현황</th><td colSpan={2}><small>위치</small> <F id="r.loc" v={compactSiteAddress(d.meta.address)} /></td></tr>
            <tr><td><small>면적</small> <F id="r.siteArea" v={a2(d.reg?.siteArea)} unit="㎡" /></td><td><small>지목</small> <F id="r.jimok" /></td></tr>
            <tr><td><small>전면도로폭</small> <F id="r.road" v={f.road} unit="m" /></td><td><small>지역</small> <F id="r.zone" v={d.reg?.zoneText} /></td></tr>
            <tr><td><small>도로에 접하는 대지의 길이</small> <F id="r.roadLen" unit="m" /></td><td><small>지구/구역</small> <F id="r.district" /></td></tr>
            <tr><td colSpan={2}><small>소유구분</small> <B id="r.own.self" on={f.landRight === "owned"}>자가소유</B> &nbsp; 타인 소유: <B id="r.own.consent" on={f.landRight === "consent"}>사용 승낙(「집합건물의 소유 및 관리에 관한 법률」 제15조 제1항에 따른 결의 포함)</B> <B id="r.own.public" on={f.landRight === "public_land_ok"}>국유지ㆍ공유지</B></td></tr>
          </tbody>
        </table>
        <table className="ft cnum">
          <colgroup><col style={{ width: "15%" }} /><col style={{ width: "14%" }} /></colgroup>
          <thead><tr><th rowSpan={3}>건축물<br />현황</th><th className="diag"><span>구분</span><span>기준시점</span></th><th>건축면적<br />(㎡)</th><th>연면적<br />(㎡)</th><th>용적률<br />(%)</th><th>건폐율<br />(%)</th><th>주용도</th><th>세대/호<br />/가구수</th><th>주차대수</th></tr></thead>
          <tbody>
            <tr><td>허가(신고) 시</td><td><F id="r.b0.arch" /></td><td><F id="r.b0.total" v={a2(x.legal)} /></td><td><F id="r.b0.far" /></td><td><F id="r.b0.bcr" /></td><td><F id="r.b0.use" v={d.reg?.mainPurpose} /></td><td><F id="r.b0.hh" v={x.hh} /></td><td><F id="r.b0.park" v={d.reg?.parkingSpaces ?? ""} /></td></tr>
            <tr><td>현재(신고일)</td><td><F id="r.b1.arch" /></td><td><F id="r.b1.total" v={a2(x.total)} /></td><td><F id="r.b1.far" /></td><td><F id="r.b1.bcr" /></td><td><F id="r.b1.use" v={x.purpose} /></td><td><F id="r.b1.hh" /></td><td><F id="r.b1.park" v={d.reg?.parkingSpaces ?? ""} /></td></tr>
          </tbody>
        </table>
        <p className="fp-decl">「특정건축물 정리에 관한 특별조치법」 제4조 및 같은 법 시행령 제6조에 따라 위와 같이 신고합니다.</p>
        <p className="fp-date"><F id="r.date" v={kDate(d.filedAt) || "      년      월      일"} /></p>
        <p className="fp-signrow"><span>신 고 인</span><F id="r.signOwner" v={d.owner?.name} /><span className="fsign">(서명 또는 인)</span></p>
        <p className="fp-signrow"><span>현장조사자</span><F id="r.signArch" v={o?.representative_name} /><Sign seal={d.seal} /></p>
        <p className="fp-to"><strong>특별자치시장ㆍ특별자치도지사, 시장ㆍ군수ㆍ구청장</strong> 귀하</p>
        <p className="fp-paper">210㎜×297㎜ [일반용지 80g/㎡(재활용품)]</p>
      </section>

      {/* ── 2쪽 ── */}
      <section className="fp">
        <div className="fp-sub"><span /><span>(3쪽 중 2쪽)</span></div>
        <h2 className="fp-h2">특정건축물의 동별 개요</h2>
        <table className="ft">
          <colgroup><col style={{ width: "22%" }} /><col /><col /></colgroup>
          <tbody>
            <tr><th>동명칭</th><td colSpan={2} className="r"><F id="r.dong" v="주건축물 제1동" /></td></tr>
            <tr><th>층수</th><td><small>지상</small> <F id="r.above" v={x.above} unit="층" /></td><td><small>지하</small> <F id="r.below" v={x.below} unit="층" /></td></tr>
            <tr><th rowSpan={3}>구조</th><td><small>지붕</small> <F id="r.roof" /></td><td><small>최고높이</small> <F id="r.hMax" unit="m" /></td></tr>
            <tr><td><small>벽체</small> <F id="r.wall" v={x.structure} /></td><td><small>처마높이</small> <F id="r.hEave" unit="m" /></td></tr>
            <tr><td><small>바닥</small> <F id="r.floor" /></td><td><small>반자높이</small> <F id="r.hCeil" unit="m" /></td></tr>
          </tbody>
        </table>
        <table className="ft cnum small-t">
          <thead>
            <tr><th rowSpan={3}>층</th><th rowSpan={3}>①<br />기존<br />건축물<br />바닥면적</th><th colSpan={5}>위반 현황</th><th colSpan={3}>②이행강제금</th></tr>
            <tr><th colSpan={2}>바닥면적</th><th rowSpan={2}>⑤위반유형</th><th rowSpan={2}>⑥위반시점</th><th rowSpan={2}>⑦세대수<br />(가구, 호)</th><th rowSpan={2}>부과 횟수</th><th rowSpan={2}>부과금액</th><th rowSpan={2}>납부금액</th></tr>
            <tr><th>③허가<br />/신고</th><th>④허가<br />/신고 외</th></tr>
          </thead>
          <tbody>
            {rows.map((v, i) => (
              <tr key={i}>
                <td><F id={`${L(i)}.fl`} /></td>
                <td><F id={`${L(i)}.base`} unit="㎡" /></td>
                <td><F id={`${L(i)}.pm`} unit="㎡" /></td>
                <td><F id={`${L(i)}.npm`} v={v ? a2(v.a) : ""} unit="㎡" /></td>
                <td><F id={`${L(i)}.type`} v={v ? (f.nfHousing && v.kind === "other" ? "용도변경" : KIND_SHORT[v.kind]) : ""} /></td>
                <td><F id={`${L(i)}.when`} v={v ? (v.builtYear || (f.completed === "yes" ? "2023 이전" : "")) : ""} /></td>
                <td><F id={`${L(i)}.hh`} v=" /  / " /></td>
                <td><F id={`${L(i)}.pc`} v={i === 0 && (num(f.priorCount) || 0) > 0 ? f.priorCount : ""} unit="회" /></td>
                <td><F id={`${L(i)}.pa`} unit="원" /></td>
                <td><F id={`${L(i)}.pp`} v={i === 0 ? won(num(f.priorPaid) || 0) : ""} unit="원" /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2 className="fp-h2 sm">다세대 주택 호/세대별 면적</h2>
        <table className="ft cnum">
          <thead>
            <tr><th colSpan={3}>기존 건축물 개요</th><th colSpan={3}>신고 건축물 개요</th></tr>
            <tr><td colSpan={3} className="l">공용공간 전체 면적 <F id="r.common0" unit="㎡" /></td><td colSpan={3} className="l">공용공간 전체 면적 <F id="r.common1" unit="㎡" /></td></tr>
            <tr><th>호(세대) 구분</th><th>층</th><th>전용면적(㎡)</th><th>호(세대) 구분</th><th>층</th><th>전용면적(㎡)</th></tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.max(4, units.length) }, (_, i) => units[i]).map((u, i) => (
              <tr key={i}>
                <td><F id={`r.u${i}.n0`} v={u?.unit} /></td><td><F id={`r.u${i}.f0`} /></td><td><F id={`r.u${i}.a0`} v={u ? a2(num(u.legal)) : ""} /></td>
                <td><F id={`r.u${i}.n1`} v={u?.unit} /></td><td><F id={`r.u${i}.f1`} /></td><td><F id={`r.u${i}.a1`} v={u ? a2(unitAfter(u)) : ""} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="ft">
          <colgroup><col style={{ width: "62%" }} /><col style={{ width: "16%" }} /><col /></colgroup>
          <tbody>
            <tr><td rowSpan={2} className="c">건축선 및 인접 대지경계선으로부터 띄어야 할 거리 위반 및 위반된 부분의 면적</td><td className="c">건축선</td><td className="r"><F id="r.setback.m" unit="m," /> <F id="r.setback.a" unit="㎡" /></td></tr>
            <tr><td className="c">인접 대지경계선</td><td className="r"><F id="r.adj.m" unit="m," /> <F id="r.adj.a" unit="㎡" /></td></tr>
          </tbody>
        </table>
      </section>

      {/* ── 3쪽 ── */}
      <section className="fp">
        <div className="fp-sub"><span /><span>(3쪽 중 3쪽)</span></div>
        <table className="ft">
          <colgroup><col style={{ width: "13%" }} /><col /><col style={{ width: "12%" }} /></colgroup>
          <tbody>
            <tr><th>첨부서류</th><td className="l small">
              1. 건축사가 작성한 설계도서(배치도ㆍ평면도ㆍ입면도 및 단면도)<br />※「특정건축물 정리에 관한 특별조치법 시행령」 제6조제2항에 따라 작성합니다.<br />
              2. 건축사가 작성한 현장조사서(「특정건축물 정리에 관한 특별조치법 시행령」 별지 제2호서식에 따릅니다)<br />
              3. 대상건축물이 위치한 대지의 범위와 그 대지의 소유 또는 사용에 관한 권리를 증명하는 서류</td>
              <td className="c">수수료<br />없음</td></tr>
          </tbody>
        </table>
        <h2 className="fp-h2 sm bar">작성방법</h2>
        <ol className="fp-howto">
          <li>숫자는 아라비아 숫자로 쓰고, 단위는 미터법을 사용합니다.</li>
          <li>용도는 「건축법 시행령」 별표 1에 따라 구분하여 작성합니다.</li>
          <li>신고하는 특정건축물의 동별 개요는 동마다 따로 작성합니다.</li>
          <li>①란에는 위반부분을 제외하고 종전에 사용승인된 적법부분의 면적을 적습니다.</li>
          <li>②란에는 신고하는 특정건축물에 대하여 부과 및 납부한 이행강제금의 부과 횟수, 부과금액, 납부금액을 적습니다.</li>
          <li>③란에는 기존건축물의 면적을 제외하고 해당 층의 허가를 받거나 신고한 면적을 적습니다.</li>
          <li>④란에는 전체가 무허가건축물인 경우 그 전체면적을 적고, 해당 층의 허가를 받거나 신고한 면적이 있는 경우에는 해당 면적을 제외하고 위반부분에 대한 면적을 적습니다.</li>
          <li>⑤란에는 위반유형(증축, 개축, 대수선, 용도변경 등)을 적습니다</li>
          <li>⑥란에는 사실상 완공된(용도변경의 경우 주택용도로 사용하기 시작한) 연도를 적습니다.</li>
          <li>⑦란에는 사실상 완공된(용도변경의 경우 주택용도로 사용하기 시작한) 세대(가구/호)수를 적습니다.</li>
        </ol>
        <h2 className="fp-h2 sm bar">처리절차</h2>
        <div className="fp-flow">
          <div><b>신고인</b><span>신고서 작성</span></div><i>▶</i>
          <div><b>처리기관 (특별자치시ㆍ특별자치도 또는 시ㆍ군ㆍ구)</b><span>접수 ▶ 대상건축물 여부 판단 ▶ 건축위원회 심의* ▶ 사용승인서 작성*</span></div><i>▶</i>
          <div><b>신고인</b><span>발급</span></div>
        </div>
        <p className="small">* 「특정건축물 정리에 관한 특별조치법 시행령」 제6조제3항에 따라 특별자치시장ㆍ특별자치도지사 또는 시장ㆍ군수ㆍ구청장은 건축위원회의 심의 및 사용승인을 위해 필요한 자료를 요청할 수 있습니다.</p>
      </section>
    </div>
  );
}

/* ═════════════ 별지 제2호서식 특정건축물 현장조사서 ═════════════ */
export function SurveyForm(d: StatutoryData) {
  const f = d.form; const x = derive(d); const est = d.estimate;
  const anyAdd = x.vs.some((v) => v.createsFloorArea);
  const parkingObl = !!est?.parking.obligated;
  const cols = Array.from({ length: 5 }, (_, i) => x.vs[i]);
  const c = d.cells ?? {};
  const today = new Date();
  const fails = d.eligibility?.findings.filter((z) => z.verdict !== "eligible").map((z) => z.message) ?? [];
  const opinion = d.eligibility
    ? (d.eligibility.verdict === "eligible" ? "「특정건축물 정리에 관한 특별조치법」 제3조의 대상건축물로서 같은 법 제6조의 기준에 적합한 것으로 판단됨." : `확인이 필요한 사항: ${fails.join(" / ")}`)
    : "";
  const C = (k: string, i: number) => `s.c${i}.${k}`;
  return (
    <div className="statutory">
      {/* ── 1쪽 ── */}
      <section className="fp tight">
        <Head no="제2호" title="특정건축물 현장조사서" page="3쪽 중 1쪽" />
        <table className="ft">
          <colgroup><col style={{ width: "16%" }} /><col /><col style={{ width: "38%" }} /></colgroup>
          <tbody>
            <tr><th>① 국가시책<br />사업</th><td><small>사업명(허가번호)</small> <F id="s.nat" /></td><td><small>허가일(지시일)</small> <F id="s.natDate" /></td></tr>
            <tr><th>건축주<br />(소유자)</th><td><small>성명(법인명)</small> <F id="s.ownerName" v={d.owner?.name} /></td><td><small>생년월일(사업자 또는 법인등록번호)</small> <F id="s.ownerBirth" /></td></tr>
            <tr><th rowSpan={2}>건축물 개요</th><td colSpan={2}><small>위치</small> <F id="s.loc" v={compactSiteAddress(d.meta.address)} /></td></tr>
            <tr><td><small>용도</small> <F id="s.use" v={x.purpose} /></td><td><small>구조</small> <F id="s.str" v={x.structure} /></td></tr>
          </tbody>
        </table>
        <table className="ft">
          <colgroup><col style={{ width: "16%" }} /><col style={{ width: "36%" }} /><col /></colgroup>
          <tbody>
            <tr><th colSpan={3} className="c fp-band">조 사 사 항</th></tr>
            <tr><th rowSpan={5}>대지 현황</th><td className="c">대지의 안전</td><td><F id="s.safe" v={c["s.safe"]} /></td></tr>
            <tr><td className="c">도로와의 관계</td><td><F id="s.road" v={c["s.road"] ?? (f.road ? `폭 ${f.road}m 도로에 접함${(num(f.road) || 0) < 3 ? " (3m 미만 — 화재안전 확인 필요)" : ""}` : "")} /></td></tr>
            <tr><td className="c">3미터 이상 도로에 접하는 길이</td><td><F id="s.roadLen" v={c["s.roadLen"]} /></td></tr>
            <tr><td className="c">상수도시설 현황</td><td><F id="s.water" v={c["s.water"]} /></td></tr>
            <tr><td className="c">하수도시설 현황</td><td><F id="s.sewer" v={c["s.sewer"]} /></td></tr>
            <tr><th rowSpan={5}>② 건축물<br />현황</th><td className="c">구조안전</td><td><F id="s.structSafe" v={c["s.structSafe"]} /></td></tr>
            <tr><td className="c">소방상 지장 유무</td><td><F id="s.fire" v={c["s.fire"]} /></td></tr>
            <tr><td className="c">위생상 지장 유무</td><td><F id="s.hyg" v={c["s.hyg"]} /></td></tr>
            <tr><td className="c">피난상 지장 유무</td><td><F id="s.evac" v={c["s.evac"]} /></td></tr>
            <tr><td className="c">도시계획상 지장 유무</td><td><F id="s.plan" v={c["s.plan"] ?? (f.zones.length ? "적용 제외 구역 확인 필요" : "")} /></td></tr>
            <tr><th rowSpan={2}>주차장 현황</th><td className="c">부설주차장 추가 설치 의무가 없는 경우</td>
              <td className="small">「특정건축물 정리에 관한 특별조치법」 제7조제1항 본문 <B id="s.p71" on={!!est && !parkingObl} /><br />「특정건축물 정리에 관한 특별조치법」 제7조제2항 <B id="s.p72" /><br />「특정건축물 정리에 관한 특별조치법」 제7조제3항 <B id="s.p73" /></td></tr>
            <tr><td className="c">부설주차장 추가 설치 검토 대상</td>
              <td className="small c">추가 필요 주차구획 수: ( <F id="s.pSlots" v={parkingObl && f.requiredSlots ? f.requiredSlots : ""} /> )개소, 면제 <B id="s.pFree" /><br />확보 방법 : 설치 <B id="s.pBuild" />, 비용 납부 <B id="s.pPay" on={parkingObl && !!f.costPerSlot} />, 해당 없음 <B id="s.pNa" on={!!est && !parkingObl} /></td></tr>
            <tr><th rowSpan={7}>위반 사항</th><td className="c">면적 및 층수 위반</td><td className="c"><B id="s.v1y" on={anyAdd}>해당</B>, <B id="s.v1n" on={!!x.vs.length && !anyAdd}>해당 없음</B></td></tr>
            <tr><td className="c">건축선 침범</td><td className="c"><B id="s.v2y">해당</B>, <B id="s.v2n">해당 없음</B></td></tr>
            <tr><td className="c">건축선으로부터 띄어야 할 거리 위반</td><td className="c"><B id="s.v3y">해당</B>, <B id="s.v3n">해당 없음</B></td></tr>
            <tr><td className="c">인접 대지경계선으로부터 띄어야 할 거리 위반</td><td className="c"><B id="s.v4y">해당</B>, <B id="s.v4n">해당 없음</B></td></tr>
            <tr><td className="c">대수선 위반</td><td className="c"><B id="s.v5y" on={f.unitIncrease}>해당</B>, <B id="s.v5n" on={!!x.vs.length && !f.unitIncrease}>해당 없음</B></td></tr>
            <tr><td className="c">용도변경 위반</td><td className="c"><B id="s.v6y" on={f.nfHousing}>해당</B>, <B id="s.v6n" on={!!x.vs.length && !f.nfHousing}>해당 없음</B></td></tr>
            <tr><td className="c">그 밖의 위반 사항</td><td className="c"><B id="s.v7y" on={x.vs.some((v) => v.kind === "other") && !f.nfHousing}>해당</B>, <B id="s.v7n">해당 없음</B></td></tr>
            <tr><th>종합의견</th><td colSpan={2} style={{ height: 56 }}><F id="s.opinion" v={opinion} block /></td></tr>
          </tbody>
        </table>
        <p className="fp-decl">위의 사항에 관하여 틀림없이 조사했음을 증명합니다.</p>
        <p className="fp-date"><F id="s.date" v={kDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(today))} /></p>
        <p className="fp-signrow"><span>현장조사자</span><F id="s.sign" v={d.office?.representative_name} /><Sign seal={d.seal} /></p>
        <h2 className="fp-h2 sm bar">작성방법</h2>
        <ol className="fp-howto">
          <li>①란은 국가시책사업(생활환경정비사업 또는 재해복구사업)으로 건축하거나 대수선한 건축물인 경우에 작성합니다.</li>
          <li>국가시책사업으로 건축하거나 대수선한 건축물에 대해서는 특별자치시장·특별자치도지사 또는 시장·군수·구청장이 작성한 현장조사서로 신고를 갈음할 수 있습니다.</li>
          <li>②란은 각 항목별 지장 유무와 지장 내용을 간략하게 작성합니다.</li>
        </ol>
        <p className="fp-paper">210㎜×297㎜ [백상지 80g/㎡(재활용품)]</p>
      </section>

      {/* ── 2쪽 ── */}
      <section className="fp tight">
        <div className="fp-sub"><span /><span>(3쪽 중 2쪽)</span></div>
        <h2 className="fp-h2">특정건축물의 동별 세부현황</h2>
        <table className="ft cnum small-t dense">
          <colgroup><col style={{ width: "7%" }} /><col style={{ width: "9%" }} /><col style={{ width: "5%" }} /><col style={{ width: "9%" }} /><col style={{ width: "9%" }} /><col /><col /><col /><col /><col /></colgroup>
          <thead><tr><th colSpan={5} className="diag"><span>구분</span><span>층수</span></th>{cols.map((_, i) => <th key={i}><F id={C("fl", i)} unit="층" /></th>)}</tr></thead>
          <tbody>
            <tr><td rowSpan={25} className="vt"><F id="s.dongName" v="주건축물 제1동" /><br /><small>동명칭</small></td>
              <td colSpan={4} className="c">① 적법부분 바닥면적</td>{cols.map((_, i) => <td key={i}><F id={C("legal", i)} unit="㎡" /></td>)}</tr>
            <tr><td rowSpan={12} className="c small">허가ㆍ신고<br />하지 않고<br />위반한<br />건축물</td><td rowSpan={11} className="c small">위반<br />유형</td><td rowSpan={3} className="c small">건축</td><td className="c small">바닥면적</td>
              {cols.map((v, i) => <td key={i}><F id={C("bA", i)} v={v && v.createsFloorArea ? a2(v.a) : ""} unit="㎡" /></td>)}</tr>
            <tr><td className="c small">위반 시점</td>{cols.map((v, i) => <td key={i}><F id={C("bW", i)} v={v && v.createsFloorArea ? (v.builtYear || "2023 이전") : ""} /></td>)}</tr>
            <tr><td className="c small">위반 내용</td>{cols.map((v, i) => <td key={i}><F id={C("bC", i)} v={v && v.createsFloorArea ? v.label : ""} /></td>)}</tr>
            <tr><td rowSpan={2} className="c small">대수선</td><td className="c small">위반 시점</td>{cols.map((_, i) => <td key={i}><F id={C("mW", i)} /></td>)}</tr>
            <tr><td className="c small">위반 내용</td>{cols.map((_, i) => <td key={i}><F id={C("mC", i)} v={i === 0 && f.unitIncrease ? "세대(가구·호) 수 증가" : ""} /></td>)}</tr>
            <tr><td rowSpan={3} className="c small">용도변경</td><td className="c small">바닥면적</td>{cols.map((v, i) => <td key={i}><F id={C("uA", i)} v={v && f.nfHousing && !v.createsFloorArea ? a2(v.a) : ""} unit="㎡" /></td>)}</tr>
            <tr><td className="c small">위반 시점</td>{cols.map((v, i) => <td key={i}><F id={C("uW", i)} v={v && f.nfHousing && !v.createsFloorArea ? (v.builtYear || "2023 이전") : ""} /></td>)}</tr>
            <tr><td className="c small">위반 내용</td>{cols.map((v, i) => <td key={i}><F id={C("uC", i)} v={v && f.nfHousing && !v.createsFloorArea ? "근린생활시설 → 주택" : ""} /></td>)}</tr>
            <tr><td rowSpan={3} className="c small">그 밖의<br />위반</td><td className="c small">바닥면적</td>{cols.map((v, i) => <td key={i}><F id={C("oA", i)} v={v && !v.createsFloorArea && !f.nfHousing ? a2(v.a) : ""} unit="㎡" /></td>)}</tr>
            <tr><td className="c small">위반 시점</td>{cols.map((_, i) => <td key={i}><F id={C("oW", i)} /></td>)}</tr>
            <tr><td className="c small">위반 내용</td>{cols.map((v, i) => <td key={i}><F id={C("oC", i)} v={v && !v.createsFloorArea && !f.nfHousing ? v.label : ""} /></td>)}</tr>
            <tr><td colSpan={3} className="c small">합계</td>{cols.map((v, i) => <td key={i}><F id={C("sum1", i)} v={v ? a2(v.a) : ""} unit="㎡" /></td>)}</tr>
            <tr><td rowSpan={11} className="c small">허가ㆍ신고<br />하였으나<br />사용승인을<br />받지 못한<br />건축물</td><td colSpan={3} className="c small">허가ㆍ신고한 부분 바닥면적</td>{cols.map((_, i) => <td key={i}><F id={C("pmA", i)} unit="㎡" /></td>)}</tr>
            <tr><td rowSpan={9} className="c small">위반<br />현황</td><td rowSpan={3} className="c small">②<br />허가ㆍ신고<br />부분</td><td className="c small">바닥면적</td>{cols.map((_, i) => <td key={i}><F id={C("p2A", i)} unit="㎡" /></td>)}</tr>
            <tr><td className="c small">위반 시점</td>{cols.map((_, i) => <td key={i}><F id={C("p2W", i)} /></td>)}</tr>
            <tr><td className="c small">위반 내용</td>{cols.map((_, i) => <td key={i}><F id={C("p2C", i)} /></td>)}</tr>
            <tr><td rowSpan={3} className="c small">③<br />허가ㆍ신고<br />외의 부분</td><td className="c small">바닥면적</td>{cols.map((_, i) => <td key={i}><F id={C("p3A", i)} unit="㎡" /></td>)}</tr>
            <tr><td className="c small">위반 시점</td>{cols.map((_, i) => <td key={i}><F id={C("p3W", i)} /></td>)}</tr>
            <tr><td className="c small">위반 내용</td>{cols.map((_, i) => <td key={i}><F id={C("p3C", i)} /></td>)}</tr>
            <tr><td rowSpan={3} className="c small">그 밖의<br />위반</td><td className="c small">바닥면적</td>{cols.map((_, i) => <td key={i}><F id={C("p4A", i)} unit="㎡" /></td>)}</tr>
            <tr><td className="c small">위반 시점</td>{cols.map((_, i) => <td key={i}><F id={C("p4W", i)} /></td>)}</tr>
            <tr><td className="c small">위반 내용</td>{cols.map((_, i) => <td key={i}><F id={C("p4C", i)} /></td>)}</tr>
            <tr><td colSpan={2} className="c small">합계</td>{cols.map((_, i) => <td key={i}><F id={C("sum2", i)} unit="㎡" /></td>)}</tr>
            <tr><td colSpan={3} className="c small">합계</td>{cols.map((v, i) => <td key={i}><F id={C("sumAll", i)} v={v ? a2(v.a) : ""} unit="㎡" /></td>)}</tr>
          </tbody>
        </table>
        <table className="ft cnum">
          <colgroup><col style={{ width: "16%" }} /><col style={{ width: "10%" }} /><col /><col /><col /><col /><col /><col style={{ width: "12%" }} /></colgroup>
          <tbody>
            <tr><th rowSpan={2}>용도 및<br />용도별 면적</th><td>용도</td>{[0, 1, 2, 3, 4].map((i) => <td key={i}><F id={`s.use${i}`} v={i === 0 ? x.purpose : ""} /></td>)}<td>합계</td></tr>
            <tr><td>면적</td>{[0, 1, 2, 3, 4].map((i) => <td key={i}><F id={`s.useA${i}`} v={i === 0 ? a2(x.total) : ""} unit="㎡" /></td>)}<td><F id="s.useSum" v={a2(x.total)} unit="㎡" /></td></tr>
          </tbody>
        </table>
        <table className="ft">
          <colgroup><col style={{ width: "16%" }} /><col /><col /></colgroup>
          <tbody>
            <tr><th>층수</th><td><small>지상</small> <F id="s.above" v={x.above} unit="층" /></td><td><small>지하</small> <F id="s.below" v={x.below} unit="층" /></td></tr>
            <tr><th rowSpan={3}>구조</th><td><small>지붕</small> <F id="s.roof" /></td><td><small>최고높이</small> <F id="s.hMax" unit="m" /></td></tr>
            <tr><td><small>벽체</small> <F id="s.wall" v={x.structure} /></td><td><small>처마높이</small> <F id="s.hEave" unit="m" /></td></tr>
            <tr><td><small>바닥</small> <F id="s.floor" /></td><td><small>반자높이</small> <F id="s.hCeil" unit="m" /></td></tr>
          </tbody>
        </table>
        <table className="ft">
          <colgroup><col style={{ width: "62%" }} /><col style={{ width: "16%" }} /><col /></colgroup>
          <tbody>
            <tr><td rowSpan={2} className="c">건축선 및 인접대지 경계선으로부터 띄어야 할 거리 위반 및 위반된 부분의 면적</td><td className="c">건축선</td><td className="r"><F id="s.setback.m" unit="m," /> <F id="s.setback.a" unit="㎡" /></td></tr>
            <tr><td className="c">인접대지 경계선</td><td className="r"><F id="s.adj.m" unit="m," /> <F id="s.adj.a" unit="㎡" /></td></tr>
          </tbody>
        </table>
        <h2 className="fp-h2 sm bar">작성방법</h2>
        <ol className="fp-howto">
          <li>숫자는 아라비아 숫자로 쓰고, 단위는 미터법을 사용합니다.</li>
          <li>용도는 「건축법 시행령」 별표 1에 따라 구분하여 작성합니다.</li>
          <li>신고하는 특정건축물의 동별 개요는 동마다 따로 작성합니다.</li>
          <li>“위반 시점”은 사실상 완공된(용도변경의 경우 주택용도로 사용하기 시작한) 연도를 적습니다.</li>
          <li>①란에는 위반부분을 제외하고 종전에 사용승인된 적법부분의 면적을 적습니다.</li>
          <li>②란에는 허가를 받거나 신고를 한 면적 중에서 건축물의 위치 변경 등으로 대지 안의 공지, 일조권 등의 규정을 위반한 부분의 면적, 위반 시점, 위반 내용을 적습니다.</li>
          <li>③란에는 허가를 받거나 신고를 한 면적 외에 위법하게 건축된 부분의 면적, 위반 시점, 위반 내용을 적습니다.</li>
        </ol>
      </section>

      {/* ── 3쪽: 현장사진 (2장씩) ── */}
      {Array.from({ length: Math.max(1, Math.ceil(d.photos.length / 2)) }, (_, pi) => (
        <section className="fp" key={`p${pi}`}>
          <div className="fp-sub"><span /><span>(3쪽 중 3쪽)</span></div>
          <h2 className="fp-h2 bar">현 장 사 진</h2>
          {[0, 1].map((k) => {
            const ph = d.photos[pi * 2 + k];
            const v = x.vs[pi * 2 + k];
            const id = `s.ph${pi * 2 + k}`;
            return (
              <div className="fp-photo" key={k}>
                <div className="fp-photo-img">{ph ? <img src={ph.url} alt={ph.name} /> : <span className="small muted">현장 사진 (「도면·사진」에 「현장 사진」으로 올리면 여기에 들어갑니다)</span>}</div>
                <div className="fp-photo-meta">
                  <span>위 &nbsp; 치</span><F id={`${id}.loc`} /><span>동</span><F id={`${id}.dong`} /><span>층</span><F id={`${id}.fl`} /><span>위반 면적</span><F id={`${id}.a`} v={v ? a2(v.a) : ""} unit="㎡" />
                </div>
                <div className="fp-photo-note"><span>위반 내용</span> <F id={`${id}.c`} v={v?.label ?? ""} block /></div>
              </div>
            );
          })}
        </section>
      ))}
      <p className="small muted no-print">법정서식(시행령 별지 제1·2호)의 칸 배치를 따랐습니다. 회색 점선 칸은 눌러서 고칠 수 있고, 고친 값은 이 기기에 사건별로 저장됩니다. [ ]는 눌러서 √를 넣거나 뺍니다.</p>
    </div>
  );
}
