import { Loader2, Plus, X } from "lucide-react";
import { useState } from "react"
import api from "../../api/axios";
import toast from "react-hot-toast";

const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"]

const GeneratePayslipFrom = ({ employees = [], onSuccess }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [loading, setLoading] = useState(false);

    if (!isOpen) return (
        <button onClick={() => setIsOpen(true)} className="btn-primary flex items-center justify-center gap-2 w-full sm:w-auto">
            <Plus className="w-4 h-4" /> Générer une fiche de paie
        </button>
    )

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true)
        const formData = new FormData(e.currentTarget);
        const data = Object.fromEntries(formData.entries())
        try {
            await api.post("/payslips", data)
            toast.success("Fiche de paie générée avec succès")
            setIsOpen(false)
            onSuccess?.()
        } catch (error) {
            toast.error(error.response?.data?.error || error?.message)
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto" onClick={() => setIsOpen(false)}>
            <div className="card max-w-lg w-full p-5 sm:p-6 animate-slide-up my-auto" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-lg font-bold text-slate-900">Générer une fiche de paie mensuelle</h3>
                    <button type="button" onClick={() => setIsOpen(false)} aria-label="Fermer" className="text-slate-400 hover:text-slate-600 p-1">
                        <X size={20} />
                    </button>
                </div>
                <form onSubmit={handleSubmit} className="space-y-5">
                    {/* Sélectionner un salarié */}
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-2">Employé</label>
                        <select name="employeeId" required defaultValue="">
                            <option value="" disabled>Sélectionnez un Employé</option>
                            {employees.map((e) => (
                                <option key={e.id} value={e.id} >
                                    {e.firstName} {e.lastName} ({e.position})
                                </option>
                            ))}
                        </select>
                    </div>
                    {/* Sélectionnez le mois et l'année */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-2">Mois</label>
                            <select name="month" defaultValue={new Date().getMonth() + 1}>
                                {MOIS.map((nom, i) => (
                                    <option key={nom} value={i + 1}>{nom}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-2">Année</label>
                            <input type="number" name="year" min="1970" max="9999" required defaultValue={new Date().getFullYear()} />
                        </div>
                    </div>
                    {/* Salaire de base */}
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-2">Salaire de base</label>
                        <input type="number" name="basicSalary" min="0" step="0.01" placeholder="5000" required />
                    </div>
                    {/* Indemnités & Déductions */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-2">Indemnités</label>
                            <input type="number" name="allowances" min="0" step="0.01" defaultValue="0" required />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-2">Déductions</label>
                            <input type="number" name="deductions" min="0" step="0.01" defaultValue="0"  />
                        </div>
                    </div>
                    {/* Boutons */}
                    <div className="flex justify-end gap-3 pt-2">
                        <button onClick={() => setIsOpen(false)} type="button" className="btn-secondary">Annuler</button>
                        <button disabled={loading} type="submit" className="btn-primary flex items-center">{loading && <Loader2 className="w-4 h-4 mr-2 animate-spin"/> }Générer</button>
                    </div>
                </form>
            </div>
        </div>
    )
}

export default GeneratePayslipFrom