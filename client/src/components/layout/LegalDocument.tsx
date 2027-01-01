import { PAGE_CLASS, PageHeading } from "@/components/PageHeading";

export interface LegalSection {
  readonly title: string;
  readonly body: readonly string[];
}

export interface LegalDocumentProps {
  title: string;
  effectiveDate: string;
  /** 시행을 앞둔 변경 안내. 본문보다 먼저 보인다. */
  notices?: readonly string[];
  /** 시행을 앞둔 조항의 새 문구. 안내 다음에 보인다. */
  upcoming?: { title: string; sections: readonly LegalSection[] };
  sections: readonly LegalSection[];
}

/** 이용약관, 개인정보처리방침처럼 조문 목록으로만 이루어진 정적 문서의 공통 골격. */
export function LegalDocument({
  title,
  effectiveDate,
  notices,
  upcoming,
  sections,
}: LegalDocumentProps) {
  return (
    <main className={PAGE_CLASS}>
      <PageHeading title={title} description={`시행일: ${effectiveDate}`} />

      {notices && (
        <section
          aria-labelledby="legal-change-notice"
          className="mt-6 max-w-[720px] rounded-lg border border-border px-4 py-4"
        >
          <h2
            id="legal-change-notice"
            className="text-sm leading-5 font-medium"
          >
            변경 안내
          </h2>
          <div className="mt-1 flex flex-col gap-2">
            {notices.map((notice) => (
              <p
                key={notice}
                className="text-sm leading-6 break-words text-muted-foreground"
              >
                {notice}
              </p>
            ))}
          </div>
        </section>
      )}

      {upcoming && (
        <section
          aria-labelledby="legal-upcoming-changes"
          className="mt-4 max-w-[720px] rounded-lg border border-border px-4 py-4"
        >
          <h2
            id="legal-upcoming-changes"
            className="text-sm leading-5 font-medium"
          >
            {upcoming.title}
          </h2>
          {upcoming.sections.map((section) => (
            <div key={section.title} className="mt-4">
              <h3 className="text-sm leading-5 font-medium">{section.title}</h3>
              <div className="mt-1 flex flex-col gap-2">
                {section.body.map((paragraph) => (
                  <p
                    key={paragraph}
                    className="text-sm leading-6 break-words text-muted-foreground"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 긴 글은 본문 너비를 다 쓰면 줄이 길어 읽기 어렵다. */}
      <div className="mt-8 max-w-[720px] divide-y divide-border border-t border-border">
        {sections.map((section) => (
          <section key={section.title} className="py-6">
            <h2 className="text-base leading-6 font-semibold">
              {section.title}
            </h2>
            <div className="mt-3 flex flex-col gap-2">
              {section.body.map((paragraph) => (
                <p
                  key={paragraph}
                  className="text-sm leading-6 break-words text-muted-foreground"
                >
                  {paragraph}
                </p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
