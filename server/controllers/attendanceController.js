import Attendance from "../models/Attendance.js";
import Employee from "../models/Employee.js";
// Adapter le chemin si votre fichier de formatage est ailleurs.
import {
    formatDateJourneeLongue,
    formatDuree,
    formatHeure,
    formatHeuresDecimales,
    getBornesAnnee,
    getBornesJourneeLocale,
    getBornesMois,
    getDebutJournee,
    getMinutesLocales,
    parseDateISO,
} from "../utils/formatDate.js";
import {
    DELAI_MIN_AVANT_DEPART_MINUTES,
    HORAIRES,
    estJourOuvre,
    estWeekEnd,
    libelleHeure,
    minutesDepuisMinuit,
} from "../config/horaires.js";

// ---------------------------------------------------------------------------
// RÈGLES MÉTIER (reprises telles quelles de votre code initial, nommées ici
// pour être modifiables en un seul endroit)
// ---------------------------------------------------------------------------

// Règles horaires (définies dans config/horaires.js, heure locale du fuseau métier) :
//   - 06:00 : le pointage d'arrivée ouvre
//   - avant 08:30 : arrivée => PRESENT ; à partir de 08:30 : arrivée => RETARD (reste possible)
//   - jusqu'à 16:29:59 : arrivée possible, UNE seule fois par jour
//   - 16:30 à 19:59 : départ possible, UNE seule fois par jour
//   - à partir de 20:00 : tout pointage manuel est refusé (départ automatique à 20:00)
const OUVERTURE_ARRIVEE_MINUTES = minutesDepuisMinuit(HORAIRES.ouvertureArrivee);
const RETARD_MINUTES = minutesDepuisMinuit(HORAIRES.heureRetard);
const FERMETURE_ARRIVEE_MINUTES = minutesDepuisMinuit(HORAIRES.fermetureArrivee);
const OUVERTURE_DEPART_MINUTES = minutesDepuisMinuit(HORAIRES.rappelDepart);
const FERMETURE_POINTAGE_MINUTES = minutesDepuisMinuit(HORAIRES.fermeturePointage);

const MSG_DOUBLON_ARRIVEE = "Vous avez déjà effectué votre pointage d'arrivée aujourd'hui.";
const MSG_DOUBLON_DEPART = "Vous avez déjà effectué votre pointage de départ aujourd'hui.";

// Classification des journées (Journée complète / Trois quarts / Demi-journée) : supprimée temporairement.
// Le champ dayType reste dans le modèle (valeur null) ; seule la durée (workingHours) est calculée.

// Statuts comptés comme "jour présent" (même définition que le tableau de bord).
// ABSENT est exclu : ces enregistrements sont créés en fin de journée pour les
// salariés sans pointage et ne doivent pas gonfler les statistiques.
const STATUTS_PRESENCE = ["PRESENT", "RETARD"];

// Libellés affichés dans les badges de statut (accents compris, comme sur l'interface).
const LIBELLES_STATUT = { PRESENT: "PRÉSENT", RETARD: "EN RETARD", ABSENT: "ABSENT" };

// Libellés des anomalies de pointage.
const LIBELLES_ANOMALIE = {
    ARRIVEE_NON_POINTEE: `Arrivée non pointée avant ${libelleHeure(HORAIRES.heureRetard)}`,
};

// Pagination de l'historique
const LIMITE_PAR_DEFAUT = 30;
const LIMITE_MAX = 366;

// ---------------------------------------------------------------------------
// Fonctions utilitaires internes
// ---------------------------------------------------------------------------

/** Durée travaillée en heures, arrondie à 2 décimales (jamais négative). */
export const calculerHeuresTravail = (checkIn, checkOut) => {
    const diffMs = new Date(checkOut).getTime() - new Date(checkIn).getTime();
    return Math.round(Math.max(0, diffMs / (1000 * 60 * 60)) * 100) / 100;
};

/**
 * Statut à l'arrivée : PRESENT avant 08:30, RETARD à partir de 08:30 (heure locale).
 * Un employé en RETARD qui pointe garde le statut RETARD.
 */
const determinerStatutArrivee = (heureArrivee) =>
    getMinutesLocales(heureArrivee) >= RETARD_MINUTES ? "RETARD" : "PRESENT";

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
 *   anomalieLibelle      "Retard : arrivée non pointée avant 08h30" ou null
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
        // Départ enregistré automatiquement à 20:00 (et non pointé par l'employé).
        departAutomatique: p.checkOutType === "AUTOMATIQUE",
        // null si aucune anomalie ; sinon texte à afficher (ex : « Retard : arrivée non pointée avant 08h30 »).
        anomalieLibelle: p.anomalie ? (LIBELLES_ANOMALIE[p.anomalie] ?? p.anomalie) : null,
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
        joursPresents: presences.filter((p) => STATUTS_PRESENCE.includes(p.status) && p.checkIn).length,
        // Arrivées en RETARD (l'employé a fini par pointer). Les ABSENT sont comptés à part.
        arriveesTardives: presences.filter((p) => p.status === "RETARD" && p.checkIn).length,
        dureeMoyenneHeures: moyenne,
        dureeMoyenneFormatee: formatHeuresDecimales(moyenne),
    };
};

// ---------------------------------------------------------------------------
// ÉTAT DU POINTAGE : source unique des règles horaires
// Utilisée par le pointage (blocage côté backend) ET par la consultation (GET /api/attendance),
// pour que le bouton du frontend soit désactivé exactement quand le backend refuserait.
//
// evaluerPointage(now, existing, typeDemande)
//   typeDemande : "ARRIVEE" | "DEPART" | null (null = déduit : départ si l'arrivée est déjà pointée)
// Retourne { autorise, action, raison, terminee, statutHttp }
//   action : "ARRIVEE" | "DEPART" | null
//   raison : texte à afficher quand le pointage n'est pas autorisé
//   statutHttp : 403 (hors horaires / week-end) ou 409 (doublon ou arrivée manquante)
// ---------------------------------------------------------------------------
export const evaluerPointage = (now, existing, typeDemande = null) => {
    const type = typeDemande ?? (existing?.checkIn ? "DEPART" : "ARRIVEE");
    const refus = (statutHttp, raison, extra = {}) => ({
        autorise: false,
        action: type,
        terminee: false,
        statutHttp,
        raison,
        ...extra,
    });

    // Samedi et dimanche : pas de pointage.
    if (estWeekEnd(now)) {
        return refus(403, "Le pointage n'est possible que du lundi au vendredi.", { action: null });
    }

    // Journée déjà clôturée (départ enregistré, manuellement ou automatiquement) : doublon.
    if (existing?.checkOut) {
        return refus(409, type === "ARRIVEE" ? MSG_DOUBLON_ARRIVEE : MSG_DOUBLON_DEPART, { terminee: true });
    }

    // Arrivée déjà pointée : un seul pointage d'arrivée par jour.
    if (type === "ARRIVEE" && existing?.checkIn) {
        return refus(409, MSG_DOUBLON_ARRIVEE);
    }

    const minutes = getMinutesLocales(now);
    const ouverture = libelleHeure(HORAIRES.ouvertureArrivee);
    const limiteArrivee = libelleHeure(HORAIRES.fermetureArrivee);
    const ouvertureDepart = libelleHeure(HORAIRES.rappelDepart);
    const fermeture = libelleHeure(HORAIRES.fermeturePointage);

    // De 20:00 à 05:59 : pointage manuel totalement désactivé.
    if (minutes >= FERMETURE_POINTAGE_MINUTES || minutes < OUVERTURE_ARRIVEE_MINUTES) {
        const reouverture = minutes >= FERMETURE_POINTAGE_MINUTES ? `demain à ${ouverture}` : `à ${ouverture}`;
        return refus(
            403,
            `Le pointage est fermé de ${fermeture} à ${libelleHeure({ heures: 5, minutes: 59 })}. Il rouvre ${reouverture}.`,
            { action: null }
        );
    }

    if (type === "ARRIVEE") {
        if (minutes >= FERMETURE_ARRIVEE_MINUTES) {
            return refus(403, `Le pointage d'arrivée n'est plus possible à partir de ${limiteArrivee}.`, { action: null });
        }
        return { autorise: true, action: "ARRIVEE", terminee: false, raison: null, statutHttp: 200 };
    }

    // DÉPART
    if (!existing?.checkIn) {
        return refus(409, "Vous devez d'abord pointer votre arrivée.");
    }
    if (minutes < OUVERTURE_DEPART_MINUTES) {
        return refus(403, `Arrivée enregistrée. Le pointage de départ ouvre à ${ouvertureDepart}.`);
    }
    return { autorise: true, action: "DEPART", terminee: false, raison: null, statutHttp: 200 };
};

/** Réservé aux administrateurs. Retourne true si la requête a été refusée (réponse déjà envoyée). */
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

// ---------------------------------------------------------------------------
// Pointage d'arrivée et de départ des employés
// POST /api/attendance
// Corps (JSON ou FormData) : { type: "ARRIVEE" | "DEPART" }  (facultatif : déduit si absent)
// Règles : lundi–vendredi ; arrivée de 06:00 à 16:29 (PRESENT avant 08:30, RETARD ensuite) ;
// départ de 16:30 à 19:59 ; un seul pointage d'arrivée et un seul de départ par jour ;
// aucun pointage manuel de 20:00 à 05:59. Toute tentative hors règles est refusée (403 / 409).
// ---------------------------------------------------------------------------
export const clockInOut = async (req, res) => {
    try {
        const { employee, erreur } = await getEmployeConnecte(req);
        if (erreur) return res.status(erreur.status).json({ error: erreur.message });

        // Compte supprimé ou employé INACTIF (les tâches planifiées ignorent aussi ces employés).
        if (employee.isDeleted || employee.employmentStatus === "INACTIVE") {
            return res.status(403).json({
                error: "Votre compte est désactivé. Vous ne pouvez plus pointer à l'arrivée ni au départ.",
            });
        }

        const typeDemande = ["ARRIVEE", "DEPART"].includes(req.body?.type) ? req.body.type : null;
        const now = new Date();

        // Jour calendaire local, stocké à 00:00 UTC (identique quel que soit le fuseau du serveur).
        const today = getDebutJournee(now);

        const existing = await Attendance.findOne({ employeeId: employee._id, date: today });

        // ------------------------ RÈGLES HORAIRES ---------------------------
        const etat = evaluerPointage(now, existing, typeDemande);
        if (!etat.autorise) {
            return res.status(etat.statutHttp).json({ error: etat.raison });
        }

        // ----------------------------- ARRIVÉE ------------------------------
        if (etat.action === "ARRIVEE") {
            const statut = determinerStatutArrivee(now);

            try {
                // Enregistrement déjà créé à 08:30 (statut RETARD, sans arrivée) : on le complète.
                // Le filtre { checkIn: null } garantit une seule arrivée même en cas de requêtes simultanées.
                if (existing) {
                    const updated = await Attendance.findOneAndUpdate(
                        { _id: existing._id, checkIn: null },
                        { $set: { checkIn: now, status: statut, anomalie: null } },
                        { new: true, runValidators: true }
                    );
                    if (!updated) return res.status(409).json({ error: MSG_DOUBLON_ARRIVEE });
                    return res.json({ success: true, type: "POINTAGE_ARRIVEE", data: updated });
                }

                const attendance = await Attendance.create({
                    employeeId: employee._id,
                    date: today,
                    checkIn: now,
                    status: statut,
                });
                return res.json({ success: true, type: "POINTAGE_ARRIVEE", data: attendance });
            } catch (createError) {
                // 11000 = index unique { employeeId, date } : double clic / requêtes simultanées.
                if (createError?.code === 11000) return res.status(409).json({ error: MSG_DOUBLON_ARRIVEE });
                throw createError;
            }
        }

        // ------------------------------ DÉPART ------------------------------
        const workingHours = calculerHeuresTravail(existing.checkIn, now);

        // Mise à jour atomique : ne s'applique que si le départ n'est pas déjà enregistré
        // (un seul départ, même avec deux requêtes simultanées).
        const updated = await Attendance.findOneAndUpdate(
            { _id: existing._id, checkOut: null },
            { $set: { checkOut: now, workingHours, checkOutType: "MANUEL" } },
            { new: true, runValidators: true }
        );
        if (!updated) return res.status(409).json({ error: MSG_DOUBLON_DEPART });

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
//   aujourdhui = { date: "AAAA-MM-JJ", pointagePossible: bool, weekEnd: bool, enRetard: bool,
//                  pointage: { possible, action: "ARRIVEE"|"DEPART"|null, raison, terminee,
//                              ouvertureArrivee, heureRetard, fermetureArrivee, ouvertureDepart, fermeturePointage } }
//   pointage est calculé avec les MÊMES règles que le pointage : le frontend désactive le bouton
//   quand possible === false et affiche raison.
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

        const now = new Date();
        const jourCourant = getDebutJournee(now);

        const [history, enregistrementDuJour] = await Promise.all([
            Attendance.find(filtre).sort({ date: -1 }).limit(limit).lean(),
            // Enregistrement du jour, indépendant des filtres de l'historique.
            Attendance.findOne({ employeeId: employee._id, date: jourCourant }).lean(),
        ]);

        const etat = evaluerPointage(now, enregistrementDuJour);
        const compteDesactive = employee.isDeleted || employee.employmentStatus === "INACTIVE";
        const pointage = {
            possible: etat.autorise && !compteDesactive,
            action: etat.action,
            raison: compteDesactive ? "Votre compte est désactivé. Vous ne pouvez plus pointer." : etat.raison,
            terminee: etat.terminee,
            ouvertureArrivee: libelleHeure(HORAIRES.ouvertureArrivee),
            heureRetard: libelleHeure(HORAIRES.heureRetard),
            fermetureArrivee: libelleHeure(HORAIRES.fermetureArrivee),
            ouvertureDepart: libelleHeure(HORAIRES.rappelDepart),
            fermeturePointage: libelleHeure(HORAIRES.fermeturePointage),
        };

        return res.json({
            data: history.map(enrichirPresence),
            stats: calculerStats(history),
            aujourdhui: {
                date: jourCourant.toISOString().slice(0, 10),
                pointagePossible: pointage.possible,
                weekEnd: estWeekEnd(now),
                // Alerte « en retard » (popup du frontend) : jour ouvré, à partir de 08h30, avant 20h00,
                // tant qu'aucune arrivée n'est enregistrée.
                enRetard:
                    !compteDesactive &&
                    estJourOuvre(now) &&
                    getMinutesLocales(now) >= RETARD_MINUTES &&
                    getMinutesLocales(now) < FERMETURE_POINTAGE_MINUTES &&
                    !enregistrementDuJour?.checkIn &&
                    !enregistrementDuJour?.checkOut,
                pointage,
            },
            employee: { isDeleted: employee.isDeleted, employmentStatus: employee.employmentStatus },
        });
    } catch (error) {
        console.error("Erreur d'enregistrement des présences :", error);
        return res.status(500).json({ error: "Impossible de récupérer l'historique des présences." });
    }
};

// ---------------------------------------------------------------------------
// ADMINISTRATEUR : consulter les anomalies de pointage
// GET /api/attendance/anomalies
// Paramètres optionnels : ?regularise=true|false   ?date=AAAA-MM-JJ
// Réponse : { data: [présences enrichies + employee] } (100 plus récentes)
// ---------------------------------------------------------------------------
export const getAnomalies = async (req, res) => {
    try {
        if (refuserSiNonAdmin(req, res)) return;

        const filtre = { anomalie: { $ne: null } };
        const { regularise, date } = req.query;

        if (regularise !== undefined) {
            if (regularise !== "true" && regularise !== "false") {
                return res.status(400).json({ error: "Paramètre 'regularise' invalide (true ou false)." });
            }
            filtre.regularise = regularise === "true";
        }
        if (date !== undefined) {
            const jour = typeof date === "string" ? parseDateISO(date) : null;
            if (!jour) return res.status(400).json({ error: "Date invalide (format attendu : AAAA-MM-JJ)." });
            filtre.date = jour;
        }

        const anomalies = await Attendance.find(filtre)
            .populate("employeeId", "firstName lastName email department position")
            .sort({ date: -1 })
            .limit(100)
            .lean();

        const data = anomalies.map((a) => ({
            ...enrichirPresence(a),
            employee: a.employeeId,
            employeeId: a.employeeId?._id?.toString(),
        }));
        return res.json({ data });
    } catch (error) {
        console.error("Erreur lecture anomalies :", error);
        return res.status(500).json({ error: "Impossible de récupérer les anomalies de pointage." });
    }
};

// ---------------------------------------------------------------------------
// ADMINISTRATEUR : régulariser manuellement une anomalie
// PATCH /api/attendance/:id/regulariser
// Corps (au moins un champ) :
//   status   "PRESENT" | "RETARD" | "ABSENT"
//   checkIn  "HH:mm" (heure locale du jour de l'enregistrement)
//   checkOut "HH:mm"
//   note     texte libre (500 caractères max)
// Sans status, la présence prend le statut calculé depuis l'heure d'arrivée fournie
// (PRESENT jusqu'à 08:30 inclus, sinon RETARD). Si arrivée ET départ sont connus,
// la durée est recalculée.
// ---------------------------------------------------------------------------
const REGEX_HEURE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const regulariserPresence = async (req, res) => {
    try {
        if (refuserSiNonAdmin(req, res)) return;

        const { id } = req.params;
        if (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id)) {
            return res.status(400).json({ error: "Identifiant de présence invalide" });
        }

        const record = await Attendance.findById(id);
        if (!record) return res.status(404).json({ error: "Enregistrement de présence introuvable" });
        if (!record.anomalie) {
            return res.status(400).json({ error: "Seul un enregistrement signalé en anomalie peut être régularisé" });
        }

        const { status, checkIn, checkOut, note } = req.body ?? {};
        const statutsValides = Attendance.schema.path("status").enumValues;

        if (status !== undefined && status !== "" && !statutsValides.includes(status)) {
            return res.status(400).json({ error: `Statut invalide (valeurs acceptées : ${statutsValides.join(", ")})` });
        }
        if (note !== undefined && (typeof note !== "string" || note.length > 500)) {
            return res.status(400).json({ error: "Note invalide (500 caractères maximum)" });
        }

        // Minuit local du jour de l'enregistrement (Attendance.date est stocké à 00:00 UTC).
        const { debut } = getBornesJourneeLocale(record.date);
        const versInstant = (hhmm) => {
            const m = REGEX_HEURE.exec(hhmm);
            return m ? new Date(debut.getTime() + (Number(m[1]) * 60 + Number(m[2])) * 60000) : null;
        };

        const maj = {};
        let arrivee = record.checkIn;
        let depart = record.checkOut;

        if (checkIn) {
            const instant = typeof checkIn === "string" ? versInstant(checkIn) : null;
            if (!instant) return res.status(400).json({ error: "Heure d'arrivée invalide (format attendu : HH:mm)" });
            arrivee = instant;
            maj.checkIn = instant;
        }
        if (checkOut) {
            const instant = typeof checkOut === "string" ? versInstant(checkOut) : null;
            if (!instant) return res.status(400).json({ error: "Heure de départ invalide (format attendu : HH:mm)" });
            depart = instant;
            maj.checkOut = instant;
        }

        if (arrivee && depart) {
            if (new Date(depart) <= new Date(arrivee)) {
                return res.status(400).json({ error: "L'heure de départ doit être postérieure à l'heure d'arrivée" });
            }
            maj.workingHours = calculerHeuresTravail(arrivee, depart);
        }

        if (status) maj.status = status;
        else if (maj.checkIn) maj.status = determinerStatutArrivee(maj.checkIn);

        if (note !== undefined) maj.noteAdmin = note.trim();

        if (Object.keys(maj).length === 0) {
            return res.status(400).json({ error: "Aucune modification fournie (status, checkIn, checkOut ou note)" });
        }
        maj.regularise = true;

        const updated = await Attendance.findByIdAndUpdate(id, { $set: maj }, { new: true, runValidators: true }).lean();
        return res.json({ success: true, data: enrichirPresence(updated) });
    } catch (error) {
        if (error?.name === "ValidationError") {
            return res.status(400).json({ error: "Données de régularisation invalides" });
        }
        console.error("Erreur régularisation présence :", error);
        return res.status(500).json({ error: "Échec de la régularisation" });
    }
};