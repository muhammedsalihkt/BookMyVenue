import api from '../services/api'

export const authAPI = {
  register: (data) => api.post("auth/register/", data),
  login: (data) => api.post("auth/jwt/login/", data),
  logout: (refresh) => api.post("auth/logout/", {refresh : refresh }),
};