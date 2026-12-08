const API_BASE = import.meta.env.VITE_API_URL || ''

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.')
  return data
}

export const authApi = {
  login: (identifier, password) => request('/api/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password }) }),
  me: () => request('/api/auth/me'),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  forgotPassword: (email) => request('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  registerStudent: (body) => request('/api/auth/register/student', { method: 'POST', body: JSON.stringify(body) }),
  registerInstitution: (body) => request('/api/auth/register/institution', { method: 'POST', body: JSON.stringify(body) }),
  registerEmployer: (body) => request('/api/auth/register/employer', { method: 'POST', body: JSON.stringify(body) }),
}
