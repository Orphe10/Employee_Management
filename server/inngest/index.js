// inngest/index.js
import { Inngest } from "inngest";
import Attendance from "../models/Attendance.js";
import Employee from "../models/Employee.js";
import LeaveApplication from "../models/LeaveApplication.js";
import sendEmail from "../config/nodemailer.js";
import { HORAIRES, creerCron, estJourOuvre, libelleHeure, minutesDepuisMinuit } from "../config/horaires.js";
import { calculerHeuresTravail } from "../controllers/attendanceController.js";
// Adapter les chemins si vos fichiers sont ailleurs.
import {
    formatDateLongue,
    getBornesJourneeLocale,
    getDebutJournee,
} from "../utils/formatDate.js";

// Create a client to send and receive events
export const inngest = new Inngest({ id: "systeme_gestion_employe" });

// ---------------------------------------------------------------------------
// RÈGLES MÉTIER (horaires : config/horaires.js, du lundi au vendredi, heure du Bénin)
//   06:00  ouverture du pointage d'arrivée (bouton actif)
//   08:00  rappel d'arrivée par email (à pointer dans les 30 minutes)
//   08:30  employés sans arrivée => enregistrement au statut RETARD (sans heure d'arrivée) ;
//          ils peuvent encore pointer jusqu'à 16:29 (le statut RETARD est conservé)
//   16:30  rappel de départ par email ; ouverture du pointage de départ
//   20:00  départ AUTOMATIQUE pour les arrivées sans départ, puis statut ABSENT
//          pour les employés sans aucune arrivée de la journée
// ---------------------------------------------------------------------------

const DELAI_RELANCE_CONGE = "24h";

// Anomalie portée par un enregistrement créé à 08:30 sans heure d'arrivée (« arrivée non pointée »).
// Elle disparaît quand l'employé pointe ; elle reste sur un employé finalement ABSENT.
const ANOMALIE_ARRIVEE = "ARRIVEE_NON_POINTEE";

// À 08:30, envoie à l'admin la liste des employés signalés en retard (nécessite ADMIN_EMAIL).
// Mettre à false pour désactiver cet email.
const NOTIFIER_ADMIN_RETARDS = true;

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

/** Échappe le texte injecté dans les emails HTML (évite l'injection de balises). */
const escapeHtml = (valeur) =>
    String(valeur ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

/**
 * Détermine, à l'instant donné, quels salariés actifs n'ont aucun enregistrement
 * de présence aujourd'hui et ne sont pas en congé approuvé.
 * Fonction partagée par les tâches de 08:00, 08:30 et 20:00 pour
 * garantir la même définition de "sans pointage". Le résultat est sérialisable.
 */
const trouverSalariesSansPointage = async (maintenant = new Date()) => {
    const dateJournee = getDebutJournee(maintenant);

    // Samedi, dimanche et jours fériés : rien à traiter.
    if (!estJourOuvre(maintenant)) {
        return {
            jourOuvre: false,
            dateJournee: dateJournee.toISOString(),
            absents: [],
            totalActive: 0,
            onLeave: 0,
            checkedIn: 0,
        };
    }

    // Instants réels du jour local, pour comparer aux dates de congé.
    const { debut, fin } = getBornesJourneeLocale(maintenant);

    const [employees, leaves, attendances] = await Promise.all([
        // Salariés actifs, déjà embauchés (un salarié dont la date d'embauche est à venir
        // ne doit ni être relancé ni être marqué absent).
        Employee.find({ isDeleted: false, employmentStatus: "ACTIVE", joinDate: { $lt: fin } })
            .select("firstName lastName email department")
            .lean(),
        // Congés approuvés couvrant aujourd'hui
        LeaveApplication.find({
            status: "APPROUVÉ",
            startDate: { $lt: fin },
            endDate: { $gte: debut },
        })
            .select("employeeId")
            .lean(),
        // Présences du jour (égalité exacte sur Attendance.date : utilise l'index unique)
        Attendance.find({ date: dateJournee }).select("employeeId").lean(),
    ]);

    const onLeaveSet = new Set(leaves.map((l) => l.employeeId.toString()));
    const checkedInSet = new Set(attendances.map((a) => a.employeeId.toString()));

    const absents = employees
        .filter((emp) => !onLeaveSet.has(emp._id.toString()) && !checkedInSet.has(emp._id.toString()))
        .map((emp) => ({
            _id: emp._id.toString(),
            firstName: emp.firstName,
            lastName: emp.lastName,
            email: emp.email,
            department: emp.department,
        }));

    return {
        jourOuvre: true,
        dateJournee: dateJournee.toISOString(),
        absents,
        totalActive: employees.length,
        onLeave: onLeaveSet.size,
        checkedIn: checkedInSet.size,
    };
};

// ---------------------------------------------------------------------------
// Email à l'admin si une demande de congé n'est pas traitée sous 24 heures
// ---------------------------------------------------------------------------
const leaveApplicationReminder = inngest.createFunction(
    { id: "leave-application-reminder", triggers: [{ event: "leave/pending" }] },

    async ({ event, step }) => {
        const { leaveApplicationId } = event.data;

        // Attente de 24 heures (durée relative : pas de new Date() hors step, non rejouable).
        await step.sleep("wait-for-the-24-hours", DELAI_RELANCE_CONGE);

        return step.run("send-leave-reminder", async () => {
            const leaveApplication = await LeaveApplication.findById(leaveApplicationId).lean();

            if (leaveApplication?.status !== "EN ATTENTE") return { envoye: false };
            if (!process.env.ADMIN_EMAIL) return { envoye: false, raison: "ADMIN_EMAIL manquant" };

            const employee = await Employee.findById(leaveApplication.employeeId)
                .select("firstName lastName department")
                .lean();
            if (!employee) return { envoye: false, raison: "Employé introuvable" };

            // Jour calendaire stocké à 00:00 UTC : affiché en date longue, comme dans l'interface (ex : 27 mars 2026).
            const formattedDate = formatDateLongue(leaveApplication.startDate, "UTC");

            await sendEmail({
                to: process.env.ADMIN_EMAIL,
                subject: "Rappel : Demande de congé en attente de validation",
                body: `<div style="max-width: 600px; font-family: Arial, sans-serif;">
                    <h2>Bonjour Administrateur,</h2>
                    <p style="font-size: 16px;">Une demande de congé déposée par <strong>${escapeHtml(employee.firstName)} ${escapeHtml(employee.lastName)}</strong> (${escapeHtml(employee.department)}) est en attente depuis plus de 24 heures.</p>
                    <p style="font-size: 16px; margin: 8px 0;"><strong>Date de début :</strong> ${formattedDate}</p>
                    <p style="font-size: 16px; margin: 8px 0;"><strong>Type :</strong> ${escapeHtml(leaveApplication.type)}</p>
                    <p style="font-size: 16px;">Veuillez vous connecter pour accepter ou refuser cette demande.</p>
                    <br/>
                    <p style="font-size: 14px; color: #555;">Cordialement,</p>
                    <p style="font-size: 14px;"><strong>Système de Gestion des Employés</strong></p>
                </div>`,
            });
            return { envoye: true };
        });
    }
);

// ---------------------------------------------------------------------------
// Corps d'email commun
// ---------------------------------------------------------------------------
const emailHtml = (titre, paragraphes) => `<div style="max-width: 600px; font-family: Arial, sans-serif;">
    <h2>${titre}</h2>
    ${paragraphes.map((p) => `<p style="font-size: 16px;">${p}</p>`).join("\n    ")}
    <br/>
    <p style="font-size: 14px; color: #555;">Cordialement,</p>
    <p style="font-size: 14px;"><strong>Système de Gestion des Employés</strong></p>
</div>`;

// ---------------------------------------------------------------------------
// 08:00 (lundi au vendredi) : rappel d'arrivée par email aux employés qui n'ont pas encore pointé.
// ---------------------------------------------------------------------------
const attendanceReminderCron = inngest.createFunction(
    { id: "attendance-reminder-cron", triggers: [{ cron: creerCron(HORAIRES.rappelArrivee) }] },

    async ({ step }) => {
        const contexte = await step.run("find-employees-without-attendance", () => trouverSalariesSansPointage());

        if (!contexte.jourOuvre) return { ignore: true, raison: "Jour non ouvré" };

        const limite = libelleHeure(HORAIRES.heureRetard);

        // Un step par employé : un échec d'envoi n'entraîne pas le renvoi aux autres.
        await Promise.all(
            contexte.absents
                .filter((emp) => emp.email)
                .map((emp) =>
                    step.run(`send-arrival-reminder-${emp._id}`, () =>
                        sendEmail({
                            to: emp.email,
                            subject: "Rappel de pointage : Arrivée",
                            body: emailHtml(`Bonjour ${escapeHtml(emp.firstName)},`, [
                                `Il est ${libelleHeure(HORAIRES.rappelArrivee)} : merci de pointer votre arrivée dans les 30 minutes qui suivent, avant <strong>${limite}</strong>.`,
                                `Passé ${limite}, vous pourrez encore pointer, mais vous serez enregistré en retard.`,
                                `<span style="font-size: 14px; color: #666;">Département : ${escapeHtml(emp.department)}</span>`,
                            ]),
                        })
                    )
                )
        );

        return {
            totalActive: contexte.totalActive,
            onLeave: contexte.onLeave,
            checkedIn: contexte.checkedIn,
            rappelsEnvoyes: contexte.absents.filter((emp) => emp.email).length,
        };
    }
);

// ---------------------------------------------------------------------------
// 08:30 (lundi au vendredi) : les employés sans arrivée passent au statut RETARD.
// Un enregistrement { status: "RETARD", checkIn: null, anomalie: "ARRIVEE_NON_POINTEE" } est créé.
// Il n'empêche rien : l'employé peut encore pointer jusqu'à 16:29 (statut RETARD conservé).
// Le popup de retard est affiché par le frontend (calculé par le backend, indépendant de cette tâche).
// ---------------------------------------------------------------------------
const lateMarkingCron = inngest.createFunction(
    { id: "late-marking-cron", triggers: [{ cron: creerCron(HORAIRES.heureRetard) }] },

    async ({ step }) => {
        const resultat = await step.run("mark-employees-late", async () => {
            const contexte = await trouverSalariesSansPointage();

            if (!contexte.jourOuvre) return { ignore: true, raison: "Jour non ouvré", signales: [] };
            if (contexte.absents.length === 0) return { retards: 0, crees: 0, dateJournee: contexte.dateJournee, signales: [] };

            const date = new Date(contexte.dateJournee);

            // Upsert : ne crée l'enregistrement que s'il n'existe pas déjà pour { employeeId, date }.
            // Idempotent (nouvelle tentative Inngest sans doublon) et sans conflit avec l'index unique
            // si un employé pointe au même instant (son enregistrement existant n'est jamais écrasé).
            const bulk = await Attendance.bulkWrite(
                contexte.absents.map((emp) => ({
                    updateOne: {
                        filter: { employeeId: emp._id, date },
                        update: {
                            $setOnInsert: {
                                checkIn: null,
                                checkOut: null,
                                status: "RETARD",
                                workingHours: null,
                                dayType: null,
                                anomalie: ANOMALIE_ARRIVEE,
                                regularise: false,
                            },
                        },
                        upsert: true,
                    },
                })),
                { ordered: false }
            );

            return {
                retards: contexte.absents.length,
                crees: bulk.upsertedCount,
                dateJournee: contexte.dateJournee,
                signales: contexte.absents.map((emp) => ({
                    firstName: emp.firstName,
                    lastName: emp.lastName,
                    department: emp.department,
                })),
            };
        });

        if (resultat.ignore) return resultat;

        if (NOTIFIER_ADMIN_RETARDS && resultat.signales.length > 0 && process.env.ADMIN_EMAIL) {
            await step.run("send-admin-recap", () => {
                const limite = libelleHeure(HORAIRES.heureRetard);
                const lignes = resultat.signales
                    .map((emp) => `<li>${escapeHtml(emp.firstName)} ${escapeHtml(emp.lastName)} (${escapeHtml(emp.department)})</li>`)
                    .join("");

                return sendEmail({
                    to: process.env.ADMIN_EMAIL,
                    subject: `Récapitulatif : employés en retard à ${limite}`,
                    body: emailHtml("Bonjour Administrateur,", [
                        `Au ${escapeHtml(formatDateLongue(resultat.dateJournee, "UTC"))}, les employés suivants n'ont pas pointé leur arrivée avant ${limite} et sont enregistrés en retard :`,
                        `<ul style="font-size: 16px;">${lignes}</ul>`,
                        `Ils peuvent encore pointer leur arrivée jusqu'à ${libelleHeure(HORAIRES.fermetureArrivee)} ; sans pointage de la journée, ils seront marqués absents à ${libelleHeure(HORAIRES.fermeturePointage)}.`,
                    ]),
                });
            });
        }

        return { retards: resultat.retards, crees: resultat.crees };
    }
);

// ---------------------------------------------------------------------------
// 16:30 (lundi au vendredi) : rappel de départ par email aux employés qui ont pointé leur arrivée
// et n'ont pas encore pointé leur départ. Le bouton de départ s'active à cette heure.
// ---------------------------------------------------------------------------
const departureReminderCron = inngest.createFunction(
    { id: "departure-reminder-cron", triggers: [{ cron: creerCron(HORAIRES.rappelDepart) }] },

    async ({ step }) => {
        const destinataires = await step.run("find-open-attendances", async () => {
            const dateJournee = getDebutJournee(new Date());

            const ouverts = await Attendance.find({ date: dateJournee, checkIn: { $ne: null }, checkOut: null })
                .select("employeeId")
                .lean();
            if (ouverts.length === 0) return [];

            const employees = await Employee.find({
                _id: { $in: ouverts.map((a) => a.employeeId) },
                isDeleted: false,
                employmentStatus: "ACTIVE",
            })
                .select("firstName email")
                .lean();

            return employees
                .filter((emp) => emp.email)
                .map((emp) => ({ _id: emp._id.toString(), firstName: emp.firstName, email: emp.email }));
        });

        const ouverture = libelleHeure(HORAIRES.rappelDepart);
        const fermeture = libelleHeure(HORAIRES.fermeturePointage);

        await Promise.all(
            destinataires.map((emp) =>
                step.run(`send-departure-reminder-${emp._id}`, () =>
                    sendEmail({
                        to: emp.email,
                        subject: "Rappel de pointage : Départ",
                        body: emailHtml(`Bonjour ${escapeHtml(emp.firstName)},`, [
                            `Le pointage de départ est ouvert (de ${ouverture} à ${fermeture}). Pensez à enregistrer votre départ.`,
                            `À ${fermeture}, si votre départ n'est pas pointé, il sera enregistré automatiquement à ${fermeture}.`,
                        ]),
                    })
                )
            )
        );

        return { rappelsEnvoyes: destinataires.length };
    }
);

// ---------------------------------------------------------------------------
// 20:00 (lundi au vendredi) : clôture de la journée.
// 1) Départ AUTOMATIQUE à 20:00 pour chaque employé qui a pointé son arrivée sans départ
//    (checkOutType = "AUTOMATIQUE", distinct d'un départ « MANUEL »).
// 2) Statut ABSENT pour chaque employé sans aucun pointage d'arrivée de la journée :
//    - les enregistrements RETARD sans arrivée (créés à 08:30) passent à ABSENT ;
//    - un employé sans enregistrement reçoit un enregistrement ABSENT (employés en congé approuvé exclus).
//    Un employé RETARD qui a finalement pointé reste RETARD (il a une heure d'arrivée).
// Après 20:00, le pointage manuel est refusé par le backend jusqu'au lendemain 06:00.
// ---------------------------------------------------------------------------
const autoClosingCron = inngest.createFunction(
    { id: "auto-closing-cron", triggers: [{ cron: creerCron(HORAIRES.fermeturePointage) }] },

    async ({ step }) => {
        const departs = await step.run("auto-check-out", async () => {
            const dateJournee = getDebutJournee(new Date());

            const ouverts = await Attendance.find({ date: dateJournee, checkIn: { $ne: null }, checkOut: null })
                .select("checkIn")
                .lean();
            if (ouverts.length === 0) return { ouverts: 0, departsAutomatiques: 0 };

            // Instant exact de 20:00 (heure locale) du jour traité.
            const heureDepart = new Date(
                getBornesJourneeLocale(new Date()).debut.getTime() + minutesDepuisMinuit(HORAIRES.fermeturePointage) * 60000
            );

            // Filtre { checkOut: null } : ne s'applique pas si l'employé a pointé son départ entre-temps
            // (et rend la tâche idempotente en cas de nouvelle tentative).
            const bulk = await Attendance.bulkWrite(
                ouverts.map((a) => ({
                    updateOne: {
                        filter: { _id: a._id, checkOut: null },
                        update: {
                            $set: {
                                checkOut: heureDepart,
                                workingHours: calculerHeuresTravail(a.checkIn, heureDepart),
                                checkOutType: "AUTOMATIQUE",
                            },
                        },
                    },
                })),
                { ordered: false }
            );

            return { ouverts: ouverts.length, departsAutomatiques: bulk.modifiedCount };
        });

        const absences = await step.run("mark-absences", async () => {
            const contexte = await trouverSalariesSansPointage();
            if (!contexte.jourOuvre) return { ignore: true, raison: "Jour non ouvré" };

            const date = new Date(contexte.dateJournee);

            // 1) RETARD sans heure d'arrivée (créés à 08:30) => ABSENT.
            const maj = await Attendance.updateMany(
                { date, checkIn: null, status: "RETARD" },
                { $set: { status: "ABSENT", anomalie: ANOMALIE_ARRIVEE } }
            );

            // 2) Employés sans aucun enregistrement (ex. tâche de 08:30 non exécutée) => ABSENT.
            let crees = 0;
            if (contexte.absents.length > 0) {
                const bulk = await Attendance.bulkWrite(
                    contexte.absents.map((emp) => ({
                        updateOne: {
                            filter: { employeeId: emp._id, date },
                            update: {
                                $setOnInsert: {
                                    checkIn: null,
                                    checkOut: null,
                                    status: "ABSENT",
                                    workingHours: null,
                                    dayType: null,
                                    anomalie: ANOMALIE_ARRIVEE,
                                    regularise: false,
                                },
                            },
                            upsert: true,
                        },
                    })),
                    { ordered: false }
                );
                crees = bulk.upsertedCount;
            }

            return { passesAbsent: maj.modifiedCount ?? 0, absencesCreees: crees };
        });

        return { ...departs, ...absences };
    }
);

// Fonctions exportées pour le serveur Inngest
export const functions = [
    leaveApplicationReminder,
    attendanceReminderCron,
    lateMarkingCron,
    departureReminderCron,
    autoClosingCron,
];