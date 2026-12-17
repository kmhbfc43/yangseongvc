import { JourneyMap } from "./_components/Journey";
import Link from "next/link";
import { daysLeft, filingOpen, operatorReady, SITE } from "@/site";
import { nb } from "@/text";
import { Picto, type PictoName } from "./_components/Pictos";

import { abs, pageMeta, SITE_URL } from "@/seo";

export const revalidate = 3600; // 남은 날 수를 한 시간마다 새로 계산
export const metadata = pageMeta("/", "위반건축물 양성화 자가진단 · 특정건축물 특별조치법",
  "우리 집이 특정건축물 양성화 대상인지, 과태료·취득세가 대략 얼마인지 1분 만에 확인하고 건축사 상담을 신청하세요. 신고 기간 2026.12.17~2028.6.16.");

const KINDS: { p: PictoName; t: string }[] = [
  { p: "rooftop", t: "옥상에 방·창고를 지은 경우" },
  { p: "balcony", t: "베란다·발코니를 넓혀 방으로 쓰는 경우" },
  { p: "piloti", t: "1층 필로티를 막아 방·창고로 쓰는 경우" },
  { p: "split_units", t: "방을 나눠 세대를 늘린 경우 (방 쪼개기)" },
  { p: "ngs_housing", t: "상가로 허가받은 곳에 사람이 사는 경우" },
];

/** a = 화면용, text = 구조화 데이터(FAQPage)용. 둘의 문장은 같아야 함 */
const FAQ: { q: string; a: React.ReactNode; text?: string }[] = [
  { q: "시·군·구청에 적발되지 않았는데도 신고할 수 있나요?",
    a: "네. 적발 여부와 관계없이 요건에 맞으면 소유자가 신고할 수 있습니다. 이행강제금을 낸 적이 없다면 과태료는 이행강제금 1회분의 5배로 계산됩니다." },
  { q: "이미 이행강제금을 여러 번 냈어요.",
    a: "이미 낸 이행강제금은 과태료에서 빠집니다. 같은 위반으로 5번 이상 냈다면 과태료가 없습니다. 고지서나 납부 영수증을 준비해 주세요." },
  { q: "상담을 신청하면 바로 계약해야 하나요?",
    a: "아닙니다. 상담 신청은 무료입니다. 건축사가 내용을 확인한 뒤 용역계약 조건을 보내 드리고, 내용을 보고 서명할지 정하시면 됩니다. 서명하기 전에는 언제든 신청을 철회할 수 있습니다." },
  { q: "언제까지 신고해야 하나요?",
    a: `${SITE.filingEnd.replace(/-/g, ".")}까지 관할 시·군·구청에 신고해야 합니다. 현장조사와 도면 작성에 시간이 걸리므로 일찍 시작하는 편이 안전합니다.` },
  { q: "전세사기 피해자입니다. 다른 점이 있나요?",
    a: "전세사기 피해자가 피해주택을 사들인 경우 과태료와 부설주차장 설치 의무를 면제받을 수 있습니다. 상담 때 피해자 결정문을 준비해 주세요." },
  { q: "로그인해야 하나요?",
    a: "필요 없습니다. 상담을 신청한 브라우저에서 「내 접수」를 누르면 진행 상황을 볼 수 있습니다. 접수번호는 따로 메모해 두세요." },
  { q: "제 정보는 어디에 쓰이나요?",
    a: (<>성명·연락처·건물 주소는 상담과 신고 대행에만 쓰이고, 사건을 배정받은 건축사사무소 한 곳에만 전달됩니다. 자세한 내용은 <Link href="/privacy">개인정보처리방침</Link>에 있습니다.</>),
    text: "성명·연락처·건물 주소는 상담과 신고 대행에만 쓰이고, 사건을 배정받은 건축사사무소 한 곳에만 전달됩니다. 자세한 내용은 개인정보처리방침에 있습니다." },
];

export default function Home() {
  const open = filingOpen();
  const left = daysLeft();
  const op = SITE.operator;
  const feeNote = SITE.architectFeeNote || "건물 규모와 위반 내용에 따라 다르며, 상담 때 견적을 드립니다.";
  const ld: Record<string, unknown>[] = [
    { "@context": "https://schema.org", "@type": "WebSite", name: SITE.name, url: abs("/"), inLanguage: "ko-KR" },
    { "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.text ?? (typeof f.a === "string" ? f.a : "") } })) },
  ];
  if (operatorReady()) {
    ld.push({ "@context": "https://schema.org", "@type": "ProfessionalService", name: op.officeName, url: SITE_URL.toString(),
      description: "특정건축물 정리에 관한 특별조치법에 따른 위반건축물 양성화 상담과 신고 대행",
      areaServed: "KR", ...(op.phone ? { telephone: op.phone } : {}),
      ...(op.address ? { address: { "@type": "PostalAddress", streetAddress: op.address, addressCountry: "KR" } } : {}) });
  }

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <section className="pub hero">
        <div>
          <h1>위반건축물 표시, 이번에 지울 수 있을까요?</h1>
          <p className="lead">
            「특정건축물 정리에 관한 특별조치법」에 따라 2023년 말 이전에 지은 소규모 주택은 신고하면 사용승인을 받을 수 있습니다.
            주소를 넣고 몇 가지 질문에 답하면 건축물대장을 불러와 우리 집이 대상인지, 비용이 대략 얼마인지 바로 알려 드립니다.
          </p>
          <div className="cta">
            <Link className="btn big" href="/check">1분 자가진단 시작</Link>
            <Link className="btn big line" href="/diagnosis">정밀진단</Link>
            <Link className="btn big line" href="/my">내 접수 확인</Link>
          </div>
          <p className={open ? "deadline due" : "deadline"}>
            {open
              ? <><span className="due-label">신고 마감</span> <strong>{SITE.filingEnd.replace(/-/g, ".")}</strong> <span className="due-left">D-{left.toLocaleString("ko-KR")}</span></>
              : left > 0 && new Date() < new Date(SITE.filingStart)
                ? <>신고 접수 <strong>{SITE.filingStart.replace(/-/g, ".")}</strong>부터 {SITE.filingEnd.replace(/-/g, ".")}까지</>
                : <>신고 기간({SITE.filingStart.replace(/-/g, ".")} ~ {SITE.filingEnd.replace(/-/g, ".")})이 끝났습니다.</>}
          </p>
        </div>

        <figure className="ledger" aria-label="건축물대장 예시: 위반건축물 표시가 사용승인으로 바뀌는 모습" style={{ margin: 0 }}>
          <div className="lh"><b>일반건축물대장</b><span className="mark">위반건축물</span></div>
          <table>
            <tbody>
              <tr><td>대지위치</td><td>서울특별시 ○○구 ○○동</td></tr>
              <tr><td>주용도</td><td>다세대주택</td></tr>
              <tr><td>연면적</td><td>312.40㎡</td></tr>
              <tr><td>위반내용</td><td>옥상 무단 증축 18.00㎡</td></tr>
              <tr><td>변동사항</td><td>&nbsp;</td></tr>
            </tbody>
          </table>
          <div className="stamp" aria-hidden>사용승인<small>특별조치법</small></div>
        </figure>
      </section>

      <section className="sec">
        <div className="pub">
          <h2>이런 건물이 대상입니다</h2>
          <p className="intro">2023년 12월 31일 당시 이미 지어져 있던, 주로 사람이 사는 작은 건물입니다.</p>
          <div className="who">
            <div><Picto name="villa" /><h3>다세대주택 (빌라)</h3><div className="rule">세대당 전용 85㎡ 이하</div><p>위반 부분을 포함한 세대 넓이 기준</p></div>
            <div><Picto name="detached" /><h3>단독주택</h3><div className="rule">연면적 165㎡ 이하</div><p>지자체 조례로 330㎡까지 넓어질 수 있음</p></div>
            <div><Picto name="multi_household" /><h3>다가구주택</h3><div className="rule">연면적 660㎡ 이하</div><p>원룸 건물처럼 건물 전체가 한 사람 소유</p></div>
            <div><Picto name="ngs_building" /><h3>상가를 집으로 쓰는 건물</h3><div className="rule">2023년 이전부터 주거</div><p>근린생활시설로 허가받아 주택으로 쓰는 경우</p></div>
          </div>
          <ul className="common">
            <li>건물 연면적의 절반 이상을 집으로 쓰고 있어야 합니다.</li>
            <li>개발제한구역·정비구역·도시계획시설 부지 같은 일부 지역은 빠질 수 있습니다.</li>
            <li>사용승인을 받으려면 밀린 과태료·이행강제금이 없어야 합니다.</li>
          </ul>
        </div>
      </section>

      <section className="sec">
        <div className="pub">
          <h2>흔한 위반은 이런 모습입니다</h2>
          <p className="intro">노란색이 허가 없이 짓거나 바꾼 부분입니다. 비슷한 그림이 있으면 대상일 가능성이 있습니다.</p>
          <div className="kinds">
            {KINDS.map((k) => (
              <figure key={k.p}><Picto name={k.p} /><figcaption>{k.t}</figcaption></figure>
            ))}
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="pub">
          <h2>비용은 두 가지입니다</h2>
          <p className="intro">시·군·구청에 내는 법정 비용과, 도면·신고를 맡는 건축사 보수입니다.</p>
          <div className="equation">
            <div className="term">
              <h3>법정 비용 (시·군·구청에 납부)</h3>
              <p><strong>과태료</strong> = 이행강제금 5회분 − 이미 낸 이행강제금</p>
              <p><strong>취득세 등</strong> = 늘어난 면적에 약 3%</p>
              <p className="small">세대를 늘렸거나 상가를 집으로 쓰면 부설주차장 설치비가 더해질 수 있습니다.</p>
            </div>
            <div className="op" aria-hidden>+</div>
            <div className="term">
              <h3>건축사 보수</h3>
              <p>현장 실측, 현황도면, 구조안전 확인, 신고서 작성과 시·군·구청 접수, 건축위원회 심의 대응</p>
              <p className="small">{feeNote}</p>
              {SITE.refundNote && <p className="small">{SITE.refundNote}</p>}
            </div>
          </div>
          <p style={{ marginTop: 18 }}><Link href="/check">1분 자가진단</Link>에서 법정 비용을 대략 계산해 볼 수 있습니다.</p>
        </div>
      </section>

      <section className="sec">
        <div className="pub">
          <h2>이렇게 진행됩니다</h2>
          <JourneyMap />
          <p className="sub" style={{ marginTop: 14 }}>진행 상황은 「내 접수」에서 단계별로 볼 수 있습니다.</p>
        </div>
      </section>

      <section className="sec" id="maker">
        <div className="pub">
          <div className="maker">
            {SITE.maker.name && <div className="maker-mark" aria-hidden>{SITE.maker.name.slice(0, 3)}</div>}
            <div className="maker-text">
              <h2>{SITE.maker.name || SITE.maker.body ? "만든 사람" : "이 사이트는"}</h2>
              {(SITE.maker.name || SITE.maker.headline) && (
                <p className="maker-who">
                  {SITE.maker.name && <strong>{SITE.maker.name}</strong>}
                  {SITE.maker.headline && <span>{SITE.maker.headline}</span>}
                </p>
              )}
              {SITE.maker.facts.length > 0 && (
                <ul className="maker-facts">{SITE.maker.facts.map((f) => <li key={f}>{f}</li>)}</ul>
              )}
              {SITE.maker.body
                ? SITE.maker.body.split(/\n{2,}/).map((para, i) => <p key={i}>{nb(para)}</p>)
                : <p>누구나 무료로 쓸 수 있는 특정건축물 양성화 자가진단 도구입니다. 결과는 참고용이며, 대상 여부와 금액은 관할 시·군·구청이 최종 판단합니다.</p>}
              {!SITE.maker.body && <p className="maker-note">무료 · 정부나 시·군·구청이 운영하는 사이트가 아닙니다</p>}
            </div>
          </div>
        </div>
      </section>

      {operatorReady() && (
        <section className="sec">
          <div className="pub">
            <h2>건축사가 직접 맡습니다</h2>
            <div className="operator">
              <div className="seal" aria-hidden>{op.architectName.slice(0, 3)}<br />건축사</div>
              <div>
                <p style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--ink)" }}>{op.officeName} · 대표 건축사 {op.architectName}</p>
                {op.licenseNo && <p style={{ margin: "4px 0 0" }}>건축사 자격번호 {op.licenseNo}</p>}
                {op.phone && <p style={{ margin: "4px 0 0" }}>상담 전화 <a href={`tel:${op.phone}`}>{op.phone}</a>{op.hours ? ` (${op.hours})` : ""}</p>}
                {op.address && <p style={{ margin: "4px 0 0", color: "var(--muted)" }}>{op.address}</p>}
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="sec">
        <div className="pub faq">
          <h2>자주 묻는 질문</h2>
          {FAQ.map((f) => (
            <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>
          ))}
        </div>
      </section>

      <section className="sec">
        <div className="pub closing">
          <h2>신고는 <span className="due-text">{SITE.filingEnd.slice(0, 4)}년 {Number(SITE.filingEnd.slice(5, 7))}월 {Number(SITE.filingEnd.slice(8))}일</span>까지입니다</h2>
          <Link className="btn big" href="/check">1분 자가진단 시작</Link>
        </div>
      </section>

      <div className="dock">
        <Link className="btn" href="/check">1분 자가진단</Link>
        {op.phone ? <a className="btn line" href={`tel:${op.phone}`}>전화 상담</a> : <Link className="btn line" href="/my">내 접수</Link>}
      </div>
    </main>
  );
}
