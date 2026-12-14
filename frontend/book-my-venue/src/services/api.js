import axios from 'axios';
import { API_ORIGIN } from '../utils/media';

// 1. Create an Axios instance
const api = axios.create({
  baseURL: `${API_ORIGIN}/api/`,
  headers: {
    'Content-Type': 'application/json',
  },
});

// 2. Request Interceptor
api.interceptors.request.use(
  (config) => {
    // Retrieve the token from sessionStorage
    const token = sessionStorage.getItem('accessToken');
    
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }

    // FIX 1: If we are sending files (FormData), delete the default JSON header.
    // Axios will automatically replace it with 'multipart/form-data' + the correct boundary.
    if (config.data instanceof FormData) {
      delete config.headers['Content-Type'];
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

const SKIP_REFRESH_PATHS = ['auth/jwt/login/', 'auth/jwt/refresh/', 'auth/register/'];
let refreshPromise = null;

// 3. Response Interceptor
api.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    const requestUrl = originalRequest?.url || '';
    const shouldSkipRefresh = SKIP_REFRESH_PATHS.some((path) => requestUrl.includes(path));

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !shouldSkipRefresh
    ) {
      originalRequest._retry = true;
      const refreshToken = sessionStorage.getItem('refreshToken');
      if (!refreshToken) {
        sessionStorage.removeItem('accessToken');
        return Promise.reject(error);
      }

      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(`${API_ORIGIN}/api/auth/jwt/refresh/`, {
              refresh: refreshToken,
            })
            .finally(() => {
              refreshPromise = null;
            });
        }

        const refreshResponse = await refreshPromise;
        const newAccessToken = refreshResponse.data.access;

        // Save the new access and rotated refresh token
        sessionStorage.setItem('accessToken', newAccessToken);
        if (refreshResponse.data.refresh) {
          sessionStorage.setItem('refreshToken', refreshResponse.data.refresh);
        }

        // Update the header of the original request and retry it
        originalRequest.headers['Authorization'] = `Bearer ${newAccessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        // If the refresh token is invalid/expired, clear the session
        sessionStorage.removeItem('accessToken');
        sessionStorage.removeItem('refreshToken');

        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }

        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default api;