import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = { robots: { index: false } };

// 여행 조건은 바구니 화면에서 정한다. 남아 있는 옛 주소만 이어 준다.
export default function ConditionsPage() {
  redirect("/basket");
}
