/**
 * Tridimensional Creations - Dynamic Homepage Marquee Fetch
 * Connects to Supabase v2 client and populates the infinite scrolling carousel.
 */

import { supabase as clientInstance } from './supabaseClient.js';

/**
 * Ensures an initialized Supabase v2 client is available
 */
async function getSupabaseClient() {
  if (clientInstance) {
    return clientInstance;
  }
  if (window._supabaseClientInstance) {
    return window._supabaseClientInstance;
  }
  if (window.supabaseClient) {
    return window.supabaseClient;
  }

  const SUPABASE_URL = (window.SUPABASE_URL || 'https://merpldiljqqirpognrlp.supabase.co').replace(/\/rest\/v1\/?$/, '');
  const SUPABASE_ANON_KEY = (window.SUPABASE_ANON_KEY || 'sb_publishable_ZJZ3JbP2ZJIrTh1VDm416A_aD2Q78cn').replace(/^\[|\]$/g, '');

  // Load Supabase JS v2 from CDN if not already on the page
  if (!window.supabase) {
    try {
      await new Promise((resolve, reject) => {
        const existingScript = document.querySelector('script[src*="@supabase/supabase-js"]');
        if (existingScript) {
          existingScript.addEventListener('load', resolve);
          existingScript.addEventListener('error', reject);
          return;
        }
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Failed to load Supabase JS SDK'));
        document.head.appendChild(script);
      });
    } catch (err) {
      console.error('Error loading Supabase SDK:', err);
      return null;
    }
  }

  if (window.supabase && typeof window.supabase.createClient === 'function') {
    window._supabaseClientInstance = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    return window._supabaseClientInstance;
  }

  return null;
}

/**
 * Fetches the latest 8 image records from 'portfolio_galleries' and builds Set A & Set B
 */
export async function loadHomepageMarquee() {
  try {
    const marqueeTrack = document.querySelector('.infinite-marquee-section .marquee-track') || document.querySelector('.marquee-track');
    if (!marqueeTrack) {
      console.warn('Marquee track container (.marquee-track) not found in DOM.');
      return;
    }

    const supabase = await getSupabaseClient();
    if (!supabase) {
      console.warn('Supabase client could not be initialized. Keeping fallback showcase items.');
      return;
    }

    // Step 2: Fetch the latest 8 records from 'portfolio_galleries' selecting image_url and title
    const { data, error } = await supabase
      .from('portfolio_galleries')
      .select('image_url, title')
      .order('created_at', { ascending: false })
      .limit(8);

    if (error) {
      console.warn('Supabase portfolio_galleries notice:', error.message, '- Using aesthetic fallback items.');
      return;
    }

    if (!data || data.length === 0) {
      console.log('No portfolio gallery records returned. Maintaining fallback marquee items.');
      return;
    }

    // Avoid overriding if main.js already populated custom home-marquee page_assets
    if (marqueeTrack.dataset.marqueeSource === 'page_assets') {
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
      marqueeTrack.dataset.marqueeSource = 'portfolio_galleries';
      void marqueeTrack.offsetWidth;
      marqueeTrack.style.animation = '';
    });

    console.log(`Successfully loaded ${validItems.length} showcase slides from Supabase portfolio_galleries.`);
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
