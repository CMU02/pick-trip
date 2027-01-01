package travel_agency.pick_trip.domain.auth;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Date;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import java.util.stream.Collectors;

/** 로컬에서 Apple 로그인 서버를 흉내 낸다. 공개키를 내려 주고, 그 키로 서명한 식별 토큰을 만든다. */
public final class FakeAppleServer implements AutoCloseable {

    public static final String ISSUER = "https://appleid.apple.com";
    public static final String CLIENT_ID = "com.example.picktrip";
    public static final String NONCE = "raw-nonce-from-app";
    /** 서버가 기다리는 5초보다 늦게 답한다. */
    public static final Duration TOO_SLOW = Duration.ofMillis(5_500);

    private static final String KEYS = "/auth/keys";

    private final HttpServer server;
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Map<String, Reply> replies = new ConcurrentHashMap<>();
    private final List<Received> received = new CopyOnWriteArrayList<>();
    private volatile RSAKey key = newKey("key-1");
    private volatile Runnable onRequest = () -> { };

    public FakeAppleServer() {
        try {
            server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        server.setExecutor(executor);
        server.createContext("/", this::handle);
        server.start();
    }

    public String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    /** 정해 둔 응답과 받은 요청을 지운다. 공개키는 그대로 둔다. */
    public void reset() {
        replies.clear();
        received.clear();
        onRequest = () -> { };
    }

    public void reply(String path, int status, String body) {
        replies.put(path, new Reply(status, body, Duration.ZERO));
    }

    public void replyTooSlowly(String path) {
        replies.put(path, new Reply(200, "{}", TOO_SLOW));
    }

    public void failKeys(int status) {
        reply(KEYS, status, "{}");
    }

    public void delayKeys() {
        replyTooSlowly(KEYS);
    }

    /** 요청을 받는 순간마다 부른다. */
    public void onRequest(Runnable action) {
        this.onRequest = action;
    }

    public void rotateKey(String keyId) {
        key = newKey(keyId);
    }

    public RSAKey key() {
        return key;
    }

    public List<Received> received(String path) {
        return received.stream().filter(request -> request.path().equals(path)).toList();
    }

    public String identityToken(String subject) {
        return identityToken(subject, claims -> { });
    }

    /** 앱이 받는 것과 같은 토큰을 만들되, 지정한 클레임만 바꾼다. */
    public String identityToken(String subject, Consumer<JWTClaimsSet.Builder> changes) {
        return sign(key, claims(subject, changes));
    }

    public static JWTClaimsSet claims(String subject, Consumer<JWTClaimsSet.Builder> changes) {
        Instant now = Instant.now();
        JWTClaimsSet.Builder claims = new JWTClaimsSet.Builder()
                .issuer(ISSUER)
                .audience(CLIENT_ID)
                .subject(subject)
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plus(Duration.ofDays(1))))
                .claim("nonce", sha256(NONCE));
        changes.accept(claims);
        return claims.build();
    }

    public static String sign(RSAKey key, JWTClaimsSet claims) {
        try {
            SignedJWT jwt = new SignedJWT(
                    new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).build(), claims);
            jwt.sign(new RSASSASigner(key));
            return jwt.serialize();
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    public static RSAKey newKey(String keyId) {
        try {
            return new RSAKeyGenerator(2048).keyID(keyId).algorithm(JWSAlgorithm.RS256).generate();
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    public static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override
    public void close() {
        server.stop(0);
        executor.shutdownNow();
    }

    private void handle(HttpExchange exchange) throws IOException {
        String path = exchange.getRequestURI().getPath();
        onRequest.run();
        received.add(new Received(path, form(exchange)));
        Reply reply = replies.getOrDefault(path, KEYS.equals(path)
                ? new Reply(200, new JWKSet(key.toPublicJWK()).toString(), Duration.ZERO)
                : new Reply(200, "", Duration.ZERO));
        try {
            Thread.sleep(reply.delay());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        byte[] body = reply.body().getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(reply.status(), body.length == 0 ? -1 : body.length);
        exchange.getResponseBody().write(body);
        exchange.close();
    }

    private static Map<String, String> form(HttpExchange exchange) throws IOException {
        String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        return Arrays.stream(body.split("&"))
                .filter(pair -> !pair.isBlank())
                .map(pair -> pair.split("=", 2))
                .collect(Collectors.toMap(pair -> pair[0],
                        pair -> URLDecoder.decode(pair[1], StandardCharsets.UTF_8)));
    }

    public record Received(String path, Map<String, String> form) {}

    private record Reply(int status, String body, Duration delay) {}
}
