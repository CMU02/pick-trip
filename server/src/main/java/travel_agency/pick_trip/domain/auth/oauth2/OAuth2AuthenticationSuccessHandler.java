package travel_agency.pick_trip.domain.auth.oauth2;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.core.endpoint.OAuth2ParameterNames;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationSuccessHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;
import travel_agency.pick_trip.domain.auth.entity.ClientType;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthExchangeCodeStore;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthExchangeData;
import travel_agency.pick_trip.domain.auth.oauth2.exchange.OAuthNonceStore;

import java.io.IOException;

/**
 * 소셜 로그인 성공 시 토큰을 URL 쿼리로 노출하지 않고, 일회용 opaque 교환 코드만 프론트로 전달한다.
 *
 * <p>누가 어디서 로그인했는지만 서버 측 저장소({@link OAuthExchangeCodeStore})에 담고, 토큰은 프론트가
 * {@code POST /api/v1/auth/oauth/exchange} 로 code 를 제출할 때 만든다. 이렇게 하면
 * refreshToken 이 콜백 URL·브라우저 히스토리·리퍼러에 남지 않고, 교환되지 않은 로그인이
 * 회원의 로그인 수를 차지하지 않는다.</p>
 *
 * <p>또한 콜백의 {@code state} 로 개시 브라우저 nonce 를 회수해 교환 코드에 바인딩한다.
 * "이 콜백이 이 브라우저가 시작한 그 로그인의 결과"임을 교환 시점에 검증하기 위함이다.</p>
 */
@Component
@RequiredArgsConstructor
public class OAuth2AuthenticationSuccessHandler extends SimpleUrlAuthenticationSuccessHandler {

    private final OAuthExchangeCodeStore exchangeCodeStore;
    private final OAuthNonceStore nonceStore;

    /** 웹 클라이언트 콜백. 실제 서비스 중인 도메인이어야 한다. */
    @Value("${app.oauth2.redirect-uri}")
    private String redirectUri;

    /**
     * 앱(모바일) 클라이언트 콜백. 커스텀 스킴이어야 인앱 브라우저 세션이 닫히고 앱이 code 를 받는다.
     * 값이 비어 있으면 웹 콜백으로 폴백한다.
     */
    @Value("${app.oauth2.app-redirect-uri:}")
    private String appRedirectUri;

    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
                                        Authentication authentication) throws IOException {
        OAuth2UserAdapter adapter = (OAuth2UserAdapter) authentication.getPrincipal();

        // 콜백의 state 로 개시 브라우저 nonce 를 회수해 교환 코드에 바인딩한다(nonce 미전달 시 null).
        String state = request.getParameter(OAuth2ParameterNames.STATE);
        String nonce = (state != null) ? nonceStore.consume(state) : null;

        // 앱은 인가요청 시 client=app 을 보내고, 그 표식이 state 접미사로 콜백까지 왕복해 온다.
        ClientType client = state != null
                && state.endsWith(NonceCapturingAuthorizationRequestResolver.APP_STATE_SUFFIX)
                ? ClientType.APP : ClientType.WEB;

        // URL 에는 opaque code 만 실어 노출을 차단한다.
        String code = exchangeCodeStore.issue(
                new OAuthExchangeData(adapter.getUser().getUid(), client, nonce));

        String targetUrl = UriComponentsBuilder.fromUriString(resolveRedirectUri(client))
                .queryParam("code", code)
                .build().toUriString();

        getRedirectStrategy().sendRedirect(request, response, targetUrl);
    }

    /**
     * 로그인을 시작한 클라이언트에 맞는 콜백을 고른다.
     *
     * <p>앱을 웹 콜백(https 주소)으로 돌려보내면 브라우저에 머물러 앱이 code 를 받지 못하므로 반드시 분기해야 한다.</p>
     */
    private String resolveRedirectUri(ClientType client) {
        if (client == ClientType.APP && appRedirectUri != null && !appRedirectUri.isBlank()) {
            return appRedirectUri;
        }
        return redirectUri;
    }
}
