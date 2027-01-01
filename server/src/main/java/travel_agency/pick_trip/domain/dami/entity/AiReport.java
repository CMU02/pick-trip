package travel_agency.pick_trip.domain.dami.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** AI 답변 신고 하나. 누가 신고했는지는 저장하지 않는다 (ADR 0042). */
@Getter
@Entity
@Table(name = "ai_reports", indexes = @Index(name = "idx_ai_reports_created_at", columnList = "created_at"))
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AiReport {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false)
    private AiReportTarget target;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false)
    private AiReportReason reason;

    /** 신고한 AI 글. */
    @Column(nullable = false, updatable = false, length = 4000)
    private String content;

    /** 바로 앞 질문. */
    @Column(updatable = false, length = 500)
    private String question;

    /** 신고한 사람이 덧붙인 설명. */
    @Column(updatable = false, length = 300)
    private String detail;

    /** 접수 시각(한국). 1년 뒤 삭제하는 기준이다. */
    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public static AiReport of(AiReportTarget target, AiReportReason reason, String content, String question,
            String detail, LocalDateTime createdAt) {
        AiReport report = new AiReport();
        report.target = target;
        report.reason = reason;
        report.content = content;
        report.question = question;
        report.detail = detail;
        report.createdAt = createdAt;
        return report;
    }
}
