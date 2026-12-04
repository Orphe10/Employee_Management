import { DEPARTMENTS } from "../constants/departments.js";
import Attendance from "../models/Attendance.js";
import Employee from "../models/Employee.js";
import LeaveApplication from "../models/LeaveApplication.js";
import Payslip from "../models/Payslip.js";
import { formatMontant, getBornesMois, getDebutJournee } from "../utils/formatDate.js";
import { enrichirPayslip } from "../utils/payslipPresentation.js";


const STATUTS_PRESENCE = ["PRESENT", "RETARD"];

// Get dashboard for employee and admin
// GET /api/dashboard
export const getDashboard = async (req, res) => {
    try {
        const session = req.session;
        if (!session?.userId) {
            return res.status(401).json({ error: "Session non valide ou expirée" });
        }

        // Jour courant dans le fuseau métier, stocké à 00:00 UTC (comme Attendance.date).
        const today = getDebutJournee(new Date());

        if (session.role === "ADMIN") {
            const [totalEmployees, todayAttendance, pendingLeaves] = await Promise.all([
                Employee.countDocuments({ isDeleted: { $ne: true } }),
                // Égalité exacte sur le jour : utilise l'index unique { employeeId, date }.
                // checkIn renseigné : un employé enregistré RETARD à 08:30 sans avoir pointé n'est pas compté présent.
                Attendance.countDocuments({ date: today, status: { $in: STATUTS_PRESENCE }, checkIn: { $ne: null } }),
                LeaveApplication.countDocuments({ status: "EN ATTENTE" }),
            ]);

            return res.json({
                role: "ADMIN",
                totalEmployees,
                totalDepartments: DEPARTMENTS.length,
                todayAttendance,
                pendingLeaves,
            });
        }

        const employee = await Employee.findOne({ userId: session.userId }).lean();
        if (!employee) return res.status(404).json({ error: "Employé introuvable" });

        // Mois courant dans le fuseau métier : bornes à 00:00 UTC, fin exclue.
        const bornesMois = getBornesMois(today.getUTCMonth() + 1, today.getUTCFullYear());

        const [currentMonthAttendance, pendingLeaves, latestPayslip] = await Promise.all([
            Attendance.countDocuments({
                employeeId: employee._id,
                date: { $gte: bornesMois.debut, $lt: bornesMois.fin },
                status: { $in: STATUTS_PRESENCE },
                checkIn: { $ne: null },
            }),
            LeaveApplication.countDocuments({
                employeeId: employee._id,
                status: "EN ATTENTE",
            }),
            Payslip.findOne({ employeeId: employee._id }).sort({ createdAt: -1 }).lean(),
        ]);

        return res.json({
            role: "EMPLOYEE",
            employee: {
                ...employee,
                id: employee._id.toString(),
                basicSalaryFormate: formatMontant(employee.basicSalary),
                allowancesFormate: formatMontant(employee.allowances),
                deductionsFormate: formatMontant(employee.deductions),
            },
            currentMonthAttendance,
            pendingLeaves,
            latestPayslip: latestPayslip ? enrichirPayslip(latestPayslip) : null,
        });
    } catch (error) {
        console.error("Erreur tableau de bord :", error);
        return res.status(500).json({ error: "Échec" });
    }
};