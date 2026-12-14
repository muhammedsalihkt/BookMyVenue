// utils/auth.js
const parseJwtPayload = (token) => {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
};

const isTokenValid = (token) => {
  if (!token) return false;
  const payload = parseJwtPayload(token);
  if (!payload || typeof payload.exp !== "number") return false;
  return payload.exp * 1000 > Date.now();
};

export const isAuthenticated = () => {
  const accessToken = sessionStorage.getItem("accessToken");
  if (isTokenValid(accessToken)) {
    return true;
  }

  const refreshToken = sessionStorage.getItem("refreshToken");
  if (isTokenValid(refreshToken)) {
    return true;
  }

  sessionStorage.removeItem("accessToken");
  sessionStorage.removeItem("refreshToken");
  return false;
};

