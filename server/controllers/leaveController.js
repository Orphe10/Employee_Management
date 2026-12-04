import { inngest } from "../inngest/index.js";
import Employee from "../models/Employee.js";
// Casse exacte du fichier (sensible à la casse sous Linux) : LeaveApplication.js
import LeaveApplication from "../models/LeaveApplication.js";
// Adapter le chemin si votre fichier de formatage est ailleurs.
import {
    formatDateJourneeLongue,
    formatPeriode,
    getDebutJournee,
    normaliserJour,
} from "../utils/formatDate.js";

// ---------------------------------------------------------------------------
// Valeurs autorisées : lues directement dans le modèle pour rester synchronisées
// avec les enums ["MALADIE","EXCEPTIONNEL","ANNUEL"] et ["EN ATTENTE","APPROUVÉ","REJETÉ"].
// ---------------------------------------------------------------------------
const TYPES_CONGE = LeaveApplication.schema.path("type").enumValues;
const STATUTS_CONGE = LeaveApplication.schema.path("status").enumValues;
const STATUT_INITIAL = "EN ATTENTE";
const STATUT_APPROUVE = "APPROUVÉ";

// Libellés des types de congé (titres des cartes de la page Congés).
const LIBELLES_TYPE = {
    MALADIE: "Congé maladie",
    EXCEPTIONNEL: "Congé exceptionnel",
    ANNUEL: "Congé annuel",
};

// ---------------------------------------------------------------------------
// Fonctions utilitaires internes
// ---------------------------------------------------------------------------

/** Vrai si l'utilisateur de la session est administrateur. */
const estAdmin = (session) => session?.role === "ADMIN";

/** Vrai si la chaîne est un ObjectId MongoDB valide (24 caractères hexadécimaux). */
const estIdValide = (id) => typeof id === "string" && /^[a-f\d]{24}$/i.test(id);

/**
 * Ajoute à chaque congé les champs prêts à afficher (champs bruts conservés) :
 *   typeLibelle        "Congé maladie"
 *   startDateFormatee  "27 mars 2026"
 *   endDateFormatee    "29 mars 2026"
 *   periodeFormatee    "27 mars - 29 mars 2026" selon les cas (colonne Dates)
 * startDate et endDate sont des jours calendaires stockés à 00:00 UTC.
 */
const enrichirConge = (conge) => ({
    ...conge,
    id: String(conge._id),
    typeLibelle: LIBELLES_TYPE[conge.type] ?? conge.type,
    startDateFormatee: formatDateJourneeLongue(conge.startDate),
    endDateFormatee: formatDateJourneeLongue(conge.endDate),
    periodeFormatee: formatPeriode(conge.startDate, conge.endDate),
});

/**
 * Statistiques des cartes de la page Congés : nombre de demandes APPROUVÉES
 * ("pris") par type, dans l'ordre de l'enum du modèle.
 *   [{ type: "MALADIE", libelle: "Congé maladie", pris: 1 }, ...]
 */
const calculerStats = (leaves) =>
    TYPES_CONGE.map((type) => ({
        type,
        libelle: LIBELLES_TYPE[type] ?? type,
        pris: leaves.filter((l) => l.type === type && l.status === STATUT_APPROUVE).length,
    }));

// ---------------------------------------------------------------------------
// Demande de congé
// POST /api/leaves
// Corps : { type: "MALADIE" | "EXCEPTIONNEL" | "ANNUEL", startDate: "AAAA-MM-JJ",
//           endDate: "AAAA-MM-JJ", reason: "..." }
// ---------------------------------------------------------------------------
export const createLeave = async (req, res) => {
    try {
        const session = req.session;
        if (!session?.userId) return res.status(401).json({ error: "Non authentifié" });

        const employee = await Employee.findOne({ userId: session.userId }).select("_id isDeleted employmentStatus").lean();
        if (!employee) return res.status(404).json({ error: "Employé introuvable" });

        // Compte supprimé ou salarié INACTIF : même règle que pour le pointage.
        if (employee.isDeleted || employee.employmentStatus === "INACTIVE") {
            return res.status(403).json({ error: "Votre compte est désactivé. Vous ne pouvez pas demander de congé." });
        }

        const { type, startDate, endDate, reason } = req.body ?? {};
        const motif = typeof reason === "string" ? reason.trim() : "";

        if (!type || !startDate || !endDate || !motif) {
            return res.status(400).json({ error: "Champs manquants" });
        }

        if (!TYPES_CONGE.includes(type)) {
            return res.status(400).json({ error: `Type de congé invalide (valeurs acceptées : ${TYPES_CONGE.join(", ")})` });
        }

        // Dates normalisées en jours calendaires ; une date invalide est rejetée ici (400)
        // au lieu de provoquer une erreur Mongoose (500).
        const debut = normaliserJour(startDate);
        const fin = normaliserJour(endDate);
        if (!debut || !fin) {
            return res.status(400).json({ error: "Date invalide (format attendu : AAAA-MM-JJ)" });
        }

        // Jour courant dans le fuseau métier (et non celui du serveur).
        const aujourdhui = getDebutJournee(new Date());

        // Règle conservée à l'identique de votre code initial :
        // début >= aujourd'hui, et fin STRICTEMENT après aujourd'hui.
        if (debut < aujourdhui || fin <= aujourdhui) {
            return res.status(400).json({ error: "Les dates de départ doivent être postérieures à la date du jour" });
        }

        if (fin < debut) {
            return res.status(400).json({ error: "La date de fin ne peut pas être antérieure à la date de début" });
        }

        const leave = await LeaveApplication.create({
            employeeId: employee._id,
            type,
            startDate: debut,
            endDate: fin,
            reason: motif,
            status: STATUT_INITIAL,
        });

        // Un échec d'Inngest ne doit pas faire échouer une demande déjà enregistrée.
        try {
            await inngest.send({
                name: "leave/pending",
                data: { leaveApplicationId: leave._id.toString() },
            });
        } catch (inngestError) {
            console.error("Erreur Inngest (demande de congé conservée) :", inngestError);
        }

        // Même forme que les éléments de la liste (champs bruts + champs formatés).
        return res.json({ success: true, data: enrichirConge(leave.toObject()) });
    } catch (error) {
        if (error?.name === "ValidationError") {
            return res.status(400).json({ error: "Données de congé invalides" });
        }
        console.error("Erreur création congé :", error);
        return res.status(500).json({ error: "Échec" });
    }
};

// ---------------------------------------------------------------------------
// Liste des congés
// GET /api/leaves
// Admin : tous les congés (filtre optionnel ?status=)
// Employé : uniquement ses propres congés, avec les statistiques des cartes
//           (stats : nombre de congés approuvés par type)
// ---------------------------------------------------------------------------
export const getLeaves = async (req, res) => {
    try {
        const session = req.session;
        if (!session?.userId) return res.status(401).json({ error: "Non authentifié" });

        if (estAdmin(session)) {
            const { status } = req.query;

            // Valide aussi le type : bloque ?status[$ne]=... (injection d'opérateur Mongo).
            if (status !== undefined && !STATUTS_CONGE.includes(status)) {
                return res.status(400).json({ error: "Statut invalide" });
            }
            const where = status ? { status } : {};

            const leaves = await LeaveApplication.find(where)
                .populate("employeeId")
                .sort({ createdAt: -1 })
                .lean();

            // `employee` : le salarié (objet) pour afficher son nom dans le tableau ;
            // `employeeId` reste un identifiant en texte (même forme que les bulletins de paie).
            const data = leaves.map((l) => ({
                ...enrichirConge(l),
                employee: l.employeeId,
                employeeId: l.employeeId?._id?.toString(),
            }));
            // Compteurs des cartes : congés APPROUVÉS par type, tous salariés confondus
            // (indépendants du filtre ?status=).
            const approuves = await LeaveApplication.find({ status: STATUT_APPROUVE }).select("type status").lean();
            return res.json({ data, stats: calculerStats(approuves) });
        }

        const employee = await Employee.findOne({ userId: session.userId }).lean();
        if (!employee) return res.status(404).json({ error: "Introuvable" });

        const leaves = await LeaveApplication.find({ employeeId: employee._id })
            .sort({ createdAt: -1 })
            .lean();

        return res.json({
            data: leaves.map(enrichirConge),
            stats: calculerStats(leaves),
            employee: { ...employee, id: employee._id.toString() },
        });
    } catch (error) {
        console.error("Erreur lecture congés :", error);
        return res.status(500).json({ error: "Échec" });
    }
};

// ---------------------------------------------------------------------------
// Mise à jour du statut d'un congé (réservé aux administrateurs)
// PATCH /api/leaves/:id
// ---------------------------------------------------------------------------
export const updateLeaveStatus = async (req, res) => {
    try {
        const session = req.session;
        if (!session?.userId) return res.status(401).json({ error: "Non authentifié" });
        if (!estAdmin(session)) return res.status(403).json({ error: "Accès réservé aux administrateurs" });

        const { status } = req.body ?? {};
        if (!STATUTS_CONGE.includes(status)) {
            return res.status(400).json({ error: "Statut invalide" });
        }

        const { id } = req.params;
        if (!estIdValide(id)) {
            return res.status(400).json({ error: "Identifiant de congé invalide" });
        }

        const leave = await LeaveApplication.findByIdAndUpdate(
            id,
            { status },
            { new: true, runValidators: true }
        ).lean();

        if (!leave) return res.status(404).json({ error: "Demande de congé introuvable" });

        return res.json({ success: true, data: enrichirConge(leave) });
    } catch (error) {
        console.error("Erreur mise à jour statut congé :", error);
        return res.status(500).json({ error: "Échec" });
    }
};