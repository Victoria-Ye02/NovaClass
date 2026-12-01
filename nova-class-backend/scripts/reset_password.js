// Sets a new password for one account. Run it yourself in a terminal; the password is typed hidden and never printed.
//   node scripts/reset_password.js <email or ID>
// The login form accepts the email or the ID, so the account is found the same way login finds it.
const bcrypt = require("bcrypt");
const readline = require("readline");

const MIN_LENGTH = 8;
const normalize = value => String(value ?? "").trim().toLowerCase();

async function findAccount(pool, identifier) {
  const id = normalize(identifier);
  const column = id.includes("@") ? "email" : "username";
  const [rows] = await pool.query(`SELECT id, name, email, role FROM users WHERE ${column} = ? LIMIT 1`, [id]);
  return rows[0] || null;
}

async function resetPassword(pool, userId, password) {
  if (typeof password !== "string" || password.length < MIN_LENGTH) {
    throw new Error(`The password needs at least ${MIN_LENGTH} characters.`);
  }
  const hashed = await bcrypt.hash(password, 10);   // same cost as sign-up
  const [result] = await pool.query("UPDATE users SET password = ? WHERE id = ?", [hashed, userId]);
  return result.affectedRows === 1;
}

// Reads one line from the terminal without echoing what is typed.
function askHidden(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = text => { if (text.startsWith(question)) process.stdout.write(question); };
    rl.question(question, answer => { rl.close(); process.stdout.write("\n"); resolve(answer); });
  });
}

async function main() {
  const identifier = process.argv[2];
  if (!identifier) {
    console.log("Usage: node scripts/reset_password.js <email or ID>");
    return 1;
  }
  if (!process.stdin.isTTY) {
    console.log("Run this in a terminal so the password can be typed hidden.");
    return 1;
  }
  const pool = require("../config/db");
  try {
    const user = await findAccount(pool, identifier);
    if (!user) {
      console.log("No account with that email or ID.");
      return 1;
    }
    console.log(`Account: ${user.name} <${user.email}> (${user.role})`);
    const first = await askHidden(`New password (at least ${MIN_LENGTH} characters): `);
    const second = await askHidden("Type it again: ");
    if (first !== second) {
      console.log("The two passwords differ. Nothing changed.");
      return 1;
    }
    await resetPassword(pool, user.id, first);
    console.log("Password changed. Sign in with the new password.");
    return 0;
  } catch (err) {
    console.log(err.message);
    return 1;
  } finally {
    await pool.end();
  }
}

if (require.main === module) main().then(code => process.exit(code));

module.exports = { findAccount, resetPassword, MIN_LENGTH };
