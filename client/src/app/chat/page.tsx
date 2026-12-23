import type { Metadata } from "next";

import { KakaoMapsPreload } from "@/components/layout/KakaoMapsPreload";
import { SITE_URL } from "@/lib/site";

import { ChatClient } from "./_components/ChatClient";

export const metadata: Metadata = {
  title: "담이와 일정 짜기",
  description:
    "어디로, 며칠, 누구와 가는지 말하면 담이가 갈 만한 곳을 골라 지도에 표시하고 일정으로 이어 줘요.",
  alternates: { canonical: new URL("/chat", SITE_URL).toString() },
};

export default function ChatPage() {
  return (
    <>
      <KakaoMapsPreload />
      <ChatClient />
    </>
  );
}
