import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = { robots: { index: false } };

// 서비스 설명서에 적혀 바꿀 수 없는 주소다. 고르고 정하는 일은 바구니 화면에서 한다.
export default function SelectPage() {
  redirect("/basket");
}
