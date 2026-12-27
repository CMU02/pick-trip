import Link from "next/link";

import { CONTACT_EMAIL } from "@/lib/site";

const LINK_CLASS =
  "inline-flex min-h-11 items-center rounded-sm outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground md:min-h-6";

const LINKS = [
  { href: "/terms", label: "이용약관" },
  { href: "/privacy", label: "개인정보처리방침" },
  { href: "/account-deletion", label: "계정 삭제 안내" },
];

export function MemberFooter() {
  return (
    <footer className="@container border-t border-border">
      <div className="mx-auto flex w-full max-w-[1104px] flex-col gap-x-6 gap-y-2 px-4 py-5 text-[13px] text-muted-foreground md:px-8 @2xl:flex-row @2xl:items-center @2xl:justify-between">
        <p>© 2026 PickTrip</p>
        <nav aria-label="고객 지원과 약관">
          <ul className="flex flex-wrap gap-x-5">
            <li>
              <Link href="/faq" className={LINK_CLASS}>
                자주 묻는 질문
              </Link>
            </li>
            <li>
              <a href={`mailto:${CONTACT_EMAIL}`} className={LINK_CLASS}>
                서비스 문의
              </a>
            </li>
            {LINKS.map(({ href, label }) => (
              <li key={href}>
                <Link href={href} className={LINK_CLASS}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
