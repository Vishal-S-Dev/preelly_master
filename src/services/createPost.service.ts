import { AxiosProgressEvent } from 'axios';
import { ProductApi } from '../data/api/ProductApi';
import { STORAGE_KEYS } from '../constants/appConstants';
import { CreatePostDraft } from '../types/createPost.types';
import { FormField } from '../types/dynamicForm.types';
import { buildProductFormData } from '../utils/buildProductFormData';
import { compressVideoForUpload } from '../utils/videoCompression';
import { storage } from '../utils/storage';

const resolveContactName = async (): Promise<string | undefined> => {
  try {
    const userJson = await storage.getString(STORAGE_KEYS.USER_DATA);
    if (!userJson) {
      return undefined;
    }
    const user = JSON.parse(userJson) as { name?: string };
    return user.name?.trim() || undefined;
  } catch {
    return undefined;
  }
};

export const createPostService = {
  async publishListing(
    draft: CreatePostDraft,
    options?: {
      formFields?: FormField[];
      onUploadProgress?: (progressEvent: AxiosProgressEvent) => void;
      signal?: AbortSignal;
    },
  ): Promise<{ id?: string }> {
    const contactName = await resolveContactName();
    // Compressed only at the point of upload — preview/trim keep working against the original
    // file untouched, this just shrinks what actually goes over the wire. Written as plain
    // sequential statements rather than a ternary embedded in an object spread — that shape
    // previously caused the compressed video to silently vanish from the outgoing draft.
    let uploadVideo = draft.video;
    if (draft.video) {
      uploadVideo = await compressVideoForUpload(draft.video);
    }
    // Compression has no cancellation hook of its own, so the earliest we can honor a cancel
    // request is right before the network call actually starts.
    if (options?.signal?.aborted) {
      const cancelled = new Error('Post cancelled');
      cancelled.name = 'AbortError';
      throw cancelled;
    }
    const uploadDraft = { ...draft, video: uploadVideo };
    const formData = buildProductFormData(uploadDraft, {
      contactName,
      formFields: options?.formFields,
    });
    return ProductApi.createProduct(formData, {
      onUploadProgress: options?.onUploadProgress,
      signal: options?.signal,
    });
  },
};
