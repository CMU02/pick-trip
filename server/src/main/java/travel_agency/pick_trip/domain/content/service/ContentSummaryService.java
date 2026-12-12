package travel_agency.pick_trip.domain.content.service;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;

/** 바구니·담이 카드용으로 콘텐츠 DB에서 카드 정보를 한 번에 읽는다. TourAPI는 부르지 않는다. */
@Service
@RequiredArgsConstructor
public class ContentSummaryService {

    private final TravelContentRepository travelContentRepository;

    /** 요청 순서를 지키고, 없는 id·카드를 못 만드는 행은 건너뛴다. dataStatus는 거르지 않는다 — 담은 뒤 비활성이 된 장소도 카드는 보여야 한다. */
    @Transactional(readOnly = true)
    public List<ContentSummaryResponse> findSummaries(List<String> ids) {
        Map<String, TravelContent> byId = travelContentRepository.findAllById(ids).stream()
                .collect(Collectors.toMap(TravelContent::getSourceContentId, Function.identity()));
        return ids.stream().distinct()
                .map(byId::get)
                .filter(Objects::nonNull)
                .flatMap(c -> ContentSummaries.fromEntity(c).stream())
                .toList();
    }
}
