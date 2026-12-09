import { createContext, useContext, useEffect, useState } from 'react'
import { authApi } from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(false)
  const [restoring,setRestoring] = useState(true)

  useEffect(() => {
    let active = true
    authApi.me()
      .then(data => { if (active) setUser(data.user) })
      .catch(() => { if (active) setUser(null) })
      .finally(() => { if (active) setRestoring(false) })
    return () => { active = false }
  }, [])

  async function login(identifier, password, rememberMe, role) {
    setLoading(true)
    try {
      const data = await authApi.login(identifier, password, rememberMe, role)
      setUser(data.user)
      return data.user
    } finally {
      setLoading(false)
    }
  }

  async function logout() {
    try {
      await authApi.logout()
    } finally {
      setUser(null)
    }
  }

  return <AuthContext.Provider value={{ user, loading, restoring, login, logout }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
