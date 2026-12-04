import { FUSEAU_HORAIRE, getDebutJournee, getJourSemaineISO } from "../utils/formatDate.js";

export const HORAIRES = {
    // 06:00 : le bouton « Pointer mon arrivée » devient actif.
    ouvertureArrivee: { heures: 6, minutes: 0 },
    // 08:00 : rappel automatique d'arrivée par email (à pointer dans les 30 minutes).
    rappelArrivee: { heures: 8, minutes: 0 },
    // 08:30 : avant = PRESENT ; à partir de cette heure = RETARD (statut + popup de retard).
    // Le pointage d'arrivée reste possible après 08:30 (statut RETARD conservé).
    heureRetard: { heures: 8, minutes: 30 },
    // 16:30 : dernière limite du pointage d'arrivée (dernier instant : 16:29:59) ET ouverture du pointage de départ.
    fermetureArrivee: { heures: 16, minutes: 30 },
    // 16:30 : rappel automatique de départ par email, et activation du bouton de départ.
    rappelDepart: { heures: 16, minutes: 30 },
    // 20:00 : départ automatique pour ceux qui n'ont pas pointé, puis attribution du statut ABSENT
    // aux employés sans arrivée de la journée. De 20:00 à 05:59, le pointage manuel est refusé.
    fermeturePointage: { heures: 20, minutes: 0 },
};

/** "08:30" => "08h30" (affichage dans les messages d'erreur et d'email). */
export const libelleHeure = ({ heures, minutes }) =>
    `${String(heures).padStart(2, "0")}h${String(minutes).padStart(2, "0")}`;

// Délai minimal entre l'arrivée et le départ : évite qu'un double appui sur le bouton
// de pointage ne clôture la journée à 0 heure.
export const DELAI_MIN_AVANT_DEPART_MINUTES = 1;

// Jours ouvrés au format cron : 1 = lundi ... 5 = vendredi.
export const JOURS_OUVRES_CRON = "1-5";

// ---------------------------------------------------------------------------
// Jours fériés (aucun rappel ni enregistrement ABSENT ces jours-là)
// ---------------------------------------------------------------------------

// Fériés à date fixe, format "MM-JJ" (Bénin) : 1er janvier, 10 janvier (Fête du Vodoun),
// 1er mai, 1er août (fête nationale), 15 août, 1er novembre, 25 décembre.
// À vérifier avec votre calendrier légal ; mettre [] pour désactiver.
export const JOURS_FERIES_FIXES = ["01-01", "01-10", "05-01", "08-01", "08-15", "11-01", "12-25"];

// Fériés supplémentaires, format "AAAA-MM-JJ". Les fêtes musulmanes (Aïd el-Fitr, Tabaski,
// Maouloud) dépendent de l'observation de la lune : à saisir chaque année.
// Exemple : ["2026-12-31"]
export const JOURS_FERIES_SUPPLEMENTAIRES = [];

const JOUR_MS = 24 * 60 * 60 * 1000;

/** Format "AAAA-MM-JJ" d'un instant (lu en UTC, donc d'un jour calendaire stocké à 00:00 UTC). */
const cleISO = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Dimanche de Pâques (calendrier grégorien, algorithme de Meeus/Jones/Butcher), à 00:00 UTC. */
const calculerPaques = (annee) => {
    const a = annee % 19;
    const b = Math.floor(annee / 100);
    const c = annee % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mois = Math.floor((h + l - 7 * m + 114) / 31);
    const jour = ((h + l - 7 * m + 114) % 31) + 1;
    return Date.UTC(annee, mois - 1, jour);
};

/** Fériés mobiles liés à Pâques : lundi de Pâques (+1), Ascension (+39), lundi de Pentecôte (+50). */
const joursFeriesMobiles = (annee) => {
    const paques = calculerPaques(annee);
    return [1, 39, 50].map((n) => cleISO(paques + n * JOUR_MS));
};

/** Vrai si le jour local de la date est férié. */
export const estJourFerie = (date = new Date()) => {
    const jour = getDebutJournee(date);
    const cle = cleISO(jour.getTime());

    if (JOURS_FERIES_FIXES.includes(cle.slice(5))) return true; // "MM-JJ"
    if (JOURS_FERIES_SUPPLEMENTAIRES.includes(cle)) return true;
    return joursFeriesMobiles(jour.getUTCFullYear()).includes(cle);
};

/** Convertit { heures, minutes } en minutes depuis minuit (08:30 => 510). */
export const minutesDepuisMinuit = ({ heures, minutes }) => heures * 60 + minutes;

/**
 * Construit l'expression cron Inngest : tous les jours ouvrés à l'heure donnée,
 * dans le fuseau métier. Exemple : "TZ=Africa/Porto-Novo 30 8 * * 1-5".
 */
export const creerCron = ({ heures, minutes }) =>
    `TZ=${FUSEAU_HORAIRE} ${minutes} ${heures} * * ${JOURS_OUVRES_CRON}`;

/** Vrai si la date tombe un samedi ou un dimanche (fuseau métier). Le pointage est refusé ces jours-là. */
export const estWeekEnd = (date = new Date()) => getJourSemaineISO(date) > 5;

/** Vrai si la date tombe un jour ouvré (lundi à vendredi) qui n'est pas férié : jours des tâches planifiées. */
export const estJourOuvre = (date = new Date()) => !estWeekEnd(date) && !estJourFerie(date);