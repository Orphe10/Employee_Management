import { useState } from "react";
import { useNavigate } from "react-router-dom"
import { DEPARTMENTS } from "../constants/departments";
import { Loader2Icon } from "lucide-react";
import api from "../api/axios"
import toast from "react-hot-toast"


const EmployeeForm = ({ initialData, onSuccess, onCancel }) => {

    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const isEditMode = !!initialData;

    const handleSubmit = async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        setLoading(true)
        const formData = new FormData(form);
        if (isEditMode) {
            const pwd = formData.get("password")
            if (!pwd) formData.delete("password")
        }
        try {
            const url = isEditMode ? `/employees/${initialData.id}` : "/employees";
            const method = isEditMode ? "put" : "post";
            await api[method](url, formData)
            toast.success(isEditMode ? "Employé mis à jour avec succès" : "Employé créé avec succès")
            if (!isEditMode) form.reset();
            onSuccess ? onSuccess() : navigate("/employee")
        } catch (error) {
            toast.error(error.response?.data?.error || error.message);
            console.log(error);
        }finally{
            setLoading(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl animate-fade-in" >
            {/* Informations sur le personnel */}
            <div className="card p-5 sm:p-6">
                <h3 className="font-medium mb-6 pb-4 border-b border-slate-100">Données personnelles</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm text-slate-700">
                    <div>
                        <label className="block mb-2">Nom de famille</label>
                        <input name="lastName" required defaultValue={initialData?.lastName} />
                    </div>
                    <div>
                        <label className="block mb-2">Prénom</label>
                        <input name="firstName" required defaultValue={initialData?.firstName} />
                    </div>
                    <div>
                        <label className="block mb-2">Numéro de téléphone</label>
                        <input name="phone" required defaultValue={initialData?.phone} />
                    </div>
                    <div>
                        <label className="block mb-2">Date d'inscription</label>
                        <input type="date" name="joinDate" required defaultValue={initialData?.joinDate ? new Date(initialData.joinDate).toISOString().split("T")[0] : ""} />
                    </div>
                    <div className="sm:col-span-2">
                        <label className="block mb-2">Biographie (facultatif)</label>
                        <textarea className="resize-none" name="bio" defaultValue={initialData?.bio} rows={3} placeholder="Brève description......" />
                    </div>
                </div>
            </div>
            {/* Détails de l'emploi */}
            <div className="card p-5 sm:p-6">
                <h3 className="text-base font-medium text-slate-900 mb-6 pb-4 border-b border-slate-100">Détails relatifs à l'emploi</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm text-slate-700">
                    <div>
                        <label className="block mb-2">Département</label>
                        {/* required : le serveur refuse un département vide ou absent de sa liste */}
                        <select name="department" required defaultValue={initialData?.department || ""}>
                            <option value="">Sélectionnez un service</option>
                            {DEPARTMENTS.map((deptName) => (
                                <option key={deptName} value={deptName} >{deptName}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block mb-2">Poste</label>
                        <input name="position" required defaultValue={initialData?.position} />
                    </div>
                    <div>
                        <label className="block mb-2">Salaire de base</label>
                        <input type="number" name="basicSalary" min="0" step="0.01" required defaultValue={initialData?.basicSalary || 0} />
                    </div>
                    <div>
                        <label className="block mb-2">Indemnités</label>
                        <input type="number" name="allowances" min="0" step="0.01" required defaultValue={initialData?.allowances || 0} />
                    </div>
                    <div>
                        <label className="block mb-2">Déductions</label>
                        <input type="number" name="deductions" min="0" step="0.01" required defaultValue={initialData?.deductions || 0} />
                    </div>
                    {isEditMode && (
                        <div>
                            <label className="block mb-2">Statut</label>
                            <select name="employmentStatus" defaultValue={initialData?.employmentStatus}>
                                <option value="ACTIVE" >Actif</option>
                                <option value="INACTIVE" >Inactif</option>
                            </select>
                        </div>
                    )

                    }
                </div>
            </div>
            {/* Configuration du compte */}
            <div className="card p-5 sm:p-6">
                <h3 className="text-base font-medium text-slate-900 mb-6 pb-4 border-b border-slate-100">Configuration du compte</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm text-slate-700">
                    <div className="sm:col-span-2">
                        <label className="block mb-2">E-mail professionnel</label>
                        <input type="email" name="email" required defaultValue={initialData?.email} />
                    </div>
                    {!isEditMode && (
                        <div>
                            <label className="block mb-2">Mot de passe temporaire (8 caractères minimum)</label>
                            <input type="password" name="password" required minLength={8} />
                        </div>
                    )}
                    {isEditMode && (
                        <div>
                            <label className="block mb-2">Modifier le mot de passe (facultatif)</label>
                            <input type="password" name="password" minLength={8} placeholder="Laisser vide pour conserver l'actuel" />
                        </div>
                    )}
                    <div>
                        <label className="block mb-2">Rôle système</label>
                        <select name="role" defaultValue={initialData?.user?.role || "EMPLOYEE"}>
                            <option value="EMPLOYEE">Employé</option>
                            <option value="ADMIN">Administrateur</option>
                        </select>
                    </div>
                </div>
            </div>
            {/* Bouton */}
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-2">
                <button type="button" className="btn-secondary" onClick={() => onCancel ? onCancel() : navigate(-1)}>
                    Annuler
                </button>
                <button type="submit" disabled={loading} className="btn-primary flex items-center justify-center" >
                    {loading && <Loader2Icon className="w-4 h-4 mr-2 animate-spin" />}
                    {isEditMode ? "Mettre à jour " : "Créer un employé"}
                </button>
            </div>
        </form>
    )
}

export default EmployeeForm