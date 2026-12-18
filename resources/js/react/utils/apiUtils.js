/**
 * API utility functions with Bearer token authentication.
 * Single source of truth for auth tokens, headers, and safe request helpers.
 */

const AUTH_BYPASS_PATHS = [
    '/api/login',
    '/api/register',
    '/api/logout',
    '/api/guest-token',
    '/api/auth/',
    '/api/password/',
    '/api/admin/',
    '/login',
    '/logout',
    '/masuk',
    '/daftar',
];

const safeGetItem = (key) => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};

const safeSetItem = (key, value) => {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Ignore storage quota / private-mode errors
    }
};

const safeRemoveItem = (key) => {
    try {
        localStorage.removeItem(key);
    } catch {
        // Ignore storage errors
    }
};

const isAuthBypassUrl = (url) => {
    if (typeof url !== 'string') return false;
    return AUTH_BYPASS_PATHS.some((prefix) => url.startsWith(prefix) || url.includes(prefix));
};

const isIdempotentMethod = (method) => {
    const upper = String(method || 'GET').toUpperCase();
    return upper === 'GET' || upper === 'HEAD';
};

/**
 * Get the authentication token from localStorage.
 * @returns {string|null} The authentication token or null if not found
 */
export const getAuthToken = () => safeGetItem('auth_token');

/**
 * Get default headers for API requests with Bearer token.
 * @returns {Object} Headers object with authentication and content type
 */
export const getAuthHeaders = () => {
    const token = getAuthToken();
    const headers = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
};

let isFetchingGuestToken = false;
let guestTokenPromise = null;

/**
 * Ensure a token exists, fetching a guest token if necessary.
 * @returns {Promise<string|null>} The token
 */
export const ensureToken = async () => {
    const existing = getAuthToken();
    if (existing) return existing;

    if (isFetchingGuestToken) {
        return guestTokenPromise;
    }

    isFetchingGuestToken = true;
    guestTokenPromise = fetch('/api/guest-token', {
        method: 'POST',
        headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
        },
    })
        .then((res) => {
            if (!res.ok) {
                throw new Error(`Guest token request failed (${res.status})`);
            }
            return res.json();
        })
        .then((data) => {
            if (data && data.token) {
                safeSetItem('auth_token', data.token);
                safeSetItem('is_guest', 'true');
                return data.token;
            }
            return null;
        })
        .catch((err) => {
            console.error('Failed to fetch guest token', err);
            return null;
        })
        .finally(() => {
            isFetchingGuestToken = false;
            guestTokenPromise = null;
        });

    return guestTokenPromise;
};

/**
 * Get CSRF token from meta tag.
 * @returns {string} CSRF token or empty string if not found
 */
export const getCsrfToken = () => {
    if (typeof document === 'undefined') return '';
    return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
};

/**
 * Consolidated authenticated request helper.
 * - Skips guest-token minting & 401 retry on auth/login/logout/admin endpoints.
 * - Only retries idempotent (GET/HEAD) requests once after refreshing a guest token on 401.
 */
const requestWithAuth = async (url, options = {}, isRetry = false) => {
    const method = (options.method || 'GET').toUpperCase();
    const bypassAuth = isAuthBypassUrl(url);

    if (!bypassAuth) {
        await ensureToken();
    }

    const isFormData = options.body instanceof FormData;
    const mergedHeaders = {
        ...getAuthHeaders(),
        ...(options.headers || {}),
    };

    if (isFormData) {
        delete mergedHeaders['Content-Type'];
    }

    if (!bypassAuth && !mergedHeaders.Authorization) {
        const currentToken = getAuthToken();
        if (currentToken) {
            mergedHeaders.Authorization = `Bearer ${currentToken}`;
        }
    }

    const response = await fetch(url, {
        ...options,
        method,
        headers: mergedHeaders,
    });

    if (response.status === 401 && !isRetry && !bypassAuth && isIdempotentMethod(method)) {
        safeRemoveItem('auth_token');
        safeRemoveItem('is_guest');
        return requestWithAuth(url, options, true);
    }

    return response;
};

export const getWithAuth = (url, options = {}, isRetry = false) =>
    requestWithAuth(url, { ...options, method: 'GET' }, isRetry);

export const postWithAuth = (url, data = {}, options = {}, isRetry = false) => {
    const isFormData = data instanceof FormData;
    return requestWithAuth(
        url,
        {
            ...options,
            method: 'POST',
            body: isFormData ? data : JSON.stringify(data),
        },
        isRetry
    );
};

export const putWithAuth = (url, data = {}, options = {}, isRetry = false) =>
    requestWithAuth(
        url,
        {
            ...options,
            method: 'PUT',
            body: JSON.stringify(data),
        },
        isRetry
    );

export const deleteWithAuth = (url, options = {}, isRetry = false) =>
    requestWithAuth(url, { ...options, method: 'DELETE' }, isRetry);

export const fetchWithAuth = (url, options = {}, isRetry = false) =>
    requestWithAuth(url, options, isRetry);
