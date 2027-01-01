package travel_agency.pick_trip.domain.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Apple 로그인 설정. 로그인에는 {@code clientId}만 쓴다. 나머지는 연결 끊기에만 쓰며, 비어 있어도 서버는 켜진다.
 *
 * @param clientId   앱 번들 ID. 식별 토큰의 대상(aud)과 같아야 한다.
 * @param privateKey .p8 파일 전체를 base64 한 줄로 만든 값
 */
@ConfigurationProperties("apple")
public record AppleProperties(
        String baseUrl,
        String clientId,
        String teamId,
        String keyId,
        String privateKey) {

    /** Apple 토큰의 발급자이자, Apple에 보내는 client_secret의 대상. 접속 주소가 바뀌어도 이 값은 그대로다. */
    public static final String ISSUER = "https://appleid.apple.com";
}
