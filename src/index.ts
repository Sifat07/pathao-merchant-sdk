/**
 * Pathao Merchant API SDK (Unofficial)
 * 
 * An unofficial TypeScript SDK for integrating with the Pathao Merchant API.
 * 
 * @example
 * ```typescript
 * import { PathaoApiService, DeliveryType, ItemType } from 'pathao-merchant-sdk';
 * 
 * const pathao = new PathaoApiService({
 *   clientId: 'your-client-id',
 *   clientSecret: 'your-client-secret',
 *   username: 'your-username',
 *   password: 'your-password'
 * });
 * 
 * // Create an order
 * const order = await pathao.createOrder({
 *   store_id: 123,
 *   recipient_name: 'John Doe',
 *   recipient_phone: '01712345678',
 *   recipient_address: '123 Main Street, Dhanmondi',
 *   delivery_type: DeliveryType.NORMAL,
 *   item_type: ItemType.PARCEL,
 *   item_quantity: 1,
 *   item_weight: 1.0,
 *   amount_to_collect: 500
 * });
 * ```
 */

export { PathaoApiService, PathaoApiError } from './pathao-api';
export type {
  CircuitBreakerConfig,
  PathaoClientOptions,
  PathaoErrorKind,
  PathaoTokens,
  PathaoTokenStore,
} from './pathao-api';
export {
  toLifecycleStatus,
  isFinalLifecycleStatus,
  PATHAO_RATE_LIMIT_PER_MINUTE,
  PATHAO_STATUS_RETENTION_DAYS,
} from './status';
export type { PathaoLifecycleStatus } from './status';

export type {
  PathaoConfig,
  PathaoAuthResponse,
  PathaoOrderRequest,
  PathaoOrderResponse,
  PathaoStoreRequest,
  PathaoStoreCreateResponse,
  PathaoStoreListResponse,
  PathaoStore,
  PathaoPriceRequest,
  PathaoPriceResponse,
  PathaoCityResponse,
  PathaoOrderStatusResponse,
  PathaoAreaResponse,
  PathaoZoneResponse,
  PathaoError,
  PathaoBulkOrderResponse,
} from './types';

export {
  DeliveryType,
  ItemType,
} from './types';
