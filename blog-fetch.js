/**
 * Tridimensional Creation Pvt Ltd — Blog & Articles Dynamic Integration (blog-fetch.js)
 * Fetches published journal articles from Supabase 'blogs' table and renders them into
 * blog.html (architectural grid) and article.html (full editorial reading view).
 */

import { supabase, FALLBACK_SUPABASE_URL, FALLBACK_SUPABASE_ANON_KEY } from './supabaseClient.js';

function getSupabaseRestConfig() {
  const rawUrl = (typeof window !== 'undefined' && window.SUPABASE_URL) || FALLBACK_SUPABASE_URL;
  const rawKey = (typeof window !== 'undefined' && window.SUPABASE_ANON_KEY) || FALLBACK_SUPABASE_ANON_KEY;
  return {
    url: String(rawUrl).trim().replace(/\/rest\/v1\/?$/, ''),
    key: String(rawKey).trim().replace(/^\[|\]$/g, '').trim()
  };
}

function getActiveSupabaseClient() {
  if (typeof window !== 'undefined') {
    if (window.supabaseClient) return window.supabaseClient;
    if (window._supabaseClientInstance) return window._supabaseClientInstance;
  }
  return supabase || null;
}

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

function formatDate(isoString) {
  if (!isoString) return 'Recent';
  try {
    const d = new Date(isoString);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric'
    });
  } catch {
    return 'Recent';
  }
}

/**
 * 1. Populate Blog Listing on blog.html
 */
export async function loadBlogGrid() {
  const grid = document.querySelector('.blog-architectural-grid');
  if (!grid) return;

  try {
    let data = null;
    let error = null;
    const client = getActiveSupabaseClient();

    if (client) {
      try {
        const sdkRes = await client
          .from('blogs')
          .select('*')
          .order('published_date', { ascending: false });
        data = sdkRes.data;
        error = sdkRes.error;
      } catch (sdkErr) {
        error = sdkErr;
      }
    }

    if (!client || error) {
      let restRes = await fetchSupabaseRest('blogs', 'select=*&order=published_date.desc');
      if (restRes.error) {
        restRes = await fetchSupabaseRest('blogs', 'select=*&order=created_at.desc');
      }
      if (restRes.error) {
        restRes = await fetchSupabaseRest('blogs', 'select=*');
      }
      data = restRes.data;
      error = restRes.error;
    }

    if (error) {
      console.warn('Error fetching blogs from Supabase:', error.message);
      return; // Keep existing static markup if offline
    }

    if (!data || data.length === 0) {
      console.log('No blog records in Supabase blogs table yet. Keeping default articles.');
      return;
    }

    grid.innerHTML = data.map((post) => {
      const coverUrl = post.cover_image_url || post.cover_image || 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80';
      const title = post.title || 'Studio Fabrication Journal';
      const category = post.category_badge || 'CNC Engineering';
      const readTime = post.reading_time || '5 Min';
      const summary = post.summary || 'A technical study into precision digital fabrication pipelines in Guwahati.';
      const dateText = formatDate(post.published_date || post.created_at);
      const articleUrl = `article.html?id=${encodeURIComponent(post.id)}`;

      return `
        <article class="blog-post-card">
          <a href="${articleUrl}" class="blog-card-media-link" aria-label="Read article on ${title}">
            <img 
              src="${coverUrl}" 
              alt="${title}" 
              loading="lazy" 
              style="width: 100%; height: 100%; object-fit: cover;"
              onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80';"
            />
          </a>
          <div class="blog-post-content">
            <div class="blog-meta-bar">
              <span class="blog-badge">${category}</span>
              <time class="blog-timestamp">${dateText}</time>
            </div>
            <a href="${articleUrl}" class="blog-heading-link">
              <h2 class="blog-heading-title">${title}</h2>
            </a>
            <p class="blog-summary">${summary}</p>
            <div class="blog-action-row">
              <a href="${articleUrl}" class="btn-read-article" aria-label="Read full article on ${title}">
                Read Article <span>&rarr;</span>
              </a>
              <span class="reading-estimate" style="font-size: var(--text-2xs); color: var(--brand-accent); font-weight: 500;">
                ${readTime}
              </span>
            </div>
          </div>
        </article>
      `;
    }).join('');

    console.log(`Successfully populated ${data.length} articles from Supabase blogs.`);
  } catch (err) {
    console.error('Failed to load blog grid:', err);
  }
}

/**
 * 2. Populate Full Article on article.html
 */
export async function loadArticleDetail() {
  const proseElem = document.querySelector('.article-prose');
  if (!proseElem) return;

  const urlParams = new URLSearchParams(window.location.search);
  const articleId = urlParams.get('id');

  if (!articleId) return; // Keep standard sample article if no ?id= param

  try {
    let post = null;
    let error = null;
    const client = getActiveSupabaseClient();

    if (client) {
      try {
        const sdkRes = await client
          .from('blogs')
          .select('*')
          .eq('id', articleId)
          .single();
        post = sdkRes.data;
        error = sdkRes.error;
      } catch (sdkErr) {
        error = sdkErr;
      }
    }

    if (!client || error || !post) {
      const restRes = await fetchSupabaseRest(
        'blogs',
        `select=*&id=eq.${encodeURIComponent(articleId)}&limit=1`
      );
      if (!restRes.error && Array.isArray(restRes.data) && restRes.data.length > 0) {
        post = restRes.data[0];
        error = null;
      } else {
        error = restRes.error || error;
      }
    }

    if (error || !post) {
      console.warn('Article not found in Supabase blogs, using default content.');
      return;
    }

    // Update Page Title & Metadata
    document.title = `${post.title} | Tridimensional Creation Studio Journal`;

    const titleEl = document.querySelector('.article-title');
    if (titleEl) titleEl.textContent = post.title;

    const tagEl = document.querySelector('.article-tag');
    if (tagEl) tagEl.textContent = post.category_badge || 'CNC Engineering';

    const dateEl = document.querySelector('.article-date');
    if (dateEl) dateEl.textContent = formatDate(post.published_date || post.created_at);

    const timeEl = document.querySelector('.article-reading-time');
    if (timeEl) timeEl.textContent = post.reading_time || '5 min read';

    const heroWrap = document.querySelector('.article-hero-wrap');
    const heroCoverUrl = post.cover_image_url || post.cover_image;
    if (heroWrap && heroCoverUrl) {
      heroWrap.innerHTML = `
        <img 
          src="${heroCoverUrl}" 
          alt="${post.title}" 
          style="width: 100%; height: 100%; object-fit: cover;"
          onerror="this.onerror=null; this.src='https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1200&q=80';"
        />
      `;
    }

    // Populate multi-paragraph HTML or text
    if (proseElem && post.content) {
      // If content contains HTML tags, render directly; otherwise wrap in paragraphs
      if (post.content.includes('<p>') || post.content.includes('<div>')) {
        proseElem.innerHTML = post.content;
      } else {
        const paragraphs = post.content
          .split('\n\n')
          .filter(Boolean)
          .map((p) => `<p>${p.replace(/\n/g, '<br />')}</p>`)
          .join('');
        proseElem.innerHTML = paragraphs;
      }
    }

    console.log(`Rendered dynamic article: "${post.title}"`);
  } catch (err) {
    console.error('Error loading article detail:', err);
  }
}

// Auto-run on DOM ready
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      loadBlogGrid();
      loadArticleDetail();
    });
  } else {
    loadBlogGrid();
    loadArticleDetail();
  }
}

export default { loadBlogGrid, loadArticleDetail };
