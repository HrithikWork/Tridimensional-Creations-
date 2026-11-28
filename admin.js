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
  }
};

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
// 3. DRAG-AND-DROP FILE UPLOADER CONTROLLER
// ==============================================================================
function setupDropZone(dropZoneId, fileInputId, previewWrapId, previewImgId, previewNameId, stateKey) {
  const dropZone = document.getElementById(dropZoneId);
  const fileInput = document.getElementById(fileInputId);
  const previewWrap = document.getElementById(previewWrapId);
  const previewImg = document.getElementById(previewImgId);
  const previewName = document.getElementById(previewNameId);

  if (!dropZone || !fileInput) return;

  dropZone.addEventListener('click', () => fileInput.click());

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
      handleFileSelected(e.dataTransfer.files[0]);
    }
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files && fileInput.files.length > 0) {
      handleFileSelected(fileInput.files[0]);
    }
  });

  function handleFileSelected(file) {
    state.uploadedFiles[stateKey] = file;
    if (previewWrap && previewImg && previewName) {
      previewWrap.style.display = 'flex';
      previewName.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
      const objectUrl = URL.createObjectURL(file);
      previewImg.src = objectUrl;
    }
  }
}

function clearDropZonePreview(previewWrapId, previewImgId, previewNameId, stateKey) {
  state.uploadedFiles[stateKey] = null;
  const previewWrap = document.getElementById(previewWrapId);
  const previewImg = document.getElementById(previewImgId);
  const previewName = document.getElementById(previewNameId);
  if (previewWrap) previewWrap.style.display = 'none';
  if (previewImg) previewImg.src = '';
  if (previewName) previewName.textContent = '';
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

function filterInquiries(items, query) {
  if (!query) return items;
  return items.filter((item) => {
    return (
      (item.client_name && String(item.client_name).toLowerCase().includes(query)) ||
      (item.client_email && String(item.client_email).toLowerCase().includes(query)) ||
      (item.client_phone && String(item.client_phone).toLowerCase().includes(query)) ||
      (item.inquiry_source && String(item.inquiry_source).toLowerCase().includes(query)) ||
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
          No customer inquiries received yet. Submissions from product.html and contact.html will appear here.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = items.map((row) => {
    const rowId = row.id !== undefined && row.id !== null ? String(row.id) : '';
    const hasId = Boolean(rowId);
    const createdDisplay = row.created_at ? formatDate(row.created_at) : '—';
    const inquirySource = String(row.inquiry_source || '').trim() || 'Studio Inquiry';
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
        <td>
          <select class="admin-select inquiry-status-select" data-id="${escapeInquiryHtml(rowId)}" ${hasId ? '' : 'disabled'} style="padding: 0.3rem 0.5rem; font-size: 0.75rem;">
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

  tbody.innerHTML = items.map((item) => `
    <tr>
      <td>
        <img src="${item.image_url}" alt="${item.title}" style="width: 54px; height: 54px; object-fit: cover; border-radius: 4px; border: 1px solid var(--admin-border);" />
      </td>
      <td>
        <strong style="color: var(--admin-primary);">${item.title}</strong>
        ${item.caption ? `<div style="font-size: 0.7rem; color: var(--admin-muted); max-width: 280px;">${item.caption}</div>` : ''}
      </td>
      <td><span class="source-badge">${item.category}</span></td>
      <td style="font-size: 0.75rem;">${item.sub_gallery || 'all'}</td>
      <td style="font-size: 0.75rem;">${item.specs_chip || '—'}</td>
      <td>
        <div style="display: flex; gap: 0.35rem;">
          <button class="admin-btn admin-btn-secondary admin-btn-sm edit-portfolio-btn" data-id="${item.id}">Edit</button>
          <button class="admin-btn admin-btn-danger admin-btn-sm delete-portfolio-btn" data-id="${item.id}">Delete</button>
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
      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = 'flex';
        previewImg.src = item.image_url || '';
        previewName.textContent = 'Existing image on file (drag to replace)';
      }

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
      loadPortfolio();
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

  tbody.innerHTML = items.map((item) => {
    const imgUrl = item.image_url || item.image_placeholder || '/Images/cnc-leaf-petals-door-grill.svg';
    const materials = item.tech_specs?.materials || 'HDHMR, Hardwood, Acrylic';

    return `
      <tr>
        <td>
          <img src="${imgUrl}" alt="${item.title}" style="width: 50px; height: 50px; object-fit: cover; border-radius: 4px; border: 1px solid var(--admin-border);" />
        </td>
        <td>
          <strong style="color: var(--admin-primary);">${item.title}</strong>
        </td>
        <td><span class="source-badge">${item.category}</span></td>
        <td><code>${item.slug || item.id}</code></td>
        <td style="font-size: 0.75rem; max-width: 200px;">${materials}</td>
        <td>
          <div style="display: flex; gap: 0.35rem;">
            <button class="admin-btn admin-btn-secondary admin-btn-sm edit-catalog-btn" data-slug="${item.slug || item.id}">Edit</button>
            <button class="admin-btn admin-btn-danger admin-btn-sm delete-catalog-btn" data-slug="${item.slug || item.id}">Delete</button>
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

      const form = document.getElementById('catalog-form');
      if (form) delete form.dataset.uploadedCapabilityUrl;
      state.uploadedFiles.catalog = null;
      const fileInput = document.getElementById('catalog-file-input');
      if (fileInput) fileInput.value = '';
      const previewInput = document.getElementById('capabilityPreviewInput');
      if (previewInput) previewInput.value = '';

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

      const previewWrap = document.getElementById('catalog-preview-wrap');
      const previewImg = document.getElementById('catalog-preview-img');
      const previewName = document.getElementById('catalog-preview-name');
      const previewStatus = document.getElementById('catalog-preview-status');
      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = 'flex';
        previewImg.src = item.image_url || item.image_placeholder || '';
        previewName.textContent = 'Existing capability image on file';
      }
      if (previewStatus) previewStatus.textContent = '';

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
    'catalog'
  );

  const capabilityPreviewInput = document.getElementById('capabilityPreviewInput');
  if (capabilityPreviewInput) {
    capabilityPreviewInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const previewWrap = document.getElementById('catalog-preview-wrap');
      const previewImg = document.getElementById('catalog-preview-img');
      const previewName = document.getElementById('catalog-preview-name');
      const previewStatus = document.getElementById('catalog-preview-status');

      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = 'flex';
        previewName.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
        previewImg.src = URL.createObjectURL(file);
      }
      if (previewStatus) {
        previewStatus.textContent = 'Uploading to catalog-images bucket...';
      }

      try {
        const cleanName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_').toLowerCase();
        const randomSuffix = Math.random().toString(36).slice(2, 7);
        const filePath = `${Date.now()}-${randomSuffix}-${cleanName}`;

        const { error: uploadError } = await supabase.storage
          .from('catalog-images')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('catalog-images')
          .getPublicUrl(filePath);

        const publicUrl = urlData?.publicUrl || '';
        if (!publicUrl) {
          throw new Error('Failed to retrieve public URL from catalog-images.');
        }

        state.uploadedFiles.catalog = null;
        form.dataset.uploadedCapabilityUrl = publicUrl;
        if (previewImg) previewImg.src = publicUrl;
        if (previewStatus) previewStatus.textContent = 'Uploaded to catalog-images';

        const targetSlug =
          document.getElementById('catalog-edit-id')?.value.trim() ||
          document.getElementById('catalog-slug')?.value.trim();

        if (targetSlug) {
          const existing = state.catalog.find((c) => (c.slug || c.id) === targetSlug);
          const previousImageUrl = existing?.image_url || null;

          const { error: updateError } = await supabase
            .from('catalog_capabilities')
            .update({ image_url: publicUrl })
            .eq('slug', targetSlug);

          if (!updateError) {
            if (previousImageUrl && previousImageUrl !== publicUrl) {
              await removeStorageObjectByUrl(previousImageUrl, BUCKETS.CATALOG_IMAGES);
            }
            if (existing) existing.image_url = publicUrl;
            showToast('Capability preview image replaced & saved to catalog_capabilities.');
            loadCatalog();
            return;
          }
        }

        showToast('Preview image uploaded to catalog-images. Click "Save Catalog Capability" to save record.');
      } catch (err) {
        console.error('Error uploading capability preview image:', err);
        if (previewStatus) {
          previewStatus.textContent = 'Upload failed: ' + err.message;
        }
        showToast('Error uploading capability preview: ' + err.message, true);
      } finally {
        capabilityPreviewInput.value = '';
      }
    });
  }

  cancelBtn.addEventListener('click', () => {
    form.reset();
    delete form.dataset.uploadedCapabilityUrl;
    document.getElementById('catalog-edit-id').value = '';
    const fileInput = document.getElementById('catalog-file-input');
    if (fileInput) fileInput.value = '';
    if (capabilityPreviewInput) capabilityPreviewInput.value = '';
    const previewStatus = document.getElementById('catalog-preview-status');
    if (previewStatus) previewStatus.textContent = '';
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

        const { error } = await supabase
          .from('catalog_capabilities')
          .upsert([payload], { onConflict: 'slug' });
        if (!error) successCount++;
      }

      showToast(`Successfully seeded ${successCount} products into catalog_capabilities!`);
      loadCatalog();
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
      const existing = editId ? state.catalog.find((c) => (c.slug || c.id) === editId) : null;
      const previousImageUrl = existing?.image_url || null;
      let imageUrl = form.dataset.uploadedCapabilityUrl || null;
      const file = state.uploadedFiles.catalog;

      if (file) {
        const uploadRes = await uploadFileToBucket(BUCKETS.CATALOG_IMAGES, file);
        if (!uploadRes?.success || !uploadRes.publicUrl) {
          throw new Error(uploadRes?.error || 'Failed to upload image to catalog-images bucket.');
        }
        imageUrl = uploadRes.publicUrl;
      } else if (!imageUrl && editId) {
        imageUrl = existing?.image_url || existing?.image_placeholder;
      }

      if (!imageUrl) {
        imageUrl = '/Images/cnc-leaf-petals-door-grill.svg';
      }

      const payload = {
        id: slug,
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

      const { error } = await supabase
        .from('catalog_capabilities')
        .upsert([payload], { onConflict: 'slug' });

      if (error) throw error;

      if (editId && editId !== slug) {
        const { error: removeOldRowErr } = await supabase
          .from('catalog_capabilities')
          .delete()
          .eq('slug', editId);
        if (removeOldRowErr) {
          console.warn('Could not remove previous catalog slug row:', removeOldRowErr.message);
        }
      }

      if (previousImageUrl && previousImageUrl !== imageUrl) {
        await removeStorageObjectByUrl(previousImageUrl, BUCKETS.CATALOG_IMAGES);
      }

      showToast('Catalog capability saved successfully.');
      cancelBtn.click();
      loadCatalog();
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

  tbody.innerHTML = items.map((item) => {
    const thumbUrl =
      item.cover_image_url ||
      item.cover_image ||
      'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80';
    return `
    <tr>
      <td>
        <img src="${thumbUrl}" alt="${item.title}" style="width: 60px; height: 40px; object-fit: cover; border-radius: 4px; border: 1px solid var(--admin-border);" />
      </td>
      <td>
        <strong style="color: var(--admin-primary);">${item.title}</strong>
        <div style="font-size: 0.7rem; color: var(--admin-muted); max-width: 300px;">${item.summary || ''}</div>
      </td>
      <td><span class="source-badge">${item.category_badge || 'CNC Engineering'}</span></td>
      <td style="font-size: 0.75rem;">${item.author || 'K. Sanjeev Singha'}</td>
      <td style="font-size: 0.75rem; white-space: nowrap;">${formatDate(item.published_date || item.created_at)}</td>
      <td>
        <div style="display: flex; gap: 0.35rem;">
          <a href="article.html?id=${item.id}" target="_blank" class="admin-btn admin-btn-secondary admin-btn-sm">View</a>
          <button class="admin-btn admin-btn-secondary admin-btn-sm edit-blog-btn" data-id="${item.id}">Edit</button>
          <button class="admin-btn admin-btn-danger admin-btn-sm delete-blog-btn" data-id="${item.id}">Delete</button>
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
      const fileInput = document.getElementById('blog-file-input');
      if (fileInput) fileInput.value = '';
      const coverInput = document.getElementById('blogCoverInput');
      if (coverInput) coverInput.value = '';
      const coverUrlInput = document.getElementById('blog-cover-url');
      if (coverUrlInput) coverUrlInput.value = '';

      document.getElementById('blog-edit-id').value = item.id;
      document.getElementById('blog-title').value = item.title || '';
      document.getElementById('blog-category').value = item.category_badge || 'CNC Engineering';
      document.getElementById('blog-reading-time').value = item.reading_time || '5 min read';
      document.getElementById('blog-author').value = item.author || 'K. Sanjeev Singha';
      document.getElementById('blog-summary').value = item.summary || '';
      document.getElementById('blog-content').value = item.content || '';

      const existingCover = item.cover_image_url || item.cover_image || '';
      const previewWrap = document.getElementById('blog-preview-wrap');
      const previewImg = document.getElementById('blog-preview-img');
      const previewName = document.getElementById('blog-preview-name');
      const previewStatus = document.getElementById('blog-preview-status');
      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = existingCover ? 'flex' : 'none';
        previewImg.src = existingCover;
        previewName.textContent = existingCover ? 'Existing cover photo on file' : '';
      }
      if (previewStatus) previewStatus.textContent = '';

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

  setupDropZone(
    'blog-drop-zone',
    'blog-file-input',
    'blog-preview-wrap',
    'blog-preview-img',
    'blog-preview-name',
    'blog'
  );

  const blogCoverInput = document.getElementById('blogCoverInput');
  if (blogCoverInput) {
    blogCoverInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const previewWrap = document.getElementById('blog-preview-wrap');
      const previewImg = document.getElementById('blog-preview-img');
      const previewName = document.getElementById('blog-preview-name');
      const previewStatus = document.getElementById('blog-preview-status');
      const coverUrlInput = document.getElementById('blog-cover-url');

      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = 'flex';
        previewName.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
        previewImg.src = URL.createObjectURL(file);
      }
      if (previewStatus) {
        previewStatus.textContent = 'Uploading to blog-images bucket...';
      }

      try {
        const cleanName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_').toLowerCase();
        const randomSuffix = Math.random().toString(36).slice(2, 7);
        const filePath = `${Date.now()}-${randomSuffix}-${cleanName}`;

        const { error: uploadError } = await supabase.storage
          .from('blog-images')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('blog-images')
          .getPublicUrl(filePath);

        const publicUrl = urlData?.publicUrl || '';
        if (!publicUrl) {
          throw new Error('Failed to retrieve public URL from blog-images.');
        }

        state.uploadedFiles.blog = null;
        if (coverUrlInput) {
          coverUrlInput.value = publicUrl;
        }
        if (previewImg) {
          previewImg.src = publicUrl;
        }
        if (previewStatus) {
          previewStatus.textContent = 'Uploaded to blog-images';
        }
        showToast('Blog cover uploaded to blog-images.');
      } catch (err) {
        console.error('Error uploading blog cover image:', err);
        if (previewStatus) {
          previewStatus.textContent = 'Upload failed: ' + err.message;
        }
        showToast('Error uploading blog cover: ' + err.message, true);
      } finally {
        blogCoverInput.value = '';
      }
    });
  }

  cancelBtn.addEventListener('click', () => {
    form.reset();
    document.getElementById('blog-edit-id').value = '';
    const coverUrlInput = document.getElementById('blog-cover-url');
    if (coverUrlInput) coverUrlInput.value = '';
    const fileInput = document.getElementById('blog-file-input');
    if (fileInput) fileInput.value = '';
    if (blogCoverInput) blogCoverInput.value = '';
    const previewStatus = document.getElementById('blog-preview-status');
    if (previewStatus) previewStatus.textContent = '';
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
      let coverUrl = document.getElementById('blog-cover-url')?.value.trim() || null;
      const file = state.uploadedFiles.blog;

      if (file) {
        const uploadRes = await uploadFileToBucket(BUCKETS.BLOG_IMAGES, file);
        if (!uploadRes?.success || !uploadRes.publicUrl) {
          throw new Error(uploadRes?.error || 'Failed to upload cover image to blog-images bucket.');
        }
        coverUrl = uploadRes.publicUrl;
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
      loadBlogs();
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

  tbody.innerHTML = items.map((item) => `
    <tr>
      <td>
        <img src="${item.image_url}" alt="${item.title}" style="width: 50px; height: 50px; object-fit: cover; border-radius: 4px; border: 1px solid var(--admin-border);" />
      </td>
      <td><strong>${(item.page_name || '').toUpperCase()}</strong></td>
      <td><code>${item.section_name}</code></td>
      <td>${item.title}</td>
      <td style="font-size: 0.75rem;">${formatDate(item.updated_at || item.created_at)}</td>
      <td>
        <div style="display: flex; gap: 0.35rem;">
          <button class="admin-btn admin-btn-secondary admin-btn-sm edit-asset-btn" data-id="${item.id}">Edit</button>
          <button class="admin-btn admin-btn-danger admin-btn-sm delete-asset-btn" data-id="${item.id}">Delete</button>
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
      const fileInput = document.getElementById('asset-file-input');
      if (fileInput) fileInput.value = '';
      const aboutInput = document.getElementById('aboutAssetInput');
      if (aboutInput) aboutInput.value = '';

      document.getElementById('asset-edit-id').value = item.id;
      document.getElementById('asset-page').value = item.page_name || 'home';
      document.getElementById('asset-section').value = item.section_name || 'home-marquee';
      document.getElementById('asset-title').value = item.title || '';

      const previewWrap = document.getElementById('asset-preview-wrap');
      const previewImg = document.getElementById('asset-preview-img');
      const previewName = document.getElementById('asset-preview-name');
      const previewStatus = document.getElementById('asset-preview-status');
      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = 'flex';
        previewImg.src = item.image_url || '';
        previewName.textContent = 'Existing asset image on file';
      }
      if (previewStatus) previewStatus.textContent = '';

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
          loadAssets();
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

  slotCards.forEach((card) => {
    const section = card.getAttribute('data-slot-section');
    const page = card.getAttribute('data-slot-page');
    const previewImg = document.getElementById(`slot-preview-${section}`);
    const emptyLabel = document.getElementById(`slot-empty-${section}`);
    if (!previewImg) return;

    const match = (items || []).find(
      (a) => a.section_name === section && (!page || a.page_name === page)
    );

    if (match && match.image_url) {
      previewImg.src = match.image_url;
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
  const slotInputs = document.querySelectorAll('#static-asset-slots-grid .slot-file-input');
  slotInputs.forEach((input) => {
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      const card = input.closest('.static-slot-card');
      const section = card?.getAttribute('data-slot-section');
      if (!file || !section) return;

      const previewImg = document.getElementById(`slot-preview-${section}`);
      const emptyLabel = document.getElementById(`slot-empty-${section}`);
      if (previewImg) {
        previewImg.src = URL.createObjectURL(file);
        previewImg.style.display = 'block';
      }
      if (emptyLabel) emptyLabel.style.display = 'none';
    });
  });

  const slotButtons = document.querySelectorAll('#static-asset-slots-grid .slot-upload-btn');
  slotButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const section = btn.getAttribute('data-slot-section');
      const page = btn.getAttribute('data-slot-page') || 'home';
      const title = btn.getAttribute('data-slot-title') || section;
      const fileInput = document.getElementById(`slot-file-${section}`);
      const file = fileInput?.files && fileInput.files[0];

      if (!file) {
        showToast('Please select an image file for this preview card first.', true);
        return;
      }

      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Uploading to site-assets...';

      try {
        const cleanName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_').toLowerCase();
        const randomSuffix = Math.random().toString(36).slice(2, 7);
        const filePath = `${Date.now()}-${randomSuffix}-${cleanName}`;

        const { error: uploadError } = await supabase.storage
          .from('site-assets')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('site-assets')
          .getPublicUrl(filePath);

        const imageUrl = urlData?.publicUrl || '';
        if (!imageUrl) {
          throw new Error('Failed to retrieve public URL from site-assets.');
        }

        const { data: existingRows, error: lookupError } = await supabase
          .from('page_assets')
          .select('id, image_url')
          .eq('page_name', page)
          .eq('section_name', section)
          .order('updated_at', { ascending: false })
          .limit(1);

        if (lookupError) throw lookupError;

        const previousImageUrl = existingRows?.[0]?.image_url || null;
        const payload = {
          page_name: page,
          section_name: section,
          title,
          image_url: imageUrl,
          updated_at: new Date().toISOString()
        };

        if (existingRows && existingRows.length > 0) {
          const { error: updateError } = await supabase
            .from('page_assets')
            .update(payload)
            .eq('id', existingRows[0].id);
          if (updateError) throw updateError;

          if (previousImageUrl && previousImageUrl !== imageUrl) {
            await removeStorageObjectByUrl(previousImageUrl, BUCKETS.SITE_ASSETS);
          }
        } else {
          const { error: insertError } = await supabase
            .from('page_assets')
            .insert([payload]);
          if (insertError) throw insertError;
        }

        fileInput.value = '';
        showToast(`Saved "${title}" image to site-assets & page_assets.`);
        loadAssets();
      } catch (err) {
        console.error(`Error saving preview card (${section}):`, err);
        showToast('Error saving preview card: ' + formatAssetSaveError(err), true);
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

  initStaticPreviewSlotHandlers();

  setupDropZone(
    'asset-drop-zone',
    'asset-file-input',
    'asset-preview-wrap',
    'asset-preview-img',
    'asset-preview-name',
    'asset'
  );

  const aboutAssetInput = document.getElementById('aboutAssetInput');
  if (aboutAssetInput) {
    aboutAssetInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const previewWrap = document.getElementById('asset-preview-wrap');
      const previewImg = document.getElementById('asset-preview-img');
      const previewName = document.getElementById('asset-preview-name');
      const previewStatus = document.getElementById('asset-preview-status');

      if (previewWrap && previewImg && previewName) {
        previewWrap.style.display = 'flex';
        previewName.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
        previewImg.src = URL.createObjectURL(file);
      }
      if (previewStatus) {
        previewStatus.textContent = 'Uploading to site-assets bucket...';
      }

      try {
        const cleanName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_').toLowerCase();
        const randomSuffix = Math.random().toString(36).slice(2, 7);
        const filePath = `${Date.now()}-${randomSuffix}-${cleanName}`;

        const { error: uploadError } = await supabase.storage
          .from('site-assets')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('site-assets')
          .getPublicUrl(filePath);

        const imageUrl = urlData?.publicUrl || '';
        if (!imageUrl) {
          throw new Error('Failed to retrieve public URL from site-assets.');
        }

        const selectedSection = document.getElementById('asset-section')?.value;
        const sectionName =
          selectedSection === 'about-hero' || selectedSection === 'foundation-story'
            ? selectedSection
            : 'foundation-story';
        const titleInput = document.getElementById('asset-title')?.value.trim();
        const assetTitle =
          titleInput ||
          (sectionName === 'about-hero'
            ? 'About Studio Hero Visual'
            : 'Tridimensional Creation Studio Foundation');

        const { data: existingRows, error: lookupError } = await supabase
          .from('page_assets')
          .select('id, image_url')
          .eq('page_name', 'about')
          .eq('section_name', sectionName)
          .order('updated_at', { ascending: false })
          .limit(1);

        if (lookupError) throw lookupError;

        const previousImageUrl = existingRows?.[0]?.image_url || null;
        const payload = {
          page_name: 'about',
          section_name: sectionName,
          title: assetTitle,
          image_url: imageUrl,
          updated_at: new Date().toISOString()
        };

        if (existingRows && existingRows.length > 0) {
          const { error: updateError } = await supabase
            .from('page_assets')
            .update(payload)
            .eq('id', existingRows[0].id);
          if (updateError) throw updateError;

          if (previousImageUrl && previousImageUrl !== imageUrl) {
            await removeStorageObjectByUrl(previousImageUrl, BUCKETS.SITE_ASSETS);
          }
        } else {
          const { error: insertError } = await supabase
            .from('page_assets')
            .insert([payload]);
          if (insertError) throw insertError;
        }

        if (previewImg) {
          previewImg.src = imageUrl;
        }
        if (previewStatus) {
          previewStatus.textContent = 'Uploaded & saved to page_assets';
        }
        showToast('About page asset uploaded to site-assets and saved.');
        loadAssets();
      } catch (err) {
        console.error('Error uploading about page asset:', err);
        const readableErr = formatAssetSaveError(err);
        if (previewStatus) {
          previewStatus.textContent = 'Upload failed: ' + readableErr;
        }
        showToast('Error saving about page asset: ' + readableErr, true);
      } finally {
        aboutAssetInput.value = '';
      }
    });
  }

  cancelBtn.addEventListener('click', () => {
    form.reset();
    document.getElementById('asset-edit-id').value = '';
    const fileInput = document.getElementById('asset-file-input');
    if (fileInput) fileInput.value = '';
    if (aboutAssetInput) aboutAssetInput.value = '';
    const previewStatus = document.getElementById('asset-preview-status');
    if (previewStatus) previewStatus.textContent = '';
    document.getElementById('asset-form-heading').textContent = 'Upload Page Visual Asset';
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
      loadAssets();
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
  initInquiriesSearch();
  initPortfolioForm();
  initCatalogForm();
  initBlogForm();
  initAssetForm();
});
