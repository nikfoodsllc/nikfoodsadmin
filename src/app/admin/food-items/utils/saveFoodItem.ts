/**
 * Saving a food item from any edit dialog (Food Items page, Menu Builder): uploads new photos, builds the payload the API
 * expects and creates (POST) or updates (PUT) the item. Throws with the server's message when the save fails.
 */
import { uploadToCloudinary } from '@/lib/cloudinary';
import { DraftPhoto, SavedImage, imagesForSave, storedPhotoUrl } from '@/utils/itemImages';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type FoodItemFormData = any;

export function buildFoodItemSavePayload(data: FoodItemFormData, imageUrl: string, publicId: string): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...data, url: imageUrl, public_id: publicId };
  if (data.itemType === 'portions') {
    delete payload.price;
    const pp = data.portionPrices;
    if (Array.isArray(pp)) {
      payload.portionPrices = pp.map((p: unknown) => {
        const n = Number(p);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      });
    }
  } else {
    const n = Number(data.price);
    payload.price = Number.isFinite(n) && n >= 0 ? n : 0;
  }
  return payload;
}

/** Saves the item; answers whether it was an update (true) or a new item (false). */
export async function saveFoodItem(data: FoodItemFormData, imageFile: File | null, token: string | null | undefined): Promise<boolean> {
  // the photos of the form, main photo first: new ones upload now (one after the other), saved ones stay as they are
  const photos: DraftPhoto[] = Array.isArray(data.photos) ? data.photos : [];
  const uploaded = new Map<string, SavedImage>();
  for (const photo of photos) {
    if (!photo.file) continue;
    const result = await uploadToCloudinary(photo.file);
    // a HEIC upload is stored with a .jpg address so every browser can show it
    uploaded.set(photo.key, { url: storedPhotoUrl(result.secure_url, result.format), public_id: result.public_id });
  }
  let images = imagesForSave(photos, uploaded);
  // older callers (the category quick-create) still pass a single image file
  if (images.length === 0 && imageFile) {
    const result = await uploadToCloudinary(imageFile);
    images = [{ url: storedPhotoUrl(result.secure_url, result.format), public_id: result.public_id }];
  }
  if (images.length === 0 && data.url) images = [{ url: data.url, ...(data.public_id ? { public_id: data.public_id } : {}) }];

  const requestData = buildFoodItemSavePayload(data, images[0]?.url ?? '', images[0]?.public_id ?? '');
  delete requestData.photos;
  requestData.images = images;
  const isEdit = !!data._id;
  const response = await fetch('/api/admin/food-items', {
    method: isEdit ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(requestData),
  });
  const responseData = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(responseData.error || 'Failed to save item');
  return isEdit;
}
