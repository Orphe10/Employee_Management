import { useEffect, useState } from "react"
import { AlertTriangleIcon, XIcon } from "lucide-react"

// Fenêtre d'alerte « vous êtes en retard » (affichée à partir de 08h30 sans arrivée pointée ; la fermer ne change rien au statut ni au pointage).
// - `afficher` : décidé par le backend (aujourdhui.enRetard).
// - `jour`     : date du jour renvoyée par le backend ("AAAA-MM-JJ") ; l'alerte masquée
//                ne réapparaît pas pendant la journée (mémorisé dans ce navigateur).
const cle = (jour) => `retard-masque-${jour}`

const lireMasque = (jour) => {
    try {
        return localStorage.getItem(cle(jour)) === "1"
    } catch {
        return false
    }
}

const LateAlertModal = ({ afficher, jour, heureLimite = "08h30", limiteArrivee = "16h30" }) => {
    const [masque, setMasque] = useState(() => (jour ? lireMasque(jour) : false))

    // Le jour change (page ouverte pendant la nuit) : on relit le choix du nouveau jour.
    useEffect(() => {
        if (jour) setMasque(lireMasque(jour))
    }, [jour])

    const masquer = () => {
        setMasque(true)
        try {
            if (jour) localStorage.setItem(cle(jour), "1")
        } catch {
            // Stockage indisponible : l'alerte reste masquée jusqu'au rechargement de la page.
        }
    }

    if (!afficher || masque) return null

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
            role="dialog"
            aria-modal="true"
            aria-labelledby="titre-alerte-retard"
        >
            <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl p-6 text-center">
                <button
                    onClick={masquer}
                    aria-label="Fermer"
                    className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                >
                    <XIcon className="size-5" />
                </button>

                <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-amber-100">
                    <AlertTriangleIcon className="size-6 text-amber-600" />
                </div>

                <h3 id="titre-alerte-retard" className="text-lg font-bold text-slate-900">
                    Vous êtes en retard
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                    Votre arrivée n'a pas été pointée avant {heureLimite} : votre statut est « En retard ».
                    Vous pouvez encore pointer votre arrivée jusqu'à {limiteArrivee}. Fermer cette fenêtre ne modifie
                    pas votre statut et n'empêche pas votre pointage.
                </p>

                <button
                    onClick={masquer}
                    className="mt-5 px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
                >
                    J'ai compris
                </button>
            </div>
        </div>
    )
}

export default LateAlertModal