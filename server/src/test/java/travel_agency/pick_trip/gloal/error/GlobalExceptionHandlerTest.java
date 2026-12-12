package travel_agency.pick_trip.gloal.error;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;

class GlobalExceptionHandlerTest {

    private static final String SECRET = "내 전화번호는 010-1234-5678";

    @Test
    void validationSummary_hasFieldAndMessage_butNotRejectedValue() throws Exception {
        var binding = new BeanPropertyBindingResult(new Object(), "damiMessageRequest");
        binding.addError(new FieldError("damiMessageRequest", "message", SECRET, false, null, null,
                "크기가 1에서 500 사이여야 합니다"));
        var e = new MethodArgumentNotValidException(
                new MethodParameter(Object.class.getMethod("toString"), -1), binding);

        String summary = GlobalExceptionHandler.summarize(e);

        assertThat(e.getMessage()).contains(SECRET); // 기본 메시지는 거부된 값을 담는다
        assertThat(summary).isEqualTo("message: 크기가 1에서 500 사이여야 합니다").doesNotContain(SECRET);
    }

    @Test
    void validationSummary_bindingFailure_logsCodeNotConversionMessage() throws Exception {
        // 형 변환 실패의 기본 메시지는 "For input string: ..." 처럼 입력값을 담으므로 코드만 남긴다.
        var binding = new BeanPropertyBindingResult(new Object(), "form");
        binding.addError(new FieldError("form", "nights", SECRET, true, new String[] {"typeMismatch"}, null,
                "Failed to convert value; For input string: \"" + SECRET + "\""));
        var e = new MethodArgumentNotValidException(
                new MethodParameter(Object.class.getMethod("toString"), -1), binding);

        assertThat(GlobalExceptionHandler.summarize(e)).isEqualTo("nights: typeMismatch");
    }

    @Test
    void notReadableSummary_isOnlyExceptionClasses() {
        var e = new HttpMessageNotReadableException("JSON parse error: " + SECRET,
                new IllegalArgumentException(SECRET), mock(HttpInputMessage.class));

        assertThat(GlobalExceptionHandler.summarize(e))
                .isEqualTo("HttpMessageNotReadableException(IllegalArgumentException)")
                .doesNotContain(SECRET);
    }
}
