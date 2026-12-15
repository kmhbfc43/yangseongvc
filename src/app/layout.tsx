import "./globals.css";
import Footer from "./_components/Footer";
import Nav from "./_components/Nav";

export const metadata = {
  title: "위반건축물 양성화 자가진단 · 특정건축물 특별조치법",
  description: "우리 집이 특정건축물 양성화 대상인지, 과태료·취득세가 대략 얼마인지 1분 만에 확인하고 건축사 상담을 신청하세요.",
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#17324d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&display=swap" />
      </head>
      <body>
        <Nav />
        {children}
        <Footer />
      </body>
    </html>
  );
}
