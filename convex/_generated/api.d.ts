/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as ai from "../ai.js";
import type * as aiInternal from "../aiInternal.js";
import type * as auth from "../auth.js";
import type * as cart from "../cart.js";
import type * as crons from "../crons.js";
import type * as email from "../email.js";
import type * as favorites from "../favorites.js";
import type * as files from "../files.js";
import type * as health from "../health.js";
import type * as http from "../http.js";
import type * as impact from "../impact.js";
import type * as lib_rules from "../lib/rules.js";
import type * as lib_security from "../lib/security.js";
import type * as lib_validators from "../lib/validators.js";
import type * as listings from "../listings.js";
import type * as maintenance from "../maintenance.js";
import type * as materialFields from "../materialFields.js";
import type * as materialIntelligence from "../materialIntelligence.js";
import type * as notifications from "../notifications.js";
import type * as orders from "../orders.js";
import type * as profiles from "../profiles.js";
import type * as reports from "../reports.js";
import type * as reviews from "../reviews.js";
import type * as seed from "../seed.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  ai: typeof ai;
  aiInternal: typeof aiInternal;
  auth: typeof auth;
  cart: typeof cart;
  crons: typeof crons;
  email: typeof email;
  favorites: typeof favorites;
  files: typeof files;
  health: typeof health;
  http: typeof http;
  impact: typeof impact;
  "lib/rules": typeof lib_rules;
  "lib/security": typeof lib_security;
  "lib/validators": typeof lib_validators;
  listings: typeof listings;
  maintenance: typeof maintenance;
  materialFields: typeof materialFields;
  materialIntelligence: typeof materialIntelligence;
  notifications: typeof notifications;
  orders: typeof orders;
  profiles: typeof profiles;
  reports: typeof reports;
  reviews: typeof reviews;
  seed: typeof seed;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
