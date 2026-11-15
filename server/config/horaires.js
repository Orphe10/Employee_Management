// config/horaires.js
// ---------------------------------------------------------------------------
// Horaires de travail : SOURCE UNIQUE utilisée par le controller de présences
// et par les tâches planifiées Inngest. Toutes les heures sont exprimées dans
// le fuseau métier (FUSEAU_HORAIRE de utils/formatDate.js, Bénin = UTC+1).
// ---------------------------------------------------------------------------
import { FUSEAU_HORAIRE, getDebutJournee, getJourSemaineISO } from "../utils/formatDate.js";

export const HORAIRES = {
    // 08:00 : début officiel de la journée (information ; aucune action automatique).
    debutJournee: { heures: 8, minutes: 0 },
    // 08:30 : rappel par email aux salariés qui n'ont pas encore pointé.
    rappelPointage: { heures: 8, minutes: 30 },
    // 09:00 : limite d'arrivée. Après cette heure, l'arrivée est en RETARD et
    // les salariés sans pointage sont signalés comme absents à l'administrateur.
    limiteArrivee: { heures: 9, minutes: 0 },
    // Fin de journée : création des enregistrements ABSENT (salariés sans aucun pointage).
    finJournee: { heures: 18, minutes: 0 },
};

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