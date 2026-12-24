import { PAGE_CLASS, PageHeading } from "@/components/PageHeading";

interface LegalSection {
  readonly title: string;
  readonly body: readonly string[];
}

interface LegalDocumentProps {
  title: string;
  effectiveDate: string;
  /** 시행을 앞둔 변경 안내. 본문보다 먼저 보인다. */
  notice?: string;
  sections: readonly LegalSection[];
}

/** 이용약관, 개인정보처리방침처럼 조문 목록으로만 이루어진 정적 문서의 공통 골격. */
export function LegalDocument({
  title,
  effectiveDate,
  notice,
  sections,
}: LegalDocumentProps) {
  return (
    <main className={PAGE_CLASS}>
      <PageHeading title={title} description={`시행일: ${effectiveDate}`} />

      {notice && (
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
          <p className="mt-1 text-sm leading-6 break-words text-muted-foreground">
            {notice}
          </p>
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
