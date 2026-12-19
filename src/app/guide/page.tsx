import Link from "next/link";
import { RULES } from "@/domain/rules";
import { pageMeta } from "@/seo";

/**
 * 특정건축물 정리법 한눈에 보기 — 부천시 원미구 안내문(2026.12)의 구성을 따르되,
 * 숫자는 rules.ts(전국 기준)에서, 지자체 값은 RULES.localOrdinances에서 가져옵니다.
 * 이 사이트는 구청이 아니므로 구청 안내는 「지자체 안내」 칸에 출처와 함께 따로 둡니다.
 */
export const metadata = pageMeta("/guide", "특정건축물 양성화 한눈에 보기 · 대상·기준·절차·과태료",
  "2026.12.17~2028.6.16 한시 신고. 2023.12.31 당시 완공, 주거 50% 이상인 단독·다가구·다세대 위반건축물의 대상 규모, 승인 기준, 제외 구역, 신청 절차와 과태료를 한 장으로 정리했습니다.");

const fmt = (iso: string) => iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, y, m, d) => `${y}. ${Number(m)}. ${Number(d)}.`);
const R = RULES;
const bucheon = R.localOrdinances.value["부천시"];

export default function GuidePage() {
  return (
    <main className="wrap guide">
      <header className="site">
        <p className="small muted" style={{ margin: 0 }}>특정건축물 정리에 관한 특별조치법 안내</p>
        <h1>우리 집 위반건축물, 양성화할 수 있는 한시적 기회</h1>
        <p>요건을 갖춘 소규모 주거용 건축물에 <strong>사용승인</strong>을 내주는 제도입니다.</p>
      </header>

      <section className="card guide-period">
        <p className="small" style={{ margin: 0 }}>신고기간 (18개월 한시)</p>
        <p className="guide-big">{fmt(R.lawEffectiveFrom.value)} ~ {fmt(R.filingWindowEnd.value)}</p>
        <span className="pill warn" style={{ marginLeft: 0 }}>기간 내 신고 필수</span>
      </section>

      <section className="card">
        <h2>대상 건축물</h2>
        <p><strong>2023년 12월 31일 당시 사실상 완공, 연면적의 {R.residentialRatioMin.value * 100}% 이상이 주거용</strong>이며 허가·신고 없이 건축·대수선·용도변경했거나 사용승인을 받지 못한 경우</p>
        <div className="guide-tiles">
          <div><strong>단독주택</strong><span className="guide-big">{R.detachedFloorAreaMax.value}㎡ 이하</span><small>조례로 {R.detachedFloorAreaOrdinanceCeiling.value}㎡까지 확대 가능</small></div>
          <div><strong>다가구주택</strong><span className="guide-big">{R.multiHouseholdFloorAreaMax.value}㎡ 이하</span><small>연면적 기준</small></div>
          <div><strong>다세대주택</strong><span className="guide-big">{R.multiUnitExclusiveAreaMax.value}㎡ 이하</span><small>세대당 전용면적</small></div>
        </div>
        <p className="small muted">※ 근린생활시설을 2023. 12. 31. 이전부터 주택으로 사용한 경우도 위 규모 이하이면 대상</p>
      </section>

      <div className="guide-cols">
        <section className="card">
          <h2>승인 기준</h2>
          <dl className="kv">
            <dt>대지</dt><dd>자기 소유, 사용승낙을 받은 대지, 처분 제한 없는 국·공유지</dd>
            <dt>도로·안전</dt><dd>도로(최소 너비 {R.minRoadWidthM.value}m)·건축선 기준 충족, 구조안전·위생·방화·일조에 현저한 지장 없음</dd>
            <dt>추가 기준</dt><dd>세대 수를 늘린 대수선, 근생→주택은 피난·방화·소방 기준 충족</dd>
            <dt>체납</dt><dd>과태료·이행강제금 체납 없음 (1년 내 완납 조건부 승인 가능)</dd>
          </dl>
        </section>
        <section className="card">
          <h2>제외되는 경우</h2>
          <ul>
            <li>도시·군계획시설 부지, 접도구역, 보전산지</li>
            <li>개발제한구역, 군사시설 보호구역 <sup>1</sup></li>
            <li>도시개발구역, 정비구역 <sup>2</sup></li>
            <li>상습재해구역·환경정비구역</li>
            <li>과거 특별조치법 승인 후 소유권 변동이 없는 건축물</li>
          </ul>
          <p className="small muted"><sup>1</sup> 지정 전에 건축·대수선한 경우 등 예외 · <sup>2</sup> 해당 사업에 지장이 없으면 예외</p>
        </section>
      </div>

      <section className="card">
        <h2>신청 절차</h2>
        <ol className="guide-steps">
          <li><strong>서류 준비</strong>건축사가 설계도서·현장조사서 작성</li>
          <li><strong>신고</strong>구청에 신고서와 첨부서류 제출</li>
          <li><strong>심의</strong>건축위원회 심의 (신고일부터 {R.reviewDays.value}일 이내)</li>
          <li><strong>과태료 납부</strong>부과된 과태료를 납부</li>
          <li><strong>승인·정리</strong>사용승인서 교부, 건축물대장 정리</li>
        </ol>
      </section>

      <section className="card">
        <h2>과태료와 주차장</h2>
        <dl className="kv">
          <dt>과태료</dt><dd>현 건축주(소유자)가 이행강제금 {R.fineMultiplier.value}회분 납부 (이미 낸 이행강제금은 차감). 전세사기 피해자가 매수한 주택은 제외</dd>
          <dt>주차장</dt><dd>세대 수를 늘린 대수선, 근생→주택이면 부설주차장 설치 또는 설치비용 납부. 그 밖의 증축·용도변경·대수선은 추가 설치 의무 없음</dd>
        </dl>
        <div className="actions" style={{ justifyContent: "flex-start" }}>
          <Link className="btn" href="/check">1분 자가진단</Link>
          <Link className="btn ghost" href="/calc">과태료 자세히 계산하기</Link>
          <Link className="btn ghost" href="/qna">질의응답</Link>
        </div>
      </section>

      {bucheon && (
        <section className="card">
          <h2>지자체 안내 — 부천시</h2>
          <dl className="kv">
            {bucheon.detachedFloorAreaMax && <><dt>단독주택</dt><dd>{bucheon.detachedFloorAreaMax}㎡ 이하 (부천시 조례로 확대)</dd></>}
            {bucheon.parkingCostReduction && <><dt>주차장 감액</dt><dd>세대 수 증가 대수선, 근생→주택으로 설치 의무가 생기면 비용 {bucheon.parkingCostReduction * 100}% 감액</dd></>}
            <dt>무료 상담</dt><dd>부천시 관내 건축사 연계 무료 상담</dd>
            <dt>문의</dt><dd>부천시 원미구 환경건축과 건축허가팀 032-625-3536~7 · 신청은 건축물 소재지 구청 환경건축과</dd>
          </dl>
          <p className="small muted">출처: 부천시 원미구 「특정건축물 정리법 안내」 안내문 (2026.12). 다른 시·군·구는 관할 구청에 조례를 확인하세요.</p>
        </section>
      )}

      <p className="small muted">참고용이며 최종 여부는 건축위원회 심의로 결정됩니다. 근거: 특정건축물 정리에 관한 특별조치법(법률 제21820호)·같은 법 시행령·지자체 조례</p>
    </main>
  );
}
