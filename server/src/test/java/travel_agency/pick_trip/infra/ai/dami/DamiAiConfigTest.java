package travel_agency.pick_trip.infra.ai.dami;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import org.junit.jupiter.api.Test;

class DamiAiConfigTest {

    private static DamiProperties props(String apiKey, String gatewayToken) {
        return new DamiProperties("http://localhost", apiKey, gatewayToken, "claude-haiku-5-5", 2048,
                Duration.ofSeconds(50), 20, 60, 2000);
    }

    @Test
    void damiChatClient_buildsWithGatewayToken() {
        assertThat(new DamiAiConfig().damiChatClient(props("dummy-key", "dummy-token"))).isNotNull();
    }

    @Test
    void damiChatClient_buildsWithBlankKeyAndToken() {
        // 키 없는 로컬 부팅이 빈 생성에서 깨지지 않아야 한다.
        assertThat(new DamiAiConfig().damiChatClient(props("", ""))).isNotNull();
    }
}
