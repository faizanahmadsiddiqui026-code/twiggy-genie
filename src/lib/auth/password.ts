import bcrypt from "bcryptjs";

const BCRYPT_COST = 12;

// Precomputed valid bcrypt hash used to equalize response timing when an email is absent
const DUMMY_BCRYPT_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKxGhu6D6W6vG/xG6nP6v7hI3jY2t9R8c9Y7m";

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPassword(
  password: string,
  passwordHash: string | null | undefined,
): Promise<boolean> {
  if (!passwordHash) {
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    return false;
  }
  return bcrypt.compare(password, passwordHash);
}
