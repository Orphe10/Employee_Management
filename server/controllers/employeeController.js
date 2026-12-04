import bcrypt from "bcrypt";
import Employee from "../models/Employee.js";
import User from "../models/User.js";
import { DEPARTMENTS } from "../constants/departments.js";
import { EMAIL_COLLATION, PASSWORD_MIN_LENGTH, SALT_ROUNDS } from "../constants/authConfig.js";
import { formatDateJourneeLongue, formatMontant, normaliserJour } from "../utils/formatDate.js";

// ---------------------------------------------------------------------------
// Valeurs autorisées : lues dans les modèles pour rester synchronisées avec eux.
// ---------------------------------------------------------------------------
const STATUTS_EMPLOI = Employee.schema.path("employmentStatus").enumValues; // ["ACTIVE","INACTIVE"]
const ROLES = User.schema.path("role")?.enumValues ?? []; // vide si le modèle User n'a pas d'enum

// Valeurs par défaut reprises de votre code initial.
// Si "Ingénierie" n'existe pas exactement dans DEPARTMENTS, le département devient obligatoire.
const DEPARTEMENT_PAR_DEFAUT = DEPARTMENTS.includes("Ingénierie") ? "Ingénierie" : null;
const ROLE_PAR_DEFAUT = "EMPLOYEE";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

/** Texte nettoyé : chaîne sans espaces superflus, ou "" si ce n'est pas une chaîne. */
const texte = (valeur) => (typeof valeur === "string" ? valeur.trim() : "");

/** E-mail nettoyé et mis en minuscules (stockage uniforme pour User et Employee). */
const normaliserEmail = (valeur) => texte(valeur).toLowerCase();

/**
 * Vrai si un compte utilise déjà cet e-mail, sans tenir compte de la casse
 * (détecte aussi les anciens comptes enregistrés avec des majuscules).
 */
const emailDejaUtilise = async (email, exclureUserId = null) => {
    const filtre = exclureUserId ? { email, _id: { $ne: exclureUserId } } : { email };
    return Boolean(await User.exists(filtre).collation(EMAIL_COLLATION));
};

/**
 * Montant : absent/vide => 0 (comportement d'origine). Retourne null si la valeur
 * n'est pas un nombre fini positif ou nul (au lieu de la remplacer silencieusement par 0).
 */
const parseMontant = (valeur) => {
    if (valeur === undefined || valeur === null || valeur === "") return 0;
    const nombre = Number(valeur);
    return Number.isFinite(nombre) && nombre >= 0 ? nombre : null;
};

/** Ajoute l'identifiant, l'utilisateur lié et la date d'embauche formatée (champs bruts conservés). */
const enrichirEmploye = (emp) => ({
    ...emp,
    id: emp._id.toString(),
    user: emp.userId ? { email: emp.userId.email, role: emp.userId.role } : null,
    joinDateFormatee: formatDateJourneeLongue(emp.joinDate),
    basicSalaryFormate: formatMontant(emp.basicSalary),
    allowancesFormate: formatMontant(emp.allowances),
    deductionsFormate: formatMontant(emp.deductions),
});

// ---------------------------------------------------------------------------
// Récupérer la liste des employés (non supprimés par défaut)
// GET /api/employees
// Paramètres optionnels : ?department=...   ?includeDeleted=true
// ---------------------------------------------------------------------------
export const getEmployees = async (req, res) => {
    try {
        if (refuserSiNonAdmin(req, res)) return;

        const { department, includeDeleted } = req.query;
        const where = {};

        // Valide aussi le type : bloque ?department[$ne]=... (injection d'opérateur Mongo).
        if (department) {
            if (!DEPARTMENTS.includes(department)) {
                return res.status(400).json({ error: "Département invalide" });
            }
            where.department = department;
        }

        // Conforme au commentaire d'origine : employés non supprimés.
        if (includeDeleted !== "true") where.isDeleted = false;

        const employees = await Employee.find(where)
            .sort({ createdAt: -1 })
            .populate("userId", "email role")
            .lean();

        return res.json(employees.map(enrichirEmploye));
    } catch (error) {
        console.error("Erreur liste employés :", error);
        return res.status(500).json({ error: "Impossible de récupérer la liste des employés" });
    }
};

// ---------------------------------------------------------------------------
// Création d'un salarié (compte utilisateur + fiche employé)
// POST /api/employees
// ---------------------------------------------------------------------------
export const createEmployee = async (req, res) => {
    let user = null; // conservé hors du try pour pouvoir annuler sa création en cas d'échec

    try {
        if (refuserSiNonAdmin(req, res)) return;

        const body = req.body ?? {};
        const firstName = texte(body.firstName);
        const lastName = texte(body.lastName);
        const email = normaliserEmail(body.email);
        const phone = texte(body.phone);
        const position = texte(body.position);
        const password = typeof body.password === "string" ? body.password : "";

        if (!email || !password || !firstName || !lastName) {
            return res.status(400).json({ error: "Champs obligatoires manquants" });
        }

        // Le modèle Employee exige aussi le téléphone et le poste.
        if (!phone || !position) {
            return res.status(400).json({ error: "Le téléphone et le poste sont obligatoires" });
        }

        // Même règle que changePassword : longueur minimale du mot de passe.
        if (password.length < PASSWORD_MIN_LENGTH) {
            return res
                .status(400)
                .json({ error: `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères` });
        }

        if (!EMAIL_REGEX.test(email)) {
            return res.status(400).json({ error: "Adresse e-mail invalide" });
        }

        const role = body.role || ROLE_PAR_DEFAUT;
        if (typeof role !== "string" || (ROLES.length > 0 && !ROLES.includes(role))) {
            return res.status(400).json({ error: "Rôle invalide" });
        }

        const department = body.department || DEPARTEMENT_PAR_DEFAUT;
        if (!department) {
            return res.status(400).json({ error: "Le département est obligatoire" });
        }
        if (!DEPARTMENTS.includes(department)) {
            return res.status(400).json({ error: "Département invalide" });
        }

        // Date d'embauche : jour calendaire du fuseau métier (00:00 UTC), invalide => 400.
        const joinDate = normaliserJour(body.joinDate);
        if (!joinDate) {
            return res.status(400).json({ error: "Date d'embauche invalide (format attendu : AAAA-MM-JJ)" });
        }

        const basicSalary = parseMontant(body.basicSalary);
        const allowances = parseMontant(body.allowances);
        const deductions = parseMontant(body.deductions);
        if (basicSalary === null || allowances === null || deductions === null) {
            return res.status(400).json({ error: "Les montants doivent être des nombres positifs ou nuls" });
        }

        if (await emailDejaUtilise(email)) {
            return res.status(400).json({ error: "Cette adresse e-mail existe déjà" });
        }

        const hashed = await bcrypt.hash(password, SALT_ROUNDS);
        user = await User.create({ email, password: hashed, role });

        const employee = await Employee.create({
            userId: user._id,
            firstName,
            lastName,
            email,
            phone,
            position,
            department,
            basicSalary,
            allowances,
            deductions,
            joinDate,
            bio: texte(body.bio),
        });

        return res.status(201).json({ success: true, employee });
    } catch (error) {
        // Évite un compte utilisateur orphelin si la fiche employé n'a pas pu être créée.
        if (user) {
            try {
                await User.findByIdAndDelete(user._id);
            } catch (rollbackError) {
                console.error("Échec de l'annulation du compte utilisateur :", rollbackError);
            }
        }

        if (error.code === 11000) {
            return res.status(400).json({ error: "Cette adresse e-mail existe déjà" });
        }
        if (error.name === "ValidationError") {
            // Indique les champs en cause pour que le formulaire puisse afficher un message utile.
            const champs = Object.keys(error.errors ?? {}).join(", ");
            return res.status(400).json({ error: `Données de l'employé invalides${champs ? ` (${champs})` : ""}` });
        }
        console.error("Erreur création employé :", error);
        return res.status(500).json({ error: "Échec de la création de l'employé" });
    }
};

// ---------------------------------------------------------------------------
// Mise à jour d'un salarié
// PUT /api/employees/:id
// ---------------------------------------------------------------------------
export const updateEmployee = async (req, res) => {
    try {
        if (refuserSiNonAdmin(req, res)) return;

        const { id } = req.params;
        if (!estIdValide(id)) {
            return res.status(400).json({ error: "Identifiant d'employé invalide" });
        }

        const body = req.body ?? {};

        const employee = await Employee.findById(id).select("userId isDeleted");
        if (!employee) return res.status(404).json({ error: "Employé introuvable" });

        // --- Validation de TOUS les champs avant la moindre écriture ---
        const employeeUpdate = {};
        const userUpdate = {};

        const firstName = texte(body.firstName);
        if (firstName) employeeUpdate.firstName = firstName;

        const lastName = texte(body.lastName);
        if (lastName) employeeUpdate.lastName = lastName;

        const email = normaliserEmail(body.email);
        if (email) {
            if (!EMAIL_REGEX.test(email)) return res.status(400).json({ error: "Adresse e-mail invalide" });
            if (await emailDejaUtilise(email, employee.userId)) {
                return res.status(400).json({ error: "Cette adresse e-mail existe déjà" });
            }
            employeeUpdate.email = email;
            userUpdate.email = email; // l'e-mail doit rester identique côté User et Employee
        }

        // Le modèle exige un téléphone et un poste non vides.
        if (body.phone !== undefined) {
            const phone = texte(body.phone);
            if (!phone) return res.status(400).json({ error: "Le téléphone ne peut pas être vide" });
            employeeUpdate.phone = phone;
        }
        if (body.position !== undefined) {
            const position = texte(body.position);
            if (!position) return res.status(400).json({ error: "Le poste ne peut pas être vide" });
            employeeUpdate.position = position;
        }

        if (body.department) {
            if (!DEPARTMENTS.includes(body.department)) return res.status(400).json({ error: "Département invalide" });
            employeeUpdate.department = body.department;
        }

        for (const champ of ["basicSalary", "allowances", "deductions"]) {
            if (body[champ] !== undefined) {
                const montant = parseMontant(body[champ]);
                if (montant === null) {
                    return res.status(400).json({ error: "Les montants doivent être des nombres positifs ou nuls" });
                }
                employeeUpdate[champ] = montant;
            }
        }

        if (body.employmentStatus) {
            if (!STATUTS_EMPLOI.includes(body.employmentStatus)) {
                return res.status(400).json({ error: "Statut d'emploi invalide" });
            }
            // Un salarié supprimé ne peut pas repasser ACTIVE (état incohérent : ACTIVE + supprimé).
            if (employee.isDeleted && body.employmentStatus === "ACTIVE") {
                return res.status(409).json({ error: "Employé supprimé : réactivation impossible" });
            }
            employeeUpdate.employmentStatus = body.employmentStatus;
        }

        if (body.joinDate) {
            const joinDate = normaliserJour(body.joinDate);
            if (!joinDate) {
                return res.status(400).json({ error: "Date d'embauche invalide (format attendu : AAAA-MM-JJ)" });
            }
            employeeUpdate.joinDate = joinDate;
        }

        if (body.bio !== undefined) {
            if (typeof body.bio !== "string") return res.status(400).json({ error: "Biographie invalide" });
            employeeUpdate.bio = body.bio.trim();
        }

        if (body.role) {
            if (typeof body.role !== "string" || (ROLES.length > 0 && !ROLES.includes(body.role))) {
                return res.status(400).json({ error: "Rôle invalide" });
            }
            userUpdate.role = body.role;
        }

        if (body.password) {
            if (typeof body.password !== "string") return res.status(400).json({ error: "Mot de passe invalide" });
            if (body.password.length < PASSWORD_MIN_LENGTH) {
                return res
                    .status(400)
                    .json({ error: `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères` });
            }
            userUpdate.password = await bcrypt.hash(body.password, SALT_ROUNDS);
        }

        // --- Écritures : le compte User d'abord (contrainte d'unicité de l'e-mail), puis la fiche ---
        if (employee.userId && Object.keys(userUpdate).length > 0) {
            await User.findByIdAndUpdate(employee.userId, userUpdate, { runValidators: true });
        }

        if (Object.keys(employeeUpdate).length > 0) {
            await Employee.findByIdAndUpdate(id, employeeUpdate, { runValidators: true });
        }

        return res.json({ success: true });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ error: "Cette adresse e-mail existe déjà" });
        }
        if (error.name === "ValidationError") {
            return res.status(400).json({ error: "Données de l'employé invalides" });
        }
        console.error("Erreur mise à jour employé :", error);
        return res.status(500).json({ error: "Échec de la mise à jour des informations sur l'employé" });
    }
};

// ---------------------------------------------------------------------------
// Suppression (logique) d'un salarié : isDeleted = true, employmentStatus = INACTIVE
// DELETE /api/employees/:id
// ---------------------------------------------------------------------------
export const deleteEmployee = async (req, res) => {
    try {
        if (refuserSiNonAdmin(req, res)) return;

        const { id } = req.params;
        if (!estIdValide(id)) {
            return res.status(400).json({ error: "Identifiant d'employé invalide" });
        }

        // Garde-fou : un administrateur ne peut pas supprimer son propre compte.
        const cible = await Employee.findById(id).select("userId").lean();
        if (cible?.userId && String(cible.userId) === String(req.session.userId)) {
            return res.status(400).json({ error: "Vous ne pouvez pas supprimer votre propre compte" });
        }

        const employee = await Employee.findByIdAndUpdate(
            id,
            { $set: { isDeleted: true, employmentStatus: "INACTIVE" } },
            { new: true, runValidators: true }
        ).select("_id userId");

        if (!employee) return res.status(404).json({ error: "Employé introuvable" });

        // Supprime aussi le compte de connexion : l'adresse e-mail redevient disponible
        // (sinon « Cette adresse e-mail existe déjà » à la recréation) et l'ancien jeton
        // du salarié cesse de fonctionner. La fiche (isDeleted) est conservée pour l'historique
        // des présences, congés et bulletins.
        if (employee.userId) {
            await User.findByIdAndDelete(employee.userId);
        }

        // Correction : la clé était "succes" (faute de frappe) alors que les autres réponses utilisent "success".
        return res.json({ success: true });
    } catch (error) {
        console.error("Erreur suppression employé :", error);
        return res.status(500).json({ error: "Échec de la suppression de l'employé" });
    }
};