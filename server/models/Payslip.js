import mongoose from "mongoose";


const payslipSchema = new mongoose.Schema({
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    // Bornes ajoutées : un mois va de 1 à 12, l'année reste dans la même plage que les filtres de présence.
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 1970, max: 9999 },
    basicSalary: { type: Number, required: true },
    allowances: { type: Number, default: 0 },
    deductions: { type: Number, default: 0 },
    // Correction : la valeur par défaut était `true` (un booléen) pour un champ numérique.
    // Le controller calcule toujours netSalary = basicSalary + allowances - deductions.
    netSalary: { type: Number, default: 0 },
}, { timestamps: true })

// Un seul bulletin par salarié et par période. Sans cet index, le contrôle de doublon
// (erreur 11000) du controller ne se déclenchait jamais.
payslipSchema.index({ employeeId: 1, month: 1, year: 1 }, { unique: true })

const Payslip = mongoose.models.Payslip || mongoose.model("Payslip", payslipSchema);

export default Payslip;