package travel_agency.pick_trip.infra.ai.dami;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.model.anthropic.autoconfigure.AnthropicChatAutoConfiguration;
import org.springframework.ai.model.chat.client.autoconfigure.ChatClientAutoConfiguration;
import org.springframework.ai.model.tool.autoconfigure.ToolCallingAutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import travel_agency.pick_trip.infra.ai.ClaudeItineraryClient;
import travel_agency.pick_trip.infra.ai.ItineraryAiProperties;

/** 담이 ChatClient 빈을 더해도 일정 생성의 자동 구성 ChatModel·ChatClient.Builder 주입이 그대로인지 DB 없이 확인한다. */
class DamiAiWiringTest {

    @Configuration
    @EnableConfigurationProperties({DamiProperties.class, ItineraryAiProperties.class})
    @Import({DamiAiConfig.class, ClaudeDamiClient.class, ClaudeItineraryClient.class})
    static class Wiring {}

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(ToolCallingAutoConfiguration.class,
                    AnthropicChatAutoConfiguration.class, ChatClientAutoConfiguration.class))
            .withUserConfiguration(Wiring.class)
            .withPropertyValues(
                    "spring.ai.anthropic.api-key=dummy-key",
                    "pick-trip.itinerary-ai.timeout=90s",
                    "pick-trip.itinerary-ai.retry-within=15s",
                    "pick-trip.dami.base-url=http://localhost",
                    "pick-trip.dami.api-key=dummy-key",
                    "pick-trip.dami.gateway-token=dummy-token",
                    "pick-trip.dami.model=claude-haiku-5-5",
                    "pick-trip.dami.max-tokens=2048",
                    "pick-trip.dami.timeout=50s");

    @Test
    void damiChatClient_doesNotDisturbItineraryWiring() {
        runner.run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).hasSingleBean(ChatModel.class);
            assertThat(context).hasSingleBean(ChatClient.class);
            assertThat(context).hasBean("damiChatClient");
            assertThat(context).hasSingleBean(ClaudeItineraryClient.class);
            assertThat(context).hasSingleBean(ClaudeDamiClient.class);
        });
    }
}
