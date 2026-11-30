/**
 * Tridimensional Creation Pvt Ltd — Master Admin Desk (admin.js)
 * Full-featured production CRUD management connected to Supabase and dedicated Storage Buckets.
 */

import { supabase, BUCKETS, uploadFileToBucket, resolvedUrl, resolvedKey } from './supabaseClient.js';

// Studio production WhatsApp phone number
const STUDIO_PHONE = '918011958307';

// In-memory state caches
let state = {
  inquiries: [],
  portfolio: [],
  catalog: [],
  blogs: [],
  assets: [],
  activeTab: 'tab-inquiries',
  uploadedFiles: {
    portfolio: null,
    catalog: null,
    blog: null,
    asset: null
  },
  sourceFiles: {
    portfolio: null,
    catalog: null,
    blog: null,
    asset: null
  },
  slotFiles: {},
  slotSourceFiles: {},
  previewObjectUrls: {}
};

// Exact aspect-ratio profiles mapped to every website destination slot
const SLOT_CROP_PROFILES = {
  'home-app-decor': {
    key: 'home-app-decor',
    label: 'Homepage Card 01 (Custom Home Decor)',
    ratioLabel: '3 : 4 Portrait',
    ratio: 3 / 4,
    maxWidth: 1200,
    maxHeight: 1600
  },
  'home-app-furniture': {
    key: 'home-app-furniture',
    label: 'Homepage Card 02 (Furniture & Woodworking)',
    ratioLabel: '3 : 4 Portrait',
    ratio: 3 / 4,
    maxWidth: 1200,
    maxHeight: 1600
  },
  'home-app-retail': {
    key: 'home-app-retail',
    label: 'Homepage Card 03 (Retail & Event Displays)',
    ratioLabel: '3 : 4 Portrait',
    ratio: 3 / 4,
    maxWidth: 1200,
    maxHeight: 1600
  },
  'home-app-art': {
    key: 'home-app-art',
    label: 'Homepage Card 04 (Figurines & Art)',
    ratioLabel: '3 : 4 Portrait',
    ratio: 3 / 4,
    maxWidth: 1200,
    maxHeight: 1600
  },
  'home-applications': {
    key: 'home-applications',
    label: 'Homepage Category Showcase Card',
    ratioLabel: '3 : 4 Portrait',
    ratio: 3 / 4,
    maxWidth: 1200,
    maxHeight: 1600
  },
  'foundation-story': {
    key: 'foundation-story',
    label: 'About Us Foundation Story Photo',
    ratioLabel: '4 : 5 Portrait',
    ratio: 4 / 5,
    maxWidth: 1280,
    maxHeight: 1600
  },
  'about-hero': {
    key: 'about-hero',
    label: 'About Studio Hero Visual',
    ratioLabel: '4 : 3 Landscape',
    ratio: 4 / 3,
    maxWidth: 1600,
    maxHeight: 1200
  },
  'home-marquee': {
    key: 'home-marquee',
    label: 'Homepage Marquee Carousel Slide',
    ratioLabel: '3 : 2 Landscape',
    ratio: 3 / 2,
    maxWidth: 1500,
    maxHeight: 1000
  },
  portfolio: {
    key: 'portfolio',
    label: 'Portfolio Gallery Item',
    ratioLabel: '4 : 3 Landscape',
    ratio: 4 / 3,
    maxWidth: 1600,
    maxHeight: 1200
  },
  catalog: {
    key: 'catalog',
    label: 'Catalog Capability Card',
    ratioLabel: '4 : 3 Landscape',
    ratio: 4 / 3,
    maxWidth: 1600,
    maxHeight: 1200
  },
  blog: {
    key: 'blog',
    label: 'Blog Article Cover Image',
    ratioLabel: '16 : 9 Widescreen',
    ratio: 16 / 9,
    maxWidth: 1600,
    maxHeight: 900
  }
};

function getCropProfile(targetKey) {
  return (
    SLOT_CROP_PROFILES[targetKey] || {
      key: targetKey || 'default',
      label: 'Website Showcase Frame',
      ratioLabel: '4 : 3 Landscape',
      ratio: 4 / 3,
      maxWidth: 1600,
      maxHeight: 1200
    }
  );
}

/**
 * Appends a cache-busting query parameter to remote image URLs so replaced images
 * render immediately in admin tables and previews without stale browser caching.
 */
function withCacheBuster(url, cacheKey = Date.now()) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  const sep = trimmed.includes('?') ? '&' : '?';
  return `${trimmed}${sep}v=${encodeURIComponent(String(cacheKey))}`;
}

/**
 * Validates that a selected/dropped admin asset file is an image.
 */
function isValidImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i.test(file.name || '');
}

function isSvgImageFile(file) {
  if (!file) return false;
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
}

/**
 * Tracks and revokes temporary blob: object URLs to prevent memory leaks and stale previews.
 */
function setTrackedPreviewUrl(key, file) {
  if (state.previewObjectUrls[key]) {
    try {
      URL.revokeObjectURL(state.previewObjectUrls[key]);
    } catch {
      // Ignore revoke errors
    }
    delete state.previewObjectUrls[key];
  }
  if (!file) return '';
  const objectUrl = URL.createObjectURL(file);
  state.previewObjectUrls[key] = objectUrl;
  return objectUrl;
}

function revokeTrackedPreviewUrl(key) {
  if (state.previewObjectUrls[key]) {
    try {
      URL.revokeObjectURL(state.previewObjectUrls[key]);
    } catch {
      // Ignore revoke errors
    }
    delete state.previewObjectUrls[key];
  }
}

function setDropZoneCropBtnVisible(stateKey, visible) {
  const btn = document.querySelector(`.drop-zone-crop-btn[data-crop-key="${stateKey}"]`);
  if (btn) {
    btn.style.display = visible ? 'inline-flex' : 'none';
  }
}

/**
 * Toast Notification System
 */
function showToast(message, isError = false) {
  const toast = document.getElementById('admin-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.style.display = 'block';
  toast.style.backgroundColor = isError ? '#900C22' : '#1E6B37';
  setTimeout(() => {
    toast.style.display = 'none';
  }, 3500);
}

/**
 * Date Formatter
 */
function formatDate(isoString) {
  if (!isoString) return '—';
  try {
    const d = new Date(isoString);
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return isoString;
  }
}

// ==============================================================================
// 1. AUTHENTICATION CONTROLLER
// ==============================================================================
async function initAuth() {
  const authSection = document.getElementById('auth-gate-section');
  const dashboard = document.getElementById('admin-dashboard-wrapper');
  const userNav = document.getElementById('admin-user-nav');
  const userEmailEl = document.getElementById('admin-user-email');
  const loginForm = document.getElementById('admin-login-form');
  const errorNotice = document.getElementById('auth-error-notice');
  const bypassBtn = document.getElementById('admin-bypass-btn');
  const logoutBtn = document.getElementById('admin-logout-btn');

  function renderLoggedIn(email) {
    authSection.style.display = 'none';
    dashboard.style.display = 'block';
    userNav.style.display = 'flex';
    userEmailEl.textContent = email || 'admin@tridimensional.in';
    loadAllDashboardData();
  }

  function renderLoggedOut() {
    authSection.style.display = 'flex';
    dashboard.style.display = 'none';
    userNav.style.display = 'none';
  }

  // Check persistent session or admin bypass flag
  const isBypassed = sessionStorage.getItem('tri_admin_session') === 'true';
  if (isBypassed) {
    renderLoggedIn('admin@tridimensional.in (Studio Session)');
  } else {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        renderLoggedIn(session.user.email);
      } else {
        renderLoggedOut();
      }
    } catch {
      renderLoggedOut();
    }
  }

  // Listen for Supabase auth state changes
  supabase.auth.onAuthStateChange((event, session) => {
    if (session?.user) {
      sessionStorage.removeItem('tri_admin_session');
      renderLoggedIn(session.user.email);
    } else if (!sessionStorage.getItem('tri_admin_session')) {
      renderLoggedOut();
    }
  });

  // Handle Login Form Submit
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const submitBtn = document.getElementById('login-submit-btn');

    submitBtn.disabled = true;
    submitBtn.textContent = 'Authenticating...';
    errorNotice.style.display = 'none';

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      renderLoggedIn(data.user.email);
      showToast('Successfully authenticated to studio desk.');
    } catch (err) {
      errorNotice.style.display = 'block';
      errorNotice.innerHTML = `
        <strong>Sign-in Notice:</strong> ${err.message}<br />
        <span style="font-size: 0.7rem; color: #555;">Tip: If you haven't created a Supabase Auth user yet, click "Enter with Studio Desk Session" below to proceed.</span>
      `;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In to Studio Desk';
    }
  });

  // Developer / Studio Session Bypass
  bypassBtn.addEventListener('click', () => {
    sessionStorage.setItem('tri_admin_session', 'true');
    renderLoggedIn('admin@tridimensional.in (Studio Session)');
    showToast('Entered with administrative studio privileges.');
  });

  // Logout Handler
  logoutBtn.addEventListener('click', async () => {
    sessionStorage.removeItem('tri_admin_session');
    try {
      await supabase.auth.signOut();
    } catch {}
    renderLoggedOut();
    showToast('Signed out of studio desk.');
  });
}

// ==============================================================================
// 2. MASTER TABS NAVIGATION CONTROLLER
// ==============================================================================
function initTabs() {
  const tabBtns = document.querySelectorAll('.admin-tab-btn');
  const tabPanes = document.querySelectorAll('.admin-tab-pane');

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-tab');
      tabBtns.forEach((b) => b.classList.remove('active'));
      tabPanes.forEach((p) => p.classList.remove('active'));

      btn.classList.add('active');
      const targetPane = document.getElementById(targetId);
      if (targetPane) {
        targetPane.classList.add('active');
        state.activeTab = targetId;
      }
    });
  });
}

// ==============================================================================
// 3. INTERACTIVE IMAGE CROPPER & DRAG-AND-DROP UPLOADER CONTROLLER
// ==============================================================================
const cropperCtx = {
  initialized: false,
  isOpen: false,
  sourceFile: null,
  sourceObjectUrl: null,
  profile: null,
  resolvePromise: null,
  natW: 0,
  natH: 0,
  stageW: 0,
  stageH: 0,
  frameW: 0,
  frameH: 0,
  frameLeft: 0,
  frameTop: 0,
  baseScale: 1,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  dragging: false,
  activePointerId: null,
  dragStartX: 0,
  dragStartY: 0,
  dragOriginOffsetX: 0,
  dragOriginOffsetY: 0,
  els: {}
};

function getCropExportMime(sourceFile, selectedFormat) {
  if (selectedFormat && selectedFormat !== 'auto') {
    return selectedFormat;
  }
  const type = (sourceFile?.type || '').toLowerCase();
  if (type === 'image/png') return 'image/png';
  if (type === 'image/webp') return 'image/webp';
  return 'image/jpeg';
}

function getExtensionForMime(mime) {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

function buildCroppedFileName(originalName, mime) {
  const base = String(originalName || 'studio-image')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 60);
  const ext = getExtensionForMime(mime);
  return `${base || 'studio-image'}-cropped.${ext}`;
}

function getCurrentCropSourceRect() {
  const scale = cropperCtx.baseScale * cropperCtx.zoom;
  if (!scale || !cropperCtx.natW || !cropperCtx.natH) {
    return { sx: 0, sy: 0, sw: 0, sh: 0, outW: 0, outH: 0 };
  }

  let sx = (cropperCtx.frameLeft - cropperCtx.offsetX) / scale;
  let sy = (cropperCtx.frameTop - cropperCtx.offsetY) / scale;
  let sw = cropperCtx.frameW / scale;
  let sh = cropperCtx.frameH / scale;

  sx = Math.max(0, Math.min(cropperCtx.natW - 1, sx));
  sy = Math.max(0, Math.min(cropperCtx.natH - 1, sy));
  sw = Math.max(1, Math.min(cropperCtx.natW - sx, sw));
  sh = Math.max(1, Math.min(cropperCtx.natH - sy, sh));

  const profile = cropperCtx.profile || getCropProfile('default');
  const capScale = Math.min(1, profile.maxWidth / sw, profile.maxHeight / sh);
  const outW = Math.max(1, Math.round(sw * capScale));
  const outH = Math.max(1, Math.round(outW / profile.ratio));

  return { sx, sy, sw, sh, outW, outH };
}

function clampCropOffsets() {
  const scale = cropperCtx.baseScale * cropperCtx.zoom;
  const dispW = cropperCtx.natW * scale;
  const dispH = cropperCtx.natH * scale;
  const minX = cropperCtx.frameLeft + cropperCtx.frameW - dispW;
  const maxX = cropperCtx.frameLeft;
  const minY = cropperCtx.frameTop + cropperCtx.frameH - dispH;
  const maxY = cropperCtx.frameTop;

  cropperCtx.offsetX = Math.min(maxX, Math.max(minX, cropperCtx.offsetX));
  cropperCtx.offsetY = Math.min(maxY, Math.max(minY, cropperCtx.offsetY));
}

function renderCropStageTransform() {
  const { stageImg, zoomSlider, zoomValue, outputDims } = cropperCtx.els;
  if (!stageImg || !cropperCtx.natW) return;

  clampCropOffsets();
  const scale = cropperCtx.baseScale * cropperCtx.zoom;
  stageImg.style.transform = `translate3d(${cropperCtx.offsetX}px, ${cropperCtx.offsetY}px, 0) scale(${scale})`;

  if (zoomSlider) zoomSlider.value = cropperCtx.zoom.toFixed(2);
  if (zoomValue) zoomValue.textContent = `${Math.round(cropperCtx.zoom * 100)}%`;

  if (outputDims) {
    const { outW, outH } = getCurrentCropSourceRect();
    const profile = cropperCtx.profile;
    outputDims.textContent = `Output: ${outW} x ${outH} px (${profile ? profile.ratioLabel : 'Locked'})`;
  }
}

function layoutCropStage(resetView = false) {
  const { stage, frameBox, stageImg } = cropperCtx.els;
  if (!stage || !frameBox || !stageImg || !cropperCtx.natW || !cropperCtx.natH) return;

  const rect = stage.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const prevScale = cropperCtx.baseScale * cropperCtx.zoom;
  const prevCx = cropperCtx.frameLeft + cropperCtx.frameW / 2;
  const prevCy = cropperCtx.frameTop + cropperCtx.frameH / 2;
  const imgCenterX = prevScale ? (prevCx - cropperCtx.offsetX) / prevScale : cropperCtx.natW / 2;
  const imgCenterY = prevScale ? (prevCy - cropperCtx.offsetY) / prevScale : cropperCtx.natH / 2;

  cropperCtx.stageW = rect.width;
  cropperCtx.stageH = rect.height;

  const ratio = cropperCtx.profile?.ratio || 4 / 3;
  const pad = rect.width < 460 ? 24 : 36;
  const availW = Math.max(100, cropperCtx.stageW - pad * 2);
  const availH = Math.max(100, cropperCtx.stageH - pad * 2);

  let frameW = availW;
  let frameH = frameW / ratio;
  if (frameH > availH) {
    frameH = availH;
    frameW = frameH * ratio;
  }

  cropperCtx.frameW = frameW;
  cropperCtx.frameH = frameH;
  cropperCtx.frameLeft = (cropperCtx.stageW - frameW) / 2;
  cropperCtx.frameTop = (cropperCtx.stageH - frameH) / 2;

  frameBox.style.width = `${frameW}px`;
  frameBox.style.height = `${frameH}px`;

  cropperCtx.baseScale = Math.max(frameW / cropperCtx.natW, frameH / cropperCtx.natH);

  if (resetView) {
    cropperCtx.zoom = 1;
    const scale = cropperCtx.baseScale;
    cropperCtx.offsetX = cropperCtx.frameLeft + (frameW - cropperCtx.natW * scale) / 2;
    cropperCtx.offsetY = cropperCtx.frameTop + (frameH - cropperCtx.natH * scale) / 2;
  } else {
    const newScale = cropperCtx.baseScale * cropperCtx.zoom;
    const newCx = cropperCtx.frameLeft + frameW / 2;
    const newCy = cropperCtx.frameTop + frameH / 2;
    cropperCtx.offsetX = newCx - imgCenterX * newScale;
    cropperCtx.offsetY = newCy - imgCenterY * newScale;
  }

  renderCropStageTransform();
}

function setCropZoom(nextZoom) {
  const clamped = Math.min(3, Math.max(1, Number(nextZoom) || 1));
  const oldScale = cropperCtx.baseScale * cropperCtx.zoom;
  const newScale = cropperCtx.baseScale * clamped;
  const cx = cropperCtx.frameLeft + cropperCtx.frameW / 2;
  const cy = cropperCtx.frameTop + cropperCtx.frameH / 2;

  if (oldScale > 0) {
    const imgCx = (cx - cropperCtx.offsetX) / oldScale;
    const imgCy = (cy - cropperCtx.offsetY) / oldScale;
    cropperCtx.offsetX = cx - imgCx * newScale;
    cropperCtx.offsetY = cy - imgCy * newScale;
  }

  cropperCtx.zoom = clamped;
  renderCropStageTransform();
}

function closeImageCropper(result = { action: 'cancel' }) {
  const { modal, stageImg, applyBtn } = cropperCtx.els;
  cropperCtx.isOpen = false;
  cropperCtx.dragging = false;
  cropperCtx.activePointerId = null;

  if (modal) {
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
  }
  document.body.style.overflow = '';

  if (stageImg) {
    stageImg.onload = null;
    stageImg.onerror = null;
    stageImg.src = '';
  }

  if (cropperCtx.sourceObjectUrl) {
    try {
      URL.revokeObjectURL(cropperCtx.sourceObjectUrl);
    } catch {
      // Ignore revoke errors
    }
    cropperCtx.sourceObjectUrl = null;
  }

  if (applyBtn) {
    applyBtn.disabled = false;
    applyBtn.textContent = 'Apply Crop & Preview';
  }

  const resolver = cropperCtx.resolvePromise;
  cropperCtx.resolvePromise = null;
  cropperCtx.sourceFile = null;

  if (typeof resolver === 'function') {
    resolver(result);
  }
}

async function exportCroppedImageFile() {
  const { stageImg, formatSelect } = cropperCtx.els;
  if (!stageImg || !cropperCtx.sourceFile || !cropperCtx.natW) {
    throw new Error('Image is still loading.');
  }

  const { sx, sy, sw, sh, outW, outH } = getCurrentCropSourceRect();
  const mime = getCropExportMime(cropperCtx.sourceFile, formatSelect?.value || 'auto');

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context is unavailable.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
  }

  ctx.drawImage(stageImg, sx, sy, sw, sh, 0, 0, outW, outH);

  const quality = mime === 'image/png' ? undefined : 0.92;
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Could not encode cropped image.'));
      },
      mime,
      quality
    );
  });

  const fileName = buildCroppedFileName(cropperCtx.sourceFile.name, mime);
  const croppedFile = new File([blob], fileName, {
    type: blob.type || mime,
    lastModified: Date.now()
  });

  return {
    action: 'crop',
    file: croppedFile,
    width: outW,
    height: outH,
    ratioLabel: cropperCtx.profile?.ratioLabel || 'Locked'
  };
}

function initImageCropper() {
  if (cropperCtx.initialized) return;
  const modal = document.getElementById('image-cropper-modal');
  if (!modal) return;

  cropperCtx.initialized = true;
  cropperCtx.els = {
    modal,
    slotInfo: document.getElementById('crop-modal-slot-info'),
    closeBtn: document.getElementById('crop-modal-close-btn'),
    stage: document.getElementById('crop-stage'),
    stageImg: document.getElementById('crop-stage-img'),
    frameBox: document.getElementById('crop-frame-box'),
    frameBadge: document.getElementById('crop-frame-badge'),
    zoomOutBtn: document.getElementById('crop-zoom-out-btn'),
    zoomInBtn: document.getElementById('crop-zoom-in-btn'),
    zoomSlider: document.getElementById('crop-zoom-slider'),
    zoomValue: document.getElementById('crop-zoom-value'),
    resetBtn: document.getElementById('crop-reset-btn'),
    formatSelect: document.getElementById('crop-format-select'),
    outputDims: document.getElementById('crop-output-dims'),
    cancelBtn: document.getElementById('crop-cancel-btn'),
    fitFullBtn: document.getElementById('crop-fit-full-btn'),
    applyBtn: document.getElementById('crop-apply-btn')
  };

  const {
    stage,
    closeBtn,
    cancelBtn,
    fitFullBtn,
    applyBtn,
    zoomSlider,
    zoomOutBtn,
    zoomInBtn,
    resetBtn
  } = cropperCtx.els;

  // Pointer drag pan (mouse + touch)
  stage.addEventListener('pointerdown', (e) => {
    if (!cropperCtx.isOpen || !cropperCtx.natW) return;
    e.preventDefault();
    cropperCtx.dragging = true;
    cropperCtx.activePointerId = e.pointerId;
    cropperCtx.dragStartX = e.clientX;
    cropperCtx.dragStartY = e.clientY;
    cropperCtx.dragOriginOffsetX = cropperCtx.offsetX;
    cropperCtx.dragOriginOffsetY = cropperCtx.offsetY;
    stage.classList.add('is-dragging');
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
  });

  stage.addEventListener('pointermove', (e) => {
    if (!cropperCtx.dragging || e.pointerId !== cropperCtx.activePointerId) return;
    e.preventDefault();
    const dx = e.clientX - cropperCtx.dragStartX;
    const dy = e.clientY - cropperCtx.dragStartY;
    cropperCtx.offsetX = cropperCtx.dragOriginOffsetX + dx;
    cropperCtx.offsetY = cropperCtx.dragOriginOffsetY + dy;
    renderCropStageTransform();
  });

  const endDrag = (e) => {
    if (!cropperCtx.dragging) return;
    if (e && cropperCtx.activePointerId !== null && e.pointerId !== cropperCtx.activePointerId) return;
    cropperCtx.dragging = false;
    cropperCtx.activePointerId = null;
    stage.classList.remove('is-dragging');
  };

  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  // Wheel zoom on stage
  stage.addEventListener(
    'wheel',
    (e) => {
      if (!cropperCtx.isOpen) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setCropZoom(cropperCtx.zoom + delta);
    },
    { passive: false }
  );

  // Keyboard nudge & Escape close
  stage.addEventListener('keydown', (e) => {
    if (!cropperCtx.isOpen) return;
    const step = e.shiftKey ? 20 : 6;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      cropperCtx.offsetX -= step;
      renderCropStageTransform();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      cropperCtx.offsetX += step;
      renderCropStageTransform();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      cropperCtx.offsetY -= step;
      renderCropStageTransform();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      cropperCtx.offsetY += step;
      renderCropStageTransform();
    }
  });

  zoomSlider.addEventListener('input', () => {
    setCropZoom(parseFloat(zoomSlider.value));
  });

  zoomOutBtn.addEventListener('click', () => {
    setCropZoom(cropperCtx.zoom - 0.15);
  });

  zoomInBtn.addEventListener('click', () => {
    setCropZoom(cropperCtx.zoom + 0.15);
  });

  resetBtn.addEventListener('click', () => {
    layoutCropStage(true);
  });

  closeBtn.addEventListener('click', () => closeImageCropper({ action: 'cancel' }));
  cancelBtn.addEventListener('click', () => closeImageCropper({ action: 'cancel' }));

  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      closeImageCropper({ action: 'cancel' });
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && cropperCtx.isOpen) {
      closeImageCropper({ action: 'cancel' });
    }
  });

  window.addEventListener('resize', () => {
    if (cropperCtx.isOpen) {
      layoutCropStage(false);
    }
  });

  fitFullBtn.addEventListener('click', () => {
    const rawFile = cropperCtx.sourceFile;
    if (!rawFile) {
      closeImageCropper({ action: 'cancel' });
      return;
    }
    closeImageCropper({
      action: 'fit-full',
      file: rawFile,
      width: cropperCtx.natW,
      height: cropperCtx.natH,
      ratioLabel: cropperCtx.profile?.ratioLabel || 'Fit Frame'
    });
  });

  applyBtn.addEventListener('click', async () => {
    applyBtn.disabled = true;
    applyBtn.textContent = 'Processing Crop...';
    try {
      const result = await exportCroppedImageFile();
      closeImageCropper(result);
    } catch (err) {
      console.error('Image crop export error:', err);
      showToast('Could not crop image: ' + (err?.message || 'Unknown error'), true);
      applyBtn.disabled = false;
      applyBtn.textContent = 'Apply Crop & Preview';
    }
  });
}

/**
 * Opens the interactive image cropper modal locked to the exact target slot aspect ratio.
 * Resolves to { action: 'crop' | 'fit-full' | 'cancel', file?, width?, height?, ratioLabel? }.
 */
function openImageCropper(file, profileInput) {
  initImageCropper();
  if (!cropperCtx.initialized || !file) {
    return Promise.resolve({ action: 'fit-full', file });
  }

  // Vector SVGs do not need raster cropping
  if (isSvgImageFile(file)) {
    return Promise.resolve({ action: 'fit-full', file });
  }

  const profile =
    typeof profileInput === 'string' ? getCropProfile(profileInput) : profileInput || getCropProfile('default');

  return new Promise((resolve) => {
    if (cropperCtx.isOpen) {
      closeImageCropper({ action: 'cancel' });
    }

    cropperCtx.sourceFile = file;
    cropperCtx.profile = profile;
    cropperCtx.resolvePromise = resolve;
    cropperCtx.natW = 0;
    cropperCtx.natH = 0;
    cropperCtx.zoom = 1;

    const { modal, slotInfo, frameBadge, stageImg, formatSelect, outputDims, applyBtn } = cropperCtx.els;
    if (slotInfo) {
      slotInfo.textContent = `${profile.label} • Locked ${profile.ratioLabel} website frame`;
    }
    if (frameBadge) {
      frameBadge.textContent = `${profile.ratioLabel} Frame`;
    }
    if (formatSelect) {
      formatSelect.value = 'auto';
    }
    if (outputDims) {
      outputDims.textContent = 'Loading image...';
    }
    if (applyBtn) {
      applyBtn.disabled = true;
      applyBtn.textContent = 'Apply Crop & Preview';
    }

    const objectUrl = URL.createObjectURL(file);
    cropperCtx.sourceObjectUrl = objectUrl;

    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    cropperCtx.isOpen = true;
    document.body.style.overflow = 'hidden';

    stageImg.onload = () => {
      cropperCtx.natW = stageImg.naturalWidth || 1;
      cropperCtx.natH = stageImg.naturalHeight || 1;
      if (applyBtn) applyBtn.disabled = false;
      requestAnimationFrame(() => {
        layoutCropStage(true);
      });
    };

    stageImg.onerror = () => {
      showToast('Could not read the selected image file. Please try another JPG, PNG, or WEBP file.', true);
      closeImageCropper({ action: 'cancel' });
    };

    stageImg.src = objectUrl;
  });
}

function setupDropZone(
  dropZoneId,
  fileInputId,
  previewWrapId,
  previewImgId,
  previewNameId,
  stateKey,
  options = {}
) {
  const dropZone = document.getElementById(dropZoneId);
  const fileInput = document.getElementById(fileInputId);
  const previewWrap = document.getElementById(previewWrapId);
  const previewImg = document.getElementById(previewImgId);
  const previewName = document.getElementById(previewNameId);
  const previewStatus = options.previewStatusId
    ? document.getElementById(options.previewStatusId)
    : document.getElementById(`${stateKey}-preview-status`);
  const clearBtn = dropZone ? dropZone.querySelector('.drop-zone-clear-btn') : null;
  const cropBtn = dropZone ? dropZone.querySelector('.drop-zone-crop-btn') : null;

  if (!dropZone || !fileInput) return;

  function resolveProfile() {
    if (typeof options.getCropProfile === 'function') {
      return options.getCropProfile();
    }
    return getCropProfile(options.cropProfileKey || stateKey);
  }

  function applyStagedFile(finalFile, rawSourceFile, meta = {}) {
    state.uploadedFiles[stateKey] = finalFile;
    state.sourceFiles[stateKey] = rawSourceFile;
    const objectUrl = setTrackedPreviewUrl(`dropzone-${stateKey}`, finalFile);

    if (previewWrap && previewImg && previewName) {
      previewWrap.style.display = 'flex';
      previewName.textContent = `${finalFile.name} (${(finalFile.size / 1024).toFixed(1)} KB)`;
      previewImg.src = objectUrl;
    }

    if (previewStatus) {
      if (meta.action === 'crop' && meta.width && meta.height) {
        previewStatus.textContent = `Cropped ${meta.width}x${meta.height} (${meta.ratioLabel}) ready to upload`;
      } else if (meta.action === 'fit-full') {
        previewStatus.textContent = isSvgImageFile(finalFile)
          ? options.readyStatusText || 'Vector SVG ready to upload'
          : 'Full image (Fit Frame) ready to upload';
      } else {
        previewStatus.textContent = options.readyStatusText || 'Ready to upload';
      }
    }

    setDropZoneCropBtnVisible(stateKey, !isSvgImageFile(rawSourceFile));

    if (typeof options.onSelect === 'function') {
      options.onSelect(finalFile);
    }
  }

  async function openCropperForFile(rawFile, isReAdjust = false) {
    if (!isValidImageFile(rawFile)) {
      showToast('Please select a valid image file (JPG, PNG, WEBP, GIF, or SVG).', true);
      fileInput.value = '';
      return;
    }

    if (isSvgImageFile(rawFile)) {
      applyStagedFile(rawFile, rawFile, { action: 'fit-full' });
      return;
    }

    const result = await openImageCropper(rawFile, resolveProfile());
    if (result.action === 'crop' || result.action === 'fit-full') {
      applyStagedFile(result.file, rawFile, result);
    } else if (!isReAdjust && !state.uploadedFiles[stateKey]) {
      fileInput.value = '';
    }
  }

  dropZone.addEventListener('click', (e) => {
    if (
      e.target === fileInput ||
      e.target.closest('.drop-zone-clear-btn') ||
      e.target.closest('.drop-zone-crop-btn')
    ) {
      return;
    }
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.value = '';
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });

  ['dragleave', 'dragend'].forEach((type) => {
    dropZone.addEventListener(type, () => dropZone.classList.remove('dragover'));
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      openCropperForFile(e.dataTransfer.files[0], false);
    }
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files && fileInput.files.length > 0) {
      openCropperForFile(fileInput.files[0], false);
    }
  });

  if (cropBtn) {
    cropBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rawFile = state.sourceFiles[stateKey] || state.uploadedFiles[stateKey];
      if (!rawFile) {
        showToast('Please select an image file first to crop or adjust.', true);
        return;
      }
      openCropperForFile(rawFile, true);
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      fileInput.value = '';
      clearDropZonePreview(previewWrapId, previewImgId, previewNameId, stateKey, previewStatus);
      if (typeof options.onClear === 'function') {
        options.onClear();
      }
    });
  }
}

function clearDropZonePreview(previewWrapId, previewImgId, previewNameId, stateKey, previewStatusEl = null) {
  state.uploadedFiles[stateKey] = null;
  state.sourceFiles[stateKey] = null;
  setDropZoneCropBtnVisible(stateKey, false);
  revokeTrackedPreviewUrl(`dropzone-${stateKey}`);
  const previewWrap = document.getElementById(previewWrapId);
  const previewImg = document.getElementById(previewImgId);
  const previewName = document.getElementById(previewNameId);
  const statusEl = previewStatusEl || document.getElementById(`${stateKey}-preview-status`);
  if (previewWrap) previewWrap.style.display = 'none';
  if (previewImg) previewImg.src = '';
  if (previewName) previewName.textContent = '';
  if (statusEl) statusEl.textContent = '';
}

/**
 * Parses a Supabase Storage public URL into { bucket, objectPath }.
 * Returns null for external URLs (e.g. Unsplash) or local static paths.
 */
function parseSupabaseStorageUrl(publicUrl) {
  if (!publicUrl || typeof publicUrl !== 'string') return null;
  const trimmed = publicUrl.trim();
  const match = trimmed.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/?#]+)\/([^?#]+)/i);
  if (!match) return null;

  const bucket = decodeURIComponent(match[1]);
  const objectPath = decodeURIComponent(match[2]);
  if (!bucket || !objectPath) return null;

  const knownBuckets = Object.values(BUCKETS);
  if (!knownBuckets.includes(bucket)) return null;

  return { bucket, objectPath };
}

/**
 * Safely removes a Supabase Storage object referenced by a public URL.
 * Non-fatal if the URL is external/local or the file was already removed.
 */
async function removeStorageObjectByUrl(publicUrl, fallbackBucket = null) {
  if (!publicUrl || typeof publicUrl !== 'string') return { skipped: true };
  const parsed = parseSupabaseStorageUrl(publicUrl);
  const targetBucket = parsed?.bucket || fallbackBucket;
  const objectPath = parsed?.objectPath || '';
  if (!targetBucket || !objectPath) return { skipped: true };

  const client = window.supabaseClient || supabase;

  try {
    const { error } = await client.storage
      .from(targetBucket)
      .remove([objectPath]);

    if (!error) {
      return { ok: true, bucket: targetBucket, path: objectPath };
    }
    console.warn(`[Storage] SDK remove failed for ${targetBucket}/${objectPath}, trying REST fallback:`, error.message);
  } catch (err) {
    console.warn(`[Storage] SDK remove exception for ${targetBucket}/${objectPath}, trying REST fallback:`, err?.message || err);
  }

  // Fallback direct REST storage deletion using authenticated Bearer token if available
  try {
    const baseUrl = String(window.SUPABASE_URL || resolvedUrl || '').replace(/\/+$/, '');
    const apiKey = String(window.SUPABASE_ANON_KEY || resolvedKey || '').trim();
    let accessToken = '';
    try {
      const { data: sessionData } = await client.auth.getSession();
      accessToken = sessionData?.session?.access_token || '';
    } catch {
      // Ignore session lookup failures
    }

    const encodedPath = objectPath.split('/').map((seg) => encodeURIComponent(seg)).join('/');
    const res = await fetch(`${baseUrl}/storage/v1/object/${encodeURIComponent(targetBucket)}/${encodedPath}`, {
      method: 'DELETE',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${accessToken || apiKey}`
      }
    });

    if (res.ok || res.status === 404) {
      return { ok: true, bucket: targetBucket, path: objectPath, via: 'rest' };
    }
    return { ok: false, error: `Storage REST HTTP ${res.status}` };
  } catch (restErr) {
    console.warn(`[Storage] REST remove failed for ${targetBucket}/${objectPath}:`, restErr?.message || restErr);
    return { ok: false, error: restErr?.message || 'Storage delete failed' };
  }
}

// ==============================================================================
// 4. TAB 1: CUSTOMER INQUIRIES & APPOINTMENTS CONTROLLER
// ==============================================================================
function escapeInquiryHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function loadInquiries() {
  const tbody = document.getElementById('inquiries-tbody');
  const countBadge = document.getElementById('count-inquiries');

  try {
    // Fetch every individual submission row from customer_inquiries (preserving repeat emails)
    let { data, error } = await supabase
      .from('customer_inquiries')
      .select('*')
      .order('created_at', { ascending: false });

    // Safely retry without ordering by created_at if created_at column is absent
    if (error) {
      const retry = await supabase
        .from('customer_inquiries')
        .select('*');
      if (retry.error) throw retry.error;
      data = retry.data;
    }

    state.inquiries = Array.isArray(data) ? data : [];
    countBadge.textContent = state.inquiries.length;

    const searchInput = document.getElementById('inquiries-search');
    const activeQuery = searchInput ? searchInput.value.toLowerCase().trim() : '';
    if (activeQuery) {
      renderInquiriesTable(filterInquiries(state.inquiries, activeQuery));
    } else {
      renderInquiriesTable(state.inquiries);
    }
  } catch (err) {
    console.error('Error fetching customer inquiries:', err);
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: #C0392B;">Error loading inquiries: ${escapeInquiryHtml(err.message)}</td></tr>`;
  }
}

function formatInquirySourceLabel(rawSource) {
  const trimmed = String(rawSource || '').trim();
  const normalized = trimmed.toLowerCase();
  if (
    !normalized ||
    normalized === 'studio appointment' ||
    normalized === 'studio appointments' ||
    normalized === 'studio inquiry' ||
    normalized === 'contact.html' ||
    normalized === 'contact' ||
    normalized === 'order / inquiry'
  ) {
    return 'Order / Inquiry';
  }
  if (
    normalized === 'product quote' ||
    normalized === 'product.html' ||
    normalized === 'quote specification' ||
    normalized === 'quote specifications' ||
    normalized === 'capability quote'
  ) {
    return 'Capability Quote';
  }
  return trimmed;
}

function filterInquiries(items, query) {
  if (!query) return items;
  return items.filter((item) => {
    const displaySource = formatInquirySourceLabel(item.inquiry_source);
    return (
      (item.client_name && String(item.client_name).toLowerCase().includes(query)) ||
      (item.client_email && String(item.client_email).toLowerCase().includes(query)) ||
      (item.client_phone && String(item.client_phone).toLowerCase().includes(query)) ||
      displaySource.toLowerCase().includes(query) ||
      (item.project_notes && String(item.project_notes).toLowerCase().includes(query)) ||
      (item.preferred_date && String(item.preferred_date).toLowerCase().includes(query)) ||
      (item.status && String(item.status).toLowerCase().includes(query))
    );
  });
}

function renderInquiriesTable(items) {
  const tbody = document.getElementById('inquiries-tbody');
  if (!items || items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; padding: 2.5rem; color: var(--admin-muted);">
          No customer inquiries received yet. Submissions from capability quote forms and order/inquiry forms will appear here.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = items.map((row) => {
    const rowId = row.id !== undefined && row.id !== null ? String(row.id) : '';
    const hasId = Boolean(rowId);
    const createdDisplay = row.created_at ? formatDate(row.created_at) : '—';
    const inquirySource = formatInquirySourceLabel(row.inquiry_source);
    const clientName = String(row.client_name || '').trim() || 'Anonymous';
    const clientEmail = String(row.client_email || '').trim();
    const clientPhone = String(row.client_phone || '').trim();
    const preferredDate = String(row.preferred_date || '').trim();
    const projectNotes = String(row.project_notes || '').trim();
    const status = String(row.status || '').trim() || 'New';
    const fileUrl = String(row.reference_file_url || '').trim();
    const fileName = String(row.reference_file_name || '').trim() || 'Download File';

    // Split scope headline (e.g. "Nature of Inquiry: ..." or "Product: ...") from detail notes cleanly
    const noteLines = projectNotes ? projectNotes.split('\n').map((l) => l.trim()).filter(Boolean) : [];
    let scopeTitle = inquirySource;
    let scopeDetailLines = noteLines;
    if (noteLines.length > 0 && /^(Product|Nature of Inquiry|Service):/i.test(noteLines[0])) {
      scopeTitle = noteLines[0].replace(/^(Product|Nature of Inquiry|Service):\s*/i, '').trim() || inquirySource;
      scopeDetailLines = noteLines.slice(1);
    }

    // Format WhatsApp reply message using row.client_phone
    const replyText = encodeURIComponent(
      `Hello ${clientName},\nThank you for reaching out to Tridimensional Creation regarding your inquiry ("${scopeTitle}").\nOur design & engineering team reviewed your request and would like to share the next steps.`
    );
    const rawDigits = clientPhone ? clientPhone.replace(/[^0-9]/g, '') : '';
    const waDigits = rawDigits.length === 10 ? `91${rawDigits}` : rawDigits;
    const waUrl = waDigits
      ? `https://wa.me/${waDigits}?text=${replyText}`
      : `https://wa.me/${STUDIO_PHONE}?text=${replyText}`;

    const dims = [row.width_x, row.height_y, row.thickness_z].filter(Boolean).join(' × ') || 'Standard';
    const safeNotesHtml = scopeDetailLines.map((line) => escapeInquiryHtml(line)).join('<br />');

    return `
      <tr data-id="${escapeInquiryHtml(rowId)}">
        <td style="white-space: nowrap; font-size: 0.75rem;">${escapeInquiryHtml(createdDisplay)}</td>
        <td><span class="source-badge">${escapeInquiryHtml(inquirySource)}</span></td>
        <td>
          <strong style="color: var(--admin-primary);">${escapeInquiryHtml(clientName)}</strong>
        </td>
        <td>
          <div style="font-size: 0.75rem;">
            ${clientPhone ? `<div><a href="tel:${escapeInquiryHtml(clientPhone)}" style="color: inherit; text-decoration: none;">📞 ${escapeInquiryHtml(clientPhone)}</a></div>` : ''}
            ${clientEmail ? `<div><a href="mailto:${escapeInquiryHtml(clientEmail)}" style="color: var(--admin-muted);">✉️ ${escapeInquiryHtml(clientEmail)}</a></div>` : ''}
            ${!clientPhone && !clientEmail ? '<span style="color: var(--admin-muted);">—</span>' : ''}
          </div>
        </td>
        <td>
          <div style="font-weight: 600;">${escapeInquiryHtml(scopeTitle)}</div>
          ${safeNotesHtml ? `<div style="font-size: 0.7rem; color: var(--admin-muted); max-width: 260px; line-height: 1.3;">${safeNotesHtml}</div>` : ''}
          ${preferredDate ? `<div style="font-size: 0.6875rem; color: var(--admin-primary); margin-top: 3px;">📅 Preferred: ${escapeInquiryHtml(preferredDate)}</div>` : ''}
        </td>
        <td style="font-size: 0.75rem; white-space: nowrap;">${escapeInquiryHtml(dims)}</td>
        <td>
          ${fileUrl ? `
            <div style="display: flex; flex-direction: column; gap: 0.25rem; align-items: flex-start;">
              <a href="${escapeInquiryHtml(fileUrl)}" target="_blank" rel="noopener noreferrer" class="admin-btn admin-btn-secondary admin-btn-sm" style="font-size: 0.7rem;" title="${escapeInquiryHtml(fileName)}">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
                View File
              </a>
              ${row.reference_file_name ? `<span style="font-size: 0.65rem; color: var(--admin-muted); max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeInquiryHtml(row.reference_file_name)}">${escapeInquiryHtml(row.reference_file_name)}</span>` : ''}
            </div>
          ` : '<span style="color: var(--admin-muted); font-size: 0.75rem;">No file</span>'}
        </td>
        <td class="inquiry-status-col">
          <select class="admin-select inquiry-status-select" data-id="${escapeInquiryHtml(rowId)}" ${hasId ? '' : 'disabled'}>
            <option value="New" ${status === 'New' ? 'selected' : ''}>New</option>
            <option value="Reviewed" ${status === 'Reviewed' ? 'selected' : ''}>Reviewed</option>
            <option value="In Production" ${status === 'In Production' ? 'selected' : ''}>In Production</option>
            <option value="Completed" ${status === 'Completed' ? 'selected' : ''}>Completed</option>
          </select>
        </td>
        <td>
          <div style="display: flex; gap: 0.35rem;">
            <a href="${escapeInquiryHtml(waUrl)}" target="_blank" rel="noopener noreferrer" class="admin-btn admin-btn-success admin-btn-sm" title="Reply on WhatsApp">
              WhatsApp
            </a>
            <button class="admin-btn admin-btn-danger admin-btn-sm delete-inquiry-btn" data-id="${escapeInquiryHtml(rowId)}" ${hasId ? '' : 'disabled'}>
              Delete
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Attach status change listeners scoped strictly by unique row id
  tbody.querySelectorAll('.inquiry-status-select').forEach((select) => {
    select.addEventListener('change', async (e) => {
      const id = e.target.getAttribute('data-id');
      if (!id) return;
      const newStatus = e.target.value;
      try {
        const { error } = await supabase
          .from('customer_inquiries')
          .update({ status: newStatus })
          .eq('id', id);
        if (error) throw error;
        const matched = state.inquiries.find((entry) => entry.id !== undefined && String(entry.id) === String(id));
        if (matched) matched.status = newStatus;
        showToast(`Status updated to "${newStatus}".`);
      } catch (err) {
        showToast('Error updating status: ' + err.message, true);
      }
    });
  });

  // Attach delete listeners scoped strictly by unique row id
  tbody.querySelectorAll('.delete-inquiry-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const targetBtn = e.currentTarget;
      const rowId = targetBtn.getAttribute('data-id');
      if (!rowId) return;

      if (!confirm('Are you sure you want to delete this customer inquiry?')) {
        return;
      }

      const originalLabel = targetBtn.textContent;
      targetBtn.disabled = true;
      targetBtn.textContent = 'Deleting...';

      const matchedInquiry = state.inquiries.find(
        (entry) => entry.id !== undefined && String(entry.id) === String(rowId)
      );

      try {
        await deleteCustomerInquiryRow(rowId);

        // Delete any associated uploaded reference file from the customer-uploads bucket
        if (matchedInquiry?.reference_file_url) {
          await removeStorageObjectByUrl(matchedInquiry.reference_file_url, BUCKETS.CUSTOMER_UPLOADS);
        }

        // Remove from local state, DOM, and update the Customer Inquiries badge count immediately
        state.inquiries = state.inquiries.filter(
          (entry) => !(entry.id !== undefined && String(entry.id) === String(rowId))
        );

        const countBadge = document.getElementById('count-inquiries');
        if (countBadge) {
          countBadge.textContent = state.inquiries.length;
        }

        const rowEl = targetBtn.closest('tr');
        if (rowEl) {
          rowEl.remove();
        }

        if (tbody.querySelectorAll('tr[data-id]').length === 0) {
          renderInquiriesTable([]);
        }

        showToast('Inquiry deleted.');
      } catch (err) {
        console.error('Error deleting customer inquiry:', err);
        targetBtn.disabled = false;
        targetBtn.textContent = originalLabel;
        showToast('Error deleting inquiry: ' + (err?.message || 'Delete failed'), true);
      }
    });
  });
}

/**
 * Deletes a single customer_inquiries row by ID using the authenticated window.supabaseClient,
 * falling back to a direct authenticated Supabase REST DELETE request if needed.
 */
async function deleteCustomerInquiryRow(rowId) {
  const client = window.supabaseClient || supabase;
  let lastError = null;

  // 1. Primary path: authenticated Supabase JS client
  if (client) {
    try {
      const { error } = await client
        .from('customer_inquiries')
        .delete()
        .eq('id', rowId);

      if (!error) {
        return { ok: true, via: 'supabase' };
      }
      lastError = error.message || 'Supabase delete error';
      console.warn('Supabase client delete failed, falling back to REST DELETE:', lastError);
    } catch (sdkErr) {
      lastError = sdkErr?.message || String(sdkErr);
      console.warn('Supabase client delete threw an exception, falling back to REST DELETE:', sdkErr);
    }
  }

  // 2. Fallback path: direct REST DELETE with apikey + logged-in user's Authorization Bearer access_token
  const baseUrl = String(window.SUPABASE_URL || resolvedUrl || 'https://merpldiljqqirpognrlp.supabase.co').replace(/\/+$/, '');
  const apiKey = String(window.SUPABASE_ANON_KEY || resolvedKey || '').trim();
  let accessToken = '';

  if (client?.auth?.getSession) {
    try {
      const { data: sessionData } = await client.auth.getSession();
      accessToken = sessionData?.session?.access_token || '';
    } catch (sessionErr) {
      console.warn('Could not read Supabase auth session for REST DELETE:', sessionErr);
    }
  }

  const headers = {
    apikey: apiKey,
    Authorization: `Bearer ${accessToken || apiKey}`,
    Prefer: 'return=minimal'
  };

  const response = await fetch(
    `${baseUrl}/rest/v1/customer_inquiries?id=eq.${encodeURIComponent(String(rowId))}`,
    {
      method: 'DELETE',
      headers
    }
  );

  if (!response.ok) {
    let errText = `REST DELETE HTTP ${response.status}`;
    try {
      const errBody = await response.json();
      if (errBody && (errBody.message || errBody.details || errBody.hint)) {
        errText = errBody.message || errBody.details || errBody.hint;
      }
    } catch {
      // Non-JSON error response
    }
    throw new Error(errText || lastError || 'Failed to delete inquiry.');
  }

  return { ok: true, via: 'rest' };
}

function initInquiriesSearch() {
  const searchInput = document.getElementById('inquiries-search');
  const refreshBtn = document.getElementById('refresh-inquiries-btn');

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase().trim();
      renderInquiriesTable(filterInquiries(state.inquiries, q));
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      loadInquiries();
      showToast('Inquiries refreshed.');
    });
  }
}

// ==============================================================================
// 5. TAB 2: PORTFOLIO GALLERIES CONTROLLER
// ==============================================================================
async function loadPortfolio() {
  const tbody = document.getElementById('portfolio-tbody');
  const countBadge = document.getElementById('count-portfolio');
  const countLabel = document.getElementById('portfolio-count-label');

  try {
    const { data, error } = await supabase
      .from('portfolio_galleries')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    state.portfolio = data || [];
    countBadge.textContent = state.portfolio.length;
    countLabel.textContent = state.portfolio.length;
    renderPortfolioTable(state.portfolio);
  } catch (err) {
    console.warn('Error loading portfolio:', err.message);
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--admin-muted);">Using local fallback records.</td></tr>`;
  }
}

function renderPortfolioTable(items) {
  const tbody = document.getElementById('portfolio-tbody');
  if (!items || items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 2rem; color: var(--admin-muted);">
          No portfolio items in database. Add your first showcase photo using the form above.
        </td>
      </tr>
    `;
    return;
  }

  const cacheBust = Date.now();
  tbody.innerHTML = items.map((item) => `
    <tr>
      <td>
        <img src="${escapeInquiryHtml(withCacheBuster(item.image_url, cacheBust))}" alt="${escapeInquiryHtml(item.title)}" style="width: 54px; height: 54px; object-fit: cover; border-radius: 4px; border: 1px solid var(--admin-border);" />
      </td>
      <td>
        <strong style="color: var(--admin-primary);">${escapeInquiryHtml(item.title)}</strong>
        ${item.caption ? `<div style="font-size: 0.7rem; color: var(--admin-muted); max-width: 280px;">${escapeInquiryHtml(item.caption)}</div>` : ''}
      </td>
      <td><span class="source-badge">${escapeInquiryHtml(item.category)}</span></td>
      <td style="font-size: 0.75rem;">${escapeInquiryHtml(item.sub_gallery || 'all')}</td>
      <td style="font-size: 0.75rem;">${escapeInquiryHtml(item.specs_chip || '—')}</td>
      <td>
        <div style="display: flex; gap: 0.35rem;">
          <button class="admin-btn admin-btn-secondary admin-btn-sm edit-portfolio-btn" data-id="${escapeInquiryHtml(item.id)}">Edit</button>
          <button class="admin-btn admin-btn-danger admin-btn-sm delete-portfolio-btn" data-id="${escapeInquiryHtml(item.id)}">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');

  // Attach Edit Handlers
  tbody.querySelectorAll('.edit-portfolio-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const item = state.portfolio.find((p) => String(p.id) === String(id));
      if (!item) return;

      state.uploadedFiles.portfolio = null;
      state.sourceFiles.portfolio = null;
      setDropZoneCropBtnVisible('portfolio', false);
      revokeTrackedPreviewUrl('dropzone-portfolio');
      const fileInput = document.getElementById('portfolio-file-input');
      if (fileInput) fileInput.value = '';

      document.getElementById('portfolio-edit-id').value = item.id;
      document.getElementById('portfolio-title').value = item.title || '';
      document.getElementById('portfolio-category').value = item.category || '2D CNC Router Works';
      document.getElementById('portfolio-subgallery').value = item.sub_gallery || 'all';
      document.getElementById('portfolio-caption').value = item.caption || '';
      document.getElementById('portfolio-specs').value = item.specs_chip || '';

      const previewWrap = document.getElementById('portfolio-preview-wrap');
      const previewImg = document.getElementById('portfolio-preview-img');
      const previewName = document.getElementById('portfolio-preview-name');
      const previewStatus = document.getElementById('portfolio-preview-status');
      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = item.image_url ? 'flex' : 'none';
        previewImg.src = item.image_url ? withCacheBuster(item.image_url) : '';
        previewName.textContent = 'Existing image on file (click or drag to replace)';
      }
      if (previewStatus) previewStatus.textContent = 'Saved in gallery-images';

      document.getElementById('portfolio-form-heading').textContent = 'Edit Portfolio Item: ' + item.title;
      document.getElementById('portfolio-submit-btn').textContent = 'Update Portfolio Item';
      document.getElementById('cancel-portfolio-edit-btn').style.display = 'inline-block';
      window.scrollTo({ top: document.getElementById('tab-portfolio').offsetTop - 80, behavior: 'smooth' });
    });
  });

  // Attach Delete Handlers
  tbody.querySelectorAll('.delete-portfolio-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      const item = state.portfolio.find((p) => String(p.id) === String(id));
      if (confirm('Delete this portfolio showcase item from database?')) {
        try {
          const { error } = await supabase.from('portfolio_galleries').delete().eq('id', id);
          if (error) throw error;

          if (item?.image_url) {
            await removeStorageObjectByUrl(item.image_url, BUCKETS.GALLERY_IMAGES);
          }

          if (document.getElementById('portfolio-edit-id')?.value === String(id)) {
            document.getElementById('cancel-portfolio-edit-btn')?.click();
          }

          showToast('Portfolio item and storage asset removed.');
          loadPortfolio();
        } catch (err) {
          showToast('Error deleting item: ' + err.message, true);
        }
      }
    });
  });
}

function initPortfolioForm() {
  const form = document.getElementById('portfolio-form');
  const cancelBtn = document.getElementById('cancel-portfolio-edit-btn');

  setupDropZone(
    'portfolio-drop-zone',
    'portfolio-file-input',
    'portfolio-preview-wrap',
    'portfolio-preview-img',
    'portfolio-preview-name',
    'portfolio'
  );

  cancelBtn.addEventListener('click', () => {
    form.reset();
    document.getElementById('portfolio-edit-id').value = '';
    const fileInput = document.getElementById('portfolio-file-input');
    if (fileInput) fileInput.value = '';
    document.getElementById('portfolio-form-heading').textContent = 'Add Portfolio Showcase Item';
    document.getElementById('portfolio-submit-btn').textContent = 'Save to Portfolio';
    cancelBtn.style.display = 'none';
    clearDropZonePreview('portfolio-preview-wrap', 'portfolio-preview-img', 'portfolio-preview-name', 'portfolio');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('portfolio-edit-id').value.trim();
    const title = document.getElementById('portfolio-title').value.trim();
    const category = document.getElementById('portfolio-category').value;
    const sub_gallery = document.getElementById('portfolio-subgallery').value;
    const caption = document.getElementById('portfolio-caption').value.trim();
    const specs_chip = document.getElementById('portfolio-specs').value.trim();
    const submitBtn = document.getElementById('portfolio-submit-btn');

    submitBtn.disabled = true;
    submitBtn.textContent = 'Uploading to gallery-images bucket...';

    try {
      const existing = editId ? state.portfolio.find((p) => String(p.id) === String(editId)) : null;
      const previousImageUrl = existing?.image_url || null;
      let imageUrl = null;
      const file = state.uploadedFiles.portfolio;

      if (file) {
        const uploadRes = await uploadFileToBucket(BUCKETS.GALLERY_IMAGES, file);
        if (!uploadRes?.success || !uploadRes.publicUrl) {
          throw new Error(uploadRes?.error || 'Failed to upload image to gallery-images bucket.');
        }
        imageUrl = uploadRes.publicUrl;
      } else if (editId) {
        imageUrl = previousImageUrl;
      }

      if (!imageUrl) {
        throw new Error('Please select a project photograph to upload.');
      }

      const payload = {
        title,
        category,
        sub_gallery,
        caption,
        specs_chip,
        image_url: imageUrl
      };

      if (editId) {
        const { error } = await supabase
          .from('portfolio_galleries')
          .update(payload)
          .eq('id', editId);
        if (error) throw error;

        if (previousImageUrl && previousImageUrl !== imageUrl) {
          await removeStorageObjectByUrl(previousImageUrl, BUCKETS.GALLERY_IMAGES);
        }
        showToast('Portfolio item updated successfully.');
      } else {
        const { error } = await supabase
          .from('portfolio_galleries')
          .insert([payload]);
        if (error) throw error;
        showToast('Portfolio item published to gallery-images.');
      }

      cancelBtn.click();
      await loadPortfolio();
    } catch (err) {
      showToast('Error saving portfolio item: ' + err.message, true);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = document.getElementById('portfolio-edit-id').value
        ? 'Update Portfolio Item'
        : 'Save to Portfolio';
    }
  });
}

// ==============================================================================
// 6. TAB 3: 18 CATALOG CAPABILITIES CONTROLLER
// ==============================================================================
async function loadCatalog() {
  const tbody = document.getElementById('catalog-tbody');
  const countBadge = document.getElementById('count-catalog');
  const countLabel = document.getElementById('catalog-count-label');

  try {
    const { data, error } = await supabase
      .from('catalog_capabilities')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data && data.length > 0) {
      state.catalog = data;
    } else {
      // Fallback to products.json if remote database is fresh
      const res = await fetch('/products.json');
      const json = await res.json();
      state.catalog = json || [];
    }

    countBadge.textContent = state.catalog.length;
    countLabel.textContent = state.catalog.length;
    renderCatalogTable(state.catalog);
  } catch (err) {
    console.warn('Error loading catalog capabilities:', err);
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--admin-muted);">Catalog ready.</td></tr>`;
  }
}

function renderCatalogTable(items) {
  const tbody = document.getElementById('catalog-tbody');
  if (!items || items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 2rem; color: var(--admin-muted);">
          No capabilities found. Click "Seed 18 Default Catalog Products" above to populate immediately.
        </td>
      </tr>
    `;
    return;
  }

  const cacheBust = Date.now();
  tbody.innerHTML = items.map((item) => {
    const imgUrl = item.image_url || item.image_placeholder || '/Images/cnc-leaf-petals-door-grill.svg';
    const materials = item.tech_specs?.materials || 'Solid Wood, HDHMR, WPC, Plywood, PVC, Acrylic, Corian';

    return `
      <tr>
        <td>
          <img src="${escapeInquiryHtml(withCacheBuster(imgUrl, cacheBust))}" alt="${escapeInquiryHtml(item.title)}" style="width: 50px; height: 50px; object-fit: cover; border-radius: 4px; border: 1px solid var(--admin-border);" />
        </td>
        <td>
          <strong style="color: var(--admin-primary);">${escapeInquiryHtml(item.title)}</strong>
        </td>
        <td><span class="source-badge">${escapeInquiryHtml(item.category)}</span></td>
        <td><code>${escapeInquiryHtml(item.slug || item.id)}</code></td>
        <td style="font-size: 0.75rem; max-width: 200px;">${escapeInquiryHtml(materials)}</td>
        <td>
          <div style="display: flex; gap: 0.35rem;">
            <button class="admin-btn admin-btn-secondary admin-btn-sm edit-catalog-btn" data-slug="${escapeInquiryHtml(item.slug || item.id)}">Edit</button>
            <button class="admin-btn admin-btn-danger admin-btn-sm delete-catalog-btn" data-slug="${escapeInquiryHtml(item.slug || item.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Attach Edit Handlers
  tbody.querySelectorAll('.edit-catalog-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slug = btn.getAttribute('data-slug');
      const item = state.catalog.find((c) => (c.slug || c.id) === slug);
      if (!item) return;

      state.uploadedFiles.catalog = null;
      state.sourceFiles.catalog = null;
      setDropZoneCropBtnVisible('catalog', false);
      revokeTrackedPreviewUrl('dropzone-catalog');
      const fileInput = document.getElementById('catalog-file-input');
      if (fileInput) fileInput.value = '';

      document.getElementById('catalog-edit-id').value = item.slug || item.id;
      document.getElementById('catalog-slug').value = item.slug || item.id;
      document.getElementById('catalog-category').value = item.category || '2D CNC Router Works';
      document.getElementById('catalog-title').value = item.title || '';
      document.getElementById('catalog-description').value = item.description || '';
      document.getElementById('catalog-design-scope').value = Array.isArray(item.design_scope) ? item.design_scope.join('\n') : '';
      document.getElementById('catalog-where-to-use').value = Array.isArray(item.where_to_use) ? item.where_to_use.join('\n') : '';
      document.getElementById('catalog-thickness').value = item.tech_specs?.thickness || '';
      document.getElementById('catalog-materials').value = item.tech_specs?.materials || '';
      document.getElementById('catalog-finishes').value = item.tech_specs?.finishes || '';
      document.getElementById('catalog-customization').value = item.customization || '';

      const existingImg = item.image_url || item.image_placeholder || '';
      const previewWrap = document.getElementById('catalog-preview-wrap');
      const previewImg = document.getElementById('catalog-preview-img');
      const previewName = document.getElementById('catalog-preview-name');
      const previewStatus = document.getElementById('catalog-preview-status');
      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = existingImg ? 'flex' : 'none';
        previewImg.src = existingImg ? withCacheBuster(existingImg) : '';
        previewName.textContent = existingImg ? 'Existing capability image on file (click or drag to replace)' : '';
      }
      if (previewStatus) previewStatus.textContent = existingImg ? 'Saved in catalog-images' : '';

      document.getElementById('catalog-form-heading').textContent = 'Edit Capability: ' + item.title;
      document.getElementById('catalog-submit-btn').textContent = 'Update Capability Specs';
      document.getElementById('cancel-catalog-edit-btn').style.display = 'inline-block';
      window.scrollTo({ top: document.getElementById('tab-catalog').offsetTop - 80, behavior: 'smooth' });
    });
  });

  // Attach Delete Handlers
  tbody.querySelectorAll('.delete-catalog-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slug = btn.getAttribute('data-slug');
      const item = state.catalog.find((c) => (c.slug || c.id) === slug);
      if (confirm(`Delete catalog capability "${slug}" from database?`)) {
        try {
          const { error } = await supabase.from('catalog_capabilities').delete().eq('slug', slug);
          if (error) throw error;

          if (item?.image_url) {
            await removeStorageObjectByUrl(item.image_url, BUCKETS.CATALOG_IMAGES);
          }

          if (document.getElementById('catalog-edit-id')?.value === slug) {
            document.getElementById('cancel-catalog-edit-btn')?.click();
          }

          showToast('Catalog capability and storage asset removed.');
          loadCatalog();
        } catch (err) {
          showToast('Error deleting item: ' + err.message, true);
        }
      }
    });
  });
}

function initCatalogForm() {
  const form = document.getElementById('catalog-form');
  const cancelBtn = document.getElementById('cancel-catalog-edit-btn');
  const seedBtn = document.getElementById('seed-catalog-btn');

  setupDropZone(
    'catalog-drop-zone',
    'catalog-file-input',
    'catalog-preview-wrap',
    'catalog-preview-img',
    'catalog-preview-name',
    'catalog',
    { readyStatusText: 'Ready to upload to catalog-images' }
  );

  async function saveCapabilityRecord(payload, capabilityId = '') {
    const { id: _ignoredId, ...updateFields } = payload;

    // 1. Editing an existing capability: run explicit .update(...).eq('id', capabilityId)
    if (capabilityId) {
      const { data: updatedRows, error: updateError } = await supabase
        .from('catalog_capabilities')
        .update(updateFields)
        .eq('id', capabilityId)
        .select('id');

      if (updateError && updateError.code !== '22P02') {
        throw updateError;
      }

      if (Array.isArray(updatedRows) && updatedRows.length > 0) {
        return { mode: 'update', row: updatedRows[0] };
      }

      // If no row matched by id (for example, edited from products.json fallback or slug lookup), check by slug
      const lookupSlugs = Array.from(new Set([capabilityId, payload.slug].filter(Boolean)));
      for (const lookupSlug of lookupSlugs) {
        const { data: existingBySlug, error: lookupError } = await supabase
          .from('catalog_capabilities')
          .select('id')
          .eq('slug', lookupSlug)
          .limit(1);

        if (lookupError) throw lookupError;

        if (Array.isArray(existingBySlug) && existingBySlug.length > 0) {
          const matchedId = existingBySlug[0].id;
          const { error: slugUpdateError } = await supabase
            .from('catalog_capabilities')
            .update(updateFields)
            .eq('id', matchedId);
          if (slugUpdateError) throw slugUpdateError;
          return { mode: 'update', row: existingBySlug[0] };
        }
      }
    }

    // 2. Creating a new capability (or first DB save of a fallback record): run explicit .insert(...)
    let insertRes = await supabase
      .from('catalog_capabilities')
      .insert([payload])
      .select('id');

    // Handle tables where id is a server-generated UUID rather than text slug
    if (insertRes.error && insertRes.error.code === '22P02') {
      insertRes = await supabase
        .from('catalog_capabilities')
        .insert([updateFields])
        .select('id');
    }

    if (insertRes.error) {
      throw insertRes.error;
    }

    return { mode: 'insert', row: insertRes.data?.[0] || null };
  }

  cancelBtn.addEventListener('click', () => {
    form.reset();
    document.getElementById('catalog-edit-id').value = '';
    const fileInput = document.getElementById('catalog-file-input');
    if (fileInput) fileInput.value = '';
    document.getElementById('catalog-form-heading').textContent = 'Manage Fabrication Capability';
    document.getElementById('catalog-submit-btn').textContent = 'Save Catalog Capability';
    cancelBtn.style.display = 'none';
    clearDropZonePreview('catalog-preview-wrap', 'catalog-preview-img', 'catalog-preview-name', 'catalog');
  });

  // Seed 18 Default Catalog Products from /products.json
  seedBtn.addEventListener('click', async () => {
    seedBtn.disabled = true;
    seedBtn.textContent = 'Importing 18 products...';
    try {
      const res = await fetch('/products.json');
      const items = await res.json();

      let successCount = 0;
      for (const item of items) {
        const payload = {
          id: item.id,
          slug: item.id,
          category: item.category,
          title: item.title,
          description: item.description,
          design_scope: item.design_scope,
          where_to_use: item.where_to_use,
          tech_specs: item.tech_specs,
          customization: item.customization,
          image_url: item.image_placeholder
        };

        try {
          await saveCapabilityRecord(payload, item.id);
          successCount++;
        } catch (seedItemErr) {
          console.warn(`Could not seed capability "${item.id}":`, seedItemErr.message);
        }
      }

      showToast(`Successfully seeded ${successCount} products into catalog_capabilities!`);
      await loadCatalog();
    } catch (err) {
      showToast('Error seeding catalog: ' + err.message, true);
    } finally {
      seedBtn.disabled = false;
      seedBtn.textContent = 'Seed 18 Default Catalog Products';
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('catalog-edit-id').value.trim();
    const slug = document.getElementById('catalog-slug').value.trim();
    const category = document.getElementById('catalog-category').value;
    const title = document.getElementById('catalog-title').value.trim();
    const description = document.getElementById('catalog-description').value.trim();
    const design_scope = document.getElementById('catalog-design-scope').value.split('\n').map((s) => s.trim()).filter(Boolean);
    const where_to_use = document.getElementById('catalog-where-to-use').value.split('\n').map((s) => s.trim()).filter(Boolean);
    const thickness = document.getElementById('catalog-thickness').value.trim();
    const materials = document.getElementById('catalog-materials').value.trim();
    const finishes = document.getElementById('catalog-finishes').value.trim();
    const customization = document.getElementById('catalog-customization').value.trim();
    const submitBtn = document.getElementById('catalog-submit-btn');

    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving to catalog-images bucket...';

    try {
      const existing = editId ? state.catalog.find((c) => (c.slug || c.id) === editId || String(c.id) === editId) : null;
      const capabilityId = existing?.id || editId || '';
      const previousImageUrl = existing?.image_url || null;
      let imageUrl = null;
      const file = state.uploadedFiles.catalog;

      if (file) {
        const uploadRes = await uploadFileToBucket(BUCKETS.CATALOG_IMAGES, file);
        if (!uploadRes?.success || !uploadRes.publicUrl) {
          throw new Error(uploadRes?.error || 'Failed to upload image to catalog-images bucket.');
        }
        imageUrl = uploadRes.publicUrl;
      } else if (editId) {
        imageUrl = existing?.image_url || existing?.image_placeholder;
      }

      if (!imageUrl) {
        imageUrl = '/Images/cnc-leaf-petals-door-grill.svg';
      }

      const payload = {
        id: capabilityId || slug,
        slug,
        category,
        title,
        description,
        design_scope,
        where_to_use,
        tech_specs: { thickness, materials, finishes },
        customization,
        image_url: imageUrl
      };

      await saveCapabilityRecord(payload, capabilityId);

      if (previousImageUrl && previousImageUrl !== imageUrl) {
        await removeStorageObjectByUrl(previousImageUrl, BUCKETS.CATALOG_IMAGES);
      }

      showToast(capabilityId ? 'Capability specs updated successfully.' : 'Catalog capability saved successfully.');
      cancelBtn.click();
      await loadCatalog();
    } catch (err) {
      showToast('Error saving capability: ' + err.message, true);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = document.getElementById('catalog-edit-id').value
        ? 'Update Capability Specs'
        : 'Save Catalog Capability';
    }
  });
}

// ==============================================================================
// 7. TAB 4: BLOG & ARTICLE PUBLISHER CONTROLLER
// ==============================================================================
async function loadBlogs() {
  const tbody = document.getElementById('blogs-tbody');
  const countBadge = document.getElementById('count-blogs');
  const countLabel = document.getElementById('blogs-count-label');

  try {
    const { data, error } = await supabase
      .from('blogs')
      .select('*')
      .order('published_date', { ascending: false });

    if (error) throw error;
    state.blogs = data || [];
    countBadge.textContent = state.blogs.length;
    countLabel.textContent = state.blogs.length;
    renderBlogsTable(state.blogs);
  } catch (err) {
    console.warn('Error loading blogs:', err);
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--admin-muted);">Articles ready.</td></tr>`;
  }
}

function renderBlogsTable(items) {
  const tbody = document.getElementById('blogs-tbody');
  if (!items || items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 2rem; color: var(--admin-muted);">
          No published journal articles found. Write your first article above.
        </td>
      </tr>
    `;
    return;
  }

  const cacheBust = Date.now();
  tbody.innerHTML = items.map((item) => {
    const thumbUrl =
      item.cover_image_url ||
      item.cover_image ||
      'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80';
    return `
    <tr>
      <td>
        <img src="${escapeInquiryHtml(withCacheBuster(thumbUrl, cacheBust))}" alt="${escapeInquiryHtml(item.title)}" style="width: 60px; height: 40px; object-fit: cover; border-radius: 4px; border: 1px solid var(--admin-border);" />
      </td>
      <td>
        <strong style="color: var(--admin-primary);">${escapeInquiryHtml(item.title)}</strong>
        <div style="font-size: 0.7rem; color: var(--admin-muted); max-width: 300px;">${escapeInquiryHtml(item.summary || '')}</div>
      </td>
      <td><span class="source-badge">${escapeInquiryHtml(item.category_badge || 'CNC Engineering')}</span></td>
      <td style="font-size: 0.75rem;">${escapeInquiryHtml(item.author || 'K. Sanjeev Singha')}</td>
      <td style="font-size: 0.75rem; white-space: nowrap;">${escapeInquiryHtml(formatDate(item.published_date || item.created_at))}</td>
      <td>
        <div style="display: flex; gap: 0.35rem;">
          <a href="article.html?id=${encodeURIComponent(item.id)}" target="_blank" class="admin-btn admin-btn-secondary admin-btn-sm">View</a>
          <button class="admin-btn admin-btn-secondary admin-btn-sm edit-blog-btn" data-id="${escapeInquiryHtml(item.id)}">Edit</button>
          <button class="admin-btn admin-btn-danger admin-btn-sm delete-blog-btn" data-id="${escapeInquiryHtml(item.id)}">Delete</button>
        </div>
      </td>
    </tr>
  `;
  }).join('');

  // Attach Edit Handlers
  tbody.querySelectorAll('.edit-blog-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const item = state.blogs.find((b) => String(b.id) === String(id));
      if (!item) return;

      state.uploadedFiles.blog = null;
      state.sourceFiles.blog = null;
      setDropZoneCropBtnVisible('blog', false);
      revokeTrackedPreviewUrl('dropzone-blog');
      const fileInput = document.getElementById('blog-file-input');
      if (fileInput) fileInput.value = '';

      const existingCover = item.cover_image_url || item.cover_image || '';
      const coverUrlInput = document.getElementById('blog-cover-url');
      if (coverUrlInput) coverUrlInput.value = existingCover;

      document.getElementById('blog-edit-id').value = item.id;
      document.getElementById('blog-title').value = item.title || '';
      document.getElementById('blog-category').value = item.category_badge || 'CNC Engineering';
      document.getElementById('blog-reading-time').value = item.reading_time || '5 min read';
      document.getElementById('blog-author').value = item.author || 'K. Sanjeev Singha';
      document.getElementById('blog-summary').value = item.summary || '';
      document.getElementById('blog-content').value = item.content || '';

      const previewWrap = document.getElementById('blog-preview-wrap');
      const previewImg = document.getElementById('blog-preview-img');
      const previewName = document.getElementById('blog-preview-name');
      const previewStatus = document.getElementById('blog-preview-status');
      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = existingCover ? 'flex' : 'none';
        previewImg.src = existingCover ? withCacheBuster(existingCover) : '';
        previewName.textContent = existingCover ? 'Existing cover photo on file (click or drag to replace)' : '';
      }
      if (previewStatus) previewStatus.textContent = existingCover ? 'Saved in blog-images' : '';

      document.getElementById('blog-form-heading').textContent = 'Edit Journal Article: ' + item.title;
      document.getElementById('blog-submit-btn').textContent = 'Update Article';
      document.getElementById('cancel-blog-edit-btn').style.display = 'inline-block';
      window.scrollTo({ top: document.getElementById('tab-blogs').offsetTop - 80, behavior: 'smooth' });
    });
  });

  // Attach Delete Handlers
  tbody.querySelectorAll('.delete-blog-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      const item = state.blogs.find((b) => String(b.id) === String(id));
      if (confirm('Delete this article from the studio journal?')) {
        try {
          const { error } = await supabase.from('blogs').delete().eq('id', id);
          if (error) throw error;

          const storedCover = item?.cover_image_url || item?.cover_image;
          if (storedCover) {
            await removeStorageObjectByUrl(storedCover, BUCKETS.BLOG_IMAGES);
          }

          if (document.getElementById('blog-edit-id')?.value === String(id)) {
            document.getElementById('cancel-blog-edit-btn')?.click();
          }

          showToast('Article and cover image deleted.');
          loadBlogs();
        } catch (err) {
          showToast('Error deleting article: ' + err.message, true);
        }
      }
    });
  });
}

function initBlogForm() {
  const form = document.getElementById('blog-form');
  const cancelBtn = document.getElementById('cancel-blog-edit-btn');
  const coverUrlInput = document.getElementById('blog-cover-url');

  setupDropZone(
    'blog-drop-zone',
    'blog-file-input',
    'blog-preview-wrap',
    'blog-preview-img',
    'blog-preview-name',
    'blog',
    {
      readyStatusText: 'Ready to upload to blog-images',
      onClear: () => {
        if (coverUrlInput) coverUrlInput.value = '';
      }
    }
  );

  // Keep live preview synchronized if an external image URL is pasted into #blog-cover-url
  if (coverUrlInput) {
    coverUrlInput.addEventListener('input', () => {
      const urlVal = coverUrlInput.value.trim();
      const previewWrap = document.getElementById('blog-preview-wrap');
      const previewImg = document.getElementById('blog-preview-img');
      const previewName = document.getElementById('blog-preview-name');
      const previewStatus = document.getElementById('blog-preview-status');

      if (urlVal && /^https?:\/\//i.test(urlVal)) {
        state.uploadedFiles.blog = null;
        state.sourceFiles.blog = null;
        setDropZoneCropBtnVisible('blog', false);
        revokeTrackedPreviewUrl('dropzone-blog');
        const fileInput = document.getElementById('blog-file-input');
        if (fileInput) fileInput.value = '';

        if (previewWrap && previewImg && previewName) {
          previewWrap.style.display = 'flex';
          previewImg.src = withCacheBuster(urlVal);
          previewName.textContent = 'External cover URL';
        }
        if (previewStatus) previewStatus.textContent = 'Using URL on publish';
      } else if (!urlVal && !state.uploadedFiles.blog) {
        clearDropZonePreview('blog-preview-wrap', 'blog-preview-img', 'blog-preview-name', 'blog');
      }
    });
  }

  cancelBtn.addEventListener('click', () => {
    form.reset();
    document.getElementById('blog-edit-id').value = '';
    if (coverUrlInput) coverUrlInput.value = '';
    const fileInput = document.getElementById('blog-file-input');
    if (fileInput) fileInput.value = '';
    document.getElementById('blog-form-heading').textContent = 'Publish Studio Journal Article';
    document.getElementById('blog-submit-btn').textContent = 'Publish Article';
    cancelBtn.style.display = 'none';
    clearDropZonePreview('blog-preview-wrap', 'blog-preview-img', 'blog-preview-name', 'blog');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('blog-edit-id').value.trim();
    const title = document.getElementById('blog-title').value.trim();
    const category_badge = document.getElementById('blog-category').value;
    const reading_time = document.getElementById('blog-reading-time').value.trim();
    const author = document.getElementById('blog-author').value.trim();
    const summary = document.getElementById('blog-summary').value.trim();
    const content = document.getElementById('blog-content').value.trim();
    const submitBtn = document.getElementById('blog-submit-btn');

    submitBtn.disabled = true;
    submitBtn.textContent = 'Uploading to blog-images bucket...';

    try {
      const existing = editId ? state.blogs.find((b) => String(b.id) === String(editId)) : null;
      const previousCoverUrl = existing?.cover_image_url || existing?.cover_image || null;
      let coverUrl = coverUrlInput?.value.trim() || null;
      const file = state.uploadedFiles.blog;

      if (file) {
        const uploadRes = await uploadFileToBucket(BUCKETS.BLOG_IMAGES, file);
        if (!uploadRes?.success || !uploadRes.publicUrl) {
          throw new Error(uploadRes?.error || 'Failed to upload cover image to blog-images bucket.');
        }
        coverUrl = uploadRes.publicUrl;
        if (coverUrlInput) coverUrlInput.value = coverUrl;
      } else if (!coverUrl && editId) {
        coverUrl = previousCoverUrl;
      }

      if (!coverUrl) {
        coverUrl = 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1200&q=80';
      }

      const payload = {
        title,
        category_badge,
        reading_time,
        author,
        summary,
        content,
        cover_image_url: coverUrl,
        published_date: existing?.published_date || new Date().toISOString()
      };

      if (editId) {
        const { error } = await supabase.from('blogs').update(payload).eq('id', editId);
        if (error) throw error;

        if (previousCoverUrl && previousCoverUrl !== coverUrl) {
          await removeStorageObjectByUrl(previousCoverUrl, BUCKETS.BLOG_IMAGES);
        }
        showToast('Article updated successfully.');
      } else {
        const { error } = await supabase.from('blogs').insert([payload]);
        if (error) throw error;
        showToast('Article published to Studio Journal.');
      }

      cancelBtn.click();
      await loadBlogs();
    } catch (err) {
      showToast('Error publishing article: ' + err.message, true);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = document.getElementById('blog-edit-id').value
        ? 'Update Article'
        : 'Publish Article';
    }
  });
}

// ==============================================================================
// 8. TAB 5: HOME & ABOUT PAGE ASSETS CONTROLLER
// ==============================================================================
function formatAssetSaveError(err) {
  const msg = err?.message || String(err || 'Unknown error');
  if (err?.code === '42501' || /row-level security/i.test(msg)) {
    return 'Permission denied by Supabase RLS on page_assets. Sign in with your Supabase Admin account (not Studio Desk Session bypass) or apply the page_assets policy in supabase/schema.sql.';
  }
  return msg;
}

async function loadAssets() {
  const tbody = document.getElementById('assets-tbody');
  const countBadge = document.getElementById('count-assets');
  const countLabel = document.getElementById('assets-count-label');

  try {
    let { data, error } = await supabase
      .from('page_assets')
      .select('*')
      .order('updated_at', { ascending: false });

    if (error && error.code === '42703') {
      const fallbackRes = await supabase
        .from('page_assets')
        .select('*');
      data = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (error) throw error;
    state.assets = data || [];
    countBadge.textContent = state.assets.length;
    countLabel.textContent = state.assets.length;
    renderAssetsTable(state.assets);
    syncStaticSlotPreviews(state.assets);
  } catch (err) {
    console.warn('Error loading page assets:', err);
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--admin-muted);">Site assets ready.</td></tr>`;
  }
}

function renderAssetsTable(items) {
  const tbody = document.getElementById('assets-tbody');
  if (!items || items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 2rem; color: var(--admin-muted);">
          No custom page assets saved. Use the form above to add marquee slides or foundation photos.
        </td>
      </tr>
    `;
    return;
  }

  const cacheBust = Date.now();
  tbody.innerHTML = items.map((item) => `
    <tr>
      <td>
        <img src="${escapeInquiryHtml(withCacheBuster(item.image_url, cacheBust))}" alt="${escapeInquiryHtml(item.title)}" style="width: 50px; height: 50px; object-fit: cover; border-radius: 4px; border: 1px solid var(--admin-border);" />
      </td>
      <td><strong>${escapeInquiryHtml((item.page_name || '').toUpperCase())}</strong></td>
      <td><code>${escapeInquiryHtml(item.section_name)}</code></td>
      <td>${escapeInquiryHtml(item.title)}</td>
      <td style="font-size: 0.75rem;">${escapeInquiryHtml(formatDate(item.updated_at || item.created_at))}</td>
      <td>
        <div style="display: flex; gap: 0.35rem;">
          <button class="admin-btn admin-btn-secondary admin-btn-sm edit-asset-btn" data-id="${escapeInquiryHtml(item.id)}">Edit</button>
          <button class="admin-btn admin-btn-danger admin-btn-sm delete-asset-btn" data-id="${escapeInquiryHtml(item.id)}">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');

  // Attach Edit Handlers
  tbody.querySelectorAll('.edit-asset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const item = state.assets.find((a) => String(a.id) === String(id));
      if (!item) return;

      state.uploadedFiles.asset = null;
      state.sourceFiles.asset = null;
      setDropZoneCropBtnVisible('asset', false);
      revokeTrackedPreviewUrl('dropzone-asset');
      const fileInput = document.getElementById('asset-file-input');
      if (fileInput) fileInput.value = '';

      document.getElementById('asset-edit-id').value = item.id;
      document.getElementById('asset-page').value = item.page_name || 'home';
      document.getElementById('asset-section').value = item.section_name || 'home-marquee';
      document.getElementById('asset-title').value = item.title || '';

      const previewWrap = document.getElementById('asset-preview-wrap');
      const previewImg = document.getElementById('asset-preview-img');
      const previewName = document.getElementById('asset-preview-name');
      const previewStatus = document.getElementById('asset-preview-status');
      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = item.image_url ? 'flex' : 'none';
        previewImg.src = item.image_url ? withCacheBuster(item.image_url) : '';
        previewName.textContent = 'Existing asset image on file (click or drag to replace)';
      }
      if (previewStatus) previewStatus.textContent = 'Saved in site-assets';

      document.getElementById('asset-form-heading').textContent = 'Edit Page Asset: ' + item.title;
      document.getElementById('asset-submit-btn').textContent = 'Update Page Asset';
      document.getElementById('cancel-asset-edit-btn').style.display = 'inline-block';
      window.scrollTo({ top: document.getElementById('tab-assets').offsetTop - 80, behavior: 'smooth' });
    });
  });

  // Attach Delete Handlers
  tbody.querySelectorAll('.delete-asset-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      const item = state.assets.find((a) => String(a.id) === String(id));
      if (confirm('Delete this page asset from database?')) {
        try {
          const { error } = await supabase.from('page_assets').delete().eq('id', id);
          if (error) throw error;

          if (item?.image_url) {
            await removeStorageObjectByUrl(item.image_url, BUCKETS.SITE_ASSETS);
          }

          if (document.getElementById('asset-edit-id')?.value === String(id)) {
            document.getElementById('cancel-asset-edit-btn')?.click();
          }

          showToast('Page asset and storage image deleted.');
          await loadAssets();
        } catch (err) {
          showToast('Error deleting asset: ' + formatAssetSaveError(err), true);
        }
      }
    });
  });
}

function syncStaticSlotPreviews(items) {
  const slotCards = document.querySelectorAll('#static-asset-slots-grid .static-slot-card');
  if (!slotCards.length) return;

  const cacheBust = Date.now();

  slotCards.forEach((card) => {
    const section = card.getAttribute('data-slot-section');
    const page = card.getAttribute('data-slot-page');
    const previewImg = document.getElementById(`slot-preview-${section}`);
    const emptyLabel = document.getElementById(`slot-empty-${section}`);
    const fileInput = document.getElementById(`slot-file-${section}`);
    if (!previewImg) return;

    // Preserve unsaved local cropped/staged preview if the user currently has a file staged in this slot
    if (state.slotFiles[section] || (fileInput?.files && fileInput.files.length > 0)) {
      return;
    }

    const match = (items || []).find(
      (a) => a.section_name === section && (!page || a.page_name === page)
    );

    revokeTrackedPreviewUrl(`slot-${section}`);

    if (match && match.image_url) {
      previewImg.src = withCacheBuster(match.image_url, cacheBust);
      previewImg.style.display = 'block';
      if (emptyLabel) emptyLabel.style.display = 'none';
    } else {
      previewImg.src = '';
      previewImg.style.display = 'none';
      if (emptyLabel) emptyLabel.style.display = 'inline';
    }
  });
}

function initStaticPreviewSlotHandlers() {
  const CATEGORY_GALLERY_MAP = {
    'home-app-decor': {
      sub_gallery: 'decor',
      category: 'Architectural Decor',
      defaultTitle: 'Custom Home Decor',
      label: 'Home Decor'
    },
    'home-app-furniture': {
      sub_gallery: 'furniture',
      category: 'Bespoke Furniture',
      defaultTitle: 'Furniture & Woodworking',
      label: 'Furniture'
    },
    'home-app-retail': {
      sub_gallery: 'retail',
      category: 'Retail & Commercial',
      defaultTitle: 'Retail & Event Displays',
      label: 'Retail'
    },
    'home-app-art': {
      sub_gallery: 'art',
      category: 'Fine Art & Sculptures',
      defaultTitle: 'Figurines & Art',
      label: 'Art & Figurines'
    }
  };

  function setSlotStatus(section, message, type = 'info') {
    const statusEl = document.getElementById(`slot-status-${section}`);
    if (!statusEl) return;

    if (!message) {
      statusEl.textContent = '';
      statusEl.style.display = 'none';
      statusEl.removeAttribute('role');
      return;
    }

    statusEl.textContent = message;
    statusEl.style.display = 'block';
    statusEl.style.fontWeight = type === 'info' ? '500' : '600';
    statusEl.setAttribute('role', type === 'error' || type === 'warning' ? 'alert' : 'status');

    if (type === 'error') {
      statusEl.style.color = '#900C22';
    } else if (type === 'warning') {
      statusEl.style.color = '#9A4B00';
    } else if (type === 'success') {
      statusEl.style.color = '#1E6B37';
    } else {
      statusEl.style.color = 'var(--admin-muted)';
    }
  }

  function restoreSavedSlotPreview(section, page) {
    const previewImg = document.getElementById(`slot-preview-${section}`);
    const emptyLabel = document.getElementById(`slot-empty-${section}`);
    const cropBtn = document.querySelector(`.slot-crop-btn[data-slot-section="${section}"]`);

    delete state.slotFiles[section];
    delete state.slotSourceFiles[section];
    revokeTrackedPreviewUrl(`slot-${section}`);

    setSlotStatus(section, '');
    if (cropBtn) cropBtn.style.display = 'none';

    const savedMatch = (state.assets || []).find(
      (a) => a.section_name === section && (!page || a.page_name === page)
    );
    if (previewImg) {
      if (savedMatch?.image_url) {
        previewImg.src = withCacheBuster(savedMatch.image_url);
        previewImg.style.display = 'block';
        if (emptyLabel) emptyLabel.style.display = 'none';
      } else {
        previewImg.src = '';
        previewImg.style.display = 'none';
        if (emptyLabel) emptyLabel.style.display = 'inline';
      }
    }
  }

  function applyStagedSlotFile(section, finalFile, rawSourceFile, meta = {}) {
    const previewImg = document.getElementById(`slot-preview-${section}`);
    const emptyLabel = document.getElementById(`slot-empty-${section}`);
    const cropBtn = document.querySelector(`.slot-crop-btn[data-slot-section="${section}"]`);

    state.slotFiles[section] = finalFile;
    state.slotSourceFiles[section] = rawSourceFile;

    const objectUrl = setTrackedPreviewUrl(`slot-${section}`, finalFile);
    if (previewImg) {
      previewImg.src = objectUrl;
      previewImg.style.display = 'block';
    }
    if (emptyLabel) emptyLabel.style.display = 'none';

    let readyMsg = 'Image ready to save';
    if (meta.action === 'crop' && meta.width && meta.height) {
      readyMsg = `Cropped ${meta.width}x${meta.height} (${meta.ratioLabel}) ready to save`;
    } else if (meta.action === 'fit-full') {
      readyMsg = isSvgImageFile(finalFile)
        ? 'Vector SVG ready to save'
        : 'Full image (Fit Frame) ready to save';
    }
    setSlotStatus(section, readyMsg, 'info');

    if (cropBtn) {
      cropBtn.style.display = isSvgImageFile(rawSourceFile) ? 'none' : 'inline-flex';
    }
  }

  async function runSlotCropper(section, page, rawFile, input, isReAdjust = false) {
    if (!isValidImageFile(rawFile)) {
      const msg = 'Please select a valid image file (JPG, PNG, WEBP, GIF, or SVG).';
      setSlotStatus(section, msg, 'error');
      showToast(msg, true);
      if (input) input.value = '';
      return;
    }

    if (isSvgImageFile(rawFile)) {
      applyStagedSlotFile(section, rawFile, rawFile, { action: 'fit-full' });
      return;
    }

    const result = await openImageCropper(rawFile, getCropProfile(section));
    if (result.action === 'crop' || result.action === 'fit-full') {
      applyStagedSlotFile(section, result.file, rawFile, result);
    } else if (!isReAdjust && !state.slotFiles[section]) {
      if (input) input.value = '';
      restoreSavedSlotPreview(section, page);
    }
  }

  async function isImageReferencedInGallery(imageUrl) {
    if (!imageUrl) return false;
    try {
      const { data, error } = await supabase
        .from('portfolio_galleries')
        .select('id')
        .eq('image_url', imageUrl)
        .limit(1);
      if (error) return true;
      return Array.isArray(data) && data.length > 0;
    } catch {
      return true;
    }
  }

  async function syncCategorySlotToGallery(section, cardTitle, imageUrl) {
    const target = CATEGORY_GALLERY_MAP[section];
    if (!target) {
      return { skipped: true };
    }

    try {
      const { data: existingRows, error: checkError } = await supabase
        .from('portfolio_galleries')
        .select('id, sub_gallery, category')
        .eq('image_url', imageUrl);

      if (checkError) {
        throw checkError;
      }

      const alreadyInCategory = (existingRows || []).some(
        (row) => row.sub_gallery === target.sub_gallery || row.category === target.category
      );

      if (alreadyInCategory) {
        return { synced: true, duplicate: true, target };
      }

      const cleanTitle =
        String(cardTitle || '')
          .replace(/\s+preview\s*$/i, '')
          .trim() || target.defaultTitle;

      const galleryPayload = {
        title: cleanTitle,
        category: target.category,
        sub_gallery: target.sub_gallery,
        caption: '',
        specs_chip: target.category,
        image_url: imageUrl
      };

      const { data: insertedRows, error: insertError } = await supabase
        .from('portfolio_galleries')
        .insert([galleryPayload])
        .select('id');

      if (insertError) {
        throw insertError;
      }

      if (!Array.isArray(insertedRows) || insertedRows.length === 0) {
        throw new Error('Gallery insert returned no saved row. Check portfolio_galleries RLS policies.');
      }

      return { synced: true, duplicate: false, target };
    } catch (err) {
      const reason = err?.message || String(err || 'Unknown gallery sync error');
      console.warn(`Category gallery sync warning (${section} -> ${target.sub_gallery}):`, err);
      return { synced: false, error: reason, target };
    }
  }

  async function upsertSlotPageAsset(page, section, title, imageUrl) {
    let lookupRes = await supabase
      .from('page_assets')
      .select('id, image_url')
      .eq('page_name', page)
      .eq('section_name', section)
      .order('updated_at', { ascending: false });

    if (lookupRes.error && lookupRes.error.code === '42703') {
      lookupRes = await supabase
        .from('page_assets')
        .select('id, image_url')
        .eq('page_name', page)
        .eq('section_name', section);
    }

    if (lookupRes.error) {
      throw lookupRes.error;
    }

    const existingRows = lookupRes.data || [];
    const basePayload = {
      page_name: page,
      section_name: section,
      title,
      image_url: imageUrl
    };
    const payloadWithTimestamp = {
      ...basePayload,
      updated_at: new Date().toISOString()
    };

    if (existingRows.length > 0) {
      const primaryRow = existingRows[0];
      let updateRes = await supabase
        .from('page_assets')
        .update(payloadWithTimestamp)
        .eq('id', primaryRow.id)
        .select('id, image_url');

      if (updateRes.error && updateRes.error.code === '42703') {
        updateRes = await supabase
          .from('page_assets')
          .update(basePayload)
          .eq('id', primaryRow.id)
          .select('id, image_url');
      }

      if (updateRes.error) {
        throw updateRes.error;
      }

      if (!Array.isArray(updateRes.data) || updateRes.data.length === 0) {
        throw new Error(
          'Database update on page_assets affected 0 rows. Sign in with your Supabase Admin account or check page_assets RLS update policies.'
        );
      }

      // Remove stale duplicate rows for this exact slot so page_assets stays clean
      const duplicateRows = existingRows.slice(1);
      for (const dup of duplicateRows) {
        await supabase.from('page_assets').delete().eq('id', dup.id);
      }

      // Clean up replaced storage files only when not mirrored in portfolio_galleries
      const staleUrls = new Set(
        existingRows
          .map((row) => row.image_url)
          .filter((url) => url && url !== imageUrl)
      );
      for (const oldUrl of staleUrls) {
        const stillInGallery = await isImageReferencedInGallery(oldUrl);
        if (!stillInGallery) {
          await removeStorageObjectByUrl(oldUrl, BUCKETS.SITE_ASSETS);
        }
      }

      return updateRes.data[0];
    }

    let insertRes = await supabase
      .from('page_assets')
      .insert([payloadWithTimestamp])
      .select('id, image_url');

    if (insertRes.error && insertRes.error.code === '42703') {
      insertRes = await supabase
        .from('page_assets')
        .insert([basePayload])
        .select('id, image_url');
    }

    if (insertRes.error) {
      throw insertRes.error;
    }

    if (!Array.isArray(insertRes.data) || insertRes.data.length === 0) {
      throw new Error(
        'Database insert on page_assets returned no saved row. Sign in with your Supabase Admin account or check page_assets RLS insert policies.'
      );
    }

    return insertRes.data[0];
  }

  const slotInputs = document.querySelectorAll('#static-asset-slots-grid .slot-file-input');
  slotInputs.forEach((input) => {
    input.addEventListener('click', () => {
      input.value = '';
    });

    input.addEventListener('change', () => {
      const card = input.closest('.static-slot-card');
      const section = card?.getAttribute('data-slot-section');
      const page = card?.getAttribute('data-slot-page');
      if (!section) return;

      const file = input.files && input.files[0];
      if (!file) {
        if (!state.slotFiles[section]) {
          restoreSavedSlotPreview(section, page);
        }
        return;
      }

      runSlotCropper(section, page, file, input, false);
    });
  });

  const slotCropButtons = document.querySelectorAll('#static-asset-slots-grid .slot-crop-btn');
  slotCropButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const section = btn.getAttribute('data-slot-section');
      const card = btn.closest('.static-slot-card');
      const page = card?.getAttribute('data-slot-page');
      const input = document.getElementById(`slot-file-${section}`);
      const rawFile = state.slotSourceFiles[section] || state.slotFiles[section];
      if (!rawFile) {
        const msg = 'Please select an image file for this slot first.';
        setSlotStatus(section, msg, 'error');
        showToast(msg, true);
        return;
      }
      runSlotCropper(section, page, rawFile, input, true);
    });
  });

  const slotButtons = document.querySelectorAll('#static-asset-slots-grid .slot-upload-btn');
  slotButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const section = btn.getAttribute('data-slot-section');
      const page = btn.getAttribute('data-slot-page') || 'home';
      const title = btn.getAttribute('data-slot-title') || section;
      const fileInput = document.getElementById(`slot-file-${section}`);
      const file = state.slotFiles[section] || (fileInput?.files && fileInput.files[0]);

      if (!file) {
        const msg = 'Please select an image file for this preview card first.';
        setSlotStatus(section, msg, 'error');
        showToast(msg, true);
        return;
      }

      if (!isValidImageFile(file)) {
        const msg = 'Please select a valid image file (JPG, PNG, WEBP, GIF, or SVG).';
        setSlotStatus(section, msg, 'error');
        showToast(msg, true);
        if (fileInput) fileInput.value = '';
        return;
      }

      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Uploading to site-assets...';
      setSlotStatus(section, 'Uploading image to site-assets...', 'info');

      let step = 'storage';
      try {
        const uploadRes = await uploadFileToBucket(BUCKETS.SITE_ASSETS, file);
        if (!uploadRes?.success || !uploadRes.publicUrl) {
          throw new Error(uploadRes?.error || 'Upload to site-assets bucket failed.');
        }
        const imageUrl = uploadRes.publicUrl;

        step = 'database';
        btn.textContent = 'Saving to page_assets...';
        setSlotStatus(section, 'Saving image URL to page_assets...', 'info');

        await upsertSlotPageAsset(page, section, title, imageUrl);

        if (fileInput) fileInput.value = '';
        delete state.slotFiles[section];
        delete state.slotSourceFiles[section];
        revokeTrackedPreviewUrl(`slot-${section}`);

        const cropBtn = document.querySelector(`.slot-crop-btn[data-slot-section="${section}"]`);
        if (cropBtn) cropBtn.style.display = 'none';

        // Immediately refresh admin thumbnail using the saved public URL with cache-busting
        const previewImg = document.getElementById(`slot-preview-${section}`);
        const emptyLabel = document.getElementById(`slot-empty-${section}`);
        if (previewImg) {
          previewImg.src = withCacheBuster(imageUrl);
          previewImg.style.display = 'block';
        }
        if (emptyLabel) emptyLabel.style.display = 'none';

        // Mirror only the 4 homepage category preview slots into portfolio_galleries
        let gallerySyncResult = { skipped: true };
        if (CATEGORY_GALLERY_MAP[section]) {
          btn.textContent = 'Syncing to gallery...';
          setSlotStatus(section, 'Saved to page_assets. Syncing to category gallery...', 'info');
          gallerySyncResult = await syncCategorySlotToGallery(section, title, imageUrl);
        }

        if (gallerySyncResult.skipped) {
          setSlotStatus(section, 'Saved to site-assets & page_assets.', 'success');
          showToast(`Saved "${title}" (${section}) to site-assets & page_assets.`);
        } else if (gallerySyncResult.synced) {
          const galleryLabel = gallerySyncResult.target.label;
          if (gallerySyncResult.duplicate) {
            setSlotStatus(section, `Saved to page_assets (already in ${galleryLabel} gallery).`, 'success');
            showToast(`Saved "${title}" to page_assets (already listed in ${galleryLabel} gallery).`);
          } else {
            setSlotStatus(section, `Saved & synced to ${galleryLabel} gallery.`, 'success');
            showToast(`Saved "${title}" and mirrored it to the ${galleryLabel} gallery.`);
          }
        } else {
          const warnMsg = `Saved to page_assets, but ${gallerySyncResult.target.label} gallery sync failed: ${gallerySyncResult.error}`;
          setSlotStatus(section, warnMsg, 'warning');
          showToast(warnMsg, true);
        }

        await loadAssets();
        if (gallerySyncResult.synced && !gallerySyncResult.duplicate) {
          await loadPortfolio();
        }
      } catch (err) {
        console.error(`Error saving preview card (${section}) at ${step} step:`, err);
        const stepLabel = step === 'storage' ? 'Storage upload failed' : 'page_assets save failed';
        const errMsg = `${stepLabel}: ${formatAssetSaveError(err)}`;
        setSlotStatus(section, errMsg, 'error');
        showToast(errMsg, true);
      } finally {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    });
  });
}

function initAssetForm() {
  const form = document.getElementById('asset-form');
  const cancelBtn = document.getElementById('cancel-asset-edit-btn');
  const pageSelect = document.getElementById('asset-page');
  const sectionSelect = document.getElementById('asset-section');

  initStaticPreviewSlotHandlers();

  setupDropZone(
    'asset-drop-zone',
    'asset-file-input',
    'asset-preview-wrap',
    'asset-preview-img',
    'asset-preview-name',
    'asset',
    {
      readyStatusText: 'Ready to upload to site-assets',
      getCropProfile: () => getCropProfile(sectionSelect?.value || 'home-marquee')
    }
  );

  // Keep Target Page aligned with selected section slot so assets always land on the right page
  if (sectionSelect && pageSelect) {
    sectionSelect.addEventListener('change', () => {
      const val = sectionSelect.value;
      if (val === 'foundation-story' || val === 'about-hero') {
        pageSelect.value = 'about';
      } else if (val.startsWith('home-')) {
        pageSelect.value = 'home';
      }
    });
  }

  cancelBtn.addEventListener('click', () => {
    form.reset();
    document.getElementById('asset-edit-id').value = '';
    const fileInput = document.getElementById('asset-file-input');
    if (fileInput) fileInput.value = '';
    document.getElementById('asset-form-heading').textContent = 'Upload Marquee Slide or Custom Page Asset';
    document.getElementById('asset-submit-btn').textContent = 'Save Page Asset';
    cancelBtn.style.display = 'none';
    clearDropZonePreview('asset-preview-wrap', 'asset-preview-img', 'asset-preview-name', 'asset');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('asset-edit-id').value.trim();
    const page_name = document.getElementById('asset-page').value;
    const section_name = document.getElementById('asset-section').value;
    const title = document.getElementById('asset-title').value.trim();
    const submitBtn = document.getElementById('asset-submit-btn');

    submitBtn.disabled = true;
    submitBtn.textContent = 'Uploading to site-assets bucket...';

    try {
      const existing = editId ? state.assets.find((a) => String(a.id) === String(editId)) : null;
      const previousImageUrl = existing?.image_url || null;
      let imageUrl = null;
      const file = state.uploadedFiles.asset;

      if (file) {
        const uploadRes = await uploadFileToBucket(BUCKETS.SITE_ASSETS, file);
        if (!uploadRes?.success || !uploadRes.publicUrl) {
          throw new Error(uploadRes?.error || 'Failed to upload asset to site-assets bucket.');
        }
        imageUrl = uploadRes.publicUrl;
      } else if (editId) {
        imageUrl = previousImageUrl;
      }

      if (!imageUrl) {
        throw new Error('Please select an asset photo to upload.');
      }

      const payload = {
        page_name,
        section_name,
        title,
        image_url: imageUrl,
        updated_at: new Date().toISOString()
      };

      if (editId) {
        const { error } = await supabase.from('page_assets').update(payload).eq('id', editId);
        if (error) throw error;

        if (previousImageUrl && previousImageUrl !== imageUrl) {
          await removeStorageObjectByUrl(previousImageUrl, BUCKETS.SITE_ASSETS);
        }
        showToast('Page asset updated successfully.');
      } else {
        const { error } = await supabase.from('page_assets').insert([payload]);
        if (error) throw error;
        showToast('Page asset added to site-assets.');
      }

      cancelBtn.click();
      await loadAssets();
    } catch (err) {
      showToast('Error saving asset: ' + formatAssetSaveError(err), true);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = document.getElementById('asset-edit-id').value
        ? 'Update Page Asset'
        : 'Save Page Asset';
    }
  });
}

// ==============================================================================
// 9. INITIALIZE MASTER CONTROLLER
// ==============================================================================
function loadAllDashboardData() {
  loadInquiries();
  loadPortfolio();
  loadCatalog();
  loadBlogs();
  loadAssets();
}

document.addEventListener('DOMContentLoaded', () => {
  initAuth();
  initTabs();
  initImageCropper();
  initInquiriesSearch();
  initPortfolioForm();
  initCatalogForm();
  initBlogForm();
  initAssetForm();
});
