import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import axios from 'axios';
import { useCreatePostStore } from '../../../store/createPostStore';
import { CreatePostStackParamList } from '../../../types/createPost.types';
import { createPostService } from '../../../services/createPost.service';
import { findFormStep, sortStepFields } from '../../../utils/dynamicFormUtils';
import { resolveDynamicFormCategoryId } from '../../../utils/resolveDynamicFormCategoryId';
import { getProductFormFields } from '../../../utils/buildProductFormData';
import { validatePrice } from '../../../utils/formValidation';
import { resolveListingPrice } from '../../../utils/resolveListingPrice';
import { buildFieldReviewRows } from '../../../utils/reviewFormUtils';
import { buildCheckoutListingSnapshot } from '../../../utils/buildCheckoutListingSnapshot';
import { CreatePostFooter, CreatePostHeader } from '../../components/createPost/StepIndicator';
import { PhotoGrid } from '../../components/createPost/PhotoGrid';
import { ReviewSection } from '../../components/createPost/ReviewSection';
import { VideoPreview } from '../../components/createPost/VideoPreview';
import {
  VideoProcessingPhase,
  VideoProcessingSheet,
} from '../../components/createPost/VideoProcessingSheet';
import { useCreatePostStyles } from '../../hooks/useCreatePostStyles';
import { useDynamicForm } from '../../hooks/useDynamicForm';

const POST_COPY = {
  preparing: { title: 'Preparing your ad', message: 'Getting your listing ready to post…' },
  uploading: { title: 'Posting your ad', message: 'Securely uploading your listing…' },
  success: { title: 'Ad posted', message: 'Your listing has been posted successfully.' },
};
const POST_SECURE_NOTE = 'Your listing details are encrypted and kept secure.';
const POST_ERROR_MESSAGE = "We couldn't post your ad. Please try again.";

type Props = NativeStackScreenProps<CreatePostStackParamList, 'CreatePostPreviewStep'>;

export const PreviewStepScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useCreatePostStyles();
  const store = useCreatePostStore();
  const processingSheetRef = useRef<BottomSheetModal>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  // Bumped on every start/cancel so a late callback from a superseded request (e.g. Cancel
  // pressed right as the response was landing) can recognize it's stale and no-op instead of
  // resetting state or navigating a second time.
  const requestIdRef = useRef(0);
  const [processingPhase, setProcessingPhase] = useState<VideoProcessingPhase>('preparing');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
    };
  }, []);

  const formCategoryId =
    store.dynamicFormCategoryId ?? resolveDynamicFormCategoryId(store.subcategoryId, store.categoryId);
  const { data: formData } = useDynamicForm(formCategoryId);

  const step3Fields = useMemo(() => {
    const step = findFormStep(formData?.steps, '3');
    return step ? sortStepFields(step.fields) : [];
  }, [formData]);
  const step4Fields = useMemo(() => {
    const step = findFormStep(formData?.steps, '4');
    return step ? sortStepFields(step.fields) : [];
  }, [formData]);
  const formFields = useMemo(() => getProductFormFields(formData?.steps), [formData?.steps]);

  const onPublish = useCallback(async () => {
    // Guards a real crash: if the app was relaunched (e.g. after being reclaimed in the
    // background) and the user's tap lands before the persisted draft finishes rehydrating,
    // `getDraft()` below would silently return the empty default draft — category/subcategory
    // fall back to hardcoded defaults, video/images/dynamicFields come back empty — and the
    // request reaches the server with none of the user's actual listing data, surfacing as a
    // confusing "Video is required" error even though the screen still shows everything
    // correctly (it re-renders correctly once hydration finishes moments later).
    if (!useCreatePostStore.persist.hasHydrated()) {
      Alert.alert('One moment', 'Your draft is still loading — please try again in a second.');
      return;
    }

    const draft = store.getDraft();
    // Defense-in-depth for the same race, and for any other future cause of a hollowed-out
    // draft: video is mandatory from step 1 onward (MediaUploadStepScreen won't let you past
    // it without one), so if it's missing here despite reaching Preview, the draft snapshot
    // itself is untrustworthy — fail fast client-side with an actionable message instead of
    // letting the server reject a request that's silently missing the user's actual listing.
    if (!draft.video) {
      Alert.alert('Draft not ready', 'Your video wasn’t found. Please go back and re-check it, then try again.');
      return;
    }

    const listingPrice = resolveListingPrice(draft, draft.dynamicFields, formFields);
    if (!listingPrice) {
      Alert.alert('Price required', 'Please enter a valid price before posting your ad.');
      return;
    }
    if (!validatePrice(listingPrice)) {
      Alert.alert('Invalid price', 'Enter a valid price amount.');
      return;
    }

    const requestId = ++requestIdRef.current;
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setPublishing(true);
    setProcessingPhase('preparing');
    setUploadProgress(0);
    processingSheetRef.current?.present();

    let lastReportedPct = -1;
    try {
      const result = await createPostService.publishListing(draft, {
        formFields,
        signal: controller.signal,
        onUploadProgress: event => {
          if (requestId !== requestIdRef.current) return;
          const total = event.total ?? 0;
          const pct = total > 0 ? Math.round((event.loaded / total) * 100) : 0;
          if (pct === lastReportedPct) return;
          lastReportedPct = pct;
          setProcessingPhase(prev => (prev === 'preparing' ? 'uploading' : prev));
          setUploadProgress(pct);
        },
      });
      if (requestId !== requestIdRef.current) return;
      uploadAbortRef.current = null;
      setProcessingPhase('success');
      setUploadProgress(100);
      const priceNum = Number(String(listingPrice).replace(/[^\d.]/g, '')) || 0;
      const listing = buildCheckoutListingSnapshot(draft, result?.id, priceNum);
      store.reset();
      setTimeout(() => {
        if (requestId !== requestIdRef.current) return;
        processingSheetRef.current?.dismiss();
        navigation.replace('CreatePostPlaceAnAd', {
          productId: result?.id,
          listing,
        });
      }, 700);
    } catch (e) {
      if (requestId !== requestIdRef.current) return;
      uploadAbortRef.current = null;
      const wasCancelled = axios.isCancel(e) || (e instanceof Error && e.name === 'AbortError');
      if (wasCancelled) {
        setPublishing(false);
        return;
      }
      setProcessingPhase('error');
      setPublishing(false);
    }
  }, [formFields, navigation, store]);

  const onCancelPublishing = useCallback(() => {
    requestIdRef.current += 1;
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    processingSheetRef.current?.dismiss();
    setProcessingPhase('preparing');
    setUploadProgress(0);
    setPublishing(false);
  }, []);

  return (
    <View style={styles.screen}>
      <CreatePostHeader title={store.categoryName} backgroundColor={styles.screen.backgroundColor} onBack={() => navigation.goBack()} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
        {/*<Text style={styles.title}>Review & Submit</Text>
        <Text style={styles.subtitle}>Step 5 of 5</Text>*/}
        {store.video ? <VideoPreview video={store.video} onDelete={() => undefined} onReplace={() => undefined} /> : null}
        <ReviewSection title="Basic Details" rows={buildFieldReviewRows(step3Fields, store.dynamicFields)} onEdit={() => navigation.navigate('CreatePostFormStep')} styles={styles} />
        <ReviewSection title="Additional Details" rows={buildFieldReviewRows(step4Fields.filter(f => f.fieldType !== 'Checkbox'), store.dynamicFields)} onEdit={() => navigation.navigate('CreatePostAdvancedFormStep')} styles={styles} />
        {step4Fields.filter(f => f.fieldType === 'Checkbox').map(group => (
          <ReviewSection key={group.id} title={group.fieldTitle.replace(/\*+$/, '')} rows={buildFieldReviewRows([group], store.dynamicFields)} onEdit={() => navigation.navigate('CreatePostAdvancedFormStep')} styles={styles} />
        ))}
        <ReviewSection
          title="Location"
          rows={[
            { label: 'Locate your item', value: store.locateYourItem },
            { label: 'Building / Street', value: store.locationAddress },
            { label: 'Coordinates', value: `${store.locationLatitude}, ${store.locationLongitude}` },
          ]}
          onEdit={() => navigation.navigate('CreatePostAdvancedFormStep')}
          styles={styles}
        />
        <Text style={styles.sectionTitle}>{store.title}</Text>
        <Text style={styles.subtitle}>{store.description}</Text>
        <PhotoGrid images={store.images} onRemove={() => undefined} styles={styles} readOnly />
      </ScrollView>
      <CreatePostFooter
        backgroundColor={styles.screen.backgroundColor}
        step={5}
        total={5}
        onNext={onPublish}
        nextLabel="Post Ad"
        disabled={publishing}
      />
      <VideoProcessingSheet
        ref={processingSheetRef}
        phase={processingPhase}
        progress={uploadProgress}
        errorMessage={POST_ERROR_MESSAGE}
        onCancel={onCancelPublishing}
        onRetry={onPublish}
        copyOverrides={POST_COPY}
        secureNoteText={POST_SECURE_NOTE}
      />
    </View>
  );
};
