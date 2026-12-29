import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { postLoginPath } from "@/lib/authRedirect";

import { DamiTalk } from "./_components/DamiTalk";
import { GoogleLoginButton } from "./_components/GoogleLoginButton";
import { KakaoLoginButton } from "./_components/KakaoLoginButton";
import { LoginPendingReset } from "./_components/LoginPendingReset";

export const metadata: Metadata = {
  title: "로그인",
  robots: { index: false },
};

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { next: rawNext, error } = await searchParams;
  const next = postLoginPath(rawNext);

  return (
    <main className="grid min-h-screen break-keep text-foreground grid-cols-1 grid-rows-[auto_1fr] lg:grid-cols-[1.15fr_1fr] lg:grid-rows-1">
      <LoginPendingReset />
      <DamiTalk />

      <div className="flex flex-col gap-10 px-4 pt-6 pb-8 lg:px-12 lg:py-9">
        <Link href="/" aria-label="PickTrip 홈" className="self-start">
          <Image
            src="/wordmark.png"
            alt=""
            width={350}
            height={102}
            className="-ml-1 h-8 w-auto"
          />
        </Link>

        <div className="w-full max-w-[400px] lg:m-auto lg:max-w-[360px]">
          <h1 className="text-[40px] leading-[50px] font-extrabold tracking-[-0.025em]">
            로그인
          </h1>
          <p className="mt-2.5 text-[17px] leading-7 text-[#525252]">
            AI 일정을 만들고, 저장하고, 다시 열어 볼 수 있어요.
          </p>

          {error && (
            <Alert variant="destructive" className="mt-6">
              <AlertDescription>
                로그인에 실패했습니다. 다시 시도해주세요.
              </AlertDescription>
            </Alert>
          )}

          <div className="mt-8 flex flex-col gap-2.5">
            <KakaoLoginButton
              href={`/auth/kakao/start?next=${encodeURIComponent(next)}`}
            />
            <GoogleLoginButton
              href={`/auth/google/start?next=${encodeURIComponent(next)}`}
            />
          </div>

          <p className="mt-6 text-[15px] leading-6 text-[#525252]">
            둘러보고 담는 것은 로그인 없이도 돼요.{" "}
            <Link
              href="/explore"
              className="font-medium whitespace-nowrap text-foreground underline underline-offset-4 hover:text-primary"
            >
              그냥 둘러보기
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
