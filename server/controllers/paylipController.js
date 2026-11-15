import Employee from "../models/Employee.js";
import Payslip from "../models/Payslip.js";
// Adapter le chemin si votre fichier est ailleurs.
import { enrichirPayslip } from "../utils/payslipPresentation.js";

// ---------------------------------------------------------------------------
// Fonctions utilitaires internes
// ---------------------------------------------------------------------------

/**
 * Réservé aux administrateurs (double contrôle avec le middleware protectAdmin).
 * Retourne true si la requête a été refusée (la réponse est déjà envoyée).
 */
const refuserSiNonAdmin = (req, res) => {
    const session = req.session;
    if (!session?.userId) {
        res.status(401).json({ error: "Non authentifié" });
        return true;
    }
    if (session.role !== "ADMIN") {
        res.status(403).json({ error: "Accès réservé aux administrateurs" });
        return true;
    }
    return false;
};

/** Vrai si la chaîne est un ObjectId MongoDB valide (24 caractères hexadécimaux). */
const estIdValide = (id) => typeof id === "string" && /^[a-f\d]{24}$/i.test(id);

/**
 * Montant facultatif (indemnités, retenues) : absent/vide => 0 (comportement d'origine).
 * Retourne null si la valeur n'est pas un nombre fini positif ou nul.
 */
const parseMontant = (valeur) => {
    if (valeur === undefined || valeur === null || valeur === "") return 0;
    const nombre = Number(valeur);
    return Number.isFinite(nombre) && nombre >= 0 ? nombre : null;
};

/** Arrondi à 2 décimales (évite 0,1 + 0,2 = 0,30000000000000004). */
const arrondir = (nombre) => Math.round(nombre * 100) / 100;

// ---------------------------------------------------------------------------
// Création d'un bulletin de paie (réservé aux administrateurs)
// POST /api/payslips
// Corps : { employeeId, month (1-12), year, basicSalary, allowances?, deductions? }
// ---------------------------------------------------------------------------
export const createPayslip = async (req, res) => {
    try {
        if (refuserSiNonAdmin(req, res)) return;

        const { employeeId, month, year, basicSalary, allowances, deductions } = req.body ?? {};

        if (!employeeId || !month || !year || !basicSalary) {
            return res.status(400).json({ error: "Tous les champs requis doivent être renseignés" });
        }

        if (!estIdValide(employeeId)) {
            return res.status(400).json({ error: "Identifiant d'employé invalide" });
        }

        const mois = Number(month);
        const annee = Number(year);
        if (!Number.isInteger(mois) || mois < 1 || mois > 12 || !Number.isInteger(annee) || annee < 1970 || annee > 9999) {
            return res.status(400).json({ error: "Mois ou année invalide" });
        }

        const salaireBase = Number(basicSalary);
        const indemnites = parseMontant(allowances);
        const retenues = parseMontant(deductions);
        if (!Number.isFinite(salaireBase) || salaireBase <= 0 || indemnites === null || retenues === null) {
            return res.status(400).json({ error: "Les montants doivent être des nombres positifs" });
        }

        // Calcul automatique du salaire net
        const netSalary = arrondir(salaireBase + indemnites - retenues);
        if (netSalary < 0) {
            return res.status(400).json({
                error: "Les retenues ne peuvent pas dépasser le salaire de base et les indemnités",
            });
        }

        const employee = await Employee.findById(employeeId).select("_id").lean();
        if (!employee) return res.status(404).json({ error: "Employé introuvable" });

        const payslip = await Payslip.create({
            employeeId: employee._id,
            month: mois,
            year: annee,
            basicSalary: salaireBase,
            allowances: indemnites,
            // Correction : les retenues n'étaient pas enregistrées alors qu'elles étaient déduites du net.
            deductions: retenues,
            netSalary,
        });

        return res.status(201).json({ success: true, data: enrichirPayslip(payslip) });
    } catch (error) {
        // Détection de doublon (fiche déjà existante pour ce mois/année) : repose sur l'index unique du modèle.
        if (error.code === 11000) {
            return res.status(400).json({ error: "Une fiche de paie existe déjà pour cet employé sur cette période" });
        }
        if (error.name === "ValidationError") {
            return res.status(400).json({ error: "Données du bulletin de paie invalides" });
        }
        console.error("Erreur createPayslip :", error);
        return res.status(500).json({ error: "Échec de la génération de la fiche de paie" });
    }
};

// ---------------------------------------------------------------------------
// Liste des bulletins de paie (vue Admin ou vue Employé)
// GET /api/payslips
// Admin : tous les bulletins, avec le salarié (employee) ; employeeId reste un texte
// Employé : uniquement ses propres bulletins
// ---------------------------------------------------------------------------
export const getPayslips = async (req, res) => {
    try {
        const session = req.session;
        if (!session?.userId) return res.status(401).json({ error: "Non authentifié" });

        if (session.role === "ADMIN") {
            const payslips = await Payslip.find().populate("employeeId").sort({ createdAt: -1 }).lean();

            // Correction : après .lean(), les éléments sont des objets simples (pas de toObject()),
            // ce qui faisait planter cette branche à chaque appel.
            const data = payslips.map((p) => ({
                ...enrichirPayslip(p),
                employee: p.employeeId,
                employeeId: p.employeeId?._id?.toString(),
            }));
            return res.json({ data });
        }

        const employee = await Employee.findOne({ userId: session.userId }).select("_id").lean();
        if (!employee) return res.status(404).json({ error: "Employé introuvable" });

        const payslips = await Payslip.find({ employeeId: employee._id }).sort({ createdAt: -1 }).lean();

        return res.json({ data: payslips.map(enrichirPayslip) });
    } catch (error) {
        console.error("Erreur getPayslips :", error);
        return res.status(500).json({ error: "Impossible de récupérer les bulletins de paie" });
    }
};

// ---------------------------------------------------------------------------
// Détail d'un bulletin de paie
// GET /api/payslips/:id
// Réservé à l'administrateur ou au salarié propriétaire du bulletin.
// ---------------------------------------------------------------------------
export const getPayslipsById = async (req, res) => {
    try {
        const session = req.session;
        if (!session?.userId) return res.status(401).json({ error: "Non authentifié" });

        const { id } = req.params;
        if (!estIdValide(id)) {
            return res.status(400).json({ error: "Identifiant de bulletin invalide" });
        }

        const payslip = await Payslip.findById(id).populate("employeeId").lean();
        if (!payslip) return res.status(404).json({ error: "Bulletin de paie introuvable" });

        // Correction : aucun contrôle d'accès auparavant, tout utilisateur connecté pouvait lire
        // n'importe quel bulletin. Un non-propriétaire reçoit 404 (n'apprend pas que le bulletin existe).
        if (session.role !== "ADMIN") {
            const employee = await Employee.findOne({ userId: session.userId }).select("_id").lean();
            if (!employee || String(payslip.employeeId?._id) !== String(employee._id)) {
                return res.status(404).json({ error: "Bulletin de paie introuvable" });
            }
        }

        return res.json({
            ...enrichirPayslip(payslip),
            employee: payslip.employeeId,
        });
    } catch (error) {
        console.error("Erreur getPayslipsById :", error);
        return res.status(500).json({ error: "Impossible de récupérer le bulletin de paie" });
    }
};