import { ObjectId } from 'mongodb';

// 'Credit Card' is a plain card payment. The Stripe webhook on the live site records the real
// method for wallet/bank payments ('Apple Pay', 'Google Pay', 'Bank', 'Link', 'Klarna').
export type PaymentMethod =
  | 'Credit Card'
  | 'Cash on Delivery'
  | 'Apple Pay'
  | 'Google Pay'
  | 'Bank'
  | 'Link'
  | 'Klarna'
  | 'Other';

export type CategoryListingType = 'flat' | 'day-wise';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'partially_delivered'
  | 'delivered'
  | 'cancelled';

export type PaymentStatus = 'unpaid' | 'paid' | 'failed' | 'refunded';

export type EmailStatus = 'pending' | 'sent' | 'failed' | 'retrying';

export interface EmailStatusInfo {
  status: EmailStatus;
  attempts: number;
  lastAttempt?: Date;
  error?: string;
  messageId?: string;
}

/**
 * Mapping type discriminator for CategoryFoodMapping
 * - FLAT: Standard flat listing where food items appear in category sequence
 * - DAY_WISE: Day-wise listing where food items are organized by day
 */
export type MappingType = 'FLAT' | 'DAY_WISE';

/**
 * Base CategoryFoodMapping interface
 * Contains common fields shared by all mapping types
 */
export interface BaseCategoryFoodMapping {
  _id?: ObjectId | string;
  foodItemId: ObjectId;
  categoryId: ObjectId;
  sequence: number;
  mappingType: MappingType;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * FLAT mapping type
 * Standard flat listing where food items appear in category sequence
 */
export interface FlatCategoryFoodMapping extends BaseCategoryFoodMapping {
  mappingType: 'FLAT';
}

/**
 * DAY_WISE mapping type
 * Day-wise listing where food items are organized by day
 * Includes additional day information
 */
export interface DayWiseCategoryFoodMapping extends BaseCategoryFoodMapping {
  mappingType: 'DAY_WISE';
  day: string; // e.g., "Monday", "Tuesday", etc.
}

/**
 * CategoryFoodMapping discriminated union
 * Represents the many-to-many relationship between food items and categories
 * in the new three-collection architecture.
 *
 * This replaces the old approach where fooditems had a `category: string[]` array.
 *
 * @example FLAT mapping
 * {
 *   _id: ObjectId('...'),
 *   foodItemId: ObjectId('food123'),
 *   categoryId: ObjectId('category456'),
 *   sequence: 0,
 *   mappingType: 'FLAT',
 *   createdAt: new Date('2024-01-01'),
 *   updatedAt: new Date('2024-01-01')
 * }
 *
 * @example DAY_WISE mapping
 * {
 *   _id: ObjectId('...'),
 *   foodItemId: ObjectId('food123'),
 *   categoryId: ObjectId('category456'),
 *   sequence: 0,
 *   mappingType: 'DAY_WISE',
 *   day: 'Monday',
 *   createdAt: new Date('2024-01-01'),
 *   updatedAt: new Date('2024-01-01')
 * }
 */
export type CategoryFoodMapping = FlatCategoryFoodMapping | DayWiseCategoryFoodMapping;

/**
 * FoodItemSnapshot Interface
 * Snapshot of a food item stored in an order.
 *
 * @deprecated The `category` field is kept for backward compatibility.
 * The actual category relationships are now managed through the CategoryFoodMapping collection.
 * When creating orders, the category field is populated from CategoryFoodMapping.
 */
export interface FoodItemSnapshot {
  _id: string;
  name: string;
  price: number;
  image?: string;
  category?: string; // @deprecated Populated from CategoryFoodMapping for backward compatibility
  description?: string;
  veg?: boolean;
  hasSpiceLevel?: boolean;
  spiceLevel?: string[];
  portions?: string[]; // Array of portion names (e.g., ["Full", "Half"])
  portionPrices?: number[];
  hasCombo?: boolean;
  sections?: Array<{
    _id: string;
    title: string;
    description?: string;
    /** Whether the combo's spice level applies to this section's parts (missing = old rule, see comboSpice.ts) */
    takesSpice?: boolean;
    /** The customer picks this section's spice level on its own (see utils/comboSpice.ts) */
    ownSpice?: boolean;
    selectedItems: Array<{
      _id: string;
      item: {
        _id: string;
        name: string;
        price: number;
      };
      portion?: string;
      /** How many of this item come with one combo (missing = 1) */
      quantity?: number;
      price: number;
      isDefault: boolean;
    }>;
  }>; // Combo sections for displaying combo selections
}

export interface OrderDayItem {
  food: FoodItemSnapshot;
  quantity: number;
  price: number;
  /** Set when an admin moved this item to another delivery date: the date it started with */
  originalDeliveryDate?: string;
  spiceLevel?: string;
  selectedPortion?: string; // Portion name (e.g., "Full", "Half")
  portions?: number; // Portion index for backwards compatibility
  isEcoFriendlyContainer?: boolean;
  ecoContainerCharge?: number;
  comboSelections?: Record<string, string[]>; // { sectionId: itemId[] }
  notes?: string;
  /** An admin's internal note for the kitchen and packing reports (never shown to the customer) */
  adminNote?: string;
  /** Soft changes an admin made to this item (spice level, combo picks at the same price): who, when, what (never shown to the customer) */
  softEdits?: Array<{ at: Date | string; by: { id: string; name?: string }; changes: Array<{ label: string; from: string; to: string }> }>;
  /** 'upsell' = the customer added it on the checkout "Room for one more?" screen */
  addedFrom?: 'upsell';
}

export interface OrderDay {
  day: string; // e.g., "Monday", "Tuesday"
  deliveryDate: Date | string;
  actualDeliveryDate?: Date | string; // Calculated delivery date after clubbing logic
  items: OrderDayItem[];
  dayTotal: number;
}

export interface AddressSnapshot {
  street: string;
  apartment?: string;
  floor?: string;
  city: string;
  state: string;
  zipCode: string;
  entrance?: string;
  landmark?: string;
}

export interface CustomerInfo {
  name: string;
  email: string;
  phone: string;
}

export interface DiscountInfo {
  amount: number;
  code: string;
}

export interface PaymentErrorInfo {
  code: string; // Stripe error code, e.g. 'card_declined', or 'canceled_*'
  declineCode?: string; // e.g. 'insufficient_funds'
  type?: string; // e.g. 'card_error'
  message: string;
  paymentMethodType?: string;
  at: Date | string;
}

export interface ClientPaymentError {
  stage: string; // where in the checkout it happened
  code?: string;
  declineCode?: string;
  type?: string;
  message: string;
  paymentIntentId?: string;
  at: Date | string;
}

export interface Order {
  _id?: string;
  orderId: string; // e.g., "#ORD-1234567890123"
  user?: string; // User ID
  items: OrderDay[];
  address: AddressSnapshot;
  customerInfo: CustomerInfo;
  subtotal: number;
  platformFee: number; // $1.00
  /** 'intl' = Platform Fee 6% + $0.30 instead of 4% + $0.31: a card issued outside the US (website) or an App Store outside the US (mobile app) */
  feeRegion?: 'us' | 'intl';
  /** The country of the card the customer paid with on the website (Stripe's 2-letter code); a card from outside the US pays 6% + $0.30 */
  cardCountry?: string;
  /** That App Store's country (3-letter code), for the same orders */
  storeCountry?: string;
  deliveryFee: number; // $10.00 or $0
  taxes: number; // 10% of subtotal
  tip: number; // User selected tip
  discount?: DiscountInfo;
  minOrderValue?: number; // Minimum order value required for delivery
  totalPaid: number;
  currency: string; // 'usd' | 'inr'
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  countBeforePayment?: boolean; // Counted in the Kitchen, Packing and Delivery reports (and on the route plan) while unpaid
  countedByAdmin?: string; // Set when counted from the Orders table
  countedAt?: Date | string;
  stripePaymentIntentId?: string; // Only for card payments
  paymentError?: PaymentErrorInfo; // Latest failure/cancellation reported by Stripe
  paymentAttempts?: number; // Failed Stripe attempts (webhook count)
  clientPaymentErrors?: ClientPaymentError[]; // Last errors the checkout page reported (max 10)
  paymentActionRequiredAt?: Date | string; // Stripe asked for extra authentication (e.g. 3D Secure)
  storeCreditUsed?: number; // Store credit that paid part (or all) of this order, in dollars; the card was charged the total minus this
  storeCreditState?: 'held' | 'applied' | 'released'; // held while the card payment is open, applied once paid, released when given back
  creditShortfall?: number; // dollars of store credit that could not be taken again when a retried payment succeeded
  creditsIssued?: Array<{ at: string; by: string; note?: string; internalNote?: string; includeTax?: boolean; fee?: number; tip?: number; entireOrder?: boolean; amount: number; items: Array<{ line: number; item: number; name: string; quantity: number; amount: number }> }>; // Store credit given for items of this order
  stripeRefunds?: Array<{ id: string; amount: number; at: string; reason?: string; note?: string; status?: string }>; // Refunds made in Stripe with the note written on each
  refundedAmount?: number; // Total refunded so far, in dollars (a partial refund keeps the order active)
  stripeFee?: number; // What Stripe charged us for this payment, in dollars (saved for orders paid after it was added)
  stripeNet?: number; // Amount that reached our balance after Stripe's fee, in dollars
  refundedAt?: Date | string; // When the latest refund was recorded
  deliveryMessages?: string[]; // Cart clubbing messages
  hasReview?: boolean; // Whether this order has been reviewed
  emailStatus?: EmailStatusInfo; // Track order confirmation email status
  /** What the email provider reported about the confirmation email (delivered, opened, bounced...) */
  emailDelivery?: {
    status?: 'delivered' | 'delayed' | 'bounced' | 'complained' | 'failed';
    deliveredAt?: Date | string;
    bouncedAt?: Date | string;
    bounceReason?: string;
    firstOpenedAt?: Date | string;
    lastOpenedAt?: Date | string;
    openCount?: number;
    filledFromHistory?: boolean;
  };
  /** Set to 'admin' on an order entered in Create Order (absent on website and app orders) */
  source?: 'admin';
  /** A failed or unpaid website order that an admin followed up with an offline order (pay link): which order and when */
  offlineFollowUp?: { orderId: string; at: Date | string; by?: string };
  /** On an admin-entered order that was started from a failed or unpaid website order: that order's number */
  rebuiltFromOrderId?: string;
  /** Where the customer placed the order: the website or the app (iPhone or Android) (absent on older orders = website; admin-entered orders have `source: 'admin'`) */
  channel?: 'web' | 'mobile';
  /** Which app placed an app order: 'ios' or 'android' (app orders from before Android have none = iPhone) */
  appPlatform?: 'ios' | 'android';
  /** Where the delivery stop(s) stand in OptimoRoute, written by the live site when it sends them */
  optimo?: {
    state?: 'sent' | 'failed' | 'removed' | string;
    at?: Date | string;
    stops?: Array<{ date?: string; result?: string; orderNo?: string; error?: string }>;
    /** How each delivery day went, written when the drivers finish a stop: { date, status: 'delivered' | 'failed' | 'pending', at } */
    deliveries?: Array<{ date?: string; status?: string; at?: string | null }>;
  };
  paymentFailedEmailStatus?: EmailStatusInfo; // Track payment failed email status
  /** Delivery dates an admin moved (oldest first); each change keeps what the day line was before */
  /** Status changes made in the admin (oldest first): who, when, from what */
  statusHistory?: Array<{ at: Date | string; by?: { id?: string }; from?: string; to?: string }>;
  /** Delivery address changes made in the admin (oldest first): who, when and {field: [before, after]} */
  addressChanges?: Array<{ at: Date | string; by?: { id?: string; name?: string }; changes: Record<string, [string, string]> }>;
  reschedules?: Array<{
    at: Date | string;
    by?: { id?: string; name?: string };
    newDate?: string;
    changes: Array<{ line: number; item: number; name: string; foodId?: string; quantity: number; menuDate: string; fromDeliveryDate: string; toDate: string }>;
  }>;
  /** When the customer was told about the new dates */
  rescheduleSms?: { sentAt: Date | string; by?: { id?: string; name?: string }; providerSid?: string; mode?: 'dry' | 'on'; count?: number };
  rescheduleEmail?: { sentAt: Date | string; by?: { id?: string; name?: string }; messageId?: string; count?: number; delivery?: { status?: string; deliveredAt?: Date | string; bouncedAt?: Date | string; bounceReason?: string; firstOpenedAt?: Date | string; lastOpenedAt?: Date | string; openCount?: number } };
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface CategoryDayWiseItem {
  day: string; // e.g., "Monday", "Tuesday", etc.
  items: string[]; // Array of food item IDs
}

export interface FoodCategory {
  _id?: ObjectId;
  /** Top-level categories omit this; sub-categories reference a parent (one level only). */
  parentCategoryId?: ObjectId | string;
  name: string;
  description?: string;
  url?: string;
  public_id?: string;
  sequence?: number;
  isDraft?: boolean;
  listingType?: CategoryListingType; // 'flat' | 'day-wise'
  dayWiseItems?: CategoryDayWiseItem[]; // For day-wise categories
  /** Food item IDs whose day-wise rows stay checked when using Clear All */
  dayWiseLockedItemIds?: string[];
  itemCount?: number; // Total items assigned to the category
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

/**
 * AvailableDate Interface
 * Represents a date with category type enablement settings
 */
export interface AvailableDate {
  _id?: ObjectId | string;
  date: string; // YYYY-MM-DD format
  flatCategoryEnabled: boolean; // Enable flat category listing for this date
  dayWiseCategoryEnabled: boolean; // Enable day-wise category listing for this date
  /**
   * Older single custom order cutoff for this date (an absolute moment): applies to both kinds of items when the
   * kind's own field below is not set. New saves use the two fields below instead.
   */
  cutoffAt?: Date | string | null;
  /** Custom order cutoff for flat items (an absolute moment). Missing/null = the standard, 5 PM Pacific the day before. */
  flatCutoffAt?: Date | string | null;
  /** Custom order cutoff for day-wise (Food Menu) items. Missing/null = the standard, 1 PM Pacific the day before. */
  dayWiseCutoffAt?: Date | string | null;
  /** When and by whom the custom flat / day-wise cutoff was set (not recorded for cutoffs saved before this existed). */
  flatCutoffSet?: { at: Date | string; by?: string } | null;
  dayWiseCutoffSet?: { at: Date | string; by?: string } | null;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

/**
 * DeliveryOrderReport Interface
 * Represents an order in the delivery report for CSV export.
 * Used by the delivery report API and CSV export functionality.
 */
export interface DeliveryOrderReport {
  orderId: string;
  orderDate: Date | string;
  customerInfo: CustomerInfo;
  address: AddressSnapshot;
  deliveryDate: Date | string;
  deliveryDay: string;
  items: OrderDayItem[];
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  subtotal: number;
  platformFee: number;
  deliveryFee: number;
  taxes: number;
  tip: number;
  totalPaid: number;
  deliveryMessages?: string[];
}
