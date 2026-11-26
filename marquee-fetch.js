/**
 * Tridimensional Creations - Dynamic Homepage Marquee Fetch
 * Connects to Supabase v2 client and populates the infinite scrolling carousel.
 */

import {
  supabase as clientInstance,
  FALLBACK_SUPABASE_URL,
  FALLBACK_SUPABASE_ANON_KEY
} from './supabaseClient.js';

function getSupabaseRestConfig() {
  const rawUrl = (typeof window !== 'undefined' && window.SUPABASE_URL) || FALLBACK_SUPABASE_URL;
  const rawKey = (typeof window !== 'undefined' && window.SUPABASE_ANON_KEY) || FALLBACK_SUPABASE_ANON_KEY;
  return {
    url: String(rawUrl).trim().replace(/\/rest\/v1\/?$/, ''),
    key: String(rawKey).trim().replace(/^\[|\]$/g, '').trim()
  };
}

/**
 * Returns an initialized Supabase client if available on window or module scope
 */
function getSupabaseClient() {
  if (typeof window !== 'undefined') {
    if (window.supabaseClient) return window.supabaseClient;
    if (window._supabaseClientInstance) return window._supabaseClientInstance;
  }
  return clientInstance || null;
}

/**
 * Direct PostgREST fetch() fallback whenever window.supabaseClient is null or unavailable
 */
async function fetchSupabaseRest(table, queryString = 'select=*') {
  try {
    const { url, key } = getSupabaseRestConfig();
    const qs = queryString
      ? (queryString.startsWith('?') ? queryString : `?${queryString}`)
      : '?select=*';
    const res = await fetch(`${url}/rest/v1/${encodeURIComponent(table)}${qs}`, {
      method: 'GET',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json'
      }
    });
    if (!res.ok) {
      return { data: null, error: new Error(`Supabase REST HTTP ${res.status} on ${table}`) };
    }
    const json = await res.json();
    return { data: Array.isArray(json) ? json : (json ? [json] : []), error: null };
  } catch (err) {
    return { data: null, error: err };
  }
}

async function queryMarqueeSource(table, clientQueryFn, restQueryString) {
  const client = getSupabaseClient();
  if (client && typeof clientQueryFn === 'function') {
    try {
      const res = await clientQueryFn(client);
      if (res && !res.error && Array.isArray(res.data)) {
        return res;
      }
    } catch (err) {
      console.warn(`Supabase marquee query exception on ${table}, using REST fallback:`, err);
    }
  }
  return fetchSupabaseRest(table, restQueryString);
}

/**
 * Fetches marquee images from page_assets ('home-marquee') or latest 8 records
 * from 'portfolio_galleries' (with 'gallery_items' fallback) and builds Set A & Set B.
 */
export async function loadHomepageMarquee() {
  try {
    const marqueeTrack = document.querySelector('.infinite-marquee-section .marquee-track') || document.querySelector('.marquee-track');
    if (!marqueeTrack) {
      console.warn('Marquee track container (.marquee-track) not found in DOM.');
      return;
    }

    // Avoid overriding if main.js already populated custom home-marquee page_assets
    if (marqueeTrack.dataset.marqueeSource === 'page_assets') {
      return;
    }

    let sourceTag = 'portfolio_galleries';
    let data = [];

    // 1. Prefer custom 'home-marquee' records from page_assets
    const pageAssetRes = await queryMarqueeSource(
      'page_assets',
      (client) =>
        client
          .from('page_assets')
          .select('image_url, title, section_name')
          .eq('page_name', 'home')
          .eq('section_name', 'home-marquee')
          .order('updated_at', { ascending: false }),
      'select=image_url,title,section_name&page_name=eq.home&section_name=eq.home-marquee&order=updated_at.desc'
    );

    if (!pageAssetRes.error && Array.isArray(pageAssetRes.data)) {
      const assetItems = pageAssetRes.data.filter((item) => item && item.image_url);
      if (assetItems.length > 0) {
        data = assetItems;
        sourceTag = 'page_assets';
      }
    }

    // 2. Fall back to latest 8 records from 'portfolio_galleries'
    if (data.length === 0) {
      const galleryRes = await queryMarqueeSource(
        'portfolio_galleries',
        (client) =>
          client
            .from('portfolio_galleries')
            .select('image_url, title')
            .order('created_at', { ascending: false })
            .limit(8),
        'select=image_url,title&order=created_at.desc&limit=8'
      );

      if (!galleryRes.error && Array.isArray(galleryRes.data) && galleryRes.data.length > 0) {
        data = galleryRes.data;
        sourceTag = 'portfolio_galleries';
      } else {
        // 3. Secondary gallery table fallback ('gallery_items')
        const altGalleryRes = await queryMarqueeSource(
          'gallery_items',
          (client) =>
            client
              .from('gallery_items')
              .select('image_url, title')
              .order('created_at', { ascending: false })
              .limit(8),
          'select=image_url,title&limit=8'
        );
        if (!altGalleryRes.error && Array.isArray(altGalleryRes.data) && altGalleryRes.data.length > 0) {
          data = altGalleryRes.data;
          sourceTag = 'gallery_items';
        }
      }
    }

    if (!data || data.length === 0) {
      console.log('No marquee records returned. Maintaining fallback marquee items.');
      return;
    }

    // Avoid overriding if main.js already populated custom home-marquee page_assets
    if (marqueeTrack.dataset.marqueeSource === 'page_assets' && sourceTag !== 'page_assets') {
      return;
    }

    const validItems = data.filter((item) => item && item.image_url);
    if (validItems.length === 0) return;

    // Ensure Set A covers wide viewports before duplicating into Set B
    const minBaseCount = 6;
    const baseSlides = [];
    while (baseSlides.length < minBaseCount) {
      for (let i = 0; i < validItems.length; i++) {
        baseSlides.push(validItems[i]);
        if (baseSlides.length >= minBaseCount && i === validItems.length - 1) break;
      }
      if (validItems.length >= minBaseCount) break;
    }

    const buildSlide = (item, isDuplicate) => {
      const slide = document.createElement('div');
      slide.className = 'marquee-slide';
      if (isDuplicate) {
        slide.setAttribute('aria-hidden', 'true');
      }

      const img = document.createElement('img');
      img.src = item.image_url;
      img.alt = isDuplicate ? '' : (item.title || 'Tridimensional Creations Portfolio');
      img.loading = 'eager';
      img.decoding = 'async';
      img.height = 260;
      img.style.display = 'block';
      img.style.height = '260px';
      img.style.width = 'auto';
      img.style.objectFit = 'cover';
      img.style.transform = 'translateZ(0)';
      img.style.backfaceVisibility = 'hidden';

      img.onerror = () => {
        img.onerror = null;
        img.src = '/Images/cnc-leaf-petals-door-grill.jpg';
      };

      slide.appendChild(img);
      return slide;
    };

    const fragment = document.createDocumentFragment();
    baseSlides.forEach((item) => fragment.appendChild(buildSlide(item, false)));
    baseSlides.forEach((item) => fragment.appendChild(buildSlide(item, true)));

    const preloadPromises = validItems.slice(0, 6).map((item) => {
      const preloader = new Image();
      preloader.src = item.image_url;
      if (typeof preloader.decode === 'function') {
        return preloader.decode().catch(() => {});
      }
      return Promise.resolve();
    });

    await Promise.race([
      Promise.allSettled(preloadPromises),
      new Promise((resolve) => setTimeout(resolve, 600))
    ]);

    if (marqueeTrack.dataset.marqueeSource === 'page_assets') {
      return;
    }

    requestAnimationFrame(() => {
      marqueeTrack.style.animation = 'none';
      marqueeTrack.innerHTML = '';
      marqueeTrack.appendChild(fragment);
      marqueeTrack.dataset.marqueeSource = sourceTag;
      void marqueeTrack.offsetWidth;
      marqueeTrack.style.animation = '';
    });

    console.log(`Successfully loaded ${validItems.length} showcase slides from Supabase ${sourceTag}.`);
  } catch (err) {
    console.error('Error in loadHomepageMarquee:', err);
  }
}

// Expose globally
if (typeof window !== 'undefined') {
  window.loadHomepageMarquee = loadHomepageMarquee;
}

// Auto-run when DOM is ready
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadHomepageMarquee);
  } else {
    loadHomepageMarquee();
  }
}
