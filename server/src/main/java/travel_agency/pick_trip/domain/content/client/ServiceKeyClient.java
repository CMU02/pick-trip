package travel_agency.pick_trip.domain.content.client;

import feign.Client;
import feign.Request;
import feign.RequestTemplate;
import feign.Response;
import java.io.IOException;

/**
 * 공공데이터포털 인증키를 요청을 보내는 순간에만 주소에 붙인다. Feign 이 들고 있는 요청에는 인증키가 없으므로,
 * 그 요청으로 만드는 예외 메시지와 로그에도 인증키가 들어가지 않는다.
 */
public class ServiceKeyClient implements Client {

    private static final String PARAMETER = "serviceKey";

    private final Client delegate;
    private final String keyQuery;

    public ServiceKeyClient(Client delegate, String serviceKey) {
        this.delegate = delegate;
        // 다른 쿼리 파라미터와 같은 규칙으로 인코딩한다. 앞의 ? 는 뗀다.
        this.keyQuery = new RequestTemplate().query(PARAMETER, serviceKey).queryLine().substring(1);
    }

    @Override
    public Response execute(Request request, Request.Options options) throws IOException {
        String url = request.url() + (request.url().contains("?") ? "&" : "?") + keyQuery;
        Request signed = Request.create(request.httpMethod(), url, request.headers(),
                request.body(), request.charset(), request.requestTemplate());
        Response response;
        try {
            response = delegate.execute(signed, options);
        } catch (IOException e) {
            throw withoutUrl(e);
        }
        if (response.status() >= 200 && response.status() < 300) {
            return response;
        }
        // Feign 은 실패 응답의 본문을 예외 메시지에 싣는다. 요청 주소를 되돌려 주는 서버가 있어 본문은 버린다.
        response.close();
        return response.toBuilder().body((byte[]) null).build();
    }

    /** HTTP 가 아닌 답이 오면 메시지에 요청 주소가 들어간다. 그때만 종류만 남긴 예외로 바꾼다. */
    private static IOException withoutUrl(IOException e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t.getMessage() != null && t.getMessage().contains(PARAMETER)) {
                return new IOException("요청 실패 " + e.getClass().getSimpleName());
            }
        }
        return e;
    }
}
