package travel_agency.pick_trip.domain.dami.controller;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMessageResponse;
import travel_agency.pick_trip.domain.dami.service.DamiService;
import travel_agency.pick_trip.gloal.jwt.JwtUserPrincipal;

@RestController
@RequestMapping("/api/v1/dami")
@RequiredArgsConstructor
public class DamiController {

    private final DamiService damiService;

    @PostMapping("/messages")
    public ResponseEntity<DamiMessageResponse> message(
            @Valid @RequestBody DamiMessageRequest request,
            @RequestHeader(value = "X-Device-Id", required = false) String deviceId,
            @AuthenticationPrincipal JwtUserPrincipal principal
    ) {
        return ResponseEntity.ok(damiService.reply(request, principal == null ? null : principal.getUid(), deviceId));
    }
}
