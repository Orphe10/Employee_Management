import { ArrowRightIcon, ShieldIcon, UserIcon } from "lucide-react"
import LoginLeftSide from "../components/LoginLeftSide"
import { Link, Navigate } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import Loading from "../components/Loading"

const LoginLanding = () => {

  const { user, loading } = useAuth()

  if (loading) return <Loading />
  if (user) return <Navigate to="/" />

  const portalOptions = [
    {
      to: "/login/admin",
      title: "Portail d'Administration",
      description: "Gérer les collaborateurs, les services, la paie et les configurations du système.",
      icon: ShieldIcon
    },
    {
      to: "/login/employee",
      title: "Portail des Employés",
      description: "Consultez votre profil, suivez vos présences, demandez des congés et accédez à vos bulletins de paie.",
      icon: UserIcon
    },
  ]
  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-indigo-950 md:bg-white">
      <LoginLeftSide />

      {/* En-tête affiché uniquement sur petit écran (sur écran large, LoginLeftSide joue ce rôle) */}
      <header className="md:hidden relative overflow-hidden bg-linear-to-br from-indigo-900 via-indigo-950 to-slate-950 px-6 pt-12 pb-20 sm:px-12">
        <div className="absolute -top-16 -right-16 w-52 h-52 bg-indigo-500/20 rounded-full blur-3xl"></div>
        <div className="relative z-10 max-w-md mx-auto animate-fade-in">
          <div className="flex items-center gap-3 text-white">
            <div className="w-11 h-11 rounded-xl bg-white/10 ring-1 ring-white/15 flex items-center justify-center shrink-0">
              <UserIcon className="w-5 h-5" />
            </div>
            <div className="leading-tight">
              <p className="text-base font-semibold">SG des employés</p>
              <p className="text-xs text-indigo-200/80">Système de gestion</p>
            </div>
          </div>
          <h1 className="mt-10 text-[2rem] font-semibold text-white leading-[1.15] tracking-tight">
            Système de gestion des employés
          </h1>
          <p className="mt-4 text-base text-indigo-200 leading-relaxed">
            Optimisez la gestion de votre personnel et suivez les présences, gérez la paie et donnez les moyens à votre équipe d'agir.
          </p>
        </div>
      </header>

      {/* Volet blanc arrondi sur petit écran, moitié droite inchangée sur écran large */}
      <div className="relative w-full md:w-1/2 flex-1 md:flex-none flex flex-col items-center md:justify-center px-6 pt-9 pb-7 sm:px-12 md:p-12 lg:p-16 overflow-y-auto md:min-h-screen bg-white -mt-8 rounded-t-[2rem] md:mt-0 md:rounded-none">
        <div className="w-full max-w-md flex-1 md:flex-none flex flex-col animate-fade-in relative z-10">
          {/* En-tête de la section */}
          <div className="mb-7 md:mb-10 text-left">
            <h2 className="text-[1.75rem] md:text-3xl font-semibold md:font-medium text-slate-900 tracking-tight mb-2 md:mb-3">Bon Retour Parmi Nous</h2>
            <p className="text-sm md:text-base text-slate-500 leading-relaxed">Sélectionnez votre portail pour accéder au système en toute sécurité. </p>
          </div>
          {/* Liste des portails */}
          <div className="space-y-4">
            {portalOptions.map((portal) => (
              <Link key={portal.to} to={portal.to} className="group block bg-slate-50 border border-slate-200 rounded-2xl md:rounded-lg p-5 md:p-6 transition-all duration-300 hover:border-indigo-400 hover:bg-indigo-50">
                {/* Petit écran : icône, titre, description et flèche */}
                <div className="flex items-center gap-4 md:hidden">
                  <span className="w-12 h-12 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    <portal.icon className="w-5 h-5" />
                  </span>
                  <span className="min-w-0">
                    <h3 className="text-base font-semibold text-slate-900">{portal.title}</h3>
                    <p className="mt-1 text-sm text-slate-500 leading-snug">{portal.description}</p>
                  </span>
                  <ArrowRightIcon className="ml-auto w-4 h-4 text-slate-400 shrink-0" />
                </div>
                {/* Écran large : affichage d'origine */}
                <div className="hidden md:block">
                  <h3>{portal.title}</h3>
                  <ArrowRightIcon className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 group-hover:translate-x-1 transition-all duration-300" />
                </div>
              </Link>
            ))

            }
          </div>
          {/* Pied de page */}
          <div className="mt-auto pt-10 md:pt-0 md:mt-12 text-center md:text-left text-sm text-slate-400">
            <p>@ {new Date().getFullYear()} Lucacio. Tous droits réservés. </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default LoginLanding
