package travel_agency.pick_trip.domain.itinerary.entity;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;
import travel_agency.pick_trip.domain.region.Region;

/**
 * 저장된 여행 일정 (사용자 소유). 일정 → 일차 → 항목 계층의 최상위.
 * AI 생성 미리보기를 사용자가 저장하면 영속화되며, 수정·공유의 대상이 된다.
 */
@Getter
@Entity
@Table(name = "itineraries")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Itinerary {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(nullable = false, updatable = false)
    private UUID itineraryId;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(length = 200)
    private String title;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private Region region;

    @Column(name = "travel_date")
    private LocalDate travelDate;

    @Column
    private Integer duration;

    /** 이 일정을 만들 때 가정한 이동 수단. 이 값을 저장하기 전의 일정이나 값을 보내지 않은 요청은 알 수 없어 null 이다. */
    @Enumerated(EnumType.STRING)
    @Column(name = "travel_mode", length = 20)
    private TravelMode travelMode;

    @OneToMany(
            mappedBy = "itinerary",
            cascade = CascadeType.ALL,
            orphanRemoval = true
    )
    @OrderBy("dayIndex ASC")
    private List<ItineraryDay> days = new ArrayList<>();

    @CreationTimestamp
    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "last_modified_at", nullable = false)
    private LocalDateTime lastModifiedAt;

    @Builder
    private Itinerary(UUID userId, String title, Region region, LocalDate travelDate, Integer duration,
                      TravelMode travelMode) {
        this.userId = userId;
        this.title = title;
        this.region = region;
        this.travelDate = travelDate;
        this.duration = duration;
        this.travelMode = travelMode;
    }

    public void addDay(ItineraryDay day) {
        day.assignItinerary(this);
        this.days.add(day);
    }

    /**
     * 일정의 일차·항목 구성을 통째로 교체한다 (순서 변경·삭제·추가·고정 수정을 한 번에 반영).
     * 기존 일차는 orphanRemoval 로 삭제된다.
     */
    public void replaceDays(List<ItineraryDay> newDays) {
        this.days.clear();
        for (ItineraryDay day : newDays) {
            addDay(day);
        }
        // 일차만 바뀌면 일정 행은 그대로라 @UpdateTimestamp 가 돌지 않는다. 행도 바뀌게 직접 적는다.
        this.lastModifiedAt = LocalDateTime.now();
    }

    public void updateTitle(String title) {
        if (title != null && !title.isBlank()) {
            this.title = title;
        }
    }

    /** 이 필드를 모르는 예전 앱의 수정이 저장된 값을 지우지 않도록 null 이면 유지한다. */
    public void updateTravelMode(TravelMode travelMode) {
        if (travelMode != null) {
            this.travelMode = travelMode;
        }
    }

    public boolean isOwnedBy(UUID userId) {
        return this.userId.equals(userId);
    }
}
