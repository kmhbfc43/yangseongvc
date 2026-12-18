/**
 * 산정식과 산정근거 — 계산한 뒤 결과 화면에 펼쳐서 보여 주는 부분.
 * 1분 자가진단·정밀진단·건축사 계산기(현장조사)가 같은 엔진 결과(CaseEstimate)를 같은 모양으로 보여 줍니다.
 * 숫자마다 「무엇에 무엇을 곱했는지(산정식)」와 「어느 법·기준에 따른 것인지(산정근거)」를 함께 적습니다.
 */
import type { ReactNode } from "react";
import { STD_FACTOR_BASIS, type CaseEstimate, type Line } from "@/domain/fees";

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const idx = (n: number) => (n >= 1000 ? `${n.toLocaleString("ko-KR")}원` : String(n));

function LineView({ l, unit }: { l: Line; unit?: string }) {
  return (
    <div className="cb-line">
      <div className="cb-row">
        <span className="cb-label">{l.label}</span>
        <span className="cb-amt">{l.amount < 0 ? `− ${won(-l.amount)}` : won(l.amount)}{unit}</span>
      </div>
      {l.factors ? (
        <ul className="cb-factors">
          {l.factors.map((f) => (
            <li key={f.name}>
              <span className="cb-f-name">{f.name}</span>
              <span className="cb-f-val">{idx(f.index)}{f.overridden ? " (직접 수정)" : ""}</span>
              <span className="cb-f-text">{f.text}</span>
              <span className="cb-f-basis">{f.basis}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="cb-formula"><span className="cb-tag">산정식</span>{l.formula}{l.factors ? ` = ${won(l.amount)}${unit ?? ""}` : ""}</div>
      <div className="cb-basis"><span className="cb-tag">근거</span>{l.basis}</div>
    </div>
  );
}

function Part({ n, title, total, children }: { n: number; title: string; total?: number; children: ReactNode }) {
  return (
    <div className="cb-part">
      <h3><span className="cb-n">{n}</span>{title}{total != null && <span className="cb-sum">{won(total)}</span>}</h3>
      {children}
    </div>
  );
}

export default function CalcBasis({ est, intro, warnings = true }: { est: CaseEstimate; intro?: ReactNode; warnings?: boolean }) {
  const own = new Set(est.stdValue.items.map((x) => x.id));
  const usesBuilding = est.penaltyPerRound.items.some((x) => !own.has(x.item.id));
  const stdLines = [...(usesBuilding || own.size === 0 ? [est.stdValue.line] : []), ...est.stdValue.items.map((x) => x.line)];
  const official = !est.stdValue.estimated;
  let n = 0;
  return (
    <section className="card calc-basis">
      <h2>산정식과 산정근거</h2>
      {intro}
      <p className="small muted" style={{ marginTop: 0 }}>
        {est.asOfDate ? `기준일 ${est.asOfDate}` : "기준일 미입력(최신 기준)"} · 계산 규칙 {est.rulesVersion}
      </p>

      <Part n={++n} title="1㎡당 시가표준액">
        <p className="cb-why">이행강제금·과태료·취득세가 모두 이 값으로 정해집니다.
          {official ? " 과세자료(고지서·위택스)에서 확인한 값을 그대로 썼습니다." : " 건물신축가격기준액에 구조·용도·위치·잔가율 지수를 곱해 계산했습니다."}</p>
        {stdLines.map((l, k) => <LineView key={k} l={l} unit="/㎡" />)}
        {!official && <p className="cb-basis"><span className="cb-tag">절사</span>{STD_FACTOR_BASIS.rounding}</p>}
      </Part>

      <Part n={++n} title="이행강제금 1회분" total={est.penaltyPerRound.total}>
        <p className="cb-why">1㎡당 시가표준액의 50% × 위반 면적 × 위반 종류별 비율(건폐율 초과 80%, 용적률 초과 90%, 무허가 100%, 무신고 70%).</p>
        {est.penaltyPerRound.items.map((it) => it.lines.map((l, k) => <LineView key={`${it.item.id}-${k}`} l={l} />))}
        {est.penaltyPerRound.items.length > 1 && (
          <div className="cb-line cb-subtotal"><div className="cb-row"><span className="cb-label">1회분 합계</span><span className="cb-amt">{won(est.penaltyPerRound.total)}</span></div></div>
        )}
      </Part>

      <Part n={++n} title="과태료 (특정건축물법 제9조)" total={est.fine.total}>
        <p className="cb-why">이행강제금 1회분의 5배에서 이미 낸 이행강제금을 뺍니다. 5번 이상 냈으면 0원입니다.</p>
        {est.fine.lines.map((l, k) => <LineView key={k} l={l} />)}
      </Part>

      <Part n={++n} title="취득세·지방교육세·농어촌특별세" total={est.tax.total}>
        <p className="cb-why">늘어난 바닥면적을 새로 지은 것(원시취득)으로 보아 냅니다.</p>
        {est.tax.lines.length ? est.tax.lines.map((l, k) => <LineView key={k} l={l} />) : <p className="small muted">바닥면적이 늘지 않아 계산하지 않았습니다.</p>}
      </Part>

      <Part n={++n} title="부설주차장 (특정건축물법 제7조)" total={est.parking.cost}>
        {est.parking.lines.map((l, k) => <LineView key={k} l={l} />)}
      </Part>

      {est.unpaidPenalties > 0 && (
        <Part n={++n} title="체납 이행강제금" total={est.unpaidPenalties}>
          <div className="cb-line"><div className="cb-basis"><span className="cb-tag">근거</span>특정건축물법 제6조 제1항 제4호 (체납 과태료·이행강제금 완납)</div></div>
        </Part>
      )}

      <div className="cb-total">
        <div className="cb-formula">
          과태료 {won(est.fine.total)} + 취득세 등 {won(est.tax.total)}{est.parking.cost ? ` + 주차장 ${won(est.parking.cost)}` : ""}{est.unpaidPenalties ? ` + 체납 ${won(est.unpaidPenalties)}` : ""}
        </div>
        <div className="cb-row"><span className="cb-label">합계</span><span className="cb-amt big">{won(est.total)}</span></div>
      </div>

      {warnings && est.warnings.length > 0 && (
        <div className="note warn" style={{ marginBottom: 0 }}>
          <strong>확인할 점</strong>
          <ul>{est.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
