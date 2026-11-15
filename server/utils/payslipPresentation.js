// Champs prêts à afficher pour un bulletin de paie, partagés par le controller
// des bulletins et par le tableau de bord (même présentation partout).
// ---------------------------------------------------------------------------
import { formatMoisPaie, formatMontant } from "./formatDate.js";

/**
 * Conserve tous les champs du bulletin et ajoute :
 *   id                   identifiant en texte
 *   periodeFormatee      "Février 2026"
 *   basicSalaryFormate   "2 000 $"
 *   allowancesFormate    "200 $"
 *   deductionsFormate    "20 $"
 *   netSalaryFormate     "2 180 $"
 * Accepte un document Mongoose ou un objet simple (.lean()).
 */
export const enrichirPayslip = (payslip) => {
    const p = typeof payslip.toObject === "function" ? payslip.toObject() : payslip;
    return {
        ...p,
        id: String(p._id),
        periodeFormatee: formatMoisPaie(p.month, p.year),
        basicSalaryFormate: formatMontant(p.basicSalary),
        allowancesFormate: formatMontant(p.allowances),
        deductionsFormate: formatMontant(p.deductions),
        netSalaryFormate: formatMontant(p.netSalary),
    };
};
