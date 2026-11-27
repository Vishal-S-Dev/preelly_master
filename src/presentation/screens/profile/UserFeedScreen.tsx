import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  LayoutChangeEvent,
  ListRenderItem,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewToken,
} from 'react-native';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Product } from '../../../domain/models/Product';
import { ProductApi } from '../../../data/api/ProductApi';
import { Loader } from '../../components/common/Loader';
import { CommentsBottomSheet } from '../../components/comments/CommentsBottomSheet';
import { ProductQuickViewSheet } from '../../components/productQuickView/ProductQuickViewSheet';
import {
  OwnerListingMenuAction,
  OwnerListingMenuSheet,
} from '../../components/reel/OwnerListingMenuSheet';
import { ReelCard } from '../../components/ReelCard';
import { ReelPlaybackProvider } from '../../context/ReelPlaybackContext';
import { useTabBarExpansion } from '../../context/TabBarExpansionContext';
import { useShareSheet } from '../../context/ShareSheetContext';
import { productToSharePayload } from '../../../utils/shareLinks';
import { useAppDispatch, useAppSelector } from '../../hooks/useRedux';
import { useProductChatInit } from '../../hooks/useProductChatInit';
import { useReelPlaybackGate } from '../../hooks/useReelPlaybackGate';
import { useUserFeedData } from '../../hooks/useUserFeedData';
import { RootStackParamList } from '../../navigation/types';
import { likeProduct, saveProduct } from '../../redux/slices/productSlice';
import { CheckoutListingSnapshot } from '../../../types/checkout.types';

const VIEWABILITY_CONFIG = {
  minimumViewTime: 200,
  itemVisiblePercentThreshold: 80,
};

/** Builds the checkout-summary snapshot shown on the package/pay screens from an already-live
 * listing — used when entering the Boost flow, mirroring `ReelCard`'s own price/mileage
 * formatting conventions. `categoryName` has no `Product` source field; it's decorative
 * checkout-summary text only, not payment-critical, so a generic fallback is used. */
const buildCheckoutListingSnapshot = (product: Product): CheckoutListingSnapshot => ({
  productId: product.id,
  title: product.title,
  categoryName: 'Listing',
  imageUrl: product.imageUrl || undefined,
  year: product.year,
  mileage:
    typeof product.mileage === 'number' ? `${product.mileage.toLocaleString('en-US')} km` : undefined,
  priceLabel: `${product.currency} ${product.productPrice.toLocaleString()}`,
  priceValue: product.productPrice,
});

type UserFeedRoute = RouteProp<RootStackParamList, 'UserFeed'>;

export const UserFeedScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<UserFeedRoute>();
  const insets = useSafeAreaInsets();
  // `useWindowDimensions` only seeds an initial value — it can still misreport the real usable
  // height on some Android OEM builds once translucent system bars are involved (observed: a
  // sliver of the next reel remained visible just above the 3-button nav bar even after
  // switching from a one-time `Dimensions.get` snapshot to this hook). Measuring the actual
  // rendered container via `onLayout` sidesteps every OS/OEM inconsistency in how bar insets get
  // reported, since it's the real pixel height regardless of how it got there.
  const { height: windowHeight } = useWindowDimensions();
  const [screenHeight, setScreenHeight] = useState(windowHeight);
  const onListWrapperLayout = useCallback((event: LayoutChangeEvent) => {
    setScreenHeight(event.nativeEvent.layout.height);
  }, []);
  const dispatch = useAppDispatch();
  const { openShare } = useShareSheet();
  const { openProductChatFromListing, openingChat } = useProductChatInit();
  const isPlaybackAllowed = useReelPlaybackGate();
  const currentUserId = useAppSelector(state => state.auth.user?.id);

  const {
    userId,
    initialProductId,
    initialIndex,
    seedProducts,
    listingSource = 'posts',
    ownerMode: routeOwnerMode = false,
  } = route.params;

  // `listingSource === 'posts'` does NOT by itself mean "own uploads" — this same route is used
  // both for the logged-in user's own posts tab (ProfileScreen, which also passes
  // `ownerMode: true`) and for another user's posts tab (UserProfileScreen, which does not).
  // "Saved"/"Liked" can additionally mix in other sellers' listings within the same scroll
  // session. So ownership must always be checked against the actual logged-in user, per item —
  // falling back to the route's profile `userId` only when an item is missing seller info (it
  // still belongs to whichever profile this listing came from).
  const isOwnProduct = useCallback(
    (product: Product) =>
      routeOwnerMode ||
      Boolean(currentUserId && (product.seller?.id ?? userId) === currentUserId),
    [currentUserId, routeOwnerMode, userId],
  );

  const {
    products,
    loading,
    loadingMore,
    error,
    activeIndex,
    setActiveIndex,
    initialScrollIndex,
    onLoadMore,
    togglePause,
    applyLikeResult,
    applySaveResult,
    applyViewedResult,
    applySoldResult,
    removeProduct,
  } = useUserFeedData({
    userId,
    initialProductId,
    initialIndex,
    seedProducts,
    listingSource,
  });

  const flatListRef = useRef<FlatList<Product>>(null);
  const { collapse: collapseTabBar } = useTabBarExpansion();
  const quickViewRef = useRef<BottomSheetModal>(null);
  const commentsRef = useRef<BottomSheetModal>(null);
  const ownerMenuRef = useRef<BottomSheetModal>(null);
  const [muted, setMuted] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [commentsProduct, setCommentsProduct] = useState<Product | null>(null);
  const [ownerMenuProduct, setOwnerMenuProduct] = useState<Product | null>(null);

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const firstVisible = viewableItems[0];
      if (typeof firstVisible?.index === 'number') {
        setActiveIndex(firstVisible.index);
      }
    },
    [setActiveIndex],
  );

  const viewabilityConfigCallbackPairs = useMemo(
    () => [{ viewabilityConfig: VIEWABILITY_CONFIG, onViewableItemsChanged }],
    [onViewableItemsChanged],
  );

  const handleLike = useCallback(
    (productId: string) => {
      const current = products.find(item => item.id === productId);
      if (!current) {
        return;
      }
      const nextLiked = !current.liked;
      const nextCount = Math.max(0, current.likesCount + (nextLiked ? 1 : -1));
      applyLikeResult(productId, nextLiked, nextCount);
      dispatch(likeProduct(productId));
    },
    [applyLikeResult, dispatch, products],
  );

  const handleSave = useCallback(
    (productId: string) => {
      const current = products.find(item => item.id === productId);
      if (!current) {
        return;
      }
      applySaveResult(productId, !current.isSaved);
      dispatch(saveProduct(productId));
    },
    [applySaveResult, dispatch, products],
  );

  const handleQuickView = useCallback((product: Product) => {
    setQuickViewProduct(product);
    requestAnimationFrame(() => {
      quickViewRef.current?.present();
    });
  }, []);

  const handleQuickViewDismiss = useCallback(() => {
    setQuickViewProduct(null);
  }, []);

  const handleComment = useCallback((product: Product) => {
    setCommentsProduct(product);
    requestAnimationFrame(() => {
      commentsRef.current?.present();
    });
  }, []);

  const handleCommentsDismiss = useCallback(() => {
    setCommentsProduct(null);
  }, []);

  const handleOpenDetail = useCallback(
    (product: Product) => {
      if (isOwnProduct(product)) {
        navigation.navigate('EditProduct', { productId: product.id, product });
        return;
      }
      navigation.navigate('ProductDetail', { productId: product.id, product });
    },
    [isOwnProduct, navigation],
  );

  const handleQuickViewChat = useCallback(
    (product: Product) => {
      openProductChatFromListing(product);
    },
    [openProductChatFromListing],
  );

  const handleShare = useCallback(
    (product: Product) => {
      openShare(productToSharePayload(product, 'reel'));
    },
    [openShare],
  );

  const handleOwnerMenu = useCallback((product: Product) => {
    setOwnerMenuProduct(product);
    requestAnimationFrame(() => {
      ownerMenuRef.current?.present();
    });
  }, []);

  const handleOwnerMenuDismiss = useCallback(() => {
    setOwnerMenuProduct(null);
  }, []);

  const handleOwnerMenuAction = useCallback(
    (action: OwnerListingMenuAction, product: Product) => {
      if (action === 'delete') {
        Alert.alert(
          'Delete this Ad',
          'Are you sure you want to delete this listing? This action cannot be undone.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: () => {
                ProductApi.deleteProduct(product.id)
                  .then(() => {
                    removeProduct(product.id);
                    Alert.alert('Deleted', 'Ad deleted');
                  })
                  .catch(err => {
                    const message =
                      err && typeof err === 'object' && 'response' in err
                        ? (err as { response?: { data?: { message?: string } } }).response?.data
                            ?.message
                        : undefined;
                    Alert.alert('Unable to delete', message || 'Failed to delete ad');
                  });
              },
            },
          ],
        );
        return;
      }

      if (action === 'edit') {
        if (product.isSold) {
          Alert.alert('Sold Product', 'Sold Product cannot edit');
          return;
        }
        navigation.navigate('EditProduct', { productId: product.id, product });
        return;
      }

      if (action === 'unpublish') {
        ProductApi.archiveProduct(product.id)
          .then(() => {
            removeProduct(product.id);
            Alert.alert('Unpublished', 'Ad moved to My Archives');
          })
          .catch(err => {
            const message =
              err && typeof err === 'object' && 'response' in err
                ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
                : undefined;
            Alert.alert('Unable to unpublish', message || 'Failed to unpublish ad');
          });
        return;
      }

      if (action === 'sold') {
        // Matches web (ProfilePostModal/DashboardListingsPage): fires immediately, no
        // confirmation dialog, and isn't reversible from the owner's side — only admins can
        // revert a listing out of 'sold' status, so there's no "unmark as sold" here either.
        ProductApi.markAsSold(product.id)
          .then(() => {
            applySoldResult(product.id);
            Alert.alert('Marked as Sold', 'This ad is now shown as sold.');
          })
          .catch(err => {
            const message =
              err && typeof err === 'object' && 'response' in err
                ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
                : undefined;
            Alert.alert('Unable to mark as sold', message || 'Failed to update this ad');
          });
        return;
      }

      if (action === 'warehouse') {
        Alert.alert(
          'Move to Warehouse',
          'Move this ad to your warehouse? The ad itself stays published.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Move',
              onPress: () => {
                ProductApi.moveToWarehouse(product.id)
                  .then(({ alreadyInWarehouse }) => {
                    // Matches web: the ad is copied into the warehouse, not removed from
                    // this list — the listing itself stays live/published, so there's no
                    // `removeProduct` call here (unlike delete/unpublish above).
                    Alert.alert(
                      alreadyInWarehouse ? 'Already in Warehouse' : 'Moved to Warehouse',
                      alreadyInWarehouse
                        ? 'Product already exists in warehouse'
                        : 'Product successfully moved to warehouse',
                    );
                  })
                  .catch(err => {
                    const message =
                      err && typeof err === 'object' && 'response' in err
                        ? (err as { response?: { data?: { message?: string } } }).response?.data
                            ?.message
                        : undefined;
                    Alert.alert('Unable to move', message || 'Failed to move ad to warehouse');
                  });
              },
            },
          ],
        );
        return;
      }

      if (action === 'boost') {
        Alert.alert(
          'Boost this Ad',
          "You'll be able to choose a package and pay to boost this ad's visibility.",
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Continue',
              onPress: () => {
                navigation.navigate('CreatePost', {
                  screen: 'CreatePostPlaceAnAd',
                  params: {
                    productId: product.id,
                    listing: buildCheckoutListingSnapshot(product),
                    paymentFlow: 'boost',
                  },
                });
              },
            },
          ],
        );
        return;
      }

      if (action === 'insight') {
        navigation.navigate('AdInsight', { productId: product.id, product });
        return;
      }

      Alert.alert('Listing action', 'This action will be available in a future update.');
    },
    [applySoldResult, navigation, removeProduct],
  );

  const onScrollToIndexFailed = useCallback(
    (info: { index: number }) => {
      flatListRef.current?.scrollToOffset({
        offset: info.index * screenHeight,
        animated: false,
      });
    },
    [screenHeight],
  );

  const renderItem: ListRenderItem<Product> = useCallback(
    ({ item, index }) => {
      const ownItem = isOwnProduct(item);
      return (
        <View style={[styles.page, { height: screenHeight }]}>
          <ReelCard
            product={item}
            isActive={index === activeIndex}
            muted={muted}
            fullscreenVideo
            ownerMode={ownItem}
            onTogglePause={togglePause}
            onLike={handleLike}
            onSave={handleSave}
            onQuickView={handleQuickView}
            onComment={handleComment}
            onOpenDetail={handleOpenDetail}
            onShare={handleShare}
            onProductViewed={applyViewedResult}
            onOwnerMenu={ownItem ? handleOwnerMenu : undefined}
            onOpenProfile={profileUserId => {
              // Compare against the actual logged-in user (not the route's screen-owner
              // `userId`) so this stays correct per item in a mixed-ownership Saved/Liked list.
              if (profileUserId && profileUserId !== currentUserId) {
                navigation.navigate('OtherProfile', { userId: profileUserId });
              }
            }}
          />
        </View>
      );
    },
    [
      activeIndex,
      currentUserId,
      handleComment,
      handleLike,
      handleOpenDetail,
      handleOwnerMenu,
      handleShare,
      handleQuickView,
      handleSave,
      applyViewedResult,
      isOwnProduct,
      muted,
      navigation,
      screenHeight,
      togglePause,
    ],
  );

  const getItemLayout = useCallback(
    (_: ArrayLike<Product> | null | undefined, index: number) => ({
      index,
      length: screenHeight,
      offset: screenHeight * index,
    }),
    [screenHeight],
  );

  const listEmpty = useMemo(() => {
    if (loading) {
      return (
        <View style={styles.centered}>
          <ActivityIndicator color="#fff" size="large" />
        </View>
      );
    }
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyTitle}>No reels available</Text>
        {error ? <Text style={styles.emptySubtitle}>{error}</Text> : null}
      </View>
    );
  }, [error, loading]);

  if (loading && products.length === 0) {
    return (
      <View style={[styles.container, styles.centered]}>
        <Loader />
      </View>
    );
  }

  return (
    <ReelPlaybackProvider value={isPlaybackAllowed}>
      <View style={styles.container}>
        {/* See FeedScreen.tsx for why this is forced explicitly rather than left to StatusBar's
            prop-stack revert behavior, which some Android OEM builds handle inconsistently. */}
        <StatusBar translucent backgroundColor="transparent" barStyle="light-content" />
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <Pressable onPress={() => navigation.goBack()} style={styles.headerBtn} hitSlop={10}>
            <Icon name="arrow-left" size={24} color="#fff" />
          </Pressable>
          <Pressable onPress={() => setMuted(prev => !prev)} style={styles.headerBtn} hitSlop={10}>
            <Icon name={muted ? 'volume-off' : 'volume-high'} size={22} color="#fff" />
          </Pressable>
        </View>

        <View style={styles.listWrapper} onLayout={onListWrapperLayout}>
          <FlatList
            ref={flatListRef}
            style={styles.listWrapper}
            data={products}
            keyExtractor={item => item.id}
            renderItem={renderItem}
            pagingEnabled
            snapToInterval={screenHeight}
            decelerationRate="fast"
            getItemLayout={getItemLayout}
            initialScrollIndex={
              products.length > 0 ? Math.min(initialScrollIndex, products.length - 1) : undefined
            }
            windowSize={3}
            initialNumToRender={3}
            maxToRenderPerBatch={2}
            // NOT removeClippedSubviews: see FeedScreen.tsx — orphans RNGH's tap recognizer on
            // the reel you just swiped to.
            viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs}
            onEndReached={onLoadMore}
            onEndReachedThreshold={0.7}
            onScrollToIndexFailed={onScrollToIndexFailed}
            // Instagram/TikTok-style chrome collapse: starting a scroll on the video feed closes
            // the floating nav capsule if the user had it expanded.
            onScrollBeginDrag={collapseTabBar}
            ListEmptyComponent={listEmpty}
            ListFooterComponent={loadingMore && products.length > 0 ? <Loader /> : null}
            showsVerticalScrollIndicator={false}
          />
        </View>

        <ProductQuickViewSheet
          ref={quickViewRef}
          product={quickViewProduct}
          onDismiss={handleQuickViewDismiss}
          onLike={handleLike}
          onSave={handleSave}
          onComment={handleComment}
          onShare={handleShare}
          onOpenDetail={handleOpenDetail}
          onChat={
            quickViewProduct && isOwnProduct(quickViewProduct) ? undefined : handleQuickViewChat
          }
          chatLoading={openingChat}
          navigation={navigation}
        />

        <CommentsBottomSheet
          ref={commentsRef}
          product={commentsProduct}
          onDismiss={handleCommentsDismiss}
        />

        <OwnerListingMenuSheet
          ref={ownerMenuRef}
          product={ownerMenuProduct}
          onDismiss={handleOwnerMenuDismiss}
          onAction={handleOwnerMenuAction}
        />
      </View>
    </ReelPlaybackProvider>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  listWrapper: { flex: 1 },
  // `height` is applied inline (see `renderItem`) from the live `useWindowDimensions()` value.
  page: {},
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubtitle: {
    color: '#D1D5DB',
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
  },
});
