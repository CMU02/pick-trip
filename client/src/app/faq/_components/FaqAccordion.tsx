"use client";

import { useId, useMemo, useState } from "react";

import {
  CARD_CLASS,
  FOCUS_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

import { FAQ_CATEGORIES, FAQS, type FaqTab } from "../_lib/faqs";

export function FaqAccordion() {
  const [tab, setTab] = useState<FaqTab>("전체");
  // 한 번에 하나만 연다. 최초 진입 시 첫 항목이 열려 있고,
  // 탭을 바꾸면 모두 닫는다.
  const [openId, setOpenId] = useState<string | null>(FAQS[0]?.id ?? null);
  const regionPrefix = useId();

  const items = useMemo(
    () => (tab === "전체" ? FAQS : FAQS.filter((faq) => faq.category === tab)),
    [tab],
  );

  function selectTab(next: FaqTab) {
    setTab(next);
    setOpenId(null);
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {FAQ_CATEGORIES.map((category) => {
          const active = category === tab;
          return (
            <button
              key={category}
              type="button"
              aria-pressed={active}
              onClick={() => selectTab(category)}
              className={cn(
                SMALL_BUTTON_CLASS,
                active &&
                  "border-foreground bg-foreground text-background hover:bg-foreground",
              )}
            >
              {category}
            </button>
          );
        })}
      </div>

      <ul className={cn(CARD_CLASS, "mt-4 divide-y divide-border")}>
        {items.map((faq) => {
          const open = openId === faq.id;
          const regionId = `${regionPrefix}-${faq.id}`;
          const buttonId = `${regionId}-trigger`;

          return (
            <li key={faq.id}>
              <button
                type="button"
                id={buttonId}
                aria-expanded={open}
                aria-controls={regionId}
                onClick={() => setOpenId(open ? null : faq.id)}
                className={cn(
                  FOCUS_CLASS,
                  // 카드가 넘침을 자르므로 초점 테두리를 안쪽에 그린다.
                  "flex w-full cursor-pointer items-start gap-3 px-5 py-4 text-left transition-colors hover:bg-accent focus-visible:-outline-offset-2",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] leading-6 font-medium text-pretty">
                    {faq.question}
                  </span>
                  <span className="block text-[13px] leading-5 text-muted-foreground">
                    {faq.category}
                  </span>
                </span>

                <Icon
                  name="chevron-down"
                  size={17}
                  className={cn(
                    "mt-1 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
                    open && "rotate-180",
                  )}
                />
              </button>

              {/* 접힌 답도 검색을 위해 HTML에 남기고, JavaScript가 없으면 모두 펼친다. */}
              <section
                id={regionId}
                aria-labelledby={buttonId}
                // hidden 속성은 !important라 스크립트가 없을 때 되돌릴 수 없다.
                style={open ? undefined : { display: "none" }}
                className="px-5 pb-5 noscript:block!"
              >
                {faq.answer.map((paragraph) => (
                  <p
                    key={paragraph}
                    className="text-sm leading-6 text-pretty text-muted-foreground [&:not(:first-child)]:mt-3"
                  >
                    {paragraph}
                  </p>
                ))}

                {faq.link ? (
                  <a
                    href={faq.link.href}
                    {...(faq.link.external
                      ? { target: "_blank", rel: "noopener noreferrer" }
                      : {})}
                    className={cn(SMALL_BUTTON_CLASS, "mt-4")}
                  >
                    {faq.link.label}
                    {faq.link.external ? (
                      <Icon name="external-link" size={13} />
                    ) : null}
                  </a>
                ) : null}
              </section>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
