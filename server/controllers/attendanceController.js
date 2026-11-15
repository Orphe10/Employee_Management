import { inngest } from "../inngest/index.js";
import Attendance from "../models/Attendance.js";
import Employee from "../models/Employee.js";
import {
    formatDateJourneeLongue,
    formatDuree,
    formatHeure,
    formatHeuresDecimales,
    getBornesAnnee,
    getBornesMois,
    getDebutJournee,
    getMinutesLocales,
    parseDateISO,
} from "../utils/formatDate.js";
import {
    DELAI_MIN_AVANT_DEPART_MINUTES,
    HORAIRES,
    estWeekEnd,
    minutesDepuisMinuit,
} from "../config/horaires.js";

// ---------------------------------------------------------------------------
// RÈGLES MÉTIER (reprises telles quelles de votre code initial, nommées ici
// pour être modifiables en un seul endroit)
// ---------------------------------------------------------------------------

// Retard si l'arrivée est STRICTEMENT après la limite (09:00, définie dans config/horaires.js),
// en heure locale du fuseau métier.
const LIMITE_ARRIVEE_MINUTES = minutesDepuisMinuit(HORAIRES.limiteArrivee);

// Seuils en heures, du plus grand au plus petit. Valeurs = enum du modèle.
const SEUILS_JOURNEE = [
    { minHeures: 8, type: "Journée complète" },
    { minHeures: 6, type: "Trois quarts de journée" },
    { minHeures: 4, type: "Demi-journée" },
];
const JOURNEE_COURTE = "courte journée";

// Statuts comptés comme "jour présent" (même définition que le tableau de bord).
// ABSENT est exclu : ces enregistrements sont créés en fin de journée pour les
// salariés sans pointage et ne doivent pas gonfler les statistiques.
const STATUTS_PRESENCE = ["PRESENT", "RETARD"];

// Libellés affichés dans les badges de statut (accents compris, comme sur l'interface).
const LIBELLES_STATUT = { PRESENT: "PRÉSENT", RETARD: "RETARD", ABSENT: "ABSENT" };

// Pagination de l'historique
const LIMITE_PAR_DEFAUT = 30;
const LIMITE_MAX = 366;

// ---------------------------------------------------------------------------
// Fonctions utilitaires internes
// ---------------------------------------------------------------------------

/** Durée travaillée en heures, arrondie à 2 décimales (jamais négative). */
const calculerHeuresTravail = (checkIn, checkOut) => {
    const diffMs = new Date(checkOut).getTime() - new Date(checkIn).getTime();
    return Math.round(Math.max(0, diffMs / (1000 * 60 * 60)) * 100) / 100;
};

/** Type de journée selon le nombre d'heures travaillées. */
const determinerTypeJournee = (workingHours) => {
    const seuil = SEUILS_JOURNEE.find((s) => workingHours >= s.minHeures);
    return seuil ? seuil.type : JOURNEE_COURTE;
};

/** Statut à l'arrivée : RETARD si après 09:00 (heure locale), sinon PRESENT. */
const determinerStatutArrivee = (heureArrivee) =>
    getMinutesLocales(heureArrivee) > LIMITE_ARRIVEE_MINUTES ? "RETARD" : "PRESENT";

/**
 * Récupère l'employé lié à la session.
 * Retourne { employee } ou { erreur: { status, message } }.
 */
const getEmployeConnecte = async (req) => {
    const userId = req.session?.userId;
    if (!userId) return { erreur: { status: 401, message: "Non authentifié" } };

    const employee = await Employee.findOne({ userId }).select("_id isDeleted employmentStatus").lean();
    if (!employee) return { erreur: { status: 404, message: "Employé introuvable" } };

    return { employee };
};

/**
 * Ajoute à chaque présence les champs prêts à afficher (champs bruts conservés) :
 *   dateFormatee         "14 mars 2026"   (colonne Date)
 *   checkInFormate       "11h42"          (colonne Enregistrement)
 *   checkOutFormate      "19h42"          (colonne Sortie)
 *   workingHoursFormate  "8 h 0 min"      (colonne Horaires de travail)
 *   statusLibelle        "PRÉSENT"        (badge Statut)
 * Une journée ABSENT (sans pointage) donne "--h--" et "--".
 */
const enrichirPresence = (presence) => {
    const p = typeof presence.toObject === "function" ? presence.toObject() : presence;
    return {
        ...p,
        id: String(p._id),
        dateFormatee: formatDateJourneeLongue(p.date),
        checkInFormate: formatHeure(p.checkIn),
        checkOutFormate: formatHeure(p.checkOut),
        workingHoursFormate: formatDuree(p.workingHours),
        statusLibelle: LIBELLES_STATUT[p.status] ?? p.status,
    };
};

/**
 * Statistiques des trois cartes de la page Présence, calculées sur les mêmes
 * enregistrements que le tableau :
 *   joursPresents      PRESENT + RETARD (les ABSENT ne comptent pas)
 *   arriveesTardives   RETARD
 *   dureeMoyenneHeures moyenne des workingHours renseignées (null s'il n'y en a aucune)
 */
const calculerStats = (presences) => {
    const heures = presences
        .map((p) => p.workingHours)
        .filter((h) => typeof h === "number" && Number.isFinite(h));
    const moyenne = heures.length
        ? Math.round((heures.reduce((somme, h) => somme + h, 0) / heures.length) * 100) / 100
        : null;

    return {
        joursPresents: presences.filter((p) => STATUTS_PRESENCE.includes(p.status)).length,
        arriveesTardives: presences.filter((p) => p.status === "RETARD").length,
        dureeMoyenneHeures: moyenne,
        dureeMoyenneFormatee: formatHeuresDecimales(moyenne),
    };
};

// ---------------------------------------------------------------------------
// Pointage d'arrivée et de départ des salariés
// POST /api/attendance
// Réservé aux jours ouvrés : le samedi et le dimanche, le pointage est refusé (403).
// ---------------------------------------------------------------------------
export const clockInOut = async (req, res) => {
    try {
        const { employee, erreur } = await getEmployeConnecte(req);
        if (erreur) return res.status(erreur.status).json({ error: erreur.message });

        // Compte supprimé ou salarié INACTIF (les tâches planifiées ignorent aussi ces salariés).
        if (employee.isDeleted || employee.employmentStatus === "INACTIVE") {
            return res.status(403).json({
                error: "Votre compte est désactivé. Vous ne pouvez plus pointer à l'arrivée ni au départ.",
            });
        }

        const now = new Date();

        // Pointage possible du lundi au vendredi uniquement (jour de la semaine lu dans le fuseau métier).
        if (estWeekEnd(now)) {
            return res.status(403).json({ error: "Le pointage n'est possible que du lundi au vendredi." });
        }

        // Jour calendaire local, stocké à 00:00 UTC (identique quel que soit le fuseau du serveur).
        const today = getDebutJournee(now);

        const existing = await Attendance.findOne({ employeeId: employee._id, date: today });

        // ----------------------------- ARRIVÉE ------------------------------
        if (!existing) {
            try {
                const attendance = await Attendance.create({
                    employeeId: employee._id,
                    date: today,
                    checkIn: now,
                    status: determinerStatutArrivee(now),
                });

                // Un échec d'Inngest ne doit pas faire échouer un pointage déjà enregistré.
                // NOTE : le nom d'événement est conservé tel quel ("employee/check-out").
                try {
                    await inngest.send({
                        name: "employee/check-out",
                        data: { employeeId: employee._id, attendanceId: attendance._id },
                    });
                } catch (inngestError) {
                    console.error("Erreur Inngest (pointage conservé) :", inngestError);
                }

                return res.json({ success: true, type: "POINTAGE_ARRIVEE", data: attendance });
            } catch (createError) {
                // 11000 = violation de l'index unique { employeeId, date } :
                // double clic / requêtes simultanées. On renvoie l'arrivée déjà enregistrée
                // au lieu de déclencher un départ involontaire.
                if (createError?.code !== 11000) throw createError;

                const doublon = await Attendance.findOne({ employeeId: employee._id, date: today });
                return res.json({
                    success: true,
                    type: "POINTAGE_ARRIVEE",
                    data: doublon,
                    message: "Arrivée déjà enregistrée",
                });
            }
        }

        // -------------------------- DÉJÀ CLÔTURÉE ---------------------------
        if (existing.checkOut) {
            return res.json({
                success: true,
                type: "POINTAGE_DEPART",
                data: existing,
                message: "Journée déjà clôturée",
            });
        }

        // ------------------------------ DÉPART ------------------------------
        // Enregistrement existant sans heure d'arrivée (ex : journée marquée ABSENT).
        if (!existing.checkIn) {
            return res.status(409).json({
                error: "Aucune heure d'arrivée enregistrée pour aujourd'hui (journée marquée absente) : pointage impossible. Contactez l'administrateur.",
            });
        }

        // Protection contre le double appui : un départ trop proche de l'arrivée est refusé.
        const minutesDepuisArrivee = (now.getTime() - new Date(existing.checkIn).getTime()) / 60000;
        if (minutesDepuisArrivee < DELAI_MIN_AVANT_DEPART_MINUTES) {
            return res.status(409).json({
                error: "Arrivée enregistrée à l'instant : veuillez patienter avant de pointer le départ.",
            });
        }

        const workingHours = calculerHeuresTravail(existing.checkIn, now);
        const dayType = determinerTypeJournee(workingHours);

        // Mise à jour atomique : ne s'applique que si le départ n'est pas déjà enregistré
        // (protège contre deux départs simultanés).
        const updated = await Attendance.findOneAndUpdate(
            { _id: existing._id, checkOut: null },
            { $set: { checkOut: now, workingHours, dayType } },
            { new: true, runValidators: true }
        );

        if (!updated) {
            const latest = await Attendance.findById(existing._id);
            return res.json({
                success: true,
                type: "POINTAGE_DEPART",
                data: latest,
                message: "Journée déjà clôturée",
            });
        }

        return res.json({ success: true, type: "POINTAGE_DEPART", data: updated });
    } catch (error) {
        console.error("Erreur de présence :", error);
        return res.status(500).json({ error: "Échec de l'opération" });
    }
};

// ---------------------------------------------------------------------------
// Consulter les données de présence d'un salarié
// GET /api/attendance
// Paramètres optionnels (sans paramètre : 30 derniers enregistrements) :
//   ?limit=30            nombre max d'enregistrements (1 à 366)
//   ?date=2026-11-13     un jour précis
//   ?month=11&year=2026  un mois
//   ?year=2026           une année
// Réponse : { data: [présences enrichies], stats: {...}, aujourdhui: {...}, employee: {...} }
//   aujourdhui = { date: "AAAA-MM-JJ", pointagePossible: false le samedi et le dimanche }
// ---------------------------------------------------------------------------
export const getAttendance = async (req, res) => {
    try {
        const { employee, erreur } = await getEmployeConnecte(req);
        if (erreur) return res.status(erreur.status).json({ error: erreur.message });

        // Limite sécurisée : valeur invalide => défaut, plafonnée à LIMITE_MAX.
        const limitDemandee = Number.parseInt(req.query.limit, 10);
        const limit =
            Number.isInteger(limitDemandee) && limitDemandee > 0
                ? Math.min(limitDemandee, LIMITE_MAX)
                : LIMITE_PAR_DEFAUT;

        const filtre = { employeeId: employee._id };
        const { date, month, year } = req.query;

        if (date) {
            const jour = parseDateISO(date);
            if (!jour) return res.status(400).json({ error: "Date invalide (format attendu : AAAA-MM-JJ)." });
            filtre.date = jour;
        } else if (year) {
            const bornes = month ? getBornesMois(month, year) : getBornesAnnee(year);
            if (!bornes) return res.status(400).json({ error: "Mois ou année invalide." });
            filtre.date = { $gte: bornes.debut, $lt: bornes.fin };
        } else if (month) {
            return res.status(400).json({ error: "Le paramètre 'year' est requis avec 'month'." });
        }

        const history = await Attendance.find(filtre).sort({ date: -1 }).limit(limit).lean();

        return res.json({
            data: history.map(enrichirPresence),
            stats: calculerStats(history),
            // Permet au frontend de désactiver le bouton "Pointage" le week-end sans attendre une erreur 403.
            aujourdhui: {
                date: getDebutJournee(new Date()).toISOString().slice(0, 10),
                pointagePossible: !estWeekEnd(new Date()),
            },
            employee: { isDeleted: employee.isDeleted, employmentStatus: employee.employmentStatus },
        });
    } catch (error) {
        console.error("Erreur d'enregistrement des présences :", error);
        return res.status(500).json({ error: "Impossible de récupérer l'historique des présences." });
    }
};