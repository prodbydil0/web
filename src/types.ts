export type BeatStatus = 'draft' | 'published' | 'archived' | 'deleted' | 'sold_exclusively';

export type ServiceOrderStatus =
  | 'Awaiting Payment'
  | 'Payment Confirmed'
  | 'Awaiting Customer Files'
  | 'In Progress'
  | 'Revision Requested'
  | 'Ready for Delivery'
  | 'Delivered'
  | 'Completed'
  | 'Cancelled'
  | 'Refunded';

export const SERVICE_ORDER_STATUSES: ServiceOrderStatus[] = [
  'Awaiting Payment',
  'Payment Confirmed',
  'Awaiting Customer Files',
  'In Progress',
  'Revision Requested',
  'Ready for Delivery',
  'Delivered',
  'Completed',
  'Cancelled',
  'Refunded',
];

export interface Beat {
  id: string;
  slug: string;
  title: string;
  bpm: number;
  musical_key: string;
  genre: string;
  mood: string;
  tags: string[];
  description: string;
  duration_sec: number;
  cover_url: string;
  preview_audio_url: string;
  waveform: number[];
  status: BeatStatus;
  is_vault: boolean;
  exclusive_order_id: string | null;
  exclusive_sold_at: string | null;
  deleted_at: string | null;
  archived_at: string | null;
  has_mp3: boolean;
  has_wav: boolean;
  has_zip: boolean;
  is_reserved?: boolean;
  reservation_expires_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface LicenseTerms {
  audio_streams_limit: string;
  distributed_copies_limit: string;
  monetized_music_videos_limit: string;
  music_video_views_limit: string;
  license_term_years: string;
  producer_credit: string;
  performance_rights: string;
  broadcasting_rights: string;
  publishing_splits: string;
  royalty_obligations: string;
  renewal_conditions: string;
  content_id_policy: string;
  resale_prohibition: string;
  stem_redistribution_prohibition: string;
  transfer_prohibition: string;
  ownership_clause: string;
  prior_leases_clause?: string;
}

export interface LicenseConfig {
  id: string;
  slug: 'basic_lease' | 'exclusive_lease';
  name: string;
  price_usd: number;
  fixed_hosted_button_price_usd: number;
  paypal_hosted_button_id: string;
  description: string;
  included_files: string[];
  terms: LicenseTerms;
  contract_template: string;
  current_version: number;
  updated_at: string;
}

export interface ServiceConfig {
  id: string;
  slug: 'mix_master' | 'custom_beat';
  name: string;
  price_usd: number;
  fixed_hosted_button_price_usd: number;
  paypal_hosted_button_id: string;
  description: string;
  turnaround_text: string;
  revisions_text: string;
  supported_formats_text: string;
  delivery_conditions_text: string;
  exclusivity_text: string;
  publishing_terms_text: string;
  updated_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  item_type: 'beat_license' | 'service';
  beat_id: string | null;
  beat_title?: string;
  beat_cover_url?: string;
  license_id: string | null;
  license_slug?: string;
  license_name?: string;
  license_version_id: string | null;
  service_slug: 'mix_master' | 'custom_beat' | null;
  customer_name: string;
  customer_email: string;
  subtotal_usd: number;
  discount_usd: number;
  tax_usd: number;
  total_usd: number;
  currency: string;
  payment_method: 'paypal' | 'demo_simulation';
  payment_status: 'pending' | 'paid' | 'failed' | 'refunded' | 'cancelled';
  paypal_order_id: string | null;
  paypal_capture_id: string | null;
  paypal_hosted_button_id: string | null;
  is_demo: boolean;
  created_at: string;
  paid_at: string | null;
  updated_at: string;
}

export interface ServiceProject {
  id: string;
  order_id: string;
  order_number?: string;
  service_slug: 'mix_master' | 'custom_beat';
  status: ServiceOrderStatus;
  artist_name: string;
  email: string;
  song_title: string;
  preferred_genre: string;
  artist_inspiration: string;
  reference_tracks: string;
  preferred_bpm: string;
  preferred_key: string;
  mood: string;
  creative_direction: string;
  additional_notes: string;
  admin_notes: string;
  completed_deliverable_path: string | null;
  completed_license_notes: string;
  created_at: string;
  updated_at: string;
}

export interface CustomerUpload {
  id: string;
  service_project_id: string;
  order_id: string;
  file_role: 'vocal_stems' | 'instrumental' | 'reference' | 'deliverable';
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: 'customer' | 'admin';
  created_at: string;
}

export interface PendingServiceFile {
  id: string;
  file: File;
  fileRole: 'vocal_stems' | 'instrumental' | 'reference';
}

export interface EmailDeliveryLog {
  id: string;
  order_id: string | null;
  service_project_id: string | null;
  event_type: string;
  recipient_email: string;
  subject: string;
  provider: string;
  status: 'sent' | 'simulated' | 'failed' | 'retrying';
  attempt_count: number;
  error_message: string | null;
  html_preview: string;
  text_preview: string;
  created_at: string;
  sent_at: string | null;
}

export interface ThemePreset {
  id: 'forest_emerald' | 'velvet_rose' | 'rose_emerald_reverse' | 'obsidian_classic';
  label: string;
  bg_color: string;
  surface_color: string;
  surface_alt_color: string;
  accent_color: string;
  secondary_accent_color: string;
  text_color: string;
  muted_text_color: string;
  border_color: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'forest_emerald',
    label: 'Forest Emerald & Rose',
    bg_color: '#040D09',
    surface_color: '#081811',
    surface_alt_color: '#0F261C',
    accent_color: '#10B981',
    secondary_accent_color: '#F472B6',
    text_color: '#F3F7F4',
    muted_text_color: '#9DB3A6',
    border_color: '#17382A',
  },
  {
    id: 'velvet_rose',
    label: 'Velvet Rose & Noir',
    bg_color: '#0C0509',
    surface_color: '#170A12',
    surface_alt_color: '#25111D',
    accent_color: '#F472B6',
    secondary_accent_color: '#34D399',
    text_color: '#FDF4F8',
    muted_text_color: '#C7A3B5',
    border_color: '#38192A',
  },
  {
    id: 'rose_emerald_reverse',
    label: 'Rose Accent on Dark Pine',
    bg_color: '#05110B',
    surface_color: '#0B1F16',
    surface_alt_color: '#132E22',
    accent_color: '#F472B6',
    secondary_accent_color: '#10B981',
    text_color: '#F4F7F5',
    muted_text_color: '#A4BBB0',
    border_color: '#1E4232',
  },
  {
    id: 'obsidian_classic',
    label: 'Midnight Slate & Mint',
    bg_color: '#07090A',
    surface_color: '#101416',
    surface_alt_color: '#181E21',
    accent_color: '#34D399',
    secondary_accent_color: '#EC4899',
    text_color: '#F5F7F8',
    muted_text_color: '#A1ACB2',
    border_color: '#242D32',
  },
];

export interface PublicSiteConfig {
  // Visual Theme & Style
  theme_preset: string;
  bg_color: string;
  surface_color: string;
  surface_alt_color: string;
  accent_color: string;
  secondary_accent_color: string;
  text_color: string;
  muted_text_color: string;
  border_color: string;
  font_style: 'editorial' | 'luxury_serif' | 'modern_grotesque';
  border_radius_style: 'sharp' | 'soft' | 'rounded';
  motion_style: 'fluid' | 'minimal';

  // Announcement & Header
  announcement_enabled: string;
  announcement_text: string;
  announcement_link_label: string;
  brand_name: string;
  tagline: string;
  nav_catalog_label: string;
  nav_licenses_label: string;
  nav_services_label: string;
  nav_orders_label: string;
  nav_cta_label: string;

  // Hero Section
  hero_kicker: string;
  hero_headline: string;
  hero_subheadline: string;
  hero_primary_cta: string;
  hero_secondary_cta: string;
  hero_image_url: string;
  hero_stat_1_title: string;
  hero_stat_1_sub: string;
  hero_stat_2_title: string;
  hero_stat_2_sub: string;
  hero_stat_3_title: string;
  hero_stat_3_sub: string;

  // Catalog Section
  show_catalog_section: string;
  catalog_kicker: string;
  catalog_headline: string;
  catalog_search_placeholder: string;
  catalog_empty_text: string;
  basic_button_prefix: string;
  exclusive_button_prefix: string;

  // Licenses Section
  show_licenses_section: string;
  licenses_kicker: string;
  licenses_headline: string;
  basic_badge_text: string;
  exclusive_badge_text: string;

  // Services Highlight & Page
  show_services_section: string;
  services_kicker: string;
  services_headline: string;
  services_link_label: string;
  services_cta_label: string;
  services_page_kicker: string;
  services_page_headline: string;
  services_page_intro: string;

  // Footer & Socials
  footer_copyright_text: string;
  footer_orders_label: string;
  footer_services_label: string;
  support_email: string;
  instagram_url: string;
  youtube_url: string;
  telegram_url: string;
  beatstars_url?: string;
  spotify_url: string;
  soundcloud_url: string;
  discord_url: string;

  // Payment & Runtime flags
  paypal_client_id: string;
  paypal_mode: string;
  paypal_orders_api_enabled: boolean;
}

export interface VisitorLocation {
  id: string;
  country_code: string;
  country_name: string;
  city: string;
  region: string;
  latitude: number | null;
  longitude: number | null;
  page_path: string;
  device_type: 'mobile' | 'tablet' | 'desktop';
  visit_count: number;
  first_seen_at: string;
  last_seen_at: string;
  is_active: boolean;
}

export interface VisitorCountryStat {
  country_code: string;
  country_name: string;
  visitors: number;
  active_now: number;
  page_views: number;
}

export interface VisitorAnalyticsResponse {
  range: '24h' | '7d' | '30d' | 'all';
  summary: {
    activeNow: number;
    totalVisitors: number;
    totalPageViews: number;
    countriesCount: number;
  };
  countries: VisitorCountryStat[];
  visitors: VisitorLocation[];
  mapPoints: VisitorLocation[];
}
