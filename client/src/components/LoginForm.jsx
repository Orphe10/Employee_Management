import { Link, useNavigate } from "react-router-dom"
import LoginLeftSide from "./LoginLeftSide"
import { ArrowLeftIcon, EyeIcon, EyeOffIcon, Loader2Icon } from "lucide-react"
import { useState } from "react"
import { useAuth } from "../context/AuthContext.jsx"
import { toast } from "react-hot-toast"

const LoginForm = ({ role, title, subtitle }) => {

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError("")
    setLoading(true)
    try {
      await login(email, password, role);
      navigate("/dashboard")
    } catch (error) {
      const message = error.response?.data?.error || error.message
      setError(message)
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-indigo-950 md:bg-white">
      <LoginLeftSide />

      <div className="flex-1 flex flex-col md:items-center md:justify-center md:p-12">

        {/* En-tête mobile */}
        <div className="md:hidden relative overflow-hidden bg-linear-to-br from-indigo-900 via-indigo-950 to-slate-950 px-6 pt-7 pb-16">
          <div className="absolute -top-16 -right-16 w-52 h-52 bg-indigo-500/20 rounded-full blur-3xl"></div>
          <div className="relative z-10 animate-fade-in">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 text-indigo-200 hover:text-white text-sm mb-9 transition-colors"
            >
              <ArrowLeftIcon size={16} /> Retour aux portails
            </Link>
            <div className=" mt-10 mb-10">
              <h1 className="text-3xl font-medium text-white tracking-tight">{title}</h1>
            <p className="text-indigo-200 text-sm mt-2 leading-relaxed">{subtitle}</p>
            </div>
          </div>
        </div>

        {/* Formulaire (feuille blanche sur mobile) */}
        <div className="relative flex-1 md:flex-none w-full -mt-8 md:mt-0 bg-white rounded-t-3xl md:rounded-none px-6 pt-6 pb-10 md:p-0 flex justify-center md:block md:max-w-md">
          <div className="w-full max-w-md animate-fade-in">

            {/* Titre desktop */}
            <div className="hidden md:block">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 text-slate-400 hover:text-slate-700 text-sm mb-10 transition-colors"
              >
                <ArrowLeftIcon size={16} /> Retour aux portails
              </Link>
              <div className="mb-8">
                <h1 className="text-3xl font-medium text-zinc-800">{title}</h1>
                <p className="text-slate-500 text-base mt-2">{subtitle}</p>
              </div>
            </div>

            {error && (
              <div className="mb-6 p-4 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl flex items-start gap-3">
                <div className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-1.5 shrink-0"></div>
                <span>{error}</span>
              </div>
            )}

            <form className="space-y-5" onSubmit={handleSubmit}>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Adresse email</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="lucacio@exemple.com" className="w-full bg-slate-50 md:bg-white text-slate-800 border border-slate-200 rounded-xl md:rounded-md px-4 py-3.5 md:py-3 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-300" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Mot de passe</label>
                <div className="relative">
                  <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required className="w-full bg-slate-50 md:bg-white text-slate-800 border border-slate-200 rounded-xl md:rounded-md px-4 py-3.5 md:py-3 pr-11 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="******" />
                  <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors" onClick={() => setShowPassword(!showPassword)} >
                    {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                  </button>
                </div>
              </div>
              <button
                type="submit" disabled={loading}
                className="w-full py-3.5 md:py-3 bg-linear-to-r from-indigo-600 to-indigo-500 md:from-indigo-500 md:to-indigo-500 text-white rounded-xl md:rounded-md text-sm font-semibold hover:from-indigo-700 hover:to-indigo-600 disabled:opacity-50 transition-all duration-200 shadow-lg shadow-indigo-500/25 active:scale-[0.98] flex items-center justify-center"
              >
                {loading && <Loader2Icon className="animate-spin h-4 w-4 mr-2" />}
                Se connecter
              </button>
            </form>

          </div>
        </div>
      </div>
    </div>
  )
}

export default LoginForm