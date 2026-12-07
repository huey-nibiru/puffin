-- Phase 2: Add new action types for extended Shopify actions
ALTER TYPE "public"."action_type" ADD VALUE IF NOT EXISTS 'refund_to_store_credit';
ALTER TYPE "public"."action_type" ADD VALUE IF NOT EXISTS 'reship_order';
ALTER TYPE "public"."action_type" ADD VALUE IF NOT EXISTS 'change_shipping_address';
ALTER TYPE "public"."action_type" ADD VALUE IF NOT EXISTS 'modify_order_items';
ALTER TYPE "public"."action_type" ADD VALUE IF NOT EXISTS 'hold_fulfillment';
ALTER TYPE "public"."action_type" ADD VALUE IF NOT EXISTS 'release_fulfillment_hold';
ALTER TYPE "public"."action_type" ADD VALUE IF NOT EXISTS 'create_draft_order';
ALTER TYPE "public"."action_type" ADD VALUE IF NOT EXISTS 'tag_order';
