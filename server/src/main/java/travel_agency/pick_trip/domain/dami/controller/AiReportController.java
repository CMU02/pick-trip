package travel_agency.pick_trip.domain.dami.controller;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import travel_agency.pick_trip.domain.dami.dto.request.AiReportRequest;
import travel_agency.pick_trip.domain.dami.service.AiReportService;

@RestController
@RequestMapping("/api/v1/dami")
@RequiredArgsConstructor
public class AiReportController {

    private final AiReportService aiReportService;

    @PostMapping("/reports")
    public ResponseEntity<Void> report(
            @Valid @RequestBody AiReportRequest request,
            @RequestHeader(value = "X-Device-Id", required = false) String deviceId
    ) {
        aiReportService.report(request, deviceId);
        return ResponseEntity.noContent().build();
    }
}
