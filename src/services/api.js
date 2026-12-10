const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

async function request(path, options = {}) {
  if (!import.meta.env.DEV && !API_BASE) {
    throw new Error('The production API is not configured. Authentication and account features are unavailable.')
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(data.message || 'The request could not be completed.', response.status)
  return data
}

async function requestWithSession(path) {
  try {
    return await request(path)
  } catch (error) {
    if (error.status !== 401) throw error
    await request('/api/auth/refresh', { method: 'POST' })
    return request(path)
  }
}

export const authApi = {
  login: (identifier, password, rememberMe, role) => request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password, rememberMe, role }),
  }),
  me: () => requestWithSession('/api/auth/me'),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  forgotPassword: (email) => request('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (token, password) => request('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, password }),
  }),
  institutions: () => request('/api/public/institutions'),
  registerStudent: (body) => request('/api/auth/register/student', { method: 'POST', body: JSON.stringify(body) }),
  registerTeacher: (body) => request('/api/auth/register/teacher', { method: 'POST', body: JSON.stringify(body) }),
  registerInstitution: (body) => request('/api/auth/register/institution', { method: 'POST', body: JSON.stringify(body) }),
  registerEmployer: (body) => request('/api/auth/register/employer', { method: 'POST', body: JSON.stringify(body) }),
  requestVerification: (studentNein, credentialId) => request('/api/employer/verification-request', {
    method: 'POST',
    body: JSON.stringify({ studentNein, ...(credentialId ? { credentialId } : {}) }),
  }),
  studentAcademicRecords: () => requestWithSession('/api/student/academic-records'),
  adminPending: () => requestWithSession('/api/admin/pending'),
  adminStudents: (params = {}) => {
    const query = new URLSearchParams(params)
    return request(`/api/admin/students${query.size ? `?${query}` : ''}`)
  },
  adminInstitutions: (params = {}) => {
    const query = new URLSearchParams(params)
    return request(`/api/admin/institutions${query.size ? `?${query}` : ''}`)
  },
  adminEmployers: () => requestWithSession('/api/admin/employers'),
  adminAcademicRecords: () => requestWithSession('/api/admin/academic-records'),
  adminAudit: () => requestWithSession('/api/admin/audit'),
}
