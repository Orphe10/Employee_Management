import axios from "axios";

// Retire les slashs finaux de l'adresse du backend pour éviter une URL du type "...app//api".
const baseUrl = (import.meta.env.VITE_BASE_URL || "http://localhost:4000").replace(/\/+$/, "");

const api = axios.create({
    baseURL: baseUrl + "/api"
})

//Ajouter un jeton d'authentification à toutes les requêtes réseau

api.interceptors.request.use((config) => {
    const token = localStorage.getItem("token")
    if(token){
        config.headers.Authorization = `Bearer ${token}`
    }
    return config;
})

export default api