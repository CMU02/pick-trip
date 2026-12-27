package travel_agency.pick_trip.domain.favorite.service;

import travel_agency.pick_trip.domain.content.service.RepresentativeImages;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.favorite.dto.request.AddFavoriteRequest;
import travel_agency.pick_trip.domain.favorite.dto.response.FavoriteResponse;
import travel_agency.pick_trip.domain.favorite.dto.response.FavoritesResponse;
import travel_agency.pick_trip.domain.favorite.entity.Favorite;
import travel_agency.pick_trip.domain.favorite.repository.FavoriteRepository;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.FavoriteException;

/**
 * 찜하기 유스케이스.
 */
@Service
@RequiredArgsConstructor
public class FavoriteService {

    private final FavoriteRepository favoriteRepository;
    private final RepresentativeImages representativeImages;

    @Transactional(readOnly = true)
    public FavoritesResponse getFavorites(UUID userId) {
        List<Favorite> favorites = favoriteRepository.findAllByUserIdOrderByCreatedAtDesc(userId);
        Map<String, String> images = representativeImages.findByContentIds(favorites.stream()
                .filter(favorite -> RepresentativeImages.isBlank(favorite.getFirstImage()))
                .map(Favorite::getContentId)
                .toList());
        List<FavoriteResponse> items = favorites.stream()
                .map(favorite -> FavoriteResponse.from(favorite,
                        images.getOrDefault(favorite.getContentId(), favorite.getFirstImage())))
                .toList();
        return new FavoritesResponse(items);
    }

    @Transactional
    public FavoriteResponse addFavorite(UUID userId, AddFavoriteRequest request) {
        if (favoriteRepository.existsByUserIdAndContentId(userId, request.contentId())) {
            throw new FavoriteException(ErrorCode.FAVORITE_DUPLICATE);
        }
        Favorite favorite = Favorite.builder()
                .userId(userId)
                .contentId(request.contentId())
                .title(request.title())
                .address(request.address())
                .firstImage(request.firstImage())
                .category(request.category())
                .summary(request.summary())
                .indoor(request.indoor())
                .region(request.region())
                .build();
        try {
            Favorite saved = favoriteRepository.saveAndFlush(favorite);
            String image = saved.getFirstImage();
            if (RepresentativeImages.isBlank(image)) {
                image = representativeImages.findByContentIds(List.of(saved.getContentId()))
                        .getOrDefault(saved.getContentId(), image);
            }
            return FavoriteResponse.from(saved, image);
        } catch (DataIntegrityViolationException e) {
            throw new FavoriteException(ErrorCode.FAVORITE_DUPLICATE);
        }
    }

    @Transactional
    public void removeFavorite(UUID userId, String contentId) {
        Favorite favorite = favoriteRepository.findByUserIdAndContentId(userId, contentId)
                .orElseThrow(() -> new FavoriteException(ErrorCode.FAVORITE_NOT_FOUND));
        favoriteRepository.delete(favorite);
    }
}
