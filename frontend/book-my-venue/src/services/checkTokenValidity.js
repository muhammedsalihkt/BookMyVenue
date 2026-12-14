import api from './api';

export const checkTokenValidity = async () => {
  const refreshToken = sessionStorage.getItem("refreshToken");

  if (!refreshToken) {
    return false;
  }

  try {
    await api.post('auth/jwt/token/verify/', {
      token: refreshToken,
    });
    return true;
  } catch {
    sessionStorage.removeItem("accessToken");
    sessionStorage.removeItem("refreshToken");
    return false;
  }
};