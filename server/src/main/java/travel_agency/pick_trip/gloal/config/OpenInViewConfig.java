package travel_agency.pick_trip.gloal.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.orm.jpa.support.OpenEntityManagerInViewInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * 요청 동안 영속성 컨텍스트를 열어 두는 기본 동작(open-in-view)에서 DB를 읽은 뒤 외부 응답을 기다리는 요청만 뺀다.
 * 담이 메시지와 일정 생성·다시 생성은 모델 답을, 주변 장소는 길찾기와 TourAPI를, Apple 연결 끊기는 Apple의 답을
 * 기다린다. 열어 두면 그동안 DB 연결을 쥐고 있어 연결이 5개뿐인 운영에서 다른 조회가 밀린다.
 * Apple 로그인은 회원 확인과 세션 저장이 다른 트랜잭션이라, 그 사이의 탈퇴를 보려면 회원을 새로 읽어야 해서 뺀다.
 * 인터셉터 빈이 있으면 Boot 의 자동 설정은 물러나므로, 나머지 경로에는 여기서 같은 인터셉터를 건다.
 */
@Configuration
@ConditionalOnBooleanProperty(name = "spring.jpa.open-in-view", matchIfMissing = true)
public class OpenInViewConfig {

    private static final String[] WAITS_FOR_EXTERNAL = {
            "/api/v1/dami/messages",
            "/api/v1/itineraries/generate",
            "/api/v1/itineraries/*/regenerate",
            "/api/v1/contents/*/nearby",
            "/api/v1/users/me/apple/revoke",
            "/api/v1/auth/apple"
    };

    @Bean
    public OpenEntityManagerInViewInterceptor openEntityManagerInViewInterceptor() {
        return new OpenEntityManagerInViewInterceptor();
    }

    @Bean
    public WebMvcConfigurer openInViewConfigurer(OpenEntityManagerInViewInterceptor interceptor) {
        return new WebMvcConfigurer() {
            @Override
            public void addInterceptors(InterceptorRegistry registry) {
                registry.addWebRequestInterceptor(interceptor).excludePathPatterns(WAITS_FOR_EXTERNAL);
            }
        };
    }
}
