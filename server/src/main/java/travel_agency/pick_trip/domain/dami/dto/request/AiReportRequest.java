package travel_agency.pick_trip.domain.dami.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import travel_agency.pick_trip.domain.dami.entity.AiReportReason;
import travel_agency.pick_trip.domain.dami.entity.AiReportTarget;

/**
 * AI 답변 신고 요청.
 *
 * @param content  신고할 글. 담이의 답 또는 일정의 AI 설명
 * @param question 바로 앞 질문(선택)
 * @param detail   덧붙인 설명(선택)
 */
public record AiReportRequest(
        @NotNull AiReportTarget target,
        @NotNull AiReportReason reason,
        @NotBlank @Size(max = 4000) String content,
        @Size(max = 500) String question,
        @Size(max = 300) String detail) {

    /** Spring MVC 는 DEBUG 에서 읽은 요청을 그대로 찍는다. 로그 수준을 낮춰도 본문이 나가지 않게 뺀다. */
    @Override
    public String toString() {
        return "AiReportRequest[target=" + target + ", reason=" + reason + "]";
    }
}
