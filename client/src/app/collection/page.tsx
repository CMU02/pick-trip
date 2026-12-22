import type { Metadata } from "next";

import { CollectionClient } from "./_components/CollectionClient";

// 회원마다 다른 화면이라 검색 결과에 노출할 이유가 없다.
export const metadata: Metadata = {
  title: "모아보기",
  robots: { index: false },
};

export default function CollectionPage() {
  return (
    <main className="theme-next mx-auto w-full max-w-[1104px] px-4 pt-7 pb-16 md:px-8 md:pt-12">
      <CollectionClient />
    </main>
  );
}
