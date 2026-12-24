import { CONTACT_EMAIL, SITE_URL } from "@/lib/site";

export interface Crumb {
  name: string;
  /** "/"로 시작하는 주소. */
  path: string;
}

/** 랜딩에 싣는 운영 주체와 사이트. */
export function buildSiteJsonLd() {
  const url = new URL("/", SITE_URL).toString();
  const organizationId = `${url}#organization`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": organizationId,
        name: "PickTrip",
        url,
        logo: new URL("/pick-trip-icon.svg", SITE_URL).toString(),
        email: CONTACT_EMAIL,
      },
      {
        "@type": "WebSite",
        "@id": `${url}#website`,
        name: "PickTrip",
        url,
        inLanguage: "ko-KR",
        publisher: { "@id": organizationId },
      },
    ],
  };
}

/** 화면의 "현재 위치"와 같은 순서로 넘긴다. */
export function buildBreadcrumbJsonLd(crumbs: Crumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map(({ name, path }, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name,
      item: new URL(path, SITE_URL).toString(),
    })),
  };
}
