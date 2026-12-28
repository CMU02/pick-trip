"use client";

import { useEffect, useState } from "react";

import { LinkField } from "@/app/itineraries/_components/LinkField";

export function CopyLinkBox() {
  const [url, setUrl] = useState("");

  useEffect(() => setUrl(window.location.href), []);

  return (
    <LinkField
      url={url}
      label="공유 링크"
      copyLabel="링크 복사"
      className="w-full md:w-80"
    />
  );
}
