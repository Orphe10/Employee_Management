import { CalendarDays, FileText, Loader2, Send, X } from "lucide-react";
import { useState } from "react"
import { format, addDays } from "date-fns";
import api from "../../api/axios.js"
import toast from "react-hot-toast"

const ApplyLeaveModal = ({ open, onClose, onSuccess }) => {

    const [loading, setLoading] = useState(false);
    const [startDate, setStartDate] = useState("");

    const minDate = format(addDays(new Date(), 1), 'yyyy-MM-dd');

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true)
        const formData = new FormData(e.currentTarget)
        const data = Object.fromEntries(formData.entries())

        try {
            await api.post("/leave", data)
            toast.success("Demande de congé envoyée avec succès")
            onSuccess()
            onClose()
        } catch (error) {
            toast.error(error.response?.data?.error || error?.message)
        } finally {
            setLoading(false)
        }
    }

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm overflow-y-auto" onClick={onClose} >
            <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg animate-fade-in my-auto" onClick={(e) => e.stopPropagation()}>
                {/* ------En-tête-------- */}
                <div className="flex items-center justify-between p-4 sm:p-6 pb-0">
                    <div>
                        <h2 className="text-lg font-semibold text-slate-800">Demander un congé</h2>
                        <p className="text-sm text-slate-400 mt-0.5">Envoyez votre demande de congé pour validation</p>
                    </div>
                    <button onClick={onClose} type="button" aria-label="Fermer" className="p-2 rounded-lg hover:bg-slate-100 transition-colors text-slate-400 hover:text-slate-600">
                        <X className="w-5 h-5" />
                    </button>
                </div>
                <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5">
                    {/* ---leave type -------*/}
                    <div>
                        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2">
                            <FileText className="w-4 h-4 text-slate-400" />
                            Type de congé
                        </label>
                        {/* Valeurs du backend : MALADIE, EXCEPTIONNEL, ANNUEL */}
                        <select name="type" required>
                            <option value="MALADIE">Congé maladie</option>
                            <option value="EXCEPTIONNEL">Congé exceptionnel</option>
                            <option value="ANNUEL">Congé annuel</option>
                        </select>
                    </div>
                    {/* ----- Durée ----- */}
                    <div>
                        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2">
                            <CalendarDays className="w-4 h-4 text-slate-400" />
                            Durée
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <span className="block text-xs text-slate-400 mb-1">De</span>
                                <input type="date" name="startDate" required min={minDate} onChange={(e) => setStartDate(e.target.value)} />
                            </div>
                            <div>
                                <span className="block text-xs text-slate-400 mb-1">À</span>
                                <input type="date" name="endDate" required min={startDate || minDate} />
                            </div>
                        </div>
                    </div>
                    {/* ------ Raison ------- */}
                    <div>
                        <label className="  text-sm font-medium text-slate-700 mb-2 block">
                            Raison
                        </label>
                        <textarea name="reason" required rows={3} className="resize-none" placeholder="Expliquez brièvement pourquoi vous avez besoin de ce congé....."></textarea>
                    </div>
                    {/* -----Boutons ------- */}
                    <div className="flex gap-3 pt-2">
                        <button onClick={onClose} type="button" className="btn-secondary flex-1">Annuler</button>
                        <button disabled={loading} type="submit" className="btn-primary flex-1 flex items-center justify-center gap-2">
                            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                            {loading ? "Envoi en cours..." : "Envoyer la demande"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}

export default ApplyLeaveModal