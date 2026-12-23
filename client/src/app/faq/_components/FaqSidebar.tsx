import { CARD_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

import { CONTACT_EMAIL } from "../_lib/faqs";

const MAILTO = `mailto:${CONTACT_EMAIL}`;

export function FaqSidebar() {
  return (
    <aside
      className={cn(
        CARD_CLASS,
        "divide-y divide-border lg:sticky lg:top-[calc(var(--header-h)+20px)]",
      )}
    >
      <section className="p-5">
        <h2 className="text-base leading-6 font-semibold">찾는 답이 없나요?</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          궁금한 점을 이메일로 보내주시면
          <br />
          평일 09:00 – 18:00 사이에 답변드립니다.
        </p>
        <Button asChild className="mt-4 w-full">
          <a href={MAILTO} target="_blank" rel="noopener noreferrer">
            서비스 문의하기
          </a>
        </Button>
        <p className="mt-2 text-center text-[13px] leading-5 text-muted-foreground">
          {CONTACT_EMAIL}
        </p>
      </section>

      {/* TODO: 콘텐츠 오류 신고용 구글 폼이 준비되면 링크를 폼 URL로 교체한다. */}
      <section className="p-5">
        <h2 className="text-base leading-6 font-semibold">
          정보가 실제와 다른가요?
        </h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          장소의 영업시간·주소 등이 잘못되어 있다면 알려주세요. 확인 후
          반영합니다.
        </p>
        <a
          href={MAILTO}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(SMALL_BUTTON_CLASS, "mt-3")}
        >
          콘텐츠 정보 오류 신고
          <Icon name="external-link" size={13} />
        </a>
      </section>

      <section className="p-5">
        <h2 className="text-sm leading-5 font-medium">데이터 출처</h2>
        <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
          한국관광공사 TourAPI 및 공공데이터포털의 관광 정보를 활용합니다.
        </p>
      </section>
    </aside>
  );
}
