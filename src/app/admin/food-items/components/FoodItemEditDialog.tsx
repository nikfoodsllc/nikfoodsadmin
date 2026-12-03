'use client';

import { useEffect, useState } from 'react';
import SimpleFoodItemDialog from './SimpleFoodItemDialog';
import PortionsFoodItemDialog from './PortionsFoodItemDialog';
import ComboFoodItemDialog from './ComboFoodItemDialog';
import { buildSubCategoryOptions, type RawCategory, type SubCategoryOption } from '../utils/subCategoryUtils';
import { saveFoodItem } from '../utils/saveFoodItem';

/** Any food item as the food items list returns it. */
export interface EditableItem {
  _id: string;
  name: string;
  itemType?: 'simple' | 'portions' | 'combo' | string;
  [key: string]: unknown;
}

interface Props {
  /** the item to edit; null = closed */
  item: EditableItem | null;
  token: string | null | undefined;
  onClose: () => void;
  /** after a successful save (reload what you show) */
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

/**
 * The same edit dialogs as the Food Items page (simple, portions or combo), for editing an item from another screen
 * such as the Menu Builder. Loads the sub-categories (and, for a combo, every item) itself and saves through the same API.
 */
export default function FoodItemEditDialog({ item, token, onClose, onSaved, onError }: Props) {
  const [subCategories, setSubCategories] = useState<SubCategoryOption[]>([]);
  const [allFoodItems, setAllFoodItems] = useState<Array<{ _id: string; name: string; itemType: 'simple' | 'portions' | 'combo' }>>([]);
  const [saving, setSaving] = useState(false);
  // the dialog opens once what it needs is loaded (saving earlier would miss the item's sub-categories)
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const open = !!item;
  const isCombo = item?.itemType === 'combo';

  useEffect(() => {
    if (!open || !token) return;
    let cancelled = false;
    const headers = { Authorization: `Bearer ${token}` };
    const id = item?._id ?? null;
    (async () => {
      try {
        const [cats, all] = await Promise.all([
          fetch('/api/admin/food-category', { headers }).then((r) => r.json()),
          isCombo ? fetch('/api/admin/food-items?limit=1000', { headers }).then((r) => r.json()) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setSubCategories(buildSubCategoryOptions((cats.data?.items || []) as RawCategory[]));
        if (all) setAllFoodItems(all.data?.items || []);
        setLoadedFor(id);
      } catch {
        if (!cancelled) { onError('Could not open the item. Try again.'); onClose(); }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, token, isCombo, item?._id]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const save = async (data: any, imageFile: File | null) => {
    try {
      setSaving(true);
      await saveFoodItem(data, imageFile, token);
      onSaved(`${data.name || 'Item'} saved`);
      onClose();
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Failed to save item');
    } finally {
      setSaving(false);
    }
  };

  if (!item || loadedFor !== item._id) return null;
  // each dialog has its own item type; the list item carries every field they read
  const asAny = item as never;
  if (item.itemType === 'combo') {
    return <ComboFoodItemDialog open item={asAny} subCategories={subCategories} allFoodItems={allFoodItems as never} loading={saving} onClose={onClose} onSave={save} />;
  }
  if (item.itemType === 'portions') {
    return <PortionsFoodItemDialog open item={asAny} subCategories={subCategories} loading={saving} onClose={onClose} onSave={save} />;
  }
  return <SimpleFoodItemDialog open item={asAny} subCategories={subCategories} loading={saving} onClose={onClose} onSave={save} />;
}
