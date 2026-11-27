import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { WarehouseApi } from '../../../data/api/WarehouseApi';
import { WarehouseBooking, WarehouseMedia, WarehouseUploadFile } from '../../../types/warehouse.types';
import { appFont } from '../../../utils/fonts';
import { resolveMediaUrl } from '../../../utils/mediaUrl';
import { requestMediaPermission, showPermissionAlert } from '../../../utils/mediaPermissions';
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  MAX_VIDEOS,
  MAX_VIDEO_BYTES,
  PHOTO_TYPES,
  VIDEO_TYPES,
  warehouseErrorMessage,
} from '../../../utils/warehouseUtils';
import { WH } from './WarehouseUi';

const mb = (bytes: number) => Math.round(bytes / 1024 / 1024);

/**
 * Item photos and short videos for the warehouse team (web PhotoUploader).
 * Each pick uploads straight to the booking with progress; the booking keeps
 * the references, so they survive going back and forth.
 */
export const WarehousePhotoUploader: React.FC<{
  bookingId?: string;
  photos: WarehouseMedia[];
  onChange: (b: WarehouseBooking) => void;
}> = ({ bookingId, photos, onChange }) => {
  const [progress, setProgress] = useState<number | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const videoCount = photos.filter(p => p.type === 'video').length;
  const photoCount = photos.length - videoCount;
  const canAdd = photoCount < MAX_PHOTOS || videoCount < MAX_VIDEOS;

  const pick = async () => {
    if (!bookingId) {
      return;
    }
    const status = await requestMediaPermission('gallery');
    if (status !== 'granted') {
      showPermissionAlert('gallery', status);
      return;
    }
    const result = await launchImageLibrary({
      mediaType: 'mixed',
      selectionLimit: MAX_PHOTOS - photoCount + MAX_VIDEOS - videoCount,
      quality: 0.8,
      maxWidth: 2000,
      maxHeight: 2000,
    });
    if (result.didCancel || !result.assets?.length) {
      return;
    }

    let photoRoom = MAX_PHOTOS - photoCount;
    let videoRoom = MAX_VIDEOS - videoCount;
    const problems: string[] = [];
    const batch: WarehouseUploadFile[] = [];
    result.assets.forEach((asset, i) => {
      if (!asset.uri) {
        return;
      }
      const type = (asset.type || '').toLowerCase();
      const size = asset.fileSize ?? 0;
      const isVideo = type.startsWith('video/');
      const name = asset.fileName || `${isVideo ? 'video' : 'photo'}_${Date.now()}_${i}`;
      if (isVideo) {
        if (!VIDEO_TYPES.includes(type)) {
          problems.push(`${name}: only MP4, MOV or WebM videos`);
        } else if (size > MAX_VIDEO_BYTES) {
          problems.push(`${name}: videos must be ${mb(MAX_VIDEO_BYTES)} MB or smaller`);
        } else if (videoRoom > 0) {
          batch.push({ uri: asset.uri, name, type });
          videoRoom -= 1;
        } else {
          problems.push(`You can add up to ${MAX_VIDEOS} videos`);
        }
      } else if (PHOTO_TYPES.includes(type) || type.startsWith('image/')) {
        if (size > MAX_PHOTO_BYTES) {
          problems.push(`${name}: photos must be ${mb(MAX_PHOTO_BYTES)} MB or smaller`);
        } else if (photoRoom > 0) {
          batch.push({ uri: asset.uri, name, type: PHOTO_TYPES.includes(type) ? type : 'image/jpeg' });
          photoRoom -= 1;
        } else {
          problems.push(`You can add up to ${MAX_PHOTOS} photos`);
        }
      } else {
        problems.push(`${name}: only JPG, PNG or WebP photos and MP4, MOV or WebM videos`);
      }
    });
    if (problems.length) {
      Alert.alert('Some files were skipped', Array.from(new Set(problems)).join('\n'));
    }
    if (!batch.length) {
      return;
    }
    setProgress(0);
    try {
      const next = await WarehouseApi.uploadPhotos(bookingId, batch, setProgress);
      if (next) {
        onChange(next);
      }
    } catch (error) {
      Alert.alert('Upload failed', warehouseErrorMessage(error, 'Upload failed. Please try again.'));
    } finally {
      setProgress(null);
    }
  };

  const remove = async (photoId: string) => {
    if (!bookingId) {
      return;
    }
    setRemoving(photoId);
    try {
      const next = await WarehouseApi.removePhoto(bookingId, photoId);
      if (next) {
        onChange(next);
      }
    } catch (error) {
      Alert.alert('Photos', warehouseErrorMessage(error, 'Could not remove the file'));
    } finally {
      setRemoving(null);
    }
  };

  const uploading = progress !== null;
  return (
    <View>
      <View style={st.row}>
        {canAdd ? (
          <Pressable
            onPress={pick}
            disabled={uploading || !bookingId}
            style={[st.tile, st.addTile, (uploading || !bookingId) && st.dim]}
            accessibilityRole="button"
            accessibilityLabel="Add photos or videos"
          >
            {uploading ? (
              <>
                <ActivityIndicator color={WH.primary} />
                <Text style={st.addText}>{progress}%</Text>
              </>
            ) : (
              <>
                <Icon name="camera-outline" size={26} color={WH.muted} />
                <Text style={st.addText}>Add</Text>
              </>
            )}
          </Pressable>
        ) : null}
        {photos.map(p => {
          const isVideo = p.type === 'video';
          return (
            <View key={p._id} style={st.tile}>
              {isVideo ? (
                <View style={[StyleSheet.absoluteFill, st.videoTile]}>
                  <Icon name="play-circle" size={34} color="#FFFFFF" />
                </View>
              ) : (
                <Image source={{ uri: resolveMediaUrl(p.url) || p.url }} style={StyleSheet.absoluteFill} />
              )}
              <Pressable
                onPress={() => remove(p._id)}
                disabled={removing === p._id}
                style={st.remove}
                hitSlop={6}
                accessibilityLabel={isVideo ? 'Remove video' : 'Remove photo'}
              >
                {removing === p._id ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Icon name="close" size={16} color="#FFFFFF" />
                )}
              </Pressable>
            </View>
          );
        })}
      </View>
      {uploading ? (
        <View style={st.bar}>
          <View style={[st.barFill, { width: `${progress}%` }]} />
        </View>
      ) : null}
      <Text style={st.hint}>
        Up to {MAX_PHOTOS} photos ({mb(MAX_PHOTO_BYTES)} MB each) and {MAX_VIDEOS} videos (
        {mb(MAX_VIDEO_BYTES)} MB each)
      </Text>
    </View>
  );
};

const st = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: 84,
    height: 84,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#E8EAF0',
  },
  addTile: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#B9BECC',
    backgroundColor: '#F8F9FB',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  addText: { ...appFont('semibold', 13), color: WH.muted },
  dim: { opacity: 0.6 },
  videoTile: { backgroundColor: '#111827', alignItems: 'center', justifyContent: 'center' },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bar: { height: 5, borderRadius: 3, backgroundColor: WH.border, marginTop: 8, overflow: 'hidden' },
  barFill: { height: 5, backgroundColor: WH.primary },
  hint: { ...appFont('regular', 12), color: WH.muted, marginTop: 8 },
});
