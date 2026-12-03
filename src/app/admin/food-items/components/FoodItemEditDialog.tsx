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
  const open = !!item;
  const isCombo = item?.itemType === 'combo';

  useEffect(() => {
    if (!open || !token) return;
    let cancelled = false;
    const headers = { Authorization: `Bearer ${token}` };
    fetch('/api/admin/food-category', { headers })
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setSubCategories(buildSubCategoryOptions((d.data?.items || []) as RawCategory[])); })
      .catch(() => {});
    if (isCombo) {
      fetch('/api/admin/food-items?limit=1000', { headers })
        .then((r) => r.json())
        .then((d) => { if (!cancelled) setAllFoodItems(d.data?.items || []); })
        .catch(() => {});
    }
    return () => { cancelled = true; };
  }, [open, token, isCombo]);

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

  if (!item) return null;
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
