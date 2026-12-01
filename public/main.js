/**
 * ============================================================================
 * TRIDIMENSIONAL CREATION PVT LTD — GLOBAL JAVASCRIPT (main.js)
 * Architectural & Precision CNC / 3D Fabrication Studio | Guwahati, Assam
 * Supabase Backend & Storage Buckets Integration
 * ============================================================================
 */

(function () {
  'use strict';

  // Studio Production Hotline / WhatsApp Destination
  const STUDIO_WHATSAPP_NUMBER = '918011958307';
  const STUDIO_EMAIL = 'tricreations.official@gmail.com';
  const FALLBACK_SUPABASE_URL = 'https://merpldiljqqirpognrlp.supabase.co';
  const FALLBACK_SUPABASE_ANON_KEY = 'sb_publishable_ZJZ3JbP2ZJIrTh1VDm416A_aD2Q78cn';

  /**
   * Resolves Supabase REST URL and anon key from window globals or project fallbacks
   */
  function getSupabaseRestConfig() {
    const rawUrl = (typeof window !== 'undefined' && window.SUPABASE_URL) || FALLBACK_SUPABASE_URL;
    const rawKey = (typeof window !== 'undefined' && window.SUPABASE_ANON_KEY) || FALLBACK_SUPABASE_ANON_KEY;
    return {
      url: String(rawUrl).trim().replace(/\/rest\/v1\/?$/, ''),
      key: String(rawKey).trim().replace(/^\[|\]$/g, '').trim()
    };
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
      const response = await fetch(`${url}/rest/v1/${encodeURIComponent(table)}${qs}`, {
        method: 'GET',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          Accept: 'application/json'
        }
      });
      if (!response.ok) {
        return { data: null, error: new Error(`Supabase REST HTTP ${response.status} on ${table}`) };
      }
      const json = await response.json();
      return { data: Array.isArray(json) ? json : (json ? [json] : []), error: null };
    } catch (err) {
      return { data: null, error: err };
    }
  }

  /**
   * Helper to get initialized Supabase client
   */
  async function getSupabase() {
    if (window.supabaseClient) return window.supabaseClient;
    if (window._supabaseClientInstance) return window._supabaseClientInstance;
    try {
      const mod = await import('/supabaseClient.js');
      return mod.supabase || null;
    } catch {
      return null;
    }
  }

  /**
   * Queries a Supabase table via SDK client when available, falling back to direct REST fetch()
   */
  async function queryTableWithFallback(table, clientQueryFn, restQueryString = 'select=*') {
    const supabase = await getSupabase();
    if (supabase && typeof clientQueryFn === 'function') {
      try {
        const result = await clientQueryFn(supabase);
        if (result && !result.error && Array.isArray(result.data)) {
          return result;
        }
      } catch (err) {
        console.warn(`Supabase SDK query error on ${table}, falling back to REST fetch():`, err);
      }
    }
    return fetchSupabaseRest(table, restQueryString);
  }

  /**
   * Formats byte sizes into readable labels (KB / MB)
   */
  function formatFileSize(bytes) {
    const size = Number(bytes) || 0;
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(2)} MB`;
  }

  /**
   * Sanitizes a filename for Supabase Storage object paths
   */
  function sanitizeUploadFileName(name) {
    return String(name || 'upload')
      .replace(/[^a-zA-Z0-9.-]/g, '_')
      .toLowerCase();
  }

  /**
   * Dedicated file uploader for customer uploads ('customer-uploads' bucket)
   * Uses window.uploadFileToBucket when available, falling back to direct Supabase Storage REST upload.
   */
  async function uploadCustomerFile(file) {
    if (!file) {
      return { success: false, publicUrl: null, originalName: null, error: 'No file selected.' };
    }

    const bucketName = 'customer-uploads';
    const maxBytes = 50 * 1024 * 1024;
    if (file.size > maxBytes) {
      return {
        success: false,
        publicUrl: null,
        originalName: file.name,
        error: 'File exceeds the 50 MB upload limit.'
      };
    }

    let lastError = null;

    if (typeof window !== 'undefined' && typeof window.uploadFileToBucket === 'function') {
      try {
        const res = await window.uploadFileToBucket(bucketName, file);
        if (res?.success && res.publicUrl) {
          return res;
        }
        lastError = res?.error || 'Bucket upload failed.';
      } catch (err) {
        lastError = err?.message || 'Bucket upload exception.';
      }
    }

    // Direct Supabase Storage REST upload fallback (safe even if module script loads late or bundle paths differ)
    try {
      const { url, key } = getSupabaseRestConfig();
      const cleanName = sanitizeUploadFileName(file.name);
      const randomSuffix = Math.random().toString(36).slice(2, 7);
      const uniqueFileName = `${Date.now()}-${randomSuffix}-${cleanName}`;
      const encodedName = encodeURIComponent(uniqueFileName);
      const contentType = file.type || 'application/octet-stream';

      const response = await fetch(`${url}/storage/v1/object/${bucketName}/${encodedName}`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': contentType,
          'x-upsert': 'false',
          'cache-control': '3600'
        },
        body: file
      });

      if (response.ok) {
        const publicUrl = `${url}/storage/v1/object/public/${bucketName}/${encodedName}`;
        return {
          success: true,
          fileName: uniqueFileName,
          originalName: file.name,
          publicUrl,
          bucket: bucketName,
          via: 'rest'
        };
      }

      let restErr = `Storage HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        if (errJson && (errJson.message || errJson.error)) {
          restErr = errJson.message || errJson.error;
        }
      } catch {
        // Non-JSON response
      }

      return {
        success: false,
        publicUrl: null,
        originalName: file.name,
        error: restErr || lastError || 'Could not upload reference file.'
      };
    } catch (err) {
      return {
        success: false,
        publicUrl: null,
        originalName: file.name,
        error: err?.message || lastError || 'Network error while uploading reference file.'
      };
    }
  }

  /**
   * Reusable customer file upload box controller (contact.html & product.html)
   * Supports click-to-browse, drag-and-drop, image thumbnail preview, Replace, and Clear.
   */
  function initCustomerFileUpload({ dropzoneId, inputId, labelId, previewId, defaultLabelText }) {
    const dropzone = document.getElementById(dropzoneId);
    const fileInput = document.getElementById(inputId);
    const fileLabel = document.getElementById(labelId);
    const previewBar = document.getElementById(previewId);

    if (!fileInput || !fileLabel) {
      return {
        getSelectedFile: () => null,
        clear: () => {}
      };
    }

    const defaultText = defaultLabelText || 'Attach a Reference Photo, Sketch, or Design File';
    const previewThumb = previewBar ? previewBar.querySelector('.customer-file-preview-thumb') : null;
    const previewName = previewBar ? previewBar.querySelector('.customer-file-preview-name') : null;
    const previewSize = previewBar ? previewBar.querySelector('.customer-file-preview-size') : null;
    const replaceBtn = previewBar ? previewBar.querySelector('[data-file-action="replace"]') : null;
    const clearBtn = previewBar ? previewBar.querySelector('[data-file-action="clear"]') : null;

    let selectedFile = null;
    let activeObjectUrl = null;

    const uploadIconSvg = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
        <polyline points="17 8 12 3 7 8"></polyline>
        <line x1="12" y1="3" x2="12" y2="15"></line>
      </svg>
    `;

    const checkIconSvg = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
    `;

    function revokePreviewUrl() {
      if (activeObjectUrl) {
        try {
          URL.revokeObjectURL(activeObjectUrl);
        } catch {
          // Ignore revoke failures
        }
        activeObjectUrl = null;
      }
    }

    function renderState() {
      if (!selectedFile) {
        revokePreviewUrl();
        fileLabel.innerHTML = `${uploadIconSvg}<span>${escapeHtmlText(defaultText)}</span>`;
        if (previewBar) previewBar.style.display = 'none';
        if (previewThumb) {
          previewThumb.src = '';
          previewThumb.style.display = 'none';
        }
        if (previewName) previewName.textContent = '';
        if (previewSize) previewSize.textContent = '';
        return;
      }

      fileLabel.innerHTML = `${checkIconSvg}<span>Selected: ${escapeHtmlText(selectedFile.name)}</span>`;

      if (previewBar) {
        previewBar.style.display = 'flex';
        if (previewName) {
          previewName.textContent = selectedFile.name;
          previewName.title = selectedFile.name;
        }
        if (previewSize) {
          previewSize.textContent = formatFileSize(selectedFile.size);
        }

        const isImage =
          (selectedFile.type && selectedFile.type.startsWith('image/')) ||
          /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i.test(selectedFile.name || '');

        revokePreviewUrl();
        if (previewThumb && isImage) {
          activeObjectUrl = URL.createObjectURL(selectedFile);
          previewThumb.src = activeObjectUrl;
          previewThumb.style.display = 'block';
        } else if (previewThumb) {
          previewThumb.src = '';
          previewThumb.style.display = 'none';
        }
      }
    }

    function setFile(file) {
      selectedFile = file || null;
      renderState();
    }

    function clear() {
      selectedFile = null;
      fileInput.value = '';
      renderState();
    }

    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files.length > 0) {
        setFile(fileInput.files[0]);
      } else {
        clear();
      }
    });

    if (dropzone) {
      dropzone.addEventListener('dragover', (event) => {
        event.preventDefault();
        dropzone.classList.add('dragover');
      });

      ['dragleave', 'dragend'].forEach((evtType) => {
        dropzone.addEventListener(evtType, () => dropzone.classList.remove('dragover'));
      });

      dropzone.addEventListener('drop', (event) => {
        event.preventDefault();
        dropzone.classList.remove('dragover');
        const droppedFile = event.dataTransfer?.files && event.dataTransfer.files[0];
        if (droppedFile) {
          try {
            if (typeof DataTransfer !== 'undefined') {
              const dt = new DataTransfer();
              dt.items.add(droppedFile);
              fileInput.files = dt.files;
            }
          } catch {
            // Fallback to in-memory selectedFile reference
          }
          setFile(droppedFile);
        }
      });
    }

    if (replaceBtn) {
      replaceBtn.addEventListener('click', (event) => {
        event.preventDefault();
        fileInput.value = '';
        fileInput.click();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', (event) => {
        event.preventDefault();
        clear();
      });
    }

    renderState();

    return {
      getSelectedFile: () => selectedFile || (fileInput.files && fileInput.files[0]) || null,
      clear
    };
  }

  /**
   * Escapes HTML special characters for safe feedback rendering
   */
  function escapeHtmlText(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Direct Supabase PostgREST POST fallback for inserting into a table
   */
  async function insertSupabaseRest(table, row) {
    try {
      const { url, key } = getSupabaseRestConfig();
      const response = await fetch(`${url}/rest/v1/${encodeURIComponent(table)}`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify(row)
      });

      if (!response.ok) {
        let errorMessage = `Supabase REST HTTP ${response.status}`;
        try {
          const errBody = await response.json();
          if (errBody && (errBody.message || errBody.details || errBody.hint)) {
            errorMessage = errBody.message || errBody.details || errBody.hint;
          }
        } catch {
          // Non-JSON error body
        }
        return { ok: false, error: errorMessage };
      }

      return { ok: true, error: null };
    } catch (err) {
      return { ok: false, error: err?.message || 'Network error while saving inquiry.' };
    }
  }

  /**
   * Reads a trimmed field value from a live form using exact element ID, form element name,
   * select option fallback, and FormData fallback.
   */
  function readFormField(form, elementId, fieldName) {
    const byFormId = form && elementId ? form.querySelector(`#${elementId}`) : null;
    const byDocId = elementId ? document.getElementById(elementId) : null;
    const byName = form && fieldName && form.elements ? form.elements.namedItem(fieldName) : null;
    const candidates = [byFormId, byDocId, byName];

    for (const candidate of candidates) {
      if (!candidate) continue;
      const el = candidate instanceof RadioNodeList ? candidate[0] : candidate;
      if (!el) continue;

      if (el.tagName === 'SELECT') {
        const selectVal = typeof el.value === 'string' && el.value.trim()
          ? el.value.trim()
          : (el.options && el.selectedIndex >= 0 ? String(el.options[el.selectedIndex].value || el.options[el.selectedIndex].text || '').trim() : '');
        if (selectVal) return selectVal;
      } else if (typeof el.value === 'string' && el.value.trim()) {
        return el.value.trim();
      }
    }

    if (form && fieldName && typeof FormData !== 'undefined') {
      try {
        const fdVal = new FormData(form).get(fieldName);
        if (typeof fdVal === 'string' && fdVal.trim()) {
          return fdVal.trim();
        }
      } catch {
        // Ignore FormData read errors
      }
    }

    return '';
  }

  /**
   * Perform a fresh row insert into `customer_inquiries` mapped strictly to the live
   * Supabase columns, using the Supabase client with a direct REST fetch() fallback.
   */
  async function insertCustomerInquiry(payload) {
    const cleanPayload = payload || {};
    const baseSource = String(
      cleanPayload.inquiry_source || cleanPayload.source || (cleanPayload.product_title ? 'Capability Quote' : 'Order / Inquiry')
    ).trim();
    const productTitle = cleanPayload.product_title ? String(cleanPayload.product_title).trim() : '';
    const serviceType = cleanPayload.service_type ? String(cleanPayload.service_type).trim() : '';
    const rawNotes = cleanPayload.project_notes ?? cleanPayload.message ?? '';
    const trimmedNotes = String(rawNotes).trim();

    const rawName = cleanPayload.client_name ?? cleanPayload.full_name ?? '';
    const rawEmail = cleanPayload.client_email ?? cleanPayload.email ?? '';
    const rawPhone = cleanPayload.client_phone ?? cleanPayload.phone ?? '';
    const rawDate = cleanPayload.preferred_date ?? cleanPayload.appointment_date ?? '';

    const trimmedName = String(rawName).trim();
    const trimmedEmail = String(rawEmail).trim();
    const trimmedPhone = String(rawPhone).trim();
    const trimmedDate = String(rawDate).trim();

    const isContactSubmission =
      Boolean(cleanPayload.is_contact_form) ||
      (!productTitle && /order|inquiry|contact|studio/i.test(baseSource));

    // Guard against blank / Anonymous rows before hitting the database
    if (isContactSubmission) {
      const missingFields = [];
      if (!trimmedName) missingFields.push('Full Name / Company Name');
      if (!trimmedPhone && !trimmedEmail) missingFields.push('WhatsApp Number or Email Address');
      if (!trimmedNotes) missingFields.push('Project Brief');

      if (missingFields.length > 0) {
        return {
          ok: false,
          validationError: true,
          error: `Please fill in the required fields before submitting: ${missingFields.join(', ')}.`,
          row: null
        };
      }
    } else if (!trimmedPhone && !trimmedEmail) {
      return {
        ok: false,
        validationError: true,
        error: 'Please provide your Email Address or Phone / WhatsApp Number before submitting.',
        row: null
      };
    }

    const noteParts = [];
    if (productTitle) noteParts.push(`Product: ${productTitle}`);
    if (serviceType && serviceType !== productTitle) {
      noteParts.push(productTitle ? `Category: ${serviceType}` : `Nature of Inquiry: ${serviceType}`);
    }
    if (trimmedNotes) noteParts.push(trimmedNotes);

    const projectNotes = noteParts.join('\n') || baseSource;
    const clientName = trimmedName || trimmedEmail || trimmedPhone;

    const freshRow = {
      inquiry_source: baseSource,
      client_name: clientName,
      client_email: trimmedEmail || null,
      client_phone: trimmedPhone || null,
      preferred_date: trimmedDate || null,
      project_notes: projectNotes,
      width_x: cleanPayload.width_x ? String(cleanPayload.width_x).trim() : null,
      height_y: cleanPayload.height_y ? String(cleanPayload.height_y).trim() : null,
      thickness_z: cleanPayload.thickness_z ? String(cleanPayload.thickness_z).trim() : null,
      status: 'New',
      reference_file_url: cleanPayload.reference_file_url || null,
      reference_file_name: cleanPayload.reference_file_name || null
    };

    let lastError = null;

    try {
      const supabase = await getSupabase();
      if (supabase) {
        const { error } = await supabase
          .from('customer_inquiries')
          .insert([freshRow]);

        if (!error) {
          return { ok: true, via: 'supabase', row: freshRow };
        }
        lastError = error.message || 'Supabase insert error';
        console.warn('Supabase customer_inquiries insert failed, falling back to direct REST fetch():', lastError);
      }
    } catch (dbErr) {
      lastError = dbErr?.message || 'Supabase client exception';
      console.warn('Supabase customer_inquiries insert exception, falling back to direct REST fetch():', dbErr);
    }

    const restResult = await insertSupabaseRest('customer_inquiries', freshRow);
    if (restResult.ok) {
      return { ok: true, via: 'rest', row: freshRow };
    }

    console.error('Direct REST customer_inquiries insert failed:', restResult.error || lastError);
    return {
      ok: false,
      error: restResult.error || lastError || 'Could not save your inquiry to the database.',
      row: null
    };
  }

  /**
   * 01. SMOOTH SCROLLING FOR ANCHOR LINKS
   */
  function initSmoothScrolling() {
    const internalAnchors = document.querySelectorAll('a[href^="#"]:not([href="#"])');

    internalAnchors.forEach((anchor) => {
      anchor.addEventListener('click', function (event) {
        const targetId = this.getAttribute('href').substring(1);
        const targetElement = document.getElementById(targetId);

        if (targetElement) {
          event.preventDefault();
          const header = document.querySelector('.site-header');
          const headerHeight = header ? header.offsetHeight : 80;
          const elementPosition = targetElement.getBoundingClientRect().top;
          const offsetPosition = elementPosition + window.pageYOffset - (headerHeight + 20);

          window.scrollTo({
            top: offsetPosition,
            behavior: 'smooth'
          });
        }
      });
    });
  }

  /**
   * 02. WHATSAPP LINK GENERATOR
   */
  function generateWhatsAppLink(productName, requiredWidth, requiredHeight, requiredThickness, notes, fileUrl = '') {
    const cleanProduct = (productName || 'Bespoke Fabrication Inquiry').trim();
    const widthStr = requiredWidth ? String(requiredWidth).trim() : 'As per site schedule';
    const heightStr = requiredHeight ? String(requiredHeight).trim() : 'As per site schedule';
    const thkStr = requiredThickness ? String(requiredThickness).trim() : 'Standard substrate';
    const cleanNotes = (notes || 'Please review project feasibility, material options, and lead time.').trim();

    const messageLines = [
      `*TRIDIMENSIONAL CREATION - CUSTOM FABRICATION INQUIRY*`,
      ``,
      `*Product / Element:* ${cleanProduct}`,
      `*Specified Dimensions:*`,
      `  • Width (X-Axis): ${widthStr}`,
      `  • Height (Y-Axis): ${heightStr}`,
      `  • Thickness / Relief Depth (Z-Axis): ${thkStr}`,
      ``,
      `*Project Specifications & Notes:*`,
      `${cleanNotes}`
    ];

    if (fileUrl) {
      messageLines.push(``);
      messageLines.push(`*Customer Reference File:*`);
      messageLines.push(`${fileUrl}`);
    }

    messageLines.push(``);
    messageLines.push(`— Sent from tridimensional.in digital catalog`);

    const rawMessage = messageLines.join('\n');
    return `https://wa.me/${STUDIO_WHATSAPP_NUMBER}?text=${encodeURIComponent(rawMessage)}`;
  }

  /**
   * 03. STICKY HEADER SCROLL DETECTION & FOOTER VANISH TRANSITION
   */
  function initStickyHeader() {
    const header = document.querySelector('.site-header');
    if (!header) return;

    const footer = document.querySelector('.site-footer') || document.querySelector('footer');
    let footerIntersecting = false;

    const syncFooterHeaderState = () => {
      const shouldHide = footerIntersecting && window.scrollY > 40;
      header.classList.toggle('is-hidden-at-footer', shouldHide);
      header.setAttribute('aria-hidden', String(shouldHide));
    };

    const handleScroll = () => {
      if (window.scrollY > 24) {
        header.classList.add('is-scrolled');
      } else {
        header.classList.remove('is-scrolled');
      }

      if (footer && !('IntersectionObserver' in window)) {
        const rect = footer.getBoundingClientRect();
        footerIntersecting = rect.top < window.innerHeight * 0.88;
      }

      if (footer) {
        syncFooterHeaderState();
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    if (footer && 'IntersectionObserver' in window) {
      const footerObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            footerIntersecting = entry.isIntersecting;
            syncFooterHeaderState();
          });
        },
        {
          root: null,
          rootMargin: '0px 0px -12% 0px',
          threshold: 0.05
        }
      );
      footerObserver.observe(footer);
    }
  }

  /**
   * 04. RESPONSIVE MOBILE NAVIGATION TOGGLE (< 900px)
   * Closes cleanly on nav link click, outside click, Escape key, or desktop resize.
   */
  function initMobileNav() {
    const header = document.querySelector('.site-header');
    const toggleBtn = document.querySelector('.nav-toggle');
    const navLinks = document.querySelector('.nav-links');

    if (!toggleBtn || !navLinks) return;

    toggleBtn.setAttribute('aria-expanded', 'false');
    if (navLinks.id) {
      toggleBtn.setAttribute('aria-controls', navLinks.id);
    }

    const closeNav = () => {
      if (!navLinks.classList.contains('is-open')) return;
      navLinks.classList.remove('is-open');
      toggleBtn.classList.remove('is-open');
      toggleBtn.setAttribute('aria-expanded', 'false');
    };

    toggleBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      const isOpen = navLinks.classList.toggle('is-open');
      toggleBtn.classList.toggle('is-open', isOpen);
      toggleBtn.setAttribute('aria-expanded', String(isOpen));
    });

    navLinks.querySelectorAll('a, button').forEach((item) => {
      item.addEventListener('click', closeNav);
    });

    document.addEventListener('click', (event) => {
      if (!navLinks.classList.contains('is-open')) return;
      const target = event.target;
      if (header ? !header.contains(target) : (!navLinks.contains(target) && !toggleBtn.contains(target))) {
        closeNav();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && navLinks.classList.contains('is-open')) {
        closeNav();
        toggleBtn.focus();
      }
    });

    if (typeof window.matchMedia === 'function') {
      const desktopQuery = window.matchMedia('(min-width: 900px)');
      const handleDesktopChange = (e) => {
        if (e.matches) closeNav();
      };
      if (typeof desktopQuery.addEventListener === 'function') {
        desktopQuery.addEventListener('change', handleDesktopChange);
      } else if (typeof desktopQuery.addListener === 'function') {
        desktopQuery.addListener(handleDesktopChange);
      }
    }
  }

  /**
   * Shared capability loader for catalog.html and product.html.
   * Fetches live Supabase `catalog_capabilities` and merges cleanly with `/products.json`
   * so both pages always resolve the exact same record and live Supabase `image_url`.
   */
  function normalizeCapabilityImageUrl(url) {
    if (typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return '';
    return trimmed;
  }

  function stripBracketedJargon(text) {
    if (typeof text !== 'string') return '';
    return text
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/\s*[—–]\s*/g, ' - ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function formatPublicCategoryLabel(rawCat) {
    const cleaned = stripBracketedJargon(String(rawCat || ''));
    const lower = cleaned.toLowerCase();
    if (lower.includes('2d') && lower.includes('cnc')) return '2D CNC Router Works';
    if (lower.includes('3d') && lower.includes('cnc')) return '3D CNC Router Works';
    if (lower.includes('3d print') || /additive/i.test(String(rawCat || ''))) {
      return 'Precision 3D Printing';
    }
    return cleaned;
  }

  function mapSupabaseCapabilityRow(item) {
    const slugKey = String(item.slug || item.id || '').trim();
    const liveImage = normalizeCapabilityImageUrl(item.image_url);
    return {
      id: slugKey,
      slug: slugKey,
      raw_id: item.id !== undefined && item.id !== null ? String(item.id) : slugKey,
      category: formatPublicCategoryLabel(item.category || ''),
      title: stripBracketedJargon(item.title || ''),
      description: item.description || '',
      design_scope: Array.isArray(item.design_scope) ? item.design_scope : [],
      where_to_use: Array.isArray(item.where_to_use) ? item.where_to_use : [],
      tech_specs: item.tech_specs && typeof item.tech_specs === 'object' ? item.tech_specs : {},
      customization: item.customization || '',
      manufacturing_method: formatPublicCategoryLabel(item.manufacturing_method || ''),
      image_url: liveImage,
      image_placeholder: liveImage
    };
  }

  async function fetchCatalogCapabilitiesData() {
    const [fallbackRes, catalogRes] = await Promise.all([
      fetch('/products.json').then((r) => (r.ok ? r.json() : [])).catch(() => []),
      queryTableWithFallback(
        'catalog_capabilities',
        (client) => client.from('catalog_capabilities').select('*').order('slug', { ascending: true }),
        'select=*&order=slug.asc'
      )
    ]);

    const fallbackProducts = Array.isArray(fallbackRes)
      ? fallbackRes.map((item) => ({
          ...item,
          category: formatPublicCategoryLabel(item.category || ''),
          title: stripBracketedJargon(item.title || ''),
          slug: item.slug || item.id,
          raw_id: item.id,
          image_url: '',
          fallback_placeholder: normalizeCapabilityImageUrl(item.image_placeholder)
        }))
      : [];

    let catalogRows = !catalogRes.error && Array.isArray(catalogRes.data) ? catalogRes.data : [];
    if (catalogRes.error) {
      const plainRes = await fetchSupabaseRest('catalog_capabilities', 'select=*');
      if (!plainRes.error && Array.isArray(plainRes.data)) {
        catalogRows = plainRes.data;
      }
    }

    const supabaseProducts = catalogRows.map(mapSupabaseCapabilityRow);

    if (supabaseProducts.length > 0 && fallbackProducts.length > 0) {
      const supabaseByKey = new Map();
      supabaseProducts.forEach((item) => {
        if (item.slug) supabaseByKey.set(item.slug.toLowerCase(), item);
        if (item.raw_id) supabaseByKey.set(item.raw_id.toLowerCase(), item);
      });

      const consumed = new Set();
      const merged = fallbackProducts.map((item) => {
        const key = String(item.id || '').toLowerCase();
        const remote = supabaseByKey.get(key);
        if (!remote) return item;
        consumed.add(remote);
        return {
          ...item,
          ...remote,
          description: remote.description || item.description,
          design_scope: remote.design_scope.length > 0 ? remote.design_scope : item.design_scope,
          where_to_use: remote.where_to_use.length > 0 ? remote.where_to_use : item.where_to_use,
          tech_specs: Object.keys(remote.tech_specs || {}).length > 0 ? remote.tech_specs : item.tech_specs,
          customization: remote.customization || item.customization,
          image_url: remote.image_url,
          fallback_placeholder: item.fallback_placeholder,
          image_placeholder: remote.image_url || item.fallback_placeholder
        };
      });

      supabaseProducts.forEach((extraItem) => {
        if (!consumed.has(extraItem)) {
          merged.push({
            ...extraItem,
            fallback_placeholder: ''
          });
        }
      });

      return merged;
    }

    if (supabaseProducts.length > 0) {
      return supabaseProducts.map((item) => ({
        ...item,
        fallback_placeholder: ''
      }));
    }

    return fallbackProducts;
  }

  /**
   * 05. CATALOG DYNAMIC RENDERING & FILTERING (For catalog.html)
   * Queries Supabase `catalog_capabilities` table with automatic fallback to /products.json.
   */
  async function loadCatalog() {
    const grid2d = document.getElementById('cnc-2d-catalog-grid');
    const grid3d = document.getElementById('cnc-3d-catalog-grid');
    const gridPrinting = document.getElementById('printing-3d-catalog-grid');
    const hasSplitGrids = Boolean(grid2d || grid3d || gridPrinting);

    if (!hasSplitGrids) return;

    const rawFilter = new URLSearchParams(window.location.search).get('filter') || '';
    const normalizedFilter = rawFilter.trim().toLowerCase();
    const activeFilter = normalizedFilter === 'cnc'
      ? 'cnc'
      : (normalizedFilter === '3d-printing' ? '3d-printing' : 'all');

    const showCnc2d = activeFilter === 'all' || activeFilter === 'cnc';
    const showCnc3d = activeFilter === 'all' || activeFilter === 'cnc';
    const showPrinting = activeFilter === 'all' || activeFilter === '3d-printing';

    const catalogSection = document.getElementById('catalog-section');
    if (catalogSection) {
      catalogSection.setAttribute('data-active-filter', activeFilter);
    }

    const section2d = document.querySelector('[data-catalog-section="2d-cnc"]');
    const section3d = document.querySelector('[data-catalog-section="3d-cnc"]');
    const sectionPrinting = document.querySelector('[data-catalog-section="3d-printing"]');
    const dividerAfter2d = document.querySelector('[data-catalog-divider="after-2d-cnc"]');
    const dividerAfter3d = document.querySelector('[data-catalog-divider="after-3d-cnc"]');

    const setVisible = (el, visible) => {
      if (!el) return;
      el.hidden = !visible;
      el.style.display = visible ? '' : 'none';
    };

    setVisible(section2d, showCnc2d);
    setVisible(section3d, showCnc3d);
    setVisible(sectionPrinting, showPrinting);
    setVisible(dividerAfter2d, showCnc2d && showCnc3d);
    setVisible(dividerAfter3d, (showCnc2d || showCnc3d) && showPrinting);

    try {
      const products = await fetchCatalogCapabilitiesData();

      const buildProductCard = (product) => {
        const cardAnchor = document.createElement('a');
        cardAnchor.href = `product.html?id=${encodeURIComponent(product.id)}`;
        cardAnchor.className = 'product-card';
        cardAnchor.setAttribute('aria-label', product.title);

        const imgWrap = document.createElement('div');
        imgWrap.className = 'product-card-image-wrap';

        const primarySrc = normalizeCapabilityImageUrl(product.image_url) || normalizeCapabilityImageUrl(product.image_placeholder);
        const fallbackSrc = normalizeCapabilityImageUrl(product.fallback_placeholder);

        if (primarySrc) {
          const imgEl = document.createElement('img');
          imgEl.src = primarySrc;
          imgEl.alt = product.title || 'Studio Capability';
          imgEl.className = 'product-card-image';
          imgEl.loading = 'lazy';
          imgEl.decoding = 'async';
          imgEl.addEventListener('error', () => {
            if (fallbackSrc && imgEl.getAttribute('src') !== fallbackSrc && !imgEl.dataset.fallbackTried) {
              imgEl.dataset.fallbackTried = 'true';
              imgEl.src = fallbackSrc;
            } else {
              imgEl.style.display = 'none';
            }
          });
          imgWrap.appendChild(imgEl);
        }

        const titleSpan = document.createElement('span');
        titleSpan.className = 'product-card-title';
        titleSpan.textContent = product.title || '';

        cardAnchor.appendChild(imgWrap);
        cardAnchor.appendChild(titleSpan);
        return cardAnchor;
      };

      const renderCategoryGrid = (container, items) => {
        if (!container) return;
        container.innerHTML = '';
        items.forEach((product) => container.appendChild(buildProductCard(product)));
      };

      const items2D = showCnc2d
        ? products.filter((item) => formatPublicCategoryLabel(item.category) === '2D CNC Router Works')
        : [];
      const items3D = showCnc3d
        ? products.filter((item) => formatPublicCategoryLabel(item.category) === '3D CNC Router Works')
        : [];
      const itemsPrinting = showPrinting
        ? products.filter((item) => formatPublicCategoryLabel(item.category) === 'Precision 3D Printing')
        : [];

      requestAnimationFrame(() => {
        renderCategoryGrid(grid2d, items2D);
        renderCategoryGrid(grid3d, items3D);
        renderCategoryGrid(gridPrinting, itemsPrinting);
      });
    } catch (err) {
      console.error('Error loading catalog:', err);
    }
  }

  /**
   * 06. PRODUCT DETAIL PARSING & FORM HANDLING (For product.html)
   * Uses the same live Supabase `catalog_capabilities` lookup as `catalog.html`
   * and connects `#custom-quote-form` to `customer_inquiries` table & `customer-uploads` bucket.
   */
  async function loadProductDetail() {
    const detailContainer = document.getElementById('product-detail-view');
    if (!detailContainer) return;

    const urlParams = new URLSearchParams(window.location.search);
    const productId = (urlParams.get('id') || 'cnc-jali-cutting-panels').trim();

    try {
      const allCapabilities = await fetchCatalogCapabilitiesData();
      const targetKey = productId.toLowerCase();
      let product =
        allCapabilities.find(
          (item) =>
            String(item.slug || '').toLowerCase() === targetKey ||
            String(item.id || '').toLowerCase() === targetKey ||
            String(item.raw_id || '').toLowerCase() === targetKey
        ) || null;

      // Direct single-record Supabase fallback in case the record was just added
      if (!product && productId) {
        const encodedId = encodeURIComponent(productId);
        const { data: detailRows, error: detailError } = await queryTableWithFallback(
          'catalog_capabilities',
          (client) =>
            client
              .from('catalog_capabilities')
              .select('*')
              .or(`slug.eq.${productId},id.eq.${productId}`)
              .limit(1),
          `select=*&or=(slug.eq.${encodedId},id.eq.${encodedId})&limit=1`
        );
        if (!detailError && Array.isArray(detailRows) && detailRows.length > 0) {
          product = mapSupabaseCapabilityRow(detailRows[0]);
        }
      }

      if (!product && allCapabilities.length > 0) {
        product = allCapabilities[0];
      }

      if (!product) return;

      // Update Document Title & Breadcrumbs
      const cleanTitle = stripBracketedJargon(product.title);
      document.title = `${cleanTitle} | Tridimensional Creation`;
      const breadcrumbCat = document.getElementById('breadcrumb-category');
      if (breadcrumbCat) breadcrumbCat.textContent = cleanTitle;

      // Populate Visual & Title with safe live Supabase image + placeholder fallback
      const titleElem = document.getElementById('product-title');
      const descElem = document.getElementById('product-description');
      const imgElem = document.getElementById('product-main-image');
      const placeholderElem = document.getElementById('product-image-placeholder');
      const methodBadge = document.getElementById('product-method-badge');

      if (titleElem) titleElem.textContent = cleanTitle;
      if (descElem) descElem.textContent = product.description;

      if (imgElem) {
        const showPlaceholder = () => {
          imgElem.style.display = 'none';
          imgElem.removeAttribute('src');
          if (placeholderElem) placeholderElem.style.display = 'flex';
        };

        const showLoadedImage = () => {
          if (imgElem.naturalWidth > 0) {
            imgElem.style.display = 'block';
            if (placeholderElem) placeholderElem.style.display = 'none';
          } else {
            showPlaceholder();
          }
        };

        const primaryUrl = normalizeCapabilityImageUrl(product.image_url) || normalizeCapabilityImageUrl(product.image_placeholder);
        const fallbackUrl = normalizeCapabilityImageUrl(product.fallback_placeholder);
        let fallbackAttempted = false;

        imgElem.alt = product.title || 'Studio Fabrication Capability';
        imgElem.onload = showLoadedImage;
        imgElem.onerror = () => {
          if (fallbackUrl && !fallbackAttempted && imgElem.getAttribute('src') !== fallbackUrl) {
            fallbackAttempted = true;
            imgElem.src = fallbackUrl;
          } else {
            showPlaceholder();
          }
        };

        if (primaryUrl) {
          imgElem.src = primaryUrl;
          if (imgElem.complete && imgElem.naturalWidth > 0) {
            showLoadedImage();
          }
        } else {
          showPlaceholder();
        }
      }

      if (methodBadge) {
        methodBadge.textContent = formatPublicCategoryLabel(product.manufacturing_method || product.category);
      }

      // Populate Design Scope List
      const scopeList = document.getElementById('product-scope-list');
      if (scopeList && Array.isArray(product.design_scope)) {
        scopeList.innerHTML = product.design_scope.map((item) => `<li>${item}</li>`).join('');
      }

      // Populate Where To Use List
      const usageList = document.getElementById('product-usage-list');
      if (usageList && Array.isArray(product.where_to_use)) {
        usageList.innerHTML = product.where_to_use.map((item) => `<li>${item}</li>`).join('');
      }

      // Populate Technical Specs
      const specsElem = document.getElementById('product-specs-content');
      if (specsElem && product.tech_specs) {
        const thickness = product.tech_specs.thickness || 'Custom / Per site schedule';
        const materials = product.tech_specs.materials || 'All types of solid wood and engineered wood boards (HDHMR, MDF, plywood, WPC), PVC boards, acrylic, Corian, ACP, thermocol/high-density foam, and Resin';
        const finishes = product.tech_specs.finishes || 'Raw CNC cut, Sanded primer, or Factory PU spray';

        specsElem.innerHTML = `
          <p><strong style="color: var(--color-charcoal);">Thickness / Relief Depth:</strong> ${thickness}</p>
          <p><strong style="color: var(--color-charcoal);">Substrates / Materials:</strong> ${materials}</p>
          <p><strong style="color: var(--color-charcoal);">Available Finishes:</strong> ${finishes}</p>
        `;
      }

      // Populate Customization Notes
      const customElem = document.getElementById('product-customization-content');
      if (customElem && product.customization) {
        customElem.textContent = product.customization;
      }

      // File upload visual feedback, preview, replace & clear controller
      const quoteFileUpload = initCustomerFileUpload({
        dropzoneId: 'quote-file-dropzone',
        inputId: 'quote-file',
        labelId: 'quote-file-label',
        previewId: 'quote-file-preview',
        defaultLabelText: 'Attach a Reference Photo, Sketch, or Design File'
      });

      // Bind Custom Specification Quote Form with Storage Upload & Database Insertion
      const quoteForm = document.getElementById('custom-quote-form');
      if (quoteForm) {
        quoteForm.addEventListener('submit', async function (e) {
          e.preventDefault();

          const submitBtn = quoteForm.querySelector('button[type="submit"]');
          const originalText = submitBtn ? submitBtn.textContent : 'Request Quote';
          const feedback = document.getElementById('quote-feedback');

          const showQuoteError = (title, message) => {
            if (!feedback) return;
            feedback.style.display = 'block';
            feedback.style.backgroundColor = '#FDF2F2';
            feedback.style.color = '#991B1B';
            feedback.style.border = '1px solid #F5C2C7';
            feedback.style.padding = '1rem';
            feedback.style.borderRadius = '4px';
            feedback.innerHTML = `<strong>${escapeHtmlText(title)}</strong><br />${escapeHtmlText(message)}`;
          };

          const form = e.currentTarget || quoteForm;
          const quoteName = readFormField(form, 'quote-name', 'name');
          const email = readFormField(form, 'quote-email', 'email');
          const phone = readFormField(form, 'quote-phone', 'phone');
          const preferredDate = readFormField(form, 'quote-date', 'date');
          const widthVal = readFormField(form, 'quote-width', 'width');
          const heightVal = readFormField(form, 'quote-height', 'height');
          const thkVal = readFormField(form, 'quote-thickness', 'thickness');
          const notesVal = readFormField(form, 'quote-notes', 'notes');

          if (!phone && !email) {
            showQuoteError(
              'Missing Required Details',
              'Please provide your Email Address or Phone / WhatsApp Number before submitting.'
            );
            return;
          }

          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Processing & Uploading...';
          }

          let uploadedFileUrl = '';
          let uploadedFileName = '';
          const attachedFile = quoteFileUpload.getSelectedFile();

          // 1. Upload file to dedicated 'customer-uploads' bucket only if a file is attached
          if (attachedFile) {
            const uploadResult = await uploadCustomerFile(attachedFile);
            if (!uploadResult?.success || !uploadResult.publicUrl) {
              showQuoteError(
                'File Upload Failed',
                `Could not upload "${attachedFile.name}" (${uploadResult?.error || 'storage error'}). Please try again or click Remove to submit without an attachment.`
              );
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = originalText;
              }
              return;
            }
            uploadedFileUrl = uploadResult.publicUrl;
            uploadedFileName = uploadResult.originalName || attachedFile.name;
          }

          // 2. Insert a fresh row into customer_inquiries (strictly mapped to live schema columns)
          const inquiryPayload = {
            inquiry_source: quoteForm.getAttribute('data-inquiry-source') || 'Capability Quote',
            client_name: quoteName || email || phone,
            client_email: email,
            client_phone: phone,
            preferred_date: preferredDate || null,
            product_title: product.title,
            service_type: product.category,
            project_notes: notesVal,
            width_x: widthVal || null,
            height_y: heightVal || null,
            thickness_z: thkVal || null,
            reference_file_url: uploadedFileUrl || null,
            reference_file_name: uploadedFileName || null
          };

          const insertResult = await insertCustomerInquiry(inquiryPayload);

          if (!insertResult || !insertResult.ok || !insertResult.row) {
            showQuoteError(
              insertResult?.validationError ? 'Missing Required Details' : 'Could not submit inquiry.',
              insertResult?.validationError
                ? insertResult.error
                : `We were unable to save your request to our studio database${insertResult?.error ? ` (${insertResult.error})` : ''}. Please try again in a moment.`
            );

            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = originalText;
            }
            return;
          }

          // 3. Only after database insert succeeds: generate & open WhatsApp link and show confirmation
          const combinedNotes = `Contact Firm: ${phone} | ${email}\nNotes: ${notesVal}`;
          const waUrl = generateWhatsAppLink(product.title, widthVal, heightVal, thkVal, combinedNotes, uploadedFileUrl);
          window.open(waUrl, '_blank');

          if (feedback) {
            feedback.style.display = 'block';
            feedback.style.backgroundColor = '#F0F9F2';
            feedback.style.color = '#1E6B37';
            feedback.style.border = '1px solid #D4EDDA';
            feedback.style.padding = '1rem';
            feedback.style.borderRadius = '4px';
            feedback.innerHTML = `
              <strong>Project specifications captured &amp; stored!</strong><br />
              ${uploadedFileUrl ? `Reference file (${escapeHtmlText(uploadedFileName)}) uploaded to studio cloud.<br />` : ''}
              Routing to Tridimensional Creation's Guwahati studio desk on WhatsApp. Our 3D sculpting artists will review your specifications within 24 hours.
            `;
          }

          quoteForm.reset();
          quoteFileUpload.clear();

          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = originalText;
          }
        });
      }
    } catch (err) {
      console.error('Error loading product details:', err);
    }
  }

  /**
   * 07. CONTACT & STUDIO APPOINTMENT FORM (For contact.html)
   */
  function initContactForm() {
    const contactForm = document.getElementById('studio-inquiry-form');
    if (!contactForm) return;

    const contactFileUpload = initCustomerFileUpload({
      dropzoneId: 'contact-file-dropzone',
      inputId: 'contact-file',
      labelId: 'contact-file-label',
      previewId: 'contact-file-preview',
      defaultLabelText: 'Attach a Reference Photo, Sketch, or Design File'
    });

    contactForm.addEventListener('submit', async function (e) {
      e.preventDefault();

      const submitBtn = contactForm.querySelector('button[type="submit"]');
      const originalBtnText = submitBtn ? submitBtn.textContent : 'Submit';
      const feedback = document.getElementById('contact-feedback');

      const showContactError = (title, message) => {
        if (!feedback) return;
        feedback.style.display = 'block';
        feedback.style.backgroundColor = '#FDF2F2';
        feedback.style.color = '#991B1B';
        feedback.style.border = '1px solid #F5C2C7';
        feedback.style.padding = '1rem';
        feedback.style.marginTop = '1rem';
        feedback.innerHTML = `<strong>${escapeHtmlText(title)}</strong><br />${escapeHtmlText(message)}`;
      };

      const form = e.currentTarget || contactForm;
      const name = readFormField(form, 'contact-name', 'name');
      const email = readFormField(form, 'contact-email', 'email');
      const phone = readFormField(form, 'contact-phone', 'phone');
      const inquiryType = readFormField(form, 'contact-type', 'type') || 'General Inquiry';
      const apptDate = readFormField(form, 'contact-date', 'date');
      const brief = readFormField(form, 'contact-brief', 'brief');
      const widthVal = readFormField(form, 'contact-width', 'width');
      const heightVal = readFormField(form, 'contact-height', 'height');
      const thkVal = readFormField(form, 'contact-thickness', 'thickness');

      // Validate required fields before uploading any attachment so no orphan file is stored
      const missingFields = [];
      if (!name) missingFields.push('Full Name / Company Name');
      if (!phone && !email) missingFields.push('WhatsApp Number or Email Address');
      if (!brief) missingFields.push('Project Brief');
      if (missingFields.length > 0) {
        showContactError(
          'Missing Required Details',
          `Please fill in the required fields before submitting: ${missingFields.join(', ')}.`
        );
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Uploading & Logging...';
      }

      let uploadedFileUrl = '';
      let uploadedFileName = '';
      const attachedFile = contactFileUpload.getSelectedFile();

      // Upload file to dedicated 'customer-uploads' bucket only if a file is attached
      if (attachedFile) {
        const uploadResult = await uploadCustomerFile(attachedFile);
        if (!uploadResult?.success || !uploadResult.publicUrl) {
          showContactError(
            'File Upload Failed',
            `Could not upload "${attachedFile.name}" (${uploadResult?.error || 'storage error'}). Please try again or click Remove to submit without an attachment.`
          );
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = originalBtnText;
          }
          return;
        }
        uploadedFileUrl = uploadResult.publicUrl;
        uploadedFileName = uploadResult.originalName || attachedFile.name;
      }

      const inquiryPayload = {
        is_contact_form: true,
        inquiry_source: contactForm.getAttribute('data-inquiry-source') || 'Order / Inquiry',
        client_name: name,
        client_email: email,
        client_phone: phone,
        preferred_date: apptDate || null,
        service_type: inquiryType,
        project_notes: brief,
        width_x: widthVal || null,
        height_y: heightVal || null,
        thickness_z: thkVal || null,
        reference_file_url: uploadedFileUrl || null,
        reference_file_name: uploadedFileName || null
      };

      const insertResult = await insertCustomerInquiry(inquiryPayload);

      if (!insertResult || !insertResult.ok || !insertResult.row) {
        showContactError(
          insertResult?.validationError ? 'Missing Required Details' : 'Submission Failed',
          insertResult?.validationError
            ? insertResult.error
            : `We could not save your inquiry to our studio database${insertResult?.error ? ` (${insertResult.error})` : ''}. Please check your details and try again.`
        );

        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = originalBtnText;
        }
        return;
      }

      // Only after database insert succeeds: open WhatsApp and show green confirmation banner
      const fullMessage = [
        `*TRIDIMENSIONAL CREATION — STUDIO CONSULTATION INQUIRY*`,
        ``,
        `*Client:* ${name}`,
        `*Contact:* ${phone} | ${email}`,
        `*Nature of Inquiry:* ${inquiryType}`,
        `*Preferred Consultation Date:* ${apptDate || 'Flexible'}`,
        ``,
        `*Project Details:*`,
        `${brief}`,
        uploadedFileUrl ? `\n*Reference File Attached:*\n${uploadedFileUrl}` : ``,
        ``,
        `— Sent from tridimensional.in contact desk`
      ].filter(Boolean).join('\n');

      const waUrl = `https://wa.me/${STUDIO_WHATSAPP_NUMBER}?text=${encodeURIComponent(fullMessage)}`;
      window.open(waUrl, '_blank');

      if (feedback) {
        feedback.style.display = 'block';
        feedback.style.backgroundColor = '#f4fbf6';
        feedback.style.color = '#1b5e20';
        feedback.style.border = '1px solid #c8e6c9';
        feedback.style.padding = '1rem';
        feedback.style.marginTop = '1rem';
        feedback.innerHTML = `
          <strong>Inquiry Received!</strong><br />
          ${uploadedFileUrl ? `Reference file (${escapeHtmlText(uploadedFileName)}) uploaded to studio cloud.<br />` : ''}
          Thank you, ${escapeHtmlText(name)}. Your project request has been logged in our studio database. Our engineering and digital sculpting team will review your specifications within 24 hours.
        `;
      }

      contactForm.reset();
      contactFileUpload.clear();

      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalBtnText;
      }
    });
  }

  /**
   * 08. HOME PAGE ASSETS INTEGRATION (For index.html)
   * Fetches `page_assets` where `page_name = 'home'` and `section_name = 'home-marquee'`
   * Builds GPU-friendly slides duplicated cleanly for zero-stutter infinite marquee looping.
   */
  function renderMarqueeSlides(marqueeTrack, items, sourceTag) {
    const validItems = (items || []).filter((item) => item && item.image_url);
    if (validItems.length === 0) return;

    // Ensure Set A is wide enough to fill wide viewports before duplicating into Set B
    const minBaseCount = 6;
    const baseSlides = [];
    while (baseSlides.length < minBaseCount) {
      for (let i = 0; i < validItems.length; i++) {
        baseSlides.push(validItems[i]);
        if (baseSlides.length >= minBaseCount && i === validItems.length - 1) break;
      }
      if (validItems.length >= minBaseCount) break;
    }

    const createSlideElement = (item, isDuplicate) => {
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
      img.draggable = false;

      img.onerror = () => {
        img.onerror = null;
        img.src = '/Images/cnc-leaf-petals-door-grill.jpg';
      };

      slide.appendChild(img);
      return slide;
    };

    // Build both Set A and Set B off-DOM to avoid incremental layout reflows
    const fragment = document.createDocumentFragment();
    baseSlides.forEach((item) => fragment.appendChild(createSlideElement(item, false)));
    baseSlides.forEach((item) => fragment.appendChild(createSlideElement(item, true)));

    // Pre-decode initial images before atomic swap to prevent visual pop-in
    const preloadPromises = validItems.slice(0, 6).map((item) => {
      const preloader = new Image();
      preloader.src = item.image_url;
      if (typeof preloader.decode === 'function') {
        return preloader.decode().catch(() => {});
      }
      return Promise.resolve();
    });

    const timeoutPromise = new Promise((resolve) => setTimeout(resolve, 600));

    Promise.race([Promise.allSettled(preloadPromises), timeoutPromise]).then(() => {
      requestAnimationFrame(() => {
        marqueeTrack.innerHTML = '';
        marqueeTrack.appendChild(fragment);
        marqueeTrack.dataset.marqueeSource = sourceTag;
        if (typeof marqueeTrack._refreshCarouselMetrics === 'function') {
          marqueeTrack._refreshCarouselMetrics();
        }
      });
    });
  }

  function applyPreviewImageToSlot(container, imageUrl, title) {
    if (!container || !imageUrl) return;

    if (container.tagName === 'IMG') {
      const siblingSvg = container.parentElement ? container.parentElement.querySelector(':scope > svg') : null;
      container.onload = () => {
        container.style.display = 'block';
        if (siblingSvg) {
          siblingSvg.style.display = 'none';
        }
      };
      container.onerror = () => {
        container.onerror = null;
        if (siblingSvg) {
          container.style.display = 'none';
          siblingSvg.style.display = '';
        }
      };
      if (title) container.alt = title;
      container.src = imageUrl;
      container.style.display = 'block';
      container.dataset.assetLoaded = 'true';
      if (container.complete && container.naturalWidth > 0 && siblingSvg) {
        siblingSvg.style.display = 'none';
      }
      return;
    }

    const nestedImg = container.querySelector(':scope > img[data-asset-section]');
    if (nestedImg) {
      applyPreviewImageToSlot(nestedImg, imageUrl, title);
      return;
    }

    const img = document.createElement('img');
    img.src = imageUrl;
    img.alt = title || 'Tridimensional Creation Studio Visual';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'cover';
    img.style.display = 'block';

    container.style.padding = '0';
    container.innerHTML = '';
    container.appendChild(img);
    container.dataset.assetLoaded = 'true';
  }

  function applyPageAssetsToMatchingSlots(assets) {
    if (!Array.isArray(assets) || assets.length === 0) return;
    const slotElements = document.querySelectorAll('[data-asset-section]');
    slotElements.forEach((el) => {
      const sectionKey = (el.getAttribute('data-asset-section') || '').trim();
      if (!sectionKey) return;
      const match = assets.find((item) => item && item.section_name === sectionKey && item.image_url);
      if (match?.image_url) {
        applyPreviewImageToSlot(el, match.image_url, match.title);
      }
    });
  }

  async function initHomePageAssets() {
    const marqueeTrack =
      document.querySelector('.infinite-marquee-section .marquee-track') ||
      document.querySelector('.marquee-viewport .marquee-track');
    const applicationsSection = document.getElementById('applications');

    if (!marqueeTrack && !applicationsSection) return;

    try {
      const [pageAssetsRes, portfolioItems] = await Promise.all([
        queryTableWithFallback(
          'page_assets',
          (client) =>
            client
              .from('page_assets')
              .select('id,page_name,section_name,title,image_url,sort_order,updated_at')
              .eq('page_name', 'home')
              .order('updated_at', { ascending: false }),
          'select=id,page_name,section_name,title,image_url,sort_order,updated_at&page_name=eq.home&order=updated_at.desc'
        ),
        applicationsSection
          ? fetchPortfolioGalleries()
          : Promise.resolve([])
      ]);

      const pageAssets = !pageAssetsRes.error && Array.isArray(pageAssetsRes.data) ? pageAssetsRes.data : [];
      let catalogItems = [];

      if (marqueeTrack) {
        const marqueeAssets = pageAssets.filter((item) => item.section_name === 'home-marquee' && item.image_url);
        if (marqueeAssets.length > 0) {
          renderMarqueeSlides(marqueeTrack, marqueeAssets, 'page_assets');
          console.log(`Populated ${marqueeAssets.length} custom home marquee slides from Supabase page_assets.`);
        }
      }

      applyPageAssetsToMatchingSlots(pageAssets);

      if (applicationsSection) {
        const slotSelectors = [
          {
            section: 'home-app-decor',
            subGallery: 'decor',
            keywords: ['decor', 'jali', 'clock', 'wall', 'mirror', 'mural'],
            order: 1,
            selector: '#applications a[href="gallery-decor.html"] .product-card > div:first-child'
          },
          {
            section: 'home-app-furniture',
            subGallery: 'furniture',
            keywords: ['furniture', 'wood', 'door', 'fluted', 'cabinet', 'table', '3d cnc'],
            order: 2,
            selector: '#applications a[href="gallery-furniture.html"] .product-card > div:first-child'
          },
          {
            section: 'home-app-retail',
            subGallery: 'retail',
            keywords: ['retail', 'commercial', 'signage', 'display', 'brand', '2d cnc'],
            order: 3,
            selector: '#applications a[href="gallery-retail.html"] .product-card > div:first-child'
          },
          {
            section: 'home-app-art',
            subGallery: 'art',
            keywords: ['art', 'figurine', 'sculpt', 'resin', 'deity', 'bust', '3d print'],
            order: 4,
            selector: '#applications a[href="gallery-art.html"] .product-card > div:first-child'
          }
        ];

        const genericAppAssets = pageAssets.filter((item) => item.section_name === 'home-applications' && item.image_url);
        const matchesKeywords = (record, keywords) => {
          const text = `${record.category || ''} ${record.title || ''} ${record.slug || ''}`.toLowerCase();
          return keywords.some((kw) => text.includes(kw));
        };

        const missingSlots = [];
        slotSelectors.forEach((slot, idx) => {
          const directMatch = pageAssets.find((item) => item.section_name === slot.section && item.image_url);
          const orderMatch =
            genericAppAssets.find((item) => Number(item.sort_order) === slot.order) ||
            genericAppAssets[idx];
          const portfolioMatch =
            portfolioItems.find((item) => item.image_url && item.sub_gallery === slot.subGallery) ||
            portfolioItems.find((item) => item.image_url && matchesKeywords(item, slot.keywords));

          const chosen = directMatch || orderMatch || portfolioMatch;

          if (chosen?.image_url) {
            const container =
              document.querySelector(`[data-asset-section="${slot.section}"]`) ||
              document.querySelector(slot.selector);
            applyPreviewImageToSlot(container, chosen.image_url, chosen.title);
          } else {
            missingSlots.push(slot);
          }
        });

        // Only query catalog_capabilities if any application card still needs a fallback image
        if (missingSlots.length > 0) {
          const catalogRes = await queryTableWithFallback(
            'catalog_capabilities',
            (client) =>
              client
                .from('catalog_capabilities')
                .select('id,category,title,slug,image_url,created_at')
                .order('created_at', { ascending: false }),
            'select=id,category,title,slug,image_url,created_at&order=created_at.desc'
          );
          catalogItems = !catalogRes.error && Array.isArray(catalogRes.data) ? catalogRes.data : [];
          missingSlots.forEach((slot) => {
            const catalogMatch = catalogItems.find(
              (item) => item.image_url && /^https?:\/\//i.test(item.image_url) && matchesKeywords(item, slot.keywords)
            );
            if (catalogMatch?.image_url) {
              const container =
                document.querySelector(`[data-asset-section="${slot.section}"]`) ||
                document.querySelector(slot.selector);
              applyPreviewImageToSlot(container, catalogMatch.image_url, catalogMatch.title);
            }
          });
        }
      }
    } catch (err) {
      console.warn('Home page assets note:', err);
    }
  }

  /**
   * 09. ABOUT PAGE ASSETS INTEGRATION (For about.html)
   * Fetches `page_assets` where `page_name = 'about'` and applies `image_url` to
   * About page visuals (`foundation-story`, `about-hero`, and any matching `[data-asset-section]`).
   */
  async function initAboutPageAssets() {
    const foundationImg =
      document.querySelector('[data-asset-section="foundation-story"]') ||
      document.querySelector('.foundation-img');
    const explicitHeroSlot = document.querySelector('[data-asset-section="about-hero"]');
    const originSection = document.getElementById('origin');
    if (!foundationImg && !explicitHeroSlot && !originSection) return;

    try {
      const { data, error } = await queryTableWithFallback(
        'page_assets',
        (client) =>
          client
            .from('page_assets')
            .select('*')
            .eq('page_name', 'about')
            .order('updated_at', { ascending: false }),
        'select=*&page_name=eq.about&order=updated_at.desc'
      );

      if (error || !data || data.length === 0) return;

      applyPageAssetsToMatchingSlots(data);

      const foundationAsset = data.find((item) => item.section_name === 'foundation-story' && item.image_url);
      if (foundationImg && foundationAsset?.image_url) {
        applyPreviewImageToSlot(
          foundationImg,
          foundationAsset.image_url,
          foundationAsset.title || 'Tridimensional Creation Studio'
        );
        console.log('Updated foundation-story image from Supabase page_assets.');
      }

      const heroAsset = data.find((item) => item.section_name === 'about-hero' && item.image_url);
      if (heroAsset?.image_url) {
        const heroBgLayer = document.querySelector('.section-hero .grid-2 > div:nth-child(2) > div:first-child');
        const targetHero = explicitHeroSlot || heroBgLayer;
        if (targetHero) {
          applyPreviewImageToSlot(targetHero, heroAsset.image_url, heroAsset.title);
          console.log('Updated about-hero visual from Supabase page_assets.');
        }
      }
    } catch (err) {
      console.warn('About page asset note:', err);
    }
  }

  /**
   * 10. UNIVERSAL [data-asset-section] HYDRATION
   * Ensures any remaining [data-asset-section] slot on any page is populated from `page_assets`
   * even if its `page_name` differs or it resides outside home/about sections.
   */
  async function initRemainingDataAssetSlots() {
    const allSlots = Array.from(document.querySelectorAll('[data-asset-section]'));
    if (allSlots.length === 0) return;

    const unloadedSlots = allSlots.filter((el) => el.dataset.assetLoaded !== 'true');
    if (unloadedSlots.length === 0) return;

    try {
      const { data, error } = await queryTableWithFallback(
        'page_assets',
        (client) =>
          client
            .from('page_assets')
            .select('*')
            .order('updated_at', { ascending: false }),
        'select=*&order=updated_at.desc'
      );

      if (error || !Array.isArray(data) || data.length === 0) return;

      unloadedSlots.forEach((el) => {
        if (el.dataset.assetLoaded === 'true') return;
        const sectionKey = (el.getAttribute('data-asset-section') || '').trim();
        if (!sectionKey) return;
        const match = data.find((item) => item && item.section_name === sectionKey && item.image_url);
        if (match?.image_url) {
          applyPreviewImageToSlot(el, match.image_url, match.title);
        }
      });
    } catch (err) {
      console.warn('Universal data-asset-section hydration note:', err);
    }
  }

  /**
   * 10. GALLERY DATA CACHE, STREAMLINED FETCHER & MASONRY COLUMN-DISTRIBUTION LAYOUT
   * Shares one deduplicated portfolio_galleries query with in-memory + sessionStorage
   * caching across index.html and all 5 gallery pages, renders an immediate loading state,
   * and distributes cards side-by-side first then shortest-column with batched reads/writes.
   */
  const GALLERY_MASONRY_GAP = 24;
  const PORTFOLIO_CACHE_KEY = 'tridimensional_portfolio_galleries_v1';
  const PORTFOLIO_CACHE_TTL_MS = 2 * 60 * 1000;
  const PORTFOLIO_SELECT_COLS = 'id,category,sub_gallery,title,caption,specs_chip,image_url,created_at';

  let portfolioMemoryCache = null;
  let portfolioMemoryFetchedAt = 0;
  let portfolioInFlightPromise = null;

  const GALLERY_FALLBACK_RECORDS = [
    {
      id: 'fb-1',
      category: 'Home Decor',
      sub_gallery: 'decor',
      title: 'Geometric Statement Wall Clock',
      caption: 'Precision CNC pocketing with contrasting acrylic inlay markers and moisture-cured satin lacquer on solid wood.',
      specs_chip: 'Substrate: Solid Wood + Acrylic Inlay • Diameter: 32"',
      image_url: 'https://images.unsplash.com/photo-1563861826100-9cb868fdbe1c?auto=format&fit=crop&w=800&q=80'
    },
    {
      id: 'fb-2',
      category: 'Home Decor',
      sub_gallery: 'decor',
      title: 'Architectural HDHMR Jali Partition',
      caption: 'Zero-burr cut-through fretwork with radiant floral geometry, factory pre-primed in PU matte white.',
      specs_chip: 'Substrate: 18mm HDHMR • Height: 8ft',
      image_url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80'
    },
    {
      id: 'fb-3',
      category: 'Furniture & Woodworking',
      sub_gallery: 'furniture',
      title: 'Parametric Acoustic Fluted Console Table',
      caption: 'Sculpted wave contouring machined from engineered plywood layers with integrated concealed cable runs.',
      specs_chip: 'Engineered Plywood • Clear Matte Polyurethane',
      image_url: 'https://images.unsplash.com/photo-1538688525198-9b88f6f53126?auto=format&fit=crop&w=800&q=80'
    },
    {
      id: 'fb-4',
      category: 'Furniture & Woodworking',
      sub_gallery: 'furniture',
      title: 'Carved Solid Wood Main Entrance Shutter',
      caption: '3D high-relief door panel sculpted with traditional ethnic iconography and moisture-resistant exterior coating.',
      specs_chip: 'Solid Wood • Thickness: 45mm',
      image_url: 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=800&q=80'
    },
    {
      id: 'fb-5',
      category: 'Retail & Event Displays',
      sub_gallery: 'retail',
      title: 'Precision 3D Backlit Corporate Reception Logo',
      caption: 'Multi-tiered dimensional sign machined from ACP and acrylic with diffused 3000K LED halo lighting.',
      specs_chip: 'Acrylic + ACP • Backlit Signage',
      image_url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=800&q=80'
    },
    {
      id: 'fb-6',
      category: 'Figurines & Art',
      sub_gallery: 'art',
      title: 'High-Precision 8K Resin Sacred Deity Murti',
      caption: 'Finely sculpted in high-detail resin and hand-finished with an antique bronze patina.',
      specs_chip: '8K Photopolymer Resin • Height: 12"',
      image_url: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?auto=format&fit=crop&w=800&q=80'
    }
  ];

  function readPortfolioSessionCache() {
    if (Array.isArray(portfolioMemoryCache) && portfolioMemoryCache.length > 0) {
      return {
        data: portfolioMemoryCache,
        isFresh: Date.now() - portfolioMemoryFetchedAt < PORTFOLIO_CACHE_TTL_MS
      };
    }
    try {
      const raw = window.sessionStorage ? window.sessionStorage.getItem(PORTFOLIO_CACHE_KEY) : null;
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.data) && parsed.data.length > 0) {
        portfolioMemoryCache = parsed.data;
        portfolioMemoryFetchedAt = Number(parsed.ts) || 0;
        return {
          data: parsed.data,
          isFresh: Date.now() - portfolioMemoryFetchedAt < PORTFOLIO_CACHE_TTL_MS
        };
      }
    } catch (_err) {
      // Ignore storage access errors in restricted browsing modes
    }
    return null;
  }

  function writePortfolioSessionCache(records) {
    if (!Array.isArray(records) || records.length === 0) return;
    portfolioMemoryCache = records;
    portfolioMemoryFetchedAt = Date.now();
    try {
      if (window.sessionStorage) {
        window.sessionStorage.setItem(
          PORTFOLIO_CACHE_KEY,
          JSON.stringify({ ts: portfolioMemoryFetchedAt, data: records })
        );
      }
    } catch (_err) {
      // Ignore storage quota or private mode errors
    }
  }

  async function fetchPortfolioGalleries(options = {}) {
    const forceRefresh = Boolean(options.forceRefresh);
    const cached = readPortfolioSessionCache();
    if (!forceRefresh && cached && cached.isFresh) {
      return cached.data;
    }

    if (portfolioInFlightPromise) {
      return portfolioInFlightPromise;
    }

    portfolioInFlightPromise = (async () => {
      try {
        // Single streamlined query via direct REST fetch (avoids waiting for SDK boot)
        const restRes = await fetchSupabaseRest(
          'portfolio_galleries',
          `select=${PORTFOLIO_SELECT_COLS}&order=created_at.desc`
        );

        if (!restRes.error && Array.isArray(restRes.data)) {
          if (restRes.data.length > 0) {
            writePortfolioSessionCache(restRes.data);
          }
          return restRes.data;
        }

        // Only retry via SDK if REST failed (do not cascade into nonexistent tables)
        const client = getSupabaseClient();
        if (client) {
          const { data, error } = await client
            .from('portfolio_galleries')
            .select(PORTFOLIO_SELECT_COLS)
            .order('created_at', { ascending: false });
          if (!error && Array.isArray(data)) {
            if (data.length > 0) {
              writePortfolioSessionCache(data);
            }
            return data;
          }
        }

        return cached ? cached.data : [];
      } catch (_err) {
        return cached ? cached.data : [];
      } finally {
        portfolioInFlightPromise = null;
      }
    })();

    return portfolioInFlightPromise;
  }

  function normalizeGalleryCategory(cat) {
    if (!cat) return '';
    const lower = String(cat).toLowerCase();
    if (lower.includes('decor')) return 'decor';
    if (lower.includes('furnit') || lower.includes('wood')) return 'furniture';
    if (lower.includes('retail') || lower.includes('display')) return 'retail';
    if (lower.includes('art') || lower.includes('figurin') || lower.includes('resin') || lower.includes('sculpt')) return 'art';
    if (lower.includes('cnc')) return 'cnc';
    return lower;
  }

  function detectCurrentSubGalleryPage() {
    const path = window.location.pathname.toLowerCase();
    if (path.includes('gallery-decor')) return 'decor';
    if (path.includes('gallery-furniture')) return 'furniture';
    if (path.includes('gallery-retail')) return 'retail';
    if (path.includes('gallery-art')) return 'art';
    return null;
  }

  function getGalleryRecordsSignature(records) {
    return (records || [])
      .map((r) => `${r.id || ''}|${r.image_url || ''}|${r.title || ''}|${r.category || ''}|${r.sub_gallery || ''}`)
      .join(';;');
  }

  function getGalleryColumnCount() {
    if (window.innerWidth >= 1024) return 3;
    if (window.innerWidth >= 640) return 2;
    return 1;
  }

  function scheduleGalleryMasonryRebalance(container, delayMs = 0) {
    if (!container) return;
    if (delayMs > 0) {
      if (container._masonryTimerId) {
        clearTimeout(container._masonryTimerId);
      }
      container._masonryTimerId = setTimeout(() => {
        container._masonryTimerId = null;
        scheduleGalleryMasonryRebalance(container, 0);
      }, delayMs);
      return;
    }

    if (container._masonryRafId) {
      cancelAnimationFrame(container._masonryRafId);
    }
    container._masonryRafId = requestAnimationFrame(() => {
      container._masonryRafId = null;
      layoutGalleryMasonry(container);
    });
  }

  function bindGalleryMasonryImages(container, items) {
    items.forEach((item) => {
      const images = item.querySelectorAll('img');
      images.forEach((img) => {
        if (img.dataset.masonryBound === 'true') return;
        img.dataset.masonryBound = 'true';
        if (!img.complete) {
          const onSettle = () => scheduleGalleryMasonryRebalance(container, 35);
          img.addEventListener('load', onSettle, { once: true });
          img.addEventListener('error', onSettle, { once: true });
        }
      });
    });
  }

  function layoutGalleryMasonry(container, itemsOverride) {
    if (!container) return;

    let items;
    const isFreshRender = Array.isArray(itemsOverride);
    if (isFreshRender) {
      items = itemsOverride.filter(Boolean);
      container._masonryItems = items.slice();
    } else if (Array.isArray(container._masonryItems) && container._masonryItems.length > 0) {
      items = container._masonryItems.filter((el) => el && container.contains(el));
      if (items.length === 0) {
        items = Array.from(container.querySelectorAll('.gallery-item'));
        container._masonryItems = items.slice();
      }
    } else {
      items = Array.from(container.querySelectorAll('.gallery-item'));
      container._masonryItems = items.slice();
    }

    const visibleItems = items.filter((item) => item.style.display !== 'none');
    if (visibleItems.length === 0) return;

    const colCount = getGalleryColumnCount();
    const existingCols = Array.from(container.children).filter(
      (child) => child.classList && child.classList.contains('gallery-masonry-col')
    );

    // Fresh mount or column count change: build all columns off-DOM in ONE write
    // (zero forced synchronous layout reads inside the mount loop), then schedule one rebalance.
    if (isFreshRender || existingCols.length !== colCount) {
      const cols = [];
      const frag = document.createDocumentFragment();
      for (let c = 0; c < colCount; c += 1) {
        const col = document.createElement('div');
        col.className = 'gallery-masonry-col';
        cols.push(col);
        frag.appendChild(col);
      }

      visibleItems.forEach((item, index) => {
        const targetCol = index < colCount ? index : index % colCount;
        cols[targetCol].appendChild(item);
      });

      container.innerHTML = '';
      container.appendChild(frag);
      container._masonryColCount = colCount;

      bindGalleryMasonryImages(container, visibleItems);
      if (visibleItems.length > colCount) {
        scheduleGalleryMasonryRebalance(container, 0);
      }
      return;
    }

    // Batched READ phase: read all rendered heights in one pass before any DOM writes.
    const heights = visibleItems.map((item) => item.offsetHeight || 0);

    // Pure JS shortest-column calculation (first N cards always stay side-by-side in Columns 1..N).
    const colHeights = new Array(colCount).fill(0);
    const assignments = Array.from({ length: colCount }, () => []);

    visibleItems.forEach((item, index) => {
      let targetCol = 0;
      if (index < colCount) {
        targetCol = index;
      } else {
        let shortestHeight = colHeights[0];
        for (let c = 1; c < colCount; c += 1) {
          if (colHeights[c] < shortestHeight) {
            shortestHeight = colHeights[c];
            targetCol = c;
          }
        }
      }
      assignments[targetCol].push(item);
      colHeights[targetCol] += heights[index] + GALLERY_MASONRY_GAP;
    });

    // Skip DOM updates completely if every card is already in its optimal column and slot.
    let alreadyBalanced = true;
    for (let c = 0; c < colCount; c += 1) {
      const currentChildren = existingCols[c].children;
      if (currentChildren.length !== assignments[c].length) {
        alreadyBalanced = false;
        break;
      }
      for (let j = 0; j < assignments[c].length; j += 1) {
        if (currentChildren[j] !== assignments[c][j]) {
          alreadyBalanced = false;
          break;
        }
      }
      if (!alreadyBalanced) break;
    }

    // Batched WRITE phase: move nodes only when column balance actually changed.
    if (!alreadyBalanced) {
      for (let c = 0; c < colCount; c += 1) {
        const col = existingCols[c];
        assignments[c].forEach((item) => {
          col.appendChild(item);
        });
      }
    }

    bindGalleryMasonryImages(container, visibleItems);
  }

  function renderGalleryLoadingSkeleton(container) {
    if (!container) return;
    container.setAttribute('aria-busy', 'true');
    container._masonryItems = [];
    container._masonryColCount = 0;
    container.innerHTML = `
      <div class="gallery-skeleton-card" aria-hidden="true">
        <div class="gallery-skeleton-media"></div>
        <div class="gallery-skeleton-body">
          <div class="gallery-skeleton-line gallery-skeleton-line-title"></div>
          <div class="gallery-skeleton-line"></div>
          <div class="gallery-skeleton-line gallery-skeleton-line-short"></div>
        </div>
      </div>
      <div class="gallery-skeleton-card" aria-hidden="true">
        <div class="gallery-skeleton-media gallery-skeleton-media-tall"></div>
        <div class="gallery-skeleton-body">
          <div class="gallery-skeleton-line gallery-skeleton-line-title"></div>
          <div class="gallery-skeleton-line"></div>
          <div class="gallery-skeleton-line gallery-skeleton-line-short"></div>
        </div>
      </div>
      <div class="gallery-skeleton-card" aria-hidden="true">
        <div class="gallery-skeleton-media"></div>
        <div class="gallery-skeleton-body">
          <div class="gallery-skeleton-line gallery-skeleton-line-title"></div>
          <div class="gallery-skeleton-line"></div>
          <div class="gallery-skeleton-line gallery-skeleton-line-short"></div>
        </div>
      </div>
    `;
  }

  function renderGalleryRecords(container, records) {
    if (!container) return;
    container.removeAttribute('aria-busy');
    container._masonryItems = [];
    container._masonryColCount = 0;

    if (!records || records.length === 0) {
      container.innerHTML = '';
      const emptyState = document.createElement('div');
      emptyState.className = 'gallery-empty-state';
      emptyState.innerHTML = `
        <p style="font-family: 'Montserrat', sans-serif; font-size: 1rem; margin-bottom: 0.5rem; font-weight: 600;">
          No portfolio items found in this discipline.
        </p>
        <p style="font-size: 0.85rem; opacity: 0.8;">
          New physical commissions are continuously uploaded via the Studio Admin Desk.
        </p>
      `;
      container.appendChild(emptyState);
      return;
    }

    const cardElements = records.map((record, idx) => {
      const categoryName = record.category || 'Custom Fabrication';
      const titleText = record.title || 'Atelier Commission';
      const imageUrl =
        record.image_url ||
        'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80';
      const normCat = normalizeGalleryCategory(categoryName);

      const cardEl = document.createElement('article');
      cardEl.className = 'gallery-item';
      cardEl.dataset.category = normCat;
      cardEl.dataset.subGallery = record.sub_gallery || 'all';

      const imgWrap = document.createElement('div');
      imgWrap.className = 'gallery-image-wrap';

      const img = document.createElement('img');
      img.src = imageUrl;
      img.alt = titleText;
      img.decoding = 'async';
      // Keep the first visible row eager for fast first paint; lazy-load below-the-fold cards
      if (idx < 3) {
        img.loading = 'eager';
        try {
          img.fetchPriority = 'high';
        } catch (_err) {
          // Ignore if fetchPriority is unsupported
        }
      } else {
        img.loading = 'lazy';
      }
      img.onerror = () => {
        img.onerror = null;
        img.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80';
      };

      imgWrap.appendChild(img);
      cardEl.appendChild(imgWrap);

      const infoWrap = document.createElement('div');
      infoWrap.className = 'gallery-info';

      const titleEl = document.createElement('h3');
      titleEl.className = 'gallery-title';
      titleEl.textContent = titleText;
      infoWrap.appendChild(titleEl);

      if (record.caption) {
        const captionEl = document.createElement('p');
        captionEl.className = 'gallery-caption';
        captionEl.textContent = record.caption;
        infoWrap.appendChild(captionEl);
      }

      if (record.specs_chip) {
        const chipEl = document.createElement('div');
        chipEl.className = 'gallery-specs-chip';
        const chipSpan = document.createElement('span');
        chipSpan.textContent = record.specs_chip;
        chipEl.appendChild(chipSpan);
        infoWrap.appendChild(chipEl);
      }

      cardEl.appendChild(infoWrap);
      return cardEl;
    });

    layoutGalleryMasonry(container, cardElements);
  }

  function initGalleryMasonry() {
    const galleryGrid = document.querySelector('.gallery-grid');
    if (!galleryGrid) return;

    // Smart resize handler: ignores vertical-only mobile address bar resizes
    if (!window._galleryResizeBound) {
      window._galleryResizeBound = true;
      let lastWidth = window.innerWidth;
      let lastCols = getGalleryColumnCount();
      let resizeTimer = null;

      window.addEventListener(
        'resize',
        () => {
          const currentWidth = window.innerWidth;
          if (currentWidth === lastWidth) return;

          if (resizeTimer) clearTimeout(resizeTimer);
          resizeTimer = setTimeout(() => {
            const nextWidth = window.innerWidth;
            const nextCols = getGalleryColumnCount();
            const widthDelta = Math.abs(nextWidth - lastWidth);
            if (nextCols !== lastCols || widthDelta > 24) {
              lastWidth = nextWidth;
              lastCols = nextCols;
              document.querySelectorAll('.gallery-grid').forEach((grid) => {
                layoutGalleryMasonry(grid);
              });
            }
          }, 150);
        },
        { passive: true }
      );

      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
          document.querySelectorAll('.gallery-grid').forEach((grid) => {
            scheduleGalleryMasonryRebalance(grid, 0);
          });
        });
      }
    }

    // Unified single-query gallery hydration with instant cache render + background sync
    if (galleryGrid.dataset.galleryPageInit === 'true') return;
    galleryGrid.dataset.galleryPageInit = 'true';

    const tabButtons = document.querySelectorAll('.gallery-tab-btn');
    const pageTitle = document.getElementById('gallery-page-title');
    const pageDesc = document.getElementById('gallery-page-desc');

    const titleMap = {
      all: 'All Production Disciplines',
      decor: 'Custom Home Decor',
      furniture: 'Furniture & Woodworking',
      retail: 'Retail & Event Displays',
      art: 'Figurines & Art Sculptures'
    };

    const descMap = {
      all: 'A curated photographic collection of custom physical commissions fabricated at our Guwahati atelier, featuring precision CNC carving, textured wall relief claddings, and high-detail resin 3D printing.',
      decor: 'Bespoke clocks, carved pooja room backdrops, intricate jali partitions, nameplates, and sculptural interior statement pieces tailored to your exact floor plan.',
      furniture: 'Continuous wardrobe surface textures, carved main entrance door shutters, fluted cabinet panels, and organic parametric acoustic wave structures.',
      retail: '3D corporate reception backdrops, chiseled signage, branded retail pedestals, and experiential commercial event centerpieces.',
      art: 'High-precision resin deity murti figurines, lifelike memorial portrait busts, and intricate custom collectibles sculpted in detail by our studio artists.'
    };

    const subGalPage = detectCurrentSubGalleryPage();
    const urlParams = new URLSearchParams(window.location.search);
    let activeCategory = (subGalPage || urlParams.get('category') || 'all').toLowerCase().trim();
    let allPortfolioRecords = [];
    let renderedSignature = '';

    function filterByCategory(records, categoryKey) {
      const normalizedKey = (categoryKey || 'all').toLowerCase().trim();
      if (normalizedKey === 'all') return records;
      return records.filter((record) => {
        const itemNorm = normalizeGalleryCategory(record.category);
        const subGal = (record.sub_gallery || '').toLowerCase().trim();
        const rawLower = (record.category || '').toLowerCase();
        return (
          subGal === normalizedKey ||
          itemNorm === normalizedKey ||
          rawLower.includes(normalizedKey) ||
          (itemNorm && normalizedKey.includes(itemNorm))
        );
      });
    }

    function applyCategoryView(categoryKey, updateHeading) {
      activeCategory = (categoryKey || 'all').toLowerCase().trim();

      if (tabButtons && tabButtons.length > 0) {
        tabButtons.forEach((btn) => {
          const btnCat = (btn.dataset.category || btn.dataset.filter || '').toLowerCase().trim();
          btn.classList.toggle('active', btnCat === activeCategory);
        });
      }

      if (updateHeading) {
        if (titleMap[activeCategory] && pageTitle) {
          pageTitle.textContent = titleMap[activeCategory];
        }
        if (descMap[activeCategory] && pageDesc) {
          pageDesc.textContent = descMap[activeCategory];
        }
      }

      const filtered = filterByCategory(allPortfolioRecords, activeCategory);
      const nextSig = `${activeCategory}::${getGalleryRecordsSignature(filtered)}`;
      if (nextSig === renderedSignature) return;
      renderedSignature = nextSig;
      renderGalleryRecords(galleryGrid, filtered);
    }

    if (tabButtons && tabButtons.length > 0) {
      tabButtons.forEach((button) => {
        button.addEventListener('click', (e) => {
          e.preventDefault();
          const selected = button.dataset.category || button.dataset.filter || 'all';
          applyCategoryView(selected, true);
        });
      });
    }

    // 1. If session/memory cache already has live portfolio data, render immediately (0ms wait)
    const cached = readPortfolioSessionCache();
    if (cached && cached.data.length > 0) {
      allPortfolioRecords = cached.data;
      applyCategoryView(activeCategory, activeCategory !== 'all');
      if (cached.isFresh) return;
    } else if (!galleryGrid.querySelector('.gallery-skeleton-card')) {
      renderGalleryLoadingSkeleton(galleryGrid);
    }

    // 2. Single streamlined network fetch (or silent background refresh if cache was stale)
    fetchPortfolioGalleries({ forceRefresh: Boolean(cached && !cached.isFresh) }).then((fetched) => {
      const resolved = Array.isArray(fetched) && fetched.length > 0 ? fetched : GALLERY_FALLBACK_RECORDS;
      allPortfolioRecords = resolved;
      applyCategoryView(activeCategory, activeCategory !== 'all');
    });
  }

  /**
   * 11. INTERACTIVE HERO IMAGE CAROUSEL CONTROLLER (For index.html)
   * Provides smooth cursor-driven glide on pointer devices, free mouse drag,
   * native touch swipe on phones/tablets, and native trackpad/wheel horizontal scroll
   * with a single unified requestAnimationFrame loop and seamless infinite wrap.
   */
  function initHeroImageCarousel() {
    const section = document.querySelector('.infinite-marquee-section');
    if (!section) return;

    const viewport = section.querySelector('.marquee-viewport');
    const track = viewport ? viewport.querySelector('.marquee-track') : null;
    if (!viewport || !track) return;

    // Guard against duplicate initialization or overlapping loops
    if (viewport.dataset.carouselInitialized === 'true') return;
    viewport.dataset.carouselInitialized = 'true';

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const AUTO_DRIFT_SPEED = prefersReducedMotion ? 0 : 42;
    const CURSOR_MAX_SPEED = 320;
    const CURSOR_DEADZONE = 0.14;
    const MANUAL_SCROLL_RESUME_MS = 420;

    let halfWidth = 0;
    let virtualPos = 0;
    let lastAppliedScrollLeft = 0;
    let currentVelocity = AUTO_DRIFT_SPEED;
    let coastVelocity = 0;

    let isPointerHovering = false;
    let pointerNormX = 0;
    let isDragging = false;
    let didDragMove = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let pressedSlideImg = null;
    let activePointerId = null;
    let lastDragX = 0;
    let lastDragTime = 0;
    let dragVelocity = 0;
    let isTouching = false;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartScrollLeft = 0;
    let touchStartTime = 0;
    let touchMoved = false;
    let tappedSlideImg = null;
    let lastUserScrollTime = 0;
    let hasPositionedStart = false;
    let rafId = null;
    let lastFrameTime = performance.now();

    // Centered Image Preview Lightbox state and helpers
    const lightbox = document.getElementById('carousel-image-lightbox');
    const lightboxImg = document.getElementById('carousel-lightbox-image');
    const lightboxCloseBtn = document.getElementById('carousel-lightbox-close');
    let isLightboxOpen = false;
    let lightboxOpenedAt = 0;
    let prevBodyOverflow = '';
    let prevBodyPaddingRight = '';

    function resolvePreviewAlt(imgEl) {
      if (!imgEl) return 'Showcase Preview';
      const directAlt = (imgEl.getAttribute('alt') || '').trim();
      if (directAlt) return directAlt;
      const src = imgEl.currentSrc || imgEl.src || '';
      if (src) {
        const match = Array.from(track.querySelectorAll('.marquee-slide img')).find((candidate) => {
          const candidateSrc = candidate.currentSrc || candidate.src || '';
          const candidateAlt = (candidate.getAttribute('alt') || '').trim();
          return candidateSrc === src && candidateAlt.length > 0;
        });
        if (match) return match.getAttribute('alt').trim();
      }
      return 'Showcase Preview';
    }

    function openCarouselLightbox(imgEl) {
      if (!lightbox || !lightboxImg || !imgEl) return;
      const src = imgEl.currentSrc || imgEl.src;
      if (!src) return;

      lightboxImg.src = src;
      lightboxImg.alt = resolvePreviewAlt(imgEl);

      if (!isLightboxOpen) {
        const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
        prevBodyOverflow = document.body.style.overflow;
        prevBodyPaddingRight = document.body.style.paddingRight;
        document.body.style.overflow = 'hidden';
        if (scrollbarWidth > 0) {
          document.body.style.paddingRight = `${scrollbarWidth}px`;
        }
      }

      isLightboxOpen = true;
      lightboxOpenedAt = performance.now();
      isPointerHovering = false;
      coastVelocity = 0;
      currentVelocity = 0;

      lightbox.hidden = false;
      lightbox.setAttribute('aria-hidden', 'false');
      lightbox.classList.add('is-open');

      if (lightboxCloseBtn) {
        lightboxCloseBtn.focus({ preventScroll: true });
      }
    }

    function closeCarouselLightbox() {
      if (!lightbox || !isLightboxOpen) return;

      isLightboxOpen = false;
      lightbox.classList.remove('is-open');
      lightbox.setAttribute('aria-hidden', 'true');
      lightbox.hidden = true;

      if (lightboxImg) {
        lightboxImg.src = '';
        lightboxImg.alt = '';
      }

      document.body.style.overflow = prevBodyOverflow;
      document.body.style.paddingRight = prevBodyPaddingRight;
      lastFrameTime = performance.now();
      lastUserScrollTime = performance.now() - MANUAL_SCROLL_RESUME_MS;
    }

    if (lightbox && lightbox.dataset.lightboxBound !== 'true') {
      lightbox.dataset.lightboxBound = 'true';

      lightbox.addEventListener('click', (e) => {
        if (performance.now() - lightboxOpenedAt < 180) return;
        if (e.target === lightbox || e.target.classList.contains('carousel-lightbox-dialog')) {
          closeCarouselLightbox();
        }
      });

      if (lightboxCloseBtn) {
        lightboxCloseBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          closeCarouselLightbox();
        });
      }

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isLightboxOpen) {
          closeCarouselLightbox();
        }
      });
    }

    function getMaxScrollLeft() {
      return Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    }

    function applyScrollPosition(pos) {
      viewport.scrollLeft = pos;
      lastAppliedScrollLeft = viewport.scrollLeft;
    }

    function wrapVirtualPos(pos) {
      if (halfWidth <= 0) return Math.max(0, pos);
      const maxScroll = getMaxScrollLeft();
      if (maxScroll <= 0) return 0;

      let wrapped = pos;
      if (maxScroll >= halfWidth) {
        let guard = 0;
        while (wrapped >= maxScroll - 1 && guard < 4) {
          wrapped -= halfWidth;
          guard += 1;
        }
        guard = 0;
        while (wrapped <= 1 && guard < 4) {
          wrapped += halfWidth;
          guard += 1;
        }
        return Math.max(0, Math.min(maxScroll, wrapped));
      }

      // Fallback for ultrawide viewports where track halfWidth is narrower than viewport width
      if (wrapped >= maxScroll) {
        wrapped = wrapped % maxScroll;
      } else if (wrapped < 0) {
        wrapped = maxScroll + (wrapped % maxScroll);
      }
      return Math.max(0, Math.min(maxScroll, wrapped));
    }

    function disableSlideImageDrag() {
      track.querySelectorAll('img').forEach((img) => {
        img.draggable = false;
        if (img.dataset.carouselImgBound !== 'true') {
          img.dataset.carouselImgBound = 'true';
          if (!img.complete) {
            img.addEventListener('load', refreshMetrics, { once: true });
            img.addEventListener('error', refreshMetrics, { once: true });
          }
        }
      });
    }

    function refreshMetrics() {
      disableSlideImageDrag();
      const totalWidth = track.scrollWidth;
      const nextHalf = totalWidth > 0 ? totalWidth / 2 : 0;
      if (nextHalf <= 0) return;

      halfWidth = nextHalf;
      const maxScroll = getMaxScrollLeft();

      if (!hasPositionedStart) {
        hasPositionedStart = true;
        // Start at halfWidth (identical visually to slide 1) when room allows so
        // immediate leftward and rightward swipes both scroll freely without hitting 0.
        const initialPos = halfWidth <= maxScroll ? halfWidth : 0;
        virtualPos = initialPos;
        applyScrollPosition(virtualPos);
      } else {
        virtualPos = wrapVirtualPos(viewport.scrollLeft);
        applyScrollPosition(virtualPos);
      }
    }

    track._refreshCarouselMetrics = refreshMetrics;

    // Prevent native browser image drag ghost while dragging track
    viewport.addEventListener('dragstart', (e) => {
      e.preventDefault();
    });

    // Pointer hover and cursor-driven glide (mouse/pen only)
    function updatePointerPosition(e) {
      const rect = viewport.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawNorm = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNormX = Math.max(-1, Math.min(1, rawNorm));
    }

    viewport.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch' || isLightboxOpen) return;
      isPointerHovering = true;
      updatePointerPosition(e);
    });

    viewport.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || isLightboxOpen) return;
      isPointerHovering = true;
      updatePointerPosition(e);

      if (!isDragging || e.pointerId !== activePointerId) return;

      if (!didDragMove) {
        const movedX = Math.abs(e.clientX - dragStartX);
        const movedY = Math.abs(e.clientY - dragStartY);
        if (movedX <= 6 && movedY <= 6) return;
        didDragMove = true;
        viewport.classList.add('is-dragging');
        try {
          viewport.setPointerCapture(e.pointerId);
        } catch (_err) {
          // Ignore capture errors on synthetic events
        }
        lastDragX = e.clientX;
        lastDragTime = performance.now();
        return;
      }

      const now = performance.now();
      const dx = e.clientX - lastDragX;
      const dt = Math.max(0.004, (now - lastDragTime) / 1000);
      lastDragX = e.clientX;
      lastDragTime = now;

      if (Math.abs(dx) > 0) {
        const instantVel = -dx / dt;
        dragVelocity = dragVelocity * 0.45 + Math.max(-1400, Math.min(1400, instantVel)) * 0.55;
        virtualPos = wrapVirtualPos(virtualPos - dx);
        applyScrollPosition(virtualPos);
      }
    });

    viewport.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      isPointerHovering = false;
      if (isDragging && e.pointerId === activePointerId) {
        endMouseDrag(e, true);
      }
    });

    // Free click-and-drag for mouse/pen devices (clean clicks open image preview)
    viewport.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0 || isLightboxOpen) return;
      isDragging = true;
      didDragMove = false;
      activePointerId = e.pointerId;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      lastDragX = e.clientX;
      lastDragTime = performance.now();
      pressedSlideImg = e.target && e.target.closest ? e.target.closest('.marquee-slide img') : null;
      dragVelocity = 0;
      coastVelocity = 0;
      currentVelocity = 0;
      virtualPos = viewport.scrollLeft;
    });

    function endMouseDrag(e, isCancelled) {
      if (!isDragging) return;
      const wasDrag = didDragMove;
      const clickedImg = pressedSlideImg;

      isDragging = false;
      didDragMove = false;
      pressedSlideImg = null;
      viewport.classList.remove('is-dragging');
      if (activePointerId !== null) {
        try {
          if (viewport.hasPointerCapture && viewport.hasPointerCapture(activePointerId)) {
            viewport.releasePointerCapture(activePointerId);
          }
        } catch (_err) {
          // Ignore release errors
        }
      }
      activePointerId = null;

      if (!wasDrag && !isCancelled && clickedImg) {
        openCarouselLightbox(clickedImg);
        return;
      }

      const now = performance.now();
      if (wasDrag && now - lastDragTime < 85 && Math.abs(dragVelocity) > 25) {
        coastVelocity = dragVelocity;
      } else {
        coastVelocity = 0;
      }
      lastUserScrollTime = now;
      if (e && e.pointerType !== 'touch') {
        updatePointerPosition(e);
      }
    }

    viewport.addEventListener('pointerup', (e) => endMouseDrag(e, false));
    viewport.addEventListener('pointercancel', (e) => endMouseDrag(e, true));

    // Native touch swipe handling (phones and touch tablets) + clean tap-to-preview
    viewport.addEventListener(
      'touchstart',
      (e) => {
        if (isLightboxOpen) return;
        isTouching = true;
        isPointerHovering = false;
        coastVelocity = 0;
        currentVelocity = 0;
        virtualPos = viewport.scrollLeft;
        lastAppliedScrollLeft = viewport.scrollLeft;

        if (e.touches && e.touches.length === 1) {
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
          touchStartScrollLeft = viewport.scrollLeft;
          touchStartTime = performance.now();
          touchMoved = false;
          tappedSlideImg = e.target && e.target.closest ? e.target.closest('.marquee-slide img') : null;
        } else {
          touchMoved = true;
          tappedSlideImg = null;
        }
      },
      { passive: true }
    );

    viewport.addEventListener(
      'touchmove',
      (e) => {
        if (!isTouching || touchMoved) return;
        if (!e.touches || e.touches.length !== 1) {
          touchMoved = true;
          return;
        }
        const dx = Math.abs(e.touches[0].clientX - touchStartX);
        const dy = Math.abs(e.touches[0].clientY - touchStartY);
        if (dx > 10 || dy > 10) {
          touchMoved = true;
        }
      },
      { passive: true }
    );

    function onTouchFinish(isCancelled) {
      const tapImg = tappedSlideImg;
      const wasTap =
        !isCancelled &&
        !touchMoved &&
        Boolean(tapImg) &&
        Math.abs(viewport.scrollLeft - touchStartScrollLeft) <= 6 &&
        performance.now() - touchStartTime < 450;

      isTouching = false;
      touchMoved = false;
      tappedSlideImg = null;
      lastUserScrollTime = performance.now();
      virtualPos = viewport.scrollLeft;
      lastAppliedScrollLeft = viewport.scrollLeft;

      if (wasTap) {
        openCarouselLightbox(tapImg);
      }
    }

    viewport.addEventListener('touchend', () => onTouchFinish(false), { passive: true });
    viewport.addEventListener('touchcancel', () => onTouchFinish(true), { passive: true });

    // Passive trackpad and horizontal wheel detection without blocking vertical page scroll
    viewport.addEventListener(
      'wheel',
      (e) => {
        if (isLightboxOpen) return;
        const isHorizontalWheel = Math.abs(e.deltaX) > 0 || (e.shiftKey && Math.abs(e.deltaY) > 0);
        if (!isHorizontalWheel) return;
        lastUserScrollTime = performance.now();
        coastVelocity = 0;
        currentVelocity = 0;
        virtualPos = viewport.scrollLeft;
        lastAppliedScrollLeft = viewport.scrollLeft;
      },
      { passive: true }
    );

    // Detect genuine native scroll (touch momentum or trackpad inertia) vs programmatic scroll
    viewport.addEventListener(
      'scroll',
      () => {
        if (isDragging || isLightboxOpen) return;
        const currentLeft = viewport.scrollLeft;
        if (Math.abs(currentLeft - lastAppliedScrollLeft) <= 2) return;

        virtualPos = currentLeft;
        lastAppliedScrollLeft = currentLeft;
        lastUserScrollTime = performance.now();
        coastVelocity = 0;
        currentVelocity = 0;

        // Only wrap native scroll if it reaches the very edge so native momentum is not interrupted
        if (halfWidth > 0) {
          const maxScroll = getMaxScrollLeft();
          if (currentLeft <= 1 && halfWidth <= maxScroll) {
            virtualPos = currentLeft + halfWidth;
            applyScrollPosition(virtualPos);
          } else if (maxScroll > 0 && currentLeft >= maxScroll - 1 && currentLeft >= halfWidth) {
            virtualPos = currentLeft - halfWidth;
            applyScrollPosition(virtualPos);
          }
        }
      },
      { passive: true }
    );

    function computeCursorTargetVelocity() {
      const absNorm = Math.abs(pointerNormX);
      if (absNorm <= CURSOR_DEADZONE) return 0;
      const scaled = (absNorm - CURSOR_DEADZONE) / (1 - CURSOR_DEADZONE);
      const curve = scaled * scaled * 0.65 + scaled * 0.35;
      return Math.sign(pointerNormX) * curve * CURSOR_MAX_SPEED;
    }

    function step(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      if (!document.hidden && !isLightboxOpen && halfWidth > 0) {
        const inManualCooldown = now - lastUserScrollTime < MANUAL_SCROLL_RESUME_MS;

        if (isDragging || isTouching) {
          // User directly controls position via drag or touch
        } else if (Math.abs(coastVelocity) > 8) {
          // Smooth inertial coast right after mouse drag release
          virtualPos = wrapVirtualPos(virtualPos + coastVelocity * dt);
          applyScrollPosition(virtualPos);
          coastVelocity *= Math.exp(-5.5 * dt);
          if (Math.abs(coastVelocity) <= 8) {
            coastVelocity = 0;
          }
        } else if (!inManualCooldown) {
          // Sync with current DOM scrollLeft in case native momentum just settled
          if (Math.abs(viewport.scrollLeft - lastAppliedScrollLeft) > 2) {
            virtualPos = viewport.scrollLeft;
            lastAppliedScrollLeft = viewport.scrollLeft;
          }

          const targetVelocity = isPointerHovering
            ? computeCursorTargetVelocity()
            : AUTO_DRIFT_SPEED;

          const blend = 1 - Math.exp(-7 * dt);
          currentVelocity += (targetVelocity - currentVelocity) * blend;

          if (Math.abs(currentVelocity) > 0.5) {
            virtualPos = wrapVirtualPos(virtualPos + currentVelocity * dt);
            applyScrollPosition(virtualPos);
          } else {
            currentVelocity = 0;
          }
        }
      }

      rafId = requestAnimationFrame(step);
    }

    // Recalculate metrics when Supabase swaps slides or viewport resizes
    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(() => {
        requestAnimationFrame(refreshMetrics);
      });
      observer.observe(track, { childList: true });
    }

    if (typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(() => {
        refreshMetrics();
      });
      resizeObserver.observe(viewport);
    } else {
      window.addEventListener('resize', refreshMetrics, { passive: true });
    }

    window.addEventListener('load', refreshMetrics, { once: true });

    refreshMetrics();
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(step);

    // Clean up only if page unloads
    window.addEventListener('pagehide', () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    });
  }

  /**
   * 12. ARCHITECTURAL RADIAL WAVE WATERMARK GENERATOR
   * Mathematically generates 24 undulating polar-coordinate sinusoidal rays
   * converging to a 0px pinpoint focal center (no sun disc or semicircle),
   * alternating between two tonal shades for fluted relief depth.
   */
  function buildRadialWaveSvg(config) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const {
      width,
      height,
      cx,
      cy,
      maxRadius,
      primaryColor,
      primaryOpacity,
      secondaryColor,
      secondaryOpacity,
      rayCount = 24,
      waveCycles = 1.85,
      waveAmplitude = 0.21,
      steps = 20
    } = config;

    const sector = (Math.PI * 2) / rayCount;
    const fmt = (n) => Number(n.toFixed(2));

    function appendSmoothCubicPath(points) {
      let segment = '';
      const last = points.length - 1;
      for (let k = 0; k < last; k += 1) {
        const p0 = points[Math.max(0, k - 1)];
        const p1 = points[k];
        const p2 = points[k + 1];
        const p3 = points[Math.min(last, k + 2)];
        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2.y - (p3.y - p1.y) / 6;
        segment += `C${fmt(cp1x)} ${fmt(cp1y)} ${fmt(cp2x)} ${fmt(cp2y)} ${fmt(p2.x)} ${fmt(p2.y)}`;
      }
      return segment;
    }

    let evenPathD = '';
    let oddPathD = '';

    for (let i = 0; i < rayCount; i += 1) {
      const baseAngle = i * sector;
      const leftPts = [{ x: cx, y: cy }];
      const rightPts = [{ x: cx, y: cy }];

      for (let s = 1; s <= steps; s += 1) {
        const t = s / steps;
        const r = t * maxRadius;
        const wave = waveAmplitude * Math.sin(Math.PI * 2 * waveCycles * t);
        const halfAngle = sector * 0.27 * (0.28 + 0.72 * Math.pow(t, 0.75));
        const thetaL = baseAngle + wave - halfAngle;
        const thetaR = baseAngle + wave + halfAngle;

        leftPts.push({
          x: cx + r * Math.cos(thetaL),
          y: cy + r * Math.sin(thetaL)
        });
        rightPts.push({
          x: cx + r * Math.cos(thetaR),
          y: cy + r * Math.sin(thetaR)
        });
      }

      const rightReversed = rightPts.slice().reverse();
      const outerRight = rightReversed[0];
      const rayD =
        `M${fmt(cx)} ${fmt(cy)}` +
        appendSmoothCubicPath(leftPts) +
        `L${fmt(outerRight.x)} ${fmt(outerRight.y)}` +
        appendSmoothCubicPath(rightReversed) +
        'Z';

      if (i % 2 === 0) {
        evenPathD += rayD;
      } else {
        oddPathD += rayD;
      }
    }

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'radial-wave-watermark');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');

    const primaryPath = document.createElementNS(SVG_NS, 'path');
    primaryPath.setAttribute('d', evenPathD);
    primaryPath.setAttribute('fill', primaryColor);
    primaryPath.setAttribute('fill-opacity', String(primaryOpacity));

    const secondaryPath = document.createElementNS(SVG_NS, 'path');
    secondaryPath.setAttribute('d', oddPathD);
    secondaryPath.setAttribute('fill', secondaryColor);
    secondaryPath.setAttribute('fill-opacity', String(secondaryOpacity));

    svg.appendChild(primaryPath);
    svg.appendChild(secondaryPath);
    return svg;
  }

  function initRadialWaveWatermarks() {
    const zones = [
      {
        selector: '.manifesto-quote-banner',
        config: {
          width: 1200,
          height: 600,
          cx: 600,
          cy: 510,
          maxRadius: 1120,
          primaryColor: '#FAF7F2',
          primaryOpacity: 0.07,
          secondaryColor: '#E6D5C3',
          secondaryOpacity: 0.055
        }
      },
      {
        selector: '.split-funnel .funnel-column',
        config: {
          width: 800,
          height: 600,
          cx: 704,
          cy: 540,
          maxRadius: 1080,
          primaryColor: '#6B1D2F',
          primaryOpacity: 0.05,
          secondaryColor: '#8C3244',
          secondaryOpacity: 0.035
        }
      },
      {
        selector: '.site-footer',
        config: {
          width: 1440,
          height: 600,
          cx: 720,
          cy: 600,
          maxRadius: 1180,
          primaryColor: '#FAF7F2',
          primaryOpacity: 0.06,
          secondaryColor: '#E6D5C3',
          secondaryOpacity: 0.045
        }
      }
    ];

    zones.forEach(({ selector, config }) => {
      const targets = document.querySelectorAll(selector);
      if (!targets.length) return;
      const templateSvg = buildRadialWaveSvg(config);
      targets.forEach((target) => {
        if (target.querySelector(':scope > .radial-wave-watermark')) return;
        target.insertBefore(templateSvg.cloneNode(true), target.firstChild);
      });
    });
  }

  /**
   * 13. LIVE CUSTOMER REVIEWS LOADER (index.html #reviewsTrack)
   * Fetches reviews from Supabase ordered by created_at desc and renders them
   * into #reviewsTrack, keeping default HTML cards intact on error or empty data.
   */
  async function loadCustomerReviews() {
    const track = document.getElementById('reviewsTrack');
    if (!track) return;

    try {
      const { data, error } = await queryTableWithFallback(
        'reviews',
        (client) =>
          client
            .from('reviews')
            .select('*')
            .order('created_at', { ascending: false }),
        'select=*&order=created_at.desc'
      );

      if (error || !Array.isArray(data) || data.length === 0) {
        return;
      }

      const validReviews = data.filter(
        (item) => item && String(item.review_text || '').trim() && String(item.client_name || '').trim()
      );
      if (validReviews.length === 0) {
        return;
      }

      const filledStarSvg =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
      const emptyStarSvg =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" opacity="0.35" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';

      const html = validReviews
        .map((item) => {
          const parsedRating = Number(item.rating);
          const rating = Number.isFinite(parsedRating)
            ? Math.min(5, Math.max(1, Math.round(parsedRating)))
            : 5;

          let starsMarkup = '';
          for (let i = 0; i < 5; i += 1) {
            starsMarkup += i < rating ? filledStarSvg : emptyStarSvg;
          }

          const rawQuote = String(item.review_text || '').trim().replace(/^["']+|["']+$/g, '');
          const clientName = String(item.client_name || '').trim();
          const clientLocation = String(item.client_location || '').trim();

          return `
            <article class="review-card">
              <div class="review-stars" aria-label="${rating} out of 5 stars">${starsMarkup}</div>
              <p class="review-quote">"${escapeHtmlText(rawQuote)}"</p>
              <div class="review-author">
                <span class="review-author-name">${escapeHtmlText(clientName)}</span>
                ${clientLocation ? `<span class="review-author-meta">${escapeHtmlText(clientLocation)}</span>` : ''}
              </div>
            </article>
          `;
        })
        .join('');

      track.innerHTML = html;

      // Recalculate slider offsets and prev/next button disabled states after dynamic render
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
      });
    } catch (err) {
      console.warn('Could not load live customer reviews, keeping default cards:', err);
    }
  }

  // Self-Initialization on DOMContentLoaded
  document.addEventListener('DOMContentLoaded', () => {
    initRadialWaveWatermarks();
    initSmoothScrolling();
    initStickyHeader();
    initMobileNav();
    initHeroImageCarousel();
    initGalleryMasonry();
    loadCustomerReviews();
    loadCatalog();
    loadProductDetail();
    initContactForm();
    Promise.allSettled([initHomePageAssets(), initAboutPageAssets()]).then(() => {
      initRemainingDataAssetSlots();
    });
  });

  // Export functions to window for global or external script access if needed
  window.Tridimensional = {
    generateWhatsAppLink,
    layoutGalleryMasonry,
    fetchPortfolioGalleries,
    loadCustomerReviews,
    STUDIO_WHATSAPP_NUMBER,
    STUDIO_EMAIL
  };
})();
