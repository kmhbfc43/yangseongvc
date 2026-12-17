"use client";
import { useEffect, useState } from "react";
import { setDemoCookie } from "@/demo/flag";
import { reset } from "@/demo/store";

const PLACES = [
  { href: "/admin", title: "관리", text: "상담 요청을 사무소에 배정하고, 참여 사무소 승인과 설정을 바꿉니다." },
  { href: "/partner", title: "건축사사무소", text: "열린 요청에 수임 신청을 하고, 배정된 사건의 계약·현장조사·단계를 처리합니다." },
  { href: "/my", title: "내 접수 (민원인)", text: "민원인이 보는 진행 상황입니다. 건축사가 보낸 계약에 서명해 볼 수 있습니다." },
  { href: "/check", title: "1분 자가진단", text: "민원인이 처음 하는 진단입니다. 데모에서 상담 신청하면 예시 데이터에만 추가됩니다." },
  { href: "/diagnosis", title: "정밀진단", text: "건축사 현장조사처럼 자세히 입력해 금액을 계산합니다." },
];

export default function DemoStart({ off }: { off: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (off) { setDemoCookie(false); window.location.replace("/"); return; }
    reset(); setDemoCookie(true); setReady(true);
    // 상단 메뉴는 서버에서 그리므로, 데모 표시가 아직 없으면 한 번 새로 고침
    if (!document.querySelector(".demo-bar")) window.location.reload();
  }, [off]);
  if (off || !ready) return <p className="muted">잠시만요…</p>;
  return (
    <section className="card">
      <h1 style={{ marginTop: 0 }}>데모 둘러보기</h1>
      <p className="sub">로그인 없이 관리자·건축사·민원인 화면을 모두 볼 수 있습니다. 모든 데이터는 예시이고, 바꾼 내용은 이 브라우저에만 저장됩니다. 실제 사건과 개인정보에는 닿지 않습니다.</p>
      <div className="demo-grid">
        {PLACES.map((p) => (
          <a key={p.href} href={p.href} className="demo-card"><strong>{p.title}</strong><span>{p.text}</span></a>
        ))}
      </div>
      <div className="actions" style={{ justifyContent: "flex-start", marginTop: 14 }}>
        <button className="btn line" onClick={() => { reset(); window.alert("예시 데이터를 처음 상태로 되돌렸습니다."); }}>처음 상태로</button>
        <a className="btn line" href="/demo?off=1">데모 끝내기</a>
      </div>
    </section>
  );
}
