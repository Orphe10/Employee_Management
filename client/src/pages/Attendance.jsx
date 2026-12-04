import { useCallback, useEffect, useState } from "react"
import Loading from "../components/Loading"
import CheckInButton from "../components/attendance/CheckInButton"
import AttendanceStatus from "../components/attendance/AttendanceStatus"
import AttendanceHistory from "../components/attendance/AttendanceHistory"
import LateAlertModal from "../components/attendance/LateAlertModal"
import api from "../api/axios"
import toast from "react-hot-toast"


const Attendance = () => {
  const [history, setHistory] = useState([])
  const [stats, setStats] = useState(null)
  const [aujourdhui, setAujourdhui] = useState(null)
  const [loading, setLoading] = useState(true)
  const [isDeleted, setIsDeleted] = useState(false)

  const fetchData = useCallback(async () => {
    try {
      const res = await api.get("/attendance");
      const json = res.data;
      setHistory(json.data || []);
      // Statistiques et jour courant calculés par le backend (fuseau Africa/Porto-Novo).
      setStats(json.stats || null)
      setAujourdhui(json.aujourdhui || null)
      if(json?.employee?.isDeleted) setIsDeleted(true)
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message)
    }finally{
      setLoading(false)
    }
  },[])

  useEffect(() => {
    fetchData()
    // Rafraîchit toutes les 60 s : le bouton suit les fenêtres horaires (06h00, 08h30, 16h30, 20h00)
    // sans recharger la page. Le calcul reste côté serveur.
    const timer = setInterval(fetchData, 60000)
    return () => clearInterval(timer)
  }, [fetchData])

  if (loading) return <Loading/>

  // Enregistrement du jour : comparaison avec la date du serveur ("AAAA-MM-JJ"), et non avec
  // l'heure du navigateur (les dates sont stockées à 00:00 UTC, jour calendaire du fuseau métier).
  const todayRecord = aujourdhui?.date
    ? history.find((r) => String(r.date).slice(0, 10) === aujourdhui.date)
    : undefined

  // Week-end : samedi et dimanche uniquement. En semaine, hors horaires, la raison vient du backend.
  const estWeekEnd = !!aujourdhui?.weekEnd

  return (
    <div className="animate-fade-in">
      {/* Popup de retard : à partir de 08h30 sans arrivée, masquable pour la journée. */}
      {!isDeleted && (
        <LateAlertModal
          afficher={!!aujourdhui?.enRetard}
          jour={aujourdhui?.date}
          heureLimite={aujourdhui?.pointage?.heureRetard}
          limiteArrivee={aujourdhui?.pointage?.fermetureArrivee}
        />
      )}
      <div className="page-header">
        <h1 className="page-title">Présence</h1>
        <p className="page-subtitle">Suivez vos heures de travail et vos pointages quotidiens</p>
      </div>
      {isDeleted && (
        <div className="mb-8 p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center">
          <p className="text-rose-600">
            Vous ne pouvez plus pointer à l'arrivée ni au départ, car votre fiche a été marquée comme supprimée.
          </p>
        </div>
      )}

      {/* Bouton fixe en bas à droite, toujours affiché (désactivé quand le pointage est impossible). */}
      <CheckInButton
        todayRecord={todayRecord}
        pointage={aujourdhui?.pointage}
        bloque={isDeleted || estWeekEnd}
        raisonBloquee={isDeleted ? "Votre fiche a été marquée comme supprimée." : "Le pointage est possible du lundi au vendredi uniquement. Bon week-end !"}
        onAction={fetchData}
      />

      <AttendanceStatus history={history} stats={stats}/>
      <AttendanceHistory history={history} />

    </div>
  )
}

export default Attendance