import type { ParsedApiError } from "@/lib/errors";

import { errorText } from "../_lib/itinerarySummary";

/** 저장하지 못한 까닭. 저장 버튼 바로 위에 둔다. */
export function SaveError({ error }: { error: ParsedApiError }) {
  return (
    <p role="alert" className="text-sm text-destructive">
      {errorText(error)}
      {error.traceId && ` (참고: ${error.traceId})`}
    </p>
  );
}
