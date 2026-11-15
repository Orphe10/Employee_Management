// inngest/index.js
import { Inngest } from "inngest";
import Attendance from "../models/Attendance.js";
import Employee from "../models/Employee.js";
import LeaveApplication from "../models/LeaveApplication.js";
import sendEmail from "../config/nodemailer.js";
import { HORAIRES, creerCron, estJourOuvre } from "../config/horaires.js";
// Adapter les chemins si vos fichiers sont ailleurs.
import {
    formatDateCourte,
    formatDateLongue,
    formatHeure,
    getBornesJourneeLocale,
    getDebutJournee,
} from "../utils/formatDate.js";

// Create a client to send and receive events
export const inngest = new Inngest({ id: "systeme_gestion_employe" });

// ---------------------------------------------------------------------------
// RÈGLES MÉTIER
// ---------------------------------------------------------------------------

// Clôture automatique : rappel 9 h après l'arrivée, clôture forcée 1 h plus tard.
const DELAI_AVANT_RAPPEL = "9h";
const DELAI_AVANT_CLOTURE = "1h";
const DELAI_RELANCE_CONGE = "24h";

// Valeurs appliquées lors de la clôture forcée (conformes à l'enum du modèle Attendance).
const CLOTURE_AUTO = {
    dureeHeures: 4,
    dayType: "Demi-journée",
    // null = conserve le statut de l'arrivée (un salarié PRESENT reste PRESENT : le statut décrit
    // la ponctualité à l'arrivée). Mettre "RETARD" pour retrouver le comportement d'origine.
    status: null,
};

// À 09:00, envoie à l'admin la liste des salariés sans pointage (nécessite ADMIN_EMAIL).
// Mettre à false pour désactiver cet email.
const NOTIFIER_ADMIN_A_LA_LIMITE = true;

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
 * Fonction partagée par les trois tâches (08:30, 09:00, fin de journée) pour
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
// Clôture automatique du pointage après dépassement du temps légal
// Déclenchée par le controller à l'ARRIVÉE (l'événement s'appelle "employee/check-out").
// ---------------------------------------------------------------------------
const autoCheckOut = inngest.createFunction(
    { id: "auto-check-out", triggers: [{ event: "employee/check-out" }] },

    async ({ event, step }) => {
        const { employeeId, attendanceId } = event.data;

        // Attente de 9 heures après le pointage initial
        await step.sleep("wait-for-9-hours", DELAI_AVANT_RAPPEL);

        // Tout accès base de données / email passe par step.run : sans cela, le code
        // est rejoué après chaque pause et l'email de rappel serait envoyé en double.
        const pointage = await step.run("check-attendance-still-open", async () => {
            const attendance = await Attendance.findById(attendanceId).select("checkIn checkOut").lean();
            if (!attendance || attendance.checkOut || !attendance.checkIn) return null;
            return { checkIn: attendance.checkIn.toISOString() };
        });

        // Le salarié a déjà pointé son départ : rien à faire.
        if (!pointage) return { cloture: false, raison: "Départ déjà enregistré ou pointage introuvable" };

        // Email de rappel envoyé au salarié (1 heure restante avant clôture forcée)
        await step.run("send-departure-reminder", async () => {
            const employee = await Employee.findById(employeeId).select("email firstName department").lean();
            if (!employee?.email) return { envoye: false };

            await sendEmail({
                to: employee.email,
                subject: "Rappel de pointage : Départ",
                body: `<div style="max-width: 600px; font-family: Arial, sans-serif;">
                    <h2>Bonjour ${escapeHtml(employee.firstName)},</h2>
                    <p style="font-size: 16px;">Vous avez effectué votre pointage d'arrivée dans le département <strong>${escapeHtml(employee.department)}</strong> aujourd'hui :</p>
                    <p style="font-size: 18px; font-weight: bold; color: #007bff; margin: 8px 0;">
                        ${formatHeure(pointage.checkIn)}
                    </p>
                    <p style="font-size: 16px;">Pensez à enregistrer votre pointage de départ dans l'heure qui vient.</p>
                    <br/>
                    <p style="font-size: 14px; color: #555;">Cordialement,</p>
                    <p style="font-size: 14px;"><strong>Système de Gestion des Employés</strong></p>
                </div>`,
            });
            return { envoye: true };
        });

        // Attente de la 10ème heure
        await step.sleep("wait-for-the-final-hour", DELAI_AVANT_CLOTURE);

        // Si le salarié n'a toujours pas pointé sa sortie, clôture automatique en demi-journée.
        return step.run("auto-close-attendance", async () => {
            const attendance = await Attendance.findById(attendanceId).select("checkIn checkOut").lean();
            if (!attendance || attendance.checkOut || !attendance.checkIn) return { cloture: false };

            const checkOut = new Date(new Date(attendance.checkIn).getTime() + CLOTURE_AUTO.dureeHeures * 60 * 60 * 1000);

            // Mise à jour atomique : ne s'applique que si le départ n'a pas été pointé entre-temps.
            const updated = await Attendance.findOneAndUpdate(
                { _id: attendanceId, checkOut: null },
                {
                    $set: {
                        checkOut,
                        workingHours: CLOTURE_AUTO.dureeHeures,
                        dayType: CLOTURE_AUTO.dayType,
                        ...(CLOTURE_AUTO.status && { status: CLOTURE_AUTO.status }),
                    },
                },
                { runValidators: true }
            );

            return { cloture: Boolean(updated) };
        });
    }
);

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

            // Date affichée dans le fuseau métier (format français, valeur invalide => "--/--/----").
            const formattedDate = formatDateCourte(leaveApplication.startDate);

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
// 08:30 (lundi au vendredi) : rappel par email aux salariés qui n'ont pas pointé
// ---------------------------------------------------------------------------
const attendanceReminderCron = inngest.createFunction(
    { id: "attendance-reminder-cron", triggers: [{ cron: creerCron(HORAIRES.rappelPointage) }] },

    async ({ step }) => {
        const contexte = await step.run("find-employees-without-attendance", () => trouverSalariesSansPointage());

        if (!contexte.jourOuvre) return { ignore: true, raison: "Jour non ouvré" };

        // Un step par salarié : un échec d'envoi n'entraîne pas le renvoi aux autres.
        await Promise.all(
            contexte.absents
                .filter((emp) => emp.email)
                .map((emp) =>
                    step.run(`send-reminder-${emp._id}`, () =>
                        sendEmail({
                            to: emp.email,
                            subject: "Rappel de présence : Pointage non enregistré",
                            body: `<div style="max-width: 600px; font-family: Arial, sans-serif;">
                                <h2>Bonjour ${escapeHtml(emp.firstName)},</h2>
                                <p style="font-size: 16px;">Nous avons constaté que vous n'avez pas encore enregistré votre présence aujourd'hui.</p>
                                <p style="font-size: 16px;">Merci d'effectuer votre pointage dès que possible ou d'informer votre responsable en cas d'empêchement.</p>
                                <br/>
                                <p style="font-size: 14px; color: #666;">Département : ${escapeHtml(emp.department)}</p>
                                <br/>
                                <p style="font-size: 14px; color: #555;">Cordialement,</p>
                                <p style="font-size: 14px;"><strong>Système de Gestion des Employés</strong></p>
                            </div>`,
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
// 09:00 (lundi au vendredi) : les salariés sans pointage sont considérés comme absents.
// Aucun enregistrement n'est créé ici (c'est le rôle de la tâche de fin de journée) :
// un récapitulatif est envoyé à l'administrateur.
// ---------------------------------------------------------------------------
const absenceRecapCron = inngest.createFunction(
    { id: "absence-recap-cron", triggers: [{ cron: creerCron(HORAIRES.limiteArrivee) }] },

    async ({ step }) => {
        const contexte = await step.run("find-employees-without-attendance", () => trouverSalariesSansPointage());

        if (!contexte.jourOuvre) return { ignore: true, raison: "Jour non ouvré" };

        if (NOTIFIER_ADMIN_A_LA_LIMITE && contexte.absents.length > 0 && process.env.ADMIN_EMAIL) {
            await step.run("send-admin-recap", () => {
                const lignes = contexte.absents
                    .map(
                        (emp) =>
                            `<li>${escapeHtml(emp.firstName)} ${escapeHtml(emp.lastName)} (${escapeHtml(emp.department)})</li>`
                    )
                    .join("");

                return sendEmail({
                    to: process.env.ADMIN_EMAIL,
                    subject: "Récapitulatif : salariés sans pointage à 09h00",
                    body: `<div style="max-width: 600px; font-family: Arial, sans-serif;">
                        <h2>Bonjour Administrateur,</h2>
                        <p style="font-size: 16px;">Au ${escapeHtml(formatDateLongue(contexte.dateJournee, "UTC"))}, les salariés suivants n'ont toujours pas pointé et sont considérés comme absents :</p>
                        <ul style="font-size: 16px;">${lignes}</ul>
                        <br/>
                        <p style="font-size: 14px; color: #555;">Cordialement,</p>
                        <p style="font-size: 14px;"><strong>Système de Gestion des Employés</strong></p>
                    </div>`,
                });
            });
        }

        return {
            totalActive: contexte.totalActive,
            onLeave: contexte.onLeave,
            checkedIn: contexte.checkedIn,
            absentsProvisoires: contexte.absents.length,
        };
    }
);

// ---------------------------------------------------------------------------
// Fin de journée (lundi au vendredi) : création des enregistrements ABSENT
// pour les salariés qui n'ont effectué aucun pointage de la journée.
// ---------------------------------------------------------------------------
const absenceClosingCron = inngest.createFunction(
    { id: "absence-closing-cron", triggers: [{ cron: creerCron(HORAIRES.finJournee) }] },

    async ({ step }) => {
        return step.run("create-absent-records", async () => {
            const contexte = await trouverSalariesSansPointage();

            if (!contexte.jourOuvre) return { ignore: true, raison: "Jour non ouvré" };
            if (contexte.absents.length === 0) return { absents: 0, crees: 0 };

            const date = new Date(contexte.dateJournee);

            // Upsert : ne crée l'enregistrement que s'il n'existe pas déjà pour { employeeId, date }.
            // Idempotent (nouvelle tentative Inngest sans doublon) et sans conflit avec l'index unique
            // si un salarié pointe au même instant. employeeId et date viennent du filtre.
            const resultat = await Attendance.bulkWrite(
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
                            },
                        },
                        upsert: true,
                    },
                })),
                { ordered: false }
            );

            return { absents: contexte.absents.length, crees: resultat.upsertedCount };
        });
    }
);

// Fonctions exportées pour le serveur Inngest
export const functions = [
    autoCheckOut,
    leaveApplicationReminder,
    attendanceReminderCron,
    absenceRecapCron,
    absenceClosingCron,
];