import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { heightPercentageToDP as hp } from 'react-native-responsive-screen';
import { filterRenderableImageUris } from '../../../utils/createPostImageUtils';
import { VideoPlayer } from '../VideoPlayer';

interface Props {
  images: string[];
  onCounterPress?: () => void;
  onImagePress?: (index: number) => void;
  /** When set, prepended as the gallery's first slide (matches web's "video slide, then
   * photos" gallery order) and rendered with the same VideoPlayer used by Reels. */
  videoUrl?: string;
  /** Gates the watch-threshold callback below — the caller (ProductDetailScreen) is
   * responsible for the same "already viewed"/dedupe checks Reels use. */
  watchTrackingEnabled?: boolean;
  onWatchThresholdReached?: () => void;
}

type Slide = { key: string; type: 'video'; uri: string } | { type: 'image'; uri: string; key: string };

export const ProductImageCarousel = memo<Props>(
  ({
    images,
    onCounterPress,
    onImagePress,
    videoUrl,
    watchTrackingEnabled,
    onWatchThresholdReached,
  }) => {
    const { width } = useWindowDimensions();
    const carouselHeight = hp('100%');
    const [index, setIndex] = useState(0);
    const [videoMuted, setVideoMuted] = useState(true);
    const listRef = useRef<FlatList<Slide>>(null);

    const gallery = useMemo(() => filterRenderableImageUris(images), [images]);
    const hasVideo = Boolean(videoUrl?.trim());

    const slides = useMemo<Slide[]>(() => {
      const imageSlides: Slide[] = gallery.map((uri, i) => ({
        type: 'image',
        uri,
        key: `image_${uri}_${i}`,
      }));
      return hasVideo
        ? [{ type: 'video', uri: videoUrl as string, key: 'video' }, ...imageSlides]
        : imageSlides;
    }, [gallery, hasVideo, videoUrl]);

    const onScroll = useCallback(
      (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const next = Math.round(event.nativeEvent.contentOffset.x / width);
        if (next !== index) {
          setIndex(next);
        }
      },
      [index, width],
    );

    const renderItem = useCallback(
      ({ item, index: itemIndex }: { item: Slide; index: number }) => {
        if (item.type === 'video') {
          return (
            <View style={{ width, height: carouselHeight, backgroundColor: '#000' }}>
              <VideoPlayer
                videoUrl={item.uri}
                imageUrl={gallery[0] ?? ''}
                isActive={index === itemIndex}
                muted={videoMuted}
                isPaused={false}
                watchTrackingEnabled={watchTrackingEnabled}
                onWatchThresholdReached={onWatchThresholdReached}
              />
              <Pressable
                style={styles.muteBtn}
                onPress={() => setVideoMuted(prev => !prev)}
                accessibilityRole="button"
                accessibilityLabel={videoMuted ? 'Unmute video' : 'Mute video'}
              >
                <Icon name={videoMuted ? 'volume-off' : 'volume-high'} size={16} color="#fff" />
              </Pressable>
            </View>
          );
        }
        return (
          <Pressable
            onPress={() => onImagePress?.(itemIndex - (hasVideo ? 1 : 0))}
            disabled={!onImagePress}
            accessibilityRole="imagebutton"
            accessibilityLabel={`Photo ${itemIndex + (hasVideo ? 0 : 1)} of ${gallery.length}`}
          >
            <Image
              source={{ uri: item.uri }}
              style={{
                width,
                height: carouselHeight,
                backgroundColor: '#000',
              }}
              resizeMode="cover"
            />
          </Pressable>
        );
      },
      [carouselHeight, gallery, hasVideo, index, onImagePress, onWatchThresholdReached, videoMuted, watchTrackingEnabled, width],
    );

    if (!slides.length) {
      return (
        <View style={[styles.empty, { height: carouselHeight }]}>
          <Icon name="image-off-outline" size={40} color="#9CA3AF" />
        </View>
      );
    }

    return (
      <View>
        <FlatList
          ref={listRef}
          data={slides}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyExtractor={item => item.key}
          renderItem={renderItem}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        />
        <LinearGradient
          colors={['rgba(0,0,0,0.35)', 'transparent']}
          style={[StyleSheet.absoluteFill, { height: hp('12%') }]}
          pointerEvents="none"
        />
        <Pressable
          style={styles.counter}
          onPress={onCounterPress}
          disabled={!onCounterPress}
          accessibilityRole="button"
          accessibilityLabel={`View all photos, ${index + 1} of ${slides.length}`}
        >
          <Icon name="image-outline" size={14} color="#fff" />
          <Text style={styles.counterText}>
            {index + 1}/{slides.length}
          </Text>
        </Pressable>
      </View>
    );
  },
);

ProductImageCarousel.displayName = 'ProductImageCarousel';

const styles = StyleSheet.create({
  muteBtn: {
    position: 'absolute',
    left: 16,
    top: hp('6%'),
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    zIndex: 30,
  },
  counter: {
    position: 'absolute',
    right: 16,
    top: hp('6%'),
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    zIndex: 30,
  },
  counterText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  empty: {
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
