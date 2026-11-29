// Public values only. The publishable key is designed to ship in browsers;
// every table is protected by Row Level Security in supabase/migrations.
// NEVER put the service_role / secret key anywhere in this repo.
export const SUPABASE_URL = 'https://oneqzqweuiedmhunrfog.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_TFnRDp0FHmDuf2JH-49_nQ_8jgdF7Po';

export const BUSINESS = {
  name: 'Salim Zamani Furnitures',
  location: 'Kaduna, Nigeria',
  whatsapp: '2349133333565',
  whatsappDisplay: '0913 333 3565',
  email: 'salimzamanifurnitures@gmail.com',
  instagram: 'https://www.instagram.com/salimzamanifurnitures/',
  instagramHandle: '@salimzamanifurnitures',
  tiktok: 'https://www.tiktok.com/@salim_furniture1',
  tiktokHandle: '@salim_furniture1',
};

export const waLink = (msg = 'Hello Salim Zamani Furnitures, I found you on your website.') =>
  `https://wa.me/${BUSINESS.whatsapp}?text=${encodeURIComponent(msg)}`;

// Cloudflare Turnstile site key (public by design). Empty = online ordering paused,
// the checkout then offers WhatsApp only.
export const TURNSTILE_SITE_KEY = '0x4AAAAAAGYntQlw3-dEhnIQ';
export const ORDER_FUNCTION_URL = `${SUPABASE_URL}/functions/v1/place-order`;
