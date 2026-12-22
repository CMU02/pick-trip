"use client";

import { Roboto } from "next/font/google";

import { markLoginPending } from "@/lib/memberHint";

import "./google-login-button.css";

// 공식 가이드가 명시하는 버튼 폰트(Roboto Medium = weight 500)를 실제로
// 불러온다. next/font로 셀프 호스팅해 외부 CDN 요청 없이 빌드에 포함된다.
const roboto = Roboto({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-google-button",
});

interface GoogleLoginButtonProps {
  href: string;
}

// Google 공식 "Sign in with Google" 브랜딩 가이드의 HTML 구조를 그대로
// 따른다. 원본은 JS SDK 트리거용 <button>이지만, 이 프로젝트는 서버
// 라우트(/auth/google/start)로 이동하는 링크라 <a>로 바꿨다.
// https://developers.google.com/identity/branding-guidelines
export function GoogleLoginButton({ href }: GoogleLoginButtonProps) {
  return (
    <a
      href={href}
      onClick={markLoginPending}
      className={`gsi-material-button ${roboto.variable}`}
    >
      <span className="gsi-material-button-state" />
      <span className="gsi-material-button-content-wrapper">
        <span className="gsi-material-button-icon">
          <svg
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 48 48"
            style={{ display: "block" }}
            aria-hidden="true"
          >
            <title>Google</title>
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
            <path fill="none" d="M0 0h48v48H0z" />
          </svg>
        </span>
        <span className="gsi-material-button-contents">Google로 로그인</span>
      </span>
    </a>
  );
}
