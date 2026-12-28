import type { Metadata } from "next";
import Link from "next/link";

import { DamiFace } from "@/components/DamiFace";
import { PAGE_CLASS } from "@/components/PageHeading";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "페이지를 찾을 수 없어요" };

// 없는 주소와 notFound()가 모두 여기로 온다. 상태 코드 404와 noindex는 Next가 붙인다.
export default function NotFound() {
  return (
    <main className={PAGE_CLASS}>
      <div className="flex flex-col items-center py-12 text-center md:py-16">
        <DamiFace mood="surprised" className="size-24 rounded-full" />
        <h1
          tabIndex={-1}
          className="mt-6 text-[26px] leading-8 font-semibold tracking-[-0.025em] break-keep outline-none md:text-[30px] md:leading-9"
        >
          찾는 페이지가 없어요
        </h1>
        <p className="mt-1.5 text-[15px] leading-6 break-keep text-muted-foreground">
          다른 여행지를 둘러보세요.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <Button asChild size="lg">
            <Link href="/explore">둘러보기</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/">홈으로</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
