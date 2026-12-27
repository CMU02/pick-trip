package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import feign.FeignException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;
import travel_agency.pick_trip.domain.content.client.TourPhotoClient;
import travel_agency.pick_trip.domain.content.client.dto.TourApiPhotoResponse;
import travel_agency.pick_trip.domain.content.entity.ContentImage;
import travel_agency.pick_trip.domain.content.entity.ImageSource;
import travel_agency.pick_trip.domain.content.repository.ContentImageRepository;

@ExtendWith(MockitoExtension.class)
@DisplayName("PhotoSyncService")
class PhotoSyncServiceTest {

    @Mock private TourPhotoClient tourPhotoClient;
    @Mock private ContentImageRepository contentImageRepository;

    @Mock private TransactionTemplate transactionTemplate;

    @InjectMocks private PhotoSyncService photoSyncService;

    @BeforeEach
    void setUpTx() {
        // execute 는 콜백(사진 반영)을 즉시 실행하도록 스텁한다.
        lenient().when(transactionTemplate.execute(any())).thenAnswer(inv ->
                inv.getArgument(0, TransactionCallback.class).doInTransaction(null));
    }

    private static final String FROM = "20260614";
    private static final String IMAGE_URL = "http://photo/1.jpg";

    private TourApiPhotoResponse photoResponse(TourApiPhotoResponse.Item... items) {
        return new TourApiPhotoResponse(new TourApiPhotoResponse.Response(
                new TourApiPhotoResponse.Body(new TourApiPhotoResponse.Items(List.of(items)), 100, 1, items.length)));
    }

    private TourApiPhotoResponse.Item photoItem(String url, String useFlag) {
        return new TourApiPhotoResponse.Item("gal-1", "갱신된 제목", url, "202605", "Type2", useFlag);
    }

    private ContentImage galleryImage(String url) {
        return ContentImage.builder()
                .source(ImageSource.PHOTO_GALLERY)
                .imageUrl(url)
                .title("이전 제목")
                .copyrightType("Type1")
                .photographyMonth("202604")
                .build();
    }

    private FeignException feignError() {
        return new FeignException(500, "tour-photo 5xx") {};
    }

    @Test
    @DisplayName("사용 가능한 변경 사진은 매칭 이미지의 메타데이터를 갱신한다")
    void syncPhotos_사용가능_메타갱신() {
        ContentImage image = galleryImage(IMAGE_URL);
        given(tourPhotoClient.syncGalleryDetail(FROM, 1, 100))
                .willReturn(photoResponse(photoItem(IMAGE_URL, "1")));
        given(contentImageRepository.findBySourceAndImageUrlIn(ImageSource.PHOTO_GALLERY, List.of(IMAGE_URL)))
                .willReturn(List.of(image));

        int applied = photoSyncService.syncPhotos(FROM);

        assertThat(applied).isEqualTo(1);
        assertThat(image.getTitle()).isEqualTo("갱신된 제목");
        assertThat(image.getCopyrightType()).isEqualTo("Type2");
        assertThat(image.getPhotographyMonth()).isEqualTo("202605");
        verify(contentImageRepository, never()).deleteAll(any());
    }

    @Test
    @DisplayName("galUseFlag가 1이 아니면 매칭 이미지를 삭제한다")
    void syncPhotos_사용불가_삭제() {
        ContentImage image = galleryImage(IMAGE_URL);
        given(tourPhotoClient.syncGalleryDetail(FROM, 1, 100))
                .willReturn(photoResponse(photoItem(IMAGE_URL, "0")));
        given(contentImageRepository.findBySourceAndImageUrlIn(ImageSource.PHOTO_GALLERY, List.of(IMAGE_URL)))
                .willReturn(List.of(image));

        int applied = photoSyncService.syncPhotos(FROM);

        assertThat(applied).isEqualTo(1);
        verify(contentImageRepository).deleteAll(List.of(image));
    }

    @Test
    @DisplayName("매칭되는 저장 이미지가 없으면 건너뛴다")
    void syncPhotos_미매칭_건너뜀() {
        given(tourPhotoClient.syncGalleryDetail(FROM, 1, 100))
                .willReturn(photoResponse(photoItem(IMAGE_URL, "1")));
        given(contentImageRepository.findBySourceAndImageUrlIn(ImageSource.PHOTO_GALLERY, List.of(IMAGE_URL)))
                .willReturn(List.of());

        int applied = photoSyncService.syncPhotos(FROM);

        assertThat(applied).isZero();
        verify(contentImageRepository, never()).deleteAll(any());
    }

    @Test
    @DisplayName("증분 조회가 실패하면 예외를 전파하지 않는다")
    void syncPhotos_조회실패_미반영() {
        given(tourPhotoClient.syncGalleryDetail(eq(FROM), anyInt(), anyInt())).willThrow(feignError());

        int applied = photoSyncService.syncPhotos(FROM);

        assertThat(applied).isZero();
        verify(contentImageRepository, never()).findBySourceAndImageUrlIn(any(), any());
        verify(contentImageRepository, never()).deleteAll(any());
    }

    @Test
    @DisplayName("증분 응답이 오류 결과코드(HTTP 200)면 반영하지 않는다")
    void syncPhotos_오류코드_미반영() {
        given(tourPhotoClient.syncGalleryDetail(FROM, 1, 100)).willReturn(errorResponse());

        int applied = photoSyncService.syncPhotos(FROM);

        assertThat(applied).isZero();
        verify(contentImageRepository, never()).findBySourceAndImageUrlIn(any(), any());
        verify(contentImageRepository, never()).deleteAll(any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://tong.visitkorea.or.kr/1.jpg", "https://tong.visitkorea.or.kr/1.jpg"})
    @DisplayName("관광공사 사진은 어느 쪽으로 받아도 http와 https 주소로 모두 찾는다")
    void syncPhotos_관광공사주소_두형태_매칭(String received) {
        // given
        String raw = "http://tong.visitkorea.or.kr/1.jpg";
        String secured = "https://tong.visitkorea.or.kr/1.jpg";
        ContentImage image = galleryImage(raw);
        given(tourPhotoClient.syncGalleryDetail(FROM, 1, 100))
                .willReturn(photoResponse(photoItem(received, "1")));
        given(contentImageRepository.findBySourceAndImageUrlIn(ImageSource.PHOTO_GALLERY, List.of(raw, secured)))
                .willReturn(List.of(image));

        // when
        int applied = photoSyncService.syncPhotos(FROM);

        // then
        assertThat(applied).isEqualTo(1);
    }

    private TourApiPhotoResponse errorResponse() {
        return new TourApiPhotoResponse(new TourApiPhotoResponse.Response(
                new TourApiPhotoResponse.Header("22", "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR"),
                new TourApiPhotoResponse.Body(new TourApiPhotoResponse.Items(List.of()), 0, 1, 0)));
    }
}
