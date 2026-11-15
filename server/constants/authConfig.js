// Paramètres d'authentification partagés par le controller d'authentification,
// le controller des employés, le middleware et le seed : une seule source de vérité.
// ---------------------------------------------------------------------------

// Longueur minimale d'un mot de passe (règle de changePassword, désormais appliquée partout).
export const PASSWORD_MIN_LENGTH = 8;

// Coût du hachage bcrypt.
export const SALT_ROUNDS = 10;

// Paramètres du jeton JWT. La clé secrète (JWT_SECRET) reste UNIQUEMENT dans le fichier .env.
export const JWT_EXPIRATION = "7d";
export const JWT_ALGORITHM = "HS256";

// Comparaison d'e-mails insensible à la casse (Ada@x.com = ada@x.com), y compris pour les
// comptes existants enregistrés avec des majuscules. Les nouveaux e-mails sont stockés en minuscules.
export const EMAIL_COLLATION = { locale: "en", strength: 2 };