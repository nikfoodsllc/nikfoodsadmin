'use client';

import { useRef } from 'react';
import {
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Typography,
  Checkbox,
} from '@mui/material';
import TableRowComponent from './TableRow';
import FoodItemSkeleton from './FoodItemSkeleton';
import ResizableHeaderCell from '@/components/table/ResizableHeaderCell';
import { useLiveColumnResize } from '@/hooks/useLiveColumnResize';
import { FoodItemsColumnDef } from './foodItemsColumns';

interface FoodItem {
  _id: string;
  name: string;
  description?: string;
  price?: number;
  category: string[];
  veg: boolean;
  available: boolean;
  url?: string;
  public_id?: string;
  itemType: 'simple' | 'portions' | 'combo';
  preparationType?: 'cooked' | 'ready_to_eat';
  comboSlot?: string;
  sticker?: 'yes' | 'no';
  splitSticker?: 'yes' | 'no';
  heatingInstructions?: string;
  chefsPick?: boolean;
  biteTheory?: boolean;
  upsell?: boolean;
  allowInstructions?: boolean;
  allergens?: string[];
  stock?: { limit: number | null; ordered: number; soldOut: boolean; unit?: string; level?: string };
  isEcoFriendlyContainer: boolean;
  ecoContainerCharge: number;
  hasSpiceLevel: boolean;
  spiceLevel?: string[];
  isDraft?: boolean;
  // Portions
  portions?: string[];
  portionPrices?: number[];

  // Combo
  sections?: Array<{
    title: string;
    selectedItems: Array<{
      item: string;
      portion?: string;
      price: number;
    }>;
  }>;
}

interface FoodItemsTableProps {
  items: FoodItem[];
  loading: boolean;

  /** Columns to show, in order (hidden ones already removed). */
  columns: FoodItemsColumnDef[];
  widths: Record<string, number>;
  totalWidth: number;
  onColumnResize: (key: string, width: number) => void;
  onColumnReset: (key: string) => void;

  onEdit: (item: FoodItem) => void;
  onDelete: (item: FoodItem) => void;

  // ADD THIS
  onDuplicate: (item: FoodItem) => void;
  onAddToCombos?: (item: FoodItem) => void;

  /** Rows ticked for the bulk preparation-type update. */
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  /** Ticks or unticks every row on this page. */
  onToggleSelectPage: () => void;
}

export default function FoodItemsTable({
  items,
  loading,
  columns,
  widths,
  totalWidth,
  onColumnResize,
  onColumnReset,
  onEdit,
  onDelete,
  onDuplicate,
  onAddToCombos,
  selectedIds,
  onToggleSelect,
  onToggleSelectPage,
}: FoodItemsTableProps) {
  const pageSelected = items.length > 0 && items.every((i) => selectedIds.has(i._id));
  const pageSomeSelected = !pageSelected && items.some((i) => selectedIds.has(i._id));
  const tableRef = useRef<HTMLTableElement>(null);
  const handleLiveResize = useLiveColumnResize(tableRef, widths, totalWidth);

  return (
    <Box sx={{ width: '100%', overflowX: 'auto' }}>
      <TableContainer
        component={Paper}
        elevation={0}
        sx={{
          width: 'max-content',
          borderRadius: 3,
          border: '1px solid #E5E7EB',
          overflow: 'hidden',
        }}
      >
        <Table
          ref={tableRef}
          style={{ width: totalWidth }}
          sx={{
            tableLayout: 'fixed',
            // text that does not fit is cut; names and descriptions wrap / clamp inside their own cells
            '& .MuiTableCell-root': { overflow: 'hidden', textOverflow: 'ellipsis' },
          }}
        >
          <colgroup>
            {columns.map((c) => (
              <col key={c.key} data-col={c.key} style={{ width: widths[c.key] ?? c.defaultWidth }} />
            ))}
          </colgroup>
          <TableHead>
            <TableRow
              sx={{
                backgroundColor: '#F9FAFB',
              }}
            >
              {columns.map((c) =>
                c.key === 'select' ? (
                  <TableCell key={c.key} sx={{ padding: '4px' }}>
                    <Checkbox
                      size="small"
                      checked={pageSelected}
                      indeterminate={pageSomeSelected}
                      disabled={loading || items.length === 0}
                      onChange={onToggleSelectPage}
                      inputProps={{ 'aria-label': 'Select all items on this page' }}
                    />
                  </TableCell>
                ) : c.locked ? (
                  <TableCell
                    key={c.key}
                    sx={{ padding: '12px 8px', fontWeight: 600, color: '#374151', fontSize: '13px', whiteSpace: 'nowrap' }}
                  >
                    {c.label}
                  </TableCell>
                ) : (
                  <ResizableHeaderCell
                    key={c.key}
                    column={c}
                    width={widths[c.key] ?? c.defaultWidth}
                    onLiveResize={handleLiveResize}
                    onResizeEnd={onColumnResize}
                    onReset={onColumnReset}
                  />
                )
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <FoodItemSkeleton columns={columns} />
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} sx={{ textAlign: 'center', padding: '48px 16px' }}>
                  <Typography variant="body2" color="text.secondary">
                    No food items found
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              items.map((item, index) => (
                <TableRowComponent
                  key={item._id}
                  item={item}
                  index={index}
                  columns={columns}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onDuplicate={onDuplicate}
                  onAddToCombos={onAddToCombos}
                  selected={selectedIds.has(item._id)}
                  onToggleSelect={onToggleSelect}
                />
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
