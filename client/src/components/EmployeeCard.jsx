import { useState } from "react"
import { PencilIcon, Trash2Icon } from "lucide-react"
import api from "../api/axios"
import toast from "react-hot-toast"

const EmployeeCard = ({ employee, onDelete, onEdit }) => {

    const [deleting, setDeleting] = useState(false)

    const supprimerEmploye = async () => {
        setDeleting(true)
        try {
            await api.delete(`/employees/${employee.id}`)
            toast.success("Employé supprimé avec succès")
            onDelete()
        } catch (error) {
            toast.error(error.response?.data?.error || error.message);
        } finally {
            setDeleting(false)
        }
    }

    const handleDelete = () => {
        toast((t) => (
            <div className="flex flex-col gap-3">
                <p className="text-sm text-slate-800">
                    Êtes-vous sûr de vouloir supprimer <strong>{employee.firstName} {employee.lastName}</strong> ?
                </p>
                <div className="flex justify-end gap-2">
                    <button
                        onClick={() => toast.dismiss(t.id)}
                        className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
                    >
                        Annuler
                    </button>
                    <button
                        onClick={() => {
                            toast.dismiss(t.id)
                            supprimerEmploye()
                        }}
                        className="px-3 py-1.5 text-sm rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition-colors"
                    >
                        Supprimer
                    </button>
                </div>
            </div>
        ), {
            id: `suppression-${employee.id}`,
            duration: 10000,
        })
    }

    return (
        <div className="group relative card card-hover overflow-hidden">
            <div className="relative aspect-4/3 w-full overflow-hidden bg-linear-to-br from-slate-100  to-slate-50">
                <div className="w-full h-full flex items-center justify-center">
                    {/* Icônes en forme de cercle */}
                    <div className="w-20 h-20 rounded-full bg-linear-to-br from-indigo-100 to-slate-100 flex items-center justify-center">
                        <span className="text-2xl font-medium text-indigo-400">
                            {employee.firstName?.[0]} {employee.lastName?.[0]}
                        </span>
                    </div>
                </div>
            </div>

            <div className="absolute top-3 left-3 flex gap-2">
                <span className="bg-white/90 backdrop-blur-sm px-2.5 py-1 text-xs font-semibold text-slate-600 rounded-lg shadow-sm">{employee.department || "À distance"}</span>
                {employee.isDeleted && <span className="bg-red-500/60 font-medium text-white px-2.5 py-1 text-xs rounded">SUPPRIMÉ</span>}
            </div>

            {!employee.isDeleted && (
                <div className="absolute inset-0 z-10 bg-linear-to-t from-indigo-700/20 via-transparent to-transparent opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex items-end justify-center pb-6 gap-3">
                    <button onClick={() => onEdit(employee)} aria-label="Modifier l'Employé" title="Modifier" className="p-2.5 bg-white/90 backdrop-blur-sm text-slate-700 hover:text-indigo-600 rounded-xl shadow-lg transition-all hover:scale-105">
                        <PencilIcon className="w-4 h-4" />
                    </button>
                    <button onClick={handleDelete} disabled={deleting} aria-label="Supprimer l'employé" title="Supprimer" className="p-2.5 bg-white/90 backdrop-blur-sm text-slate-700 hover:text-rose-600 rounded-xl shadow-lg transition-all hover:scale-105 disabled:opacity-50">
                        <Trash2Icon className="w-4 h-4" />
                    </button>
                </div>
            )}

            <div className="p-5">
                <h3 className="text-slate-900">{employee.firstName} {employee.lastName} </h3>
                <p className="text-xs text-slate-500">{employee.position}</p>
            </div>
        </div>
    )
}

export default EmployeeCard