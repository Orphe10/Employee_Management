import { createContext, useContext, useEffect, useState } from "react";
import api from "../api/axios.js";

const AuthContext = createContext(null)

export function AuthProvider({ children }) {

    const [user, setUser] = useState(null)
    const [token, setToken] = useState(localStorage.getItem("token"))
    const [loading, setLoading] = useState(true)

    const refreshSession = async () => {
        const storedToken = localStorage.getItem("token")
        if (!storedToken) {
            setUser(null);
            setToken(null);
            setLoading(false);
            return;
        }

        try {
            const { data } = await api.get("/auth/session")
            setUser(data.user)
        } catch (error) {
            localStorage.removeItem("token")
            setUser(null);
            setToken(null);
            console.log(error)
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        refreshSession()
    }, [])

    const login = async (email, password, role_type ) => {
        const { data } = await api.post("/auth/login", { email, password, role_type })
        localStorage.setItem("token", data.token)
        setToken(data.token);
        setUser(data.user);
        return data.user;
    }

    const logout = async () => {
        localStorage.removeItem("token")
        setToken(null)
        setUser(null)
    }

    const value = { user, token, loading, login, logout, refreshSession }

    return <AuthContext.Provider value={value}>
        {children}
    </AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error("La méthode `useAuth` doit être utilisée au sein de `AuthProvider`");
    return ctx;
}