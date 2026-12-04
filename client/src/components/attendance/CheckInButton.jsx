import { CheckCircle2Icon, InfoIcon, Loader2Icon, LockIcon, LogInIcon, LogOutIcon, XIcon } from "lucide-react"
import { useEffect, useState } from "react"
import api from "../../api/axios"
import toast from "react-hot-toast"

// Bouton de pointage : TOUJOURS affiché, fixé en bas à droite de l'écran, quelle que soit la situation
// (actif, désactivé hors horaires, journée terminée, week-end, fiche supprimée).
//
// Props :
//   todayRecord    : enregistrement du jour (ou undefined)
//   pointage       : { possible, action, raison, terminee, ... } calculé par le backend
//                    (arrivée 06h00-16h29, départ 16h30-19h59 ; désactivé de 20h00 à 05h59)
//   bloque         : force la désactivation (fiche supprimée, week-end)
//   raisonBloquee  : texte affiché au-dessus du bouton quand `bloque` est vrai
//   onAction       : rechargement des données après un pointage
const CheckInButton = ({ todayRecord, pointage, bloque = false, raisonBloquee = "", onAction }) => {
    const [loading, setLoading] = useState(false)

    const terminee = !!todayRecord?.checkOut || !!pointage?.terminee
    // En retard sans arrivée pointée (statut RETARD créé à 08h30) : l'arrivée reste possible.
    const retardSansArrivee = todayRecord?.status === "RETARD" && !todayRecord?.checkIn
    // Journée clôturée sans aucune arrivée : absent.
    const absent = todayRecord?.status === "ABSENT" && !todayRecord?.checkIn

    // Action proposée : indiquée par le backend, sinon déduite de l'enregistrement du jour.
    const isDepart = pointage?.action
        ? pointage.action === "DEPART"
        : !!todayRecord?.checkIn && !todayRecord?.checkOut

    const indisponible = bloque || terminee || absent || (pointage ? !pointage.possible : false)
    const disabled = loading || indisponible

    // POST /api/attendance enregistre l'arrivée, ou le départ si l'arrivée existe déjà.
    // Le backend refuse de toute façon tout pointage hors des horaires autorisés.
    const handleAttendance = async () => {
        if (disabled) return
        setLoading(true)
        try {
            // Le type est envoyé explicitement : le backend refuse un doublon avec un message précis.
            const { data } = await api.post("/attendance", { type: isDepart ? "DEPART" : "ARRIVEE" })
            toast.success(
                data.message ||
                (data.type === "POINTAGE_DEPART" ? "Départ enregistré" : "Arrivée enregistrée")
            )
        } catch (error) {
            toast.error(error.response?.data?.error || error.message)
        } finally {
            setLoading(false)
            // Recharge aussi en cas d'erreur : l'état affiché reste aligné sur le serveur.
            await onAction?.()
        }
    }

    // Libellés selon la situation
    let titre = isDepart ? "Pointer mon départ" : "Pointer mon arrivée"
    let sousTitre = isDepart ? "Cliquez ici pour terminer votre service" : "Commencer votre journée de travail"
    let Icone = isDepart ? LogOutIcon : LogInIcon
    let message = ""

    if (loading) {
        titre = "Traitement..."
    } else if (terminee) {
        titre = "Journée terminée"
        sousTitre = todayRecord?.departAutomatique
            ? `Départ automatique à ${todayRecord.checkOutFormate}`
            : "Bravo ! À demain."
        Icone = CheckCircle2Icon
    } else if (absent) {
        titre = "Journée marquée absente"
        sousTitre = "Aucun pointage d'arrivée"
        Icone = LockIcon
        message = "Aucun pointage d'arrivée aujourd'hui. Contactez l'administrateur pour régulariser."
    } else if (bloque) {
        Icone = LockIcon
        message = raisonBloquee
    } else if (pointage && !pointage.possible) {
        Icone = LockIcon
        message = pointage.raison || ""
    }

    // Message d'information (ex. « Le pointage de départ ouvre à 16h30 ») : affiché dans un toast que
    // l'employé peut fermer. Il n'est montré qu'une fois par message et par jour (mémorisé dans ce navigateur).
    useEffect(() => {
        const idToast = "pointage-info"
        if (!message || terminee) {
            toast.dismiss(idToast)
            return
        }
        const cle = `pointage-info-masque-${todayRecord?.date ?? ""}-${message}`
        try {
            if (localStorage.getItem(cle) === "1") return
        } catch {
            // Stockage indisponible : le toast s'affiche simplement.
        }
        toast.custom(
            (t) => (
                <div
                    className={`${t.visible ? "animate-fade-in" : "opacity-0"} max-w-sm w-full flex items-start gap-3 bg-white border border-slate-200 shadow-lg rounded-xl px-4 py-3`}
                    role="status"
                >
                    <InfoIcon className="size-5 text-indigo-600 shrink-0 mt-0.5" />
                    <p className="flex-1 text-sm text-slate-700">{message}</p>
                    <button
                        onClick={() => {
                            toast.dismiss(t.id)
                            try {
                                localStorage.setItem(cle, "1")
                            } catch {
                                // ignoré
                            }
                        }}
                        aria-label="Fermer"
                        className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                    >
                        <XIcon className="size-4" />
                    </button>
                </div>
            ),
            { id: idToast, position: "top-right", duration: 10000 }
        )
    }, [message, terminee, todayRecord?.date])

    return (
        <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3 max-w-[calc(100vw-2rem)]">
            {retardSansArrivee && !terminee && (
                <div className="w-72 max-w-full p-4 bg-amber-50 border border-amber-200 rounded-2xl text-center">
                    <p className="text-amber-800 text-sm font-medium">Vous êtes en retard.</p>
                    <p className="text-amber-700 text-xs mt-1">
                        Vous pouvez encore pointer votre arrivée : votre statut restera « En retard ».
                    </p>
                </div>
            )}

            <button
                onClick={handleAttendance}
                disabled={disabled}
                aria-disabled={disabled}
                title={message || undefined}
                className={`flex items-center gap-2.5 px-3.5 py-2 rounded-lg shadow-lg bg-linear-to-br text-white transition-opacity ${
                    disabled ? "opacity-50 cursor-not-allowed" : ""
                } ${isDepart && !indisponible ? "from-slate-700 to-slate-900" : indisponible ? "from-slate-500 to-slate-700" : "from-indigo-600 to-indigo-700"}`}
            >
                {loading ? <Loader2Icon className="size-7 animate-spin" /> : <Icone className="size-7" />}
                <div className="relative flex flex-col items-center text-center">
                    <h2 className="text-lg font-medium mb-1">{titre}</h2>
                    <p className="text-xs opacity-80">{sousTitre}</p>
                </div>
            </button>
        </div>
    )
}

export default CheckInButton