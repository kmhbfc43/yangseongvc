import "./globals.css";
import Nav from "./_components/Nav";

export const metadata = {
  title: "특정건축물 양성화 자가진단",
  description: "「특정건축물 정리에 관한 특별조치법」 신고 대상 여부와 예상 과태료·취득세를 미리 확인하고 건축사 상담을 신청합니다.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <Nav />
        {children}
      </body>
    </html>
  );
}
