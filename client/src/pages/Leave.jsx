import { useCallback, useEffect, useState } from "react"
import Loading from "../components/Loading"
import { PalmtreeIcon, PlusIcon, ThermometerIcon, UmbrellaIcon } from "lucide-react"
import LeaveHistory from "../components/leave/LeaveHistory"
import ApplyLeaveModal from "../components/leave/ApplyLeaveModal"
import {useAuth} from "../context/AuthContext"
import api from "../api/axios"
import toast from "react-hot-toast"

// Icône de chaque type de congé 
const ICONES_CONGE = {
  MALADIE: ThermometerIcon,
  EXCEPTIONNEL: UmbrellaIcon,
  ANNUEL: PalmtreeIcon,
}

// Cartes affichées avant la réponse du serveur, ou si elle ne contient pas de statistiques.
const STATS_PAR_DEFAUT = [
  { type: "MALADIE", libelle: "Congé maladie", pris: 0 },
  { type: "EXCEPTIONNEL", libelle: "Congé exceptionnel", pris: 0 },
  { type: "ANNUEL", libelle: "Congé annuel", pris: 0 },
]

const Leave = () => {
  // Correction : useAuth n'était pas appelé (useAuth au lieu de useAuth()), donc user restait
  // indéfini et le rôle administrateur n'était jamais reconnu.
  const {user} = useAuth()
  const [leaves, setLeaves] = useState([])
  const [stats, setStats] = useState(STATS_PAR_DEFAUT)
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [isDeleted, setIsDeleted] = useState(false)
  const isAdmin = user?.role === "ADMIN";


  const fetchLeaves = useCallback(async () => {
    try {
      const res = await api.get("/leave");
      setLeaves(res.data.data || [])
      // Statistiques calculées par le backend (congés APPROUVÉS par type) pour le salarié.
      if (Array.isArray(res.data.stats)) setStats(res.data.stats)
      if(res.data.employee?.isDeleted) setIsDeleted(true)
    } catch (error) {
      toast.error(error?.response?.data?.error || error.message)
    }finally{
      setLoading(false)
    }
  }, [])


  useEffect(() => {
     fetchLeaves()
  }, [fetchLeaves])

  if (loading) return <Loading />

  const leavesStats = stats.map((s) => ({
    label: s.libelle,
    value: s.pris,
    icon: ICONES_CONGE[s.type] || PalmtreeIcon,
  }));

  return (
    <div className="animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="page-title">Gestion des congés</h1>
          <p className="page-subtitle">{isAdmin ? "Demandes de congé des salariés" : "Historique et demandes de congés"}</p>
        </div>
        {!isAdmin && !isDeleted && (
          <button onClick={() => setShowModal(true)} className="btn-primary flex items-center gap-2 w-full sm:w-auto justify-center">
            <PlusIcon className="w-4 h-4" /> Demander un congé
          </button>
        )}
      </div>
      {/* Cartes visibles pour le salarié (ses congés) et pour l'administrateur (tous les salariés) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 mb-8">
          {leavesStats.map((l) => (
            <div key={l.label} className="card card-hover p-5 sm:p-6 flex items-center gap-4 relative overflow-hidden group">
              <div className="absolute left-0 top-0 bottom-0 w-1 rounded-r-full bg-slate-500/70 group-hover:bg-indigo-500/70"/>
              <div className="p-3 bg-slate-300 group-hover:bg-indigo-50 transition-colors duration-200">
                  <l.icon className="w-5 h-5 text-slate-600 group-hover:text-indigo-600 transition-colors duration-200"/>
              </div>
              <div>
                <p className="text-sm text-slate-500">{l.label}</p>
                <p className="text-2xl font-bold text-slate-900 tracking-tight">{l.value} <span className="text-sm font-normal text-slate-400">pris</span> </p>
              </div>
            </div>
          ))}
      </div>
      <LeaveHistory leaves={leaves} isAdmin={isAdmin} onUpdate={fetchLeaves}/>
      <ApplyLeaveModal open={showModal} onClose={() => setShowModal(false)} onSuccess={fetchLeaves} />
    </div>
  )
}

export default Leave