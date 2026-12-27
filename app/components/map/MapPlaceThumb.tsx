import type { Content } from '../../types/content';
import { PartPhoto } from '../dami/a2ui/PartPhoto';

interface MapPlaceThumbProps {
  content: Pick<Content, 'imageUrl' | 'category'>;
  size: number;
  radius: number;
}

export function MapPlaceThumb({ content, size, radius }: MapPlaceThumbProps) {
  return (
    <PartPhoto
      uri={content.imageUrl}
      category={content.category}
      width={size}
      height={size}
      radius={radius}
    />
  );
}
