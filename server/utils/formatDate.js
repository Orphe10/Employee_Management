// Utilitaires de dates (format français + fuseau horaire métier).

// CONVENTIONS IMPORTANTES
// 1. Les instants précis (checkIn, checkOut, createdAt...) sont des Date
//    classiques (UTC en base). On les AFFICHE dans FUSEAU_HORAIRE.
// 2. Les JOURS CALENDAIRES (Attendance.date, startDate/endDate d'un congé,
//    joinDate) sont stockés à 00:00:00.000 UTC du jour local
//    (ex : le 13/11/2026 à Porto-Novo => 2026-11-13T00:00:00.000Z).
//    Ils s'affichent donc avec le fuseau "UTC" (voir formatDateJourneeLongue,
//    formatPeriode), sinon on risque un décalage d'un jour.
// 3. Toutes les fonctions de formatage sont tolérantes : null, undefined et
//    dates invalides renvoient une valeur de remplacement (jamais d'exception
//    ni de "Invalid Date").
// 4. Formats d'affichage alignés sur l'interface :
//      date            "14 mars 2026"      (formatDateLongue / formatDateJourneeLongue)
//      heure           "11h42"             (formatHeure)
//      durée           "8 h 0 min"         (formatDuree)
//      moyenne         "8,5 heures"        (formatHeuresDecimales)
//      période congé   "23-24 mars 2026"   (formatPeriode)
//      mois de paie    "Février 2026"      (formatMoisPaie)
//      montant         "2 000 $"           (formatMontant)
// ---------------------------------------------------------------------------

// Fuseau horaire de l'entreprise (Bénin : UTC+1, sans heure d'été).
export const FUSEAU_HORAIRE = "Africa/Porto-Novo";
const LOCALE = "fr-FR";

// Devise des montants affichés (code ISO 4217). L'interface affiche actuellement "$" (USD).
// Pour le franc CFA, mettre "XOF" : 2000 s'affichera alors "2 000 F CFA".
export const DEVISE = "USD";

// ---------------------------------------------------------------------------
// Outils internes
// ---------------------------------------------------------------------------

/**
 * Convertit une valeur (Date, string, timestamp) en Date valide.
 * Retourne null si la valeur est vide ou invalide.
 */
export const toValidDate = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * Décompose une date en ses composantes (année, mois, jour, heure, minute)
 * telles qu'elles sont dans le fuseau demandé, indépendamment du fuseau
 * du serveur.
 */
const getPartsLocales = (date, timeZone = FUSEAU_HORAIRE) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23", // évite "24:00" à minuit
  }).formatToParts(date);

  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
};

const deuxChiffres = (n) => String(n).padStart(2, "0");

// ---------------------------------------------------------------------------
// 1. Formate une date courte : "13/11/2026"
//    timeZone : FUSEAU_HORAIRE par défaut ; passer "UTC" pour un jour calendaire
//    (champ `date` d'une présence, début/fin de congé...).
// ---------------------------------------------------------------------------
export const formatDateCourte = (date, timeZone = FUSEAU_HORAIRE) => {
  const d = toValidDate(date);
  if (!d) return "--/--/----";
  return d.toLocaleDateString(LOCALE, { timeZone });
};

// ---------------------------------------------------------------------------
// 2. Formate une date textuelle : "13 novembre 2026"
// ---------------------------------------------------------------------------
export const formatDateLongue = (date, timeZone = FUSEAU_HORAIRE) => {
  const d = toValidDate(date);
  if (!d) return "--";
  return d.toLocaleDateString(LOCALE, {
    timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

// ---------------------------------------------------------------------------
// 3. Formate l'heure : "11h42" (heure locale du fuseau métier)
//    CHANGEMENT : ce format remplace l'ancien "08:15" pour correspondre à
//    l'interface (colonnes Enregistrement / Sortie : "11h42", "19h42").
// ---------------------------------------------------------------------------
export const formatHeure = (date, timeZone = FUSEAU_HORAIRE) => {
  const d = toValidDate(date);
  if (!d) return "--h--";
  const { hour, minute } = getPartsLocales(d, timeZone);
  return `${deuxChiffres(hour)}h${deuxChiffres(minute)}`;
};

// ---------------------------------------------------------------------------
// 4. Formate le mois d'une fiche de paie : "Novembre 2026"
//    Valide le mois (1-12) et l'année. Construit la date en UTC pour éviter
//    tout décalage lié au fuseau du serveur.
// ---------------------------------------------------------------------------
export const formatMoisPaie = (month, year) => {
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(m) || !Number.isInteger(y) || m < 1 || m > 12) return "--";

  const date = new Date(Date.UTC(y, m - 1, 1));
  const texte = date.toLocaleDateString(LOCALE, {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
  // Première lettre en majuscule (ex : "Novembre 2026")
  return texte.charAt(0).toUpperCase() + texte.slice(1);
};

// ---------------------------------------------------------------------------
// FONCTIONS COMPLÉMENTAIRES (présences, congés, tâches planifiées)
// ---------------------------------------------------------------------------

// 5. Formate le champ `date` d'une présence en date courte (jour calendaire stocké en UTC).
export const formatDateJournee = (date) => formatDateCourte(date, "UTC");

/**
 * 6. Retourne la valeur à stocker dans Attendance.date pour un instant donné :
 *    le jour calendaire LOCAL (fuseau métier) à 00:00:00.000 UTC.
 *    Exemple : 2026-11-13T23:30:00Z (= 14/11 00:30 à Porto-Novo)
 *              => 2026-11-14T00:00:00.000Z
 *    Garantit une valeur identique quel que soit le fuseau du serveur, ce qui
 *    est indispensable à l'index unique { employeeId, date }.
 */
export const getDebutJournee = (date = new Date()) => {
  const d = toValidDate(date);
  if (!d) throw new Error("Date invalide pour getDebutJournee");
  const { year, month, day } = getPartsLocales(d);
  return new Date(Date.UTC(year, month - 1, day));
};

/**
 * 7. Nombre de minutes écoulées depuis minuit, dans le fuseau métier.
 *    Exemple : 08:15 => 495. Sert à comparer une heure d'arrivée à une limite.
 */
export const getMinutesLocales = (date) => {
  const d = toValidDate(date);
  if (!d) throw new Error("Date invalide pour getMinutesLocales");
  const { hour, minute } = getPartsLocales(d);
  return hour * 60 + minute;
};

/**
 * 8. Convertit "YYYY-MM-DD" en valeur compatible avec Attendance.date
 *    (00:00 UTC). Retourne null si le format est faux ou si le jour
 *    n'existe pas (ex : 2026-02-31).
 */
export const parseDateISO = (valeur) => {
  if (typeof valeur !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return null;
  const [y, m, d] = valeur.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const coherent =
    date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return coherent ? date : null;
};

/**
 * 9. Bornes d'un mois : { debut (inclus), fin (exclu) } pour une requête
 *    { date: { $gte: debut, $lt: fin } }. Retourne null si invalide.
 */
export const getBornesMois = (month, year) => {
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(m) || !Number.isInteger(y) || m < 1 || m > 12) return null;
  if (y < 1970 || y > 9999) return null;
  return { debut: new Date(Date.UTC(y, m - 1, 1)), fin: new Date(Date.UTC(y, m, 1)) };
};

/**
 * 10. Bornes d'une année : { debut (inclus), fin (exclu) }. Null si invalide.
 */
export const getBornesAnnee = (year) => {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 1970 || y > 9999) return null;
  return { debut: new Date(Date.UTC(y, 0, 1)), fin: new Date(Date.UTC(y + 1, 0, 1)) };
};

/**
 * 11. Bornes RÉELLES (instants) du jour local : { debut (inclus), fin (exclu) }.
 *     Contrairement à getDebutJournee (clé 00:00 UTC pour Attendance.date), ici
 *     "debut" est minuit heure locale (ex : 23:00 UTC la veille pour Porto-Novo).
 *     Utile pour comparer à des dates stockées avec une heure précise
 *     (congés, createdAt...). Le Bénin n'ayant pas d'heure d'été, un jour = 24 h.
 */
export const getBornesJourneeLocale = (date = new Date()) => {
  const d = toValidDate(date);
  if (!d) throw new Error("Date invalide pour getBornesJourneeLocale");
  const { year, month, day, hour, minute } = getPartsLocales(d);
  // Décalage du fuseau = (heure locale lue comme si elle était UTC) - (instant réel), à la minute.
  const decalageMs = Date.UTC(year, month - 1, day, hour, minute) - Math.floor(d.getTime() / 60000) * 60000;
  const debut = new Date(Date.UTC(year, month - 1, day) - decalageMs);
  return { debut, fin: new Date(debut.getTime() + 24 * 60 * 60 * 1000) };
};

/**
 * 12. Jour de la semaine dans le fuseau métier, norme ISO :
 *     1 = lundi ... 5 = vendredi, 6 = samedi, 7 = dimanche.
 *     Sert à ne traiter que les jours ouvrés (indépendamment du fuseau du serveur).
 */
export const getJourSemaineISO = (date = new Date()) => {
  const d = toValidDate(date);
  if (!d) throw new Error("Date invalide pour getJourSemaineISO");
  const jour = new Intl.DateTimeFormat("en-US", { timeZone: FUSEAU_HORAIRE, weekday: "short" }).format(d);
  const index = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return index[jour];
};

/**
 * 13. Convertit une date reçue du client (chaîne "2026-11-20" ou ISO complète) en
 *     JOUR CALENDAIRE du fuseau métier, représenté à 00:00 UTC (même convention
 *     que Attendance.date). Retourne null si la valeur n'est pas une chaîne
 *     ou si la date est invalide. Utilisée pour les congés et la date d'embauche.
 */
export const normaliserJour = (valeur) => {
  if (typeof valeur !== "string") return null;

  // Date seule "AAAA-MM-JJ" : validation stricte. JavaScript décalerait "2026-02-31"
  // au 3 mars au lieu de la refuser.
  if (/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return parseDateISO(valeur);

  const date = toValidDate(valeur);
  if (!date) return null;

  // ISO complet : le jour écrit dans la chaîne doit lui aussi exister dans le mois.
  const jourEcrit = /^(\d{4})-(\d{2})-(\d{2})T/.exec(valeur);
  if (jourEcrit && !parseDateISO(`${jourEcrit[1]}-${jourEcrit[2]}-${jourEcrit[3]}`)) return null;

  return getDebutJournee(date);
};

// ---------------------------------------------------------------------------
// FONCTIONS D'AFFICHAGE ALIGNÉES SUR L'INTERFACE
// ---------------------------------------------------------------------------

/**
 * 14. Date longue d'un JOUR CALENDAIRE (stocké à 00:00 UTC) : "14 mars 2026".
 *     Pour Attendance.date, startDate/endDate d'un congé, joinDate.
 */
export const formatDateJourneeLongue = (date) => formatDateLongue(date, "UTC");

/**
 * 15. Durée à partir d'un nombre d'heures décimal (Attendance.workingHours) :
 *     8 => "8 h 0 min", 8.5 => "8 h 30 min", null => "--".
 */
export const formatDuree = (heures) => {
  if (heures === null || heures === undefined || heures === "") return "--";
  const h = Number(heures);
  if (!Number.isFinite(h) || h < 0) return "--";
  const totalMinutes = Math.round(h * 60);
  return `${Math.floor(totalMinutes / 60)} h ${totalMinutes % 60} min`;
};

/**
 * 16. Nombre d'heures décimal avec unité (durée moyenne) :
 *     8.5 => "8,5 heures", 1.5 => "1,5 heure", null => "--".
 *     En français, "heure" reste au singulier en dessous de 2.
 */
export const formatHeuresDecimales = (heures) => {
  if (heures === null || heures === undefined || heures === "") return "--";
  const h = Number(heures);
  if (!Number.isFinite(h) || h < 0) return "--";
  const valeur = h.toLocaleString(LOCALE, { maximumFractionDigits: 1 });
  return `${valeur} ${h < 2 ? "heure" : "heures"}`;
};

/**
 * 17. Période de congé entre deux JOURS CALENDAIRES (00:00 UTC) :
 *       même jour           "27 mars 2026"
 *       même mois           "23-24 mars 2026"
 *       même année          "27 mars - 2 avril 2026"
 *       années différentes  "30 décembre 2026 - 2 janvier 2027"
 *     Retourne "--" si l'une des dates est invalide.
 */
export const formatPeriode = (debut, fin) => {
  const d = toValidDate(debut);
  const f = toValidDate(fin);
  if (!d || !f) return "--";

  const mois = (date) => date.toLocaleDateString(LOCALE, { timeZone: "UTC", month: "long" });
  const [jd, jf] = [d.getUTCDate(), f.getUTCDate()];
  const [md, mf] = [d.getUTCMonth(), f.getUTCMonth()];
  const [ad, af] = [d.getUTCFullYear(), f.getUTCFullYear()];

  if (ad !== af) return `${formatDateJourneeLongue(d)} - ${formatDateJourneeLongue(f)}`;
  if (md !== mf) return `${jd} ${mois(d)} - ${jf} ${mois(f)} ${af}`;
  if (jd === jf) return formatDateJourneeLongue(d);
  return `${jd}-${jf} ${mois(f)} ${af}`;
};

/**
 * 18. Montant au format français : espace comme séparateur de milliers, virgule décimale,
 *     symbole de la devise après le montant.
 *       2000 => "2 000 $"      1234.5 => "1 234,50 $"      null / invalide => "--"
 *     Les décimales ne sont affichées que si le montant n'est pas entier.
 *     Les espaces produits sont des espaces insécables (le montant ne se coupe pas en fin de ligne).
 */
export const formatMontant = (montant, devise = DEVISE) => {
  if (montant === null || montant === undefined || montant === "") return "--";
  const m = Number(montant);
  if (!Number.isFinite(m)) return "--";

  const decimales = Number.isInteger(m) ? 0 : 2;
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency: devise,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(m);
};
