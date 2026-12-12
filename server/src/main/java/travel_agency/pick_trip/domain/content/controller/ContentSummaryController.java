package travel_agency.pick_trip.domain.content.controller;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import travel_agency.pick_trip.domain.content.dto.request.ContentSummariesRequest;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummariesResponse;
import travel_agency.pick_trip.domain.content.service.ContentSummaryService;

@RestController
@RequestMapping("/api/v1/contents/summaries")
@RequiredArgsConstructor
public class ContentSummaryController {

    private final ContentSummaryService contentSummaryService;

    @PostMapping
    public ResponseEntity<ContentSummariesResponse> summaries(@Valid @RequestBody ContentSummariesRequest request) {
        return ResponseEntity.ok(new ContentSummariesResponse(contentSummaryService.findSummaries(request.contentIds())));
    }
}
