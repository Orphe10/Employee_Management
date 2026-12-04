import { Check, Loader2, X } from "lucide-react";
import { useState } from "react";
import api from "../../api/axios.js"
import toast from "react-hot-toast"

const STATUT_EN_ATTENTE = "EN ATTENTE"
const STATUT_APPROUVE = "APPROUVÉ"
const STATUT_REJETE = "REJETÉ"

const libelleStatut = (status = "") => status.charAt(0) + status.slice(1).toLowerCase()

const LeaveHistory = ({ leaves, isAdmin, onUpdate }) => {

    const [processing, setProcessing] = useState(null)

    const handleStatusUpdate = async (id, status) => {
        setProcessing({ id, status });
        try {
            await api.patch(`/leave/${id}`, { status })
            toast.success(status === STATUT_APPROUVE ? "Demande approuvée" : "Demande rejetée")
            onUpdate()
        } catch (error) {
            toast.error(error.response?.data?.error || error.message)
        } finally {
            setProcessing(null)
        }
    }

    return (
        <div className="card overflow-hidden">
            <div className="overflow-x-auto">
                <table className="table-modern">
                    <thead>
                        <tr>
                            {isAdmin && <th>Salarié</th>}
                            <th>Type</th>
                            <th>Dates</th>
                            <th>Raison</th>
                            <th>Statut</th>
                            {isAdmin && <th className="text-center">Action</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {leaves.length === 0 ? (
                            <tr>
                                <td colSpan={isAdmin ? 6 : 4} className="text-center py-12 text-slate-400">Aucune demande de congé n'a été trouvée</td>
                            </tr>
                        ) : (
                            leaves.map((leave) => {
                                const id = leave.id || leave._id
                                return (
                                    <tr key={id}>
                                        {isAdmin && (
                                            <td className=" text-slate-900">
                                                {leave.employee?.firstName} {leave.employee?.lastName}
                                            </td>
                                        )}
                                        <td>
                                            <span className="badge bg-slate-100 text-slate-600">{leave.typeLibelle || leave.type}</span>
                                        </td>

                                        <td className="text-xs text-slate-500">
                                            {leave.periodeFormatee}
                                        </td>

                                        <td className="max-w-xs truncate text-slate-500" title={leave.reason} >{leave.reason}</td>

                                        <td>
                                            <span className={`badge ${leave.status === STATUT_APPROUVE ? "badge-success" : leave.status === STATUT_REJETE ? "badge-danger" : "badge-warning"}`}>{libelleStatut(leave.status)}</span>
                                        </td>

                                        {isAdmin && (
                                            <td>
                                            {leave.status === STATUT_EN_ATTENTE && (
                                                <div className="flex justify-center gap-2">
                                                    <button disabled={!!processing} onClick={() => handleStatusUpdate(id, STATUT_APPROUVE)} aria-label="Approuver" title="Approuver" className="p-1.5 rounded-md bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors">
                                                        {processing?.id === id && processing?.status === STATUT_APPROUVE ? <Loader2 className="w-4 h-4 animate-spin"/> : <Check className="w-4 h-4"/> }
                                                    </button>
                                                    <button disabled={!!processing} onClick={() => handleStatusUpdate(id, STATUT_REJETE)} aria-label="Rejeter" title="Rejeter" className="p-1.5 rounded-md bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors">
                                                        {processing?.id === id && processing?.status === STATUT_REJETE ? <Loader2 className="w-4 h-4 animate-spin"/> : <X className="w-4 h-4"/> }
                                                    </button>
                                                </div>
                                            )}
                                            </td>
                                        )}

                                    </tr>
                                )
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    )
}

export default LeaveHistory