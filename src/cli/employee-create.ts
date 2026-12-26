// Creates the first Employee (an admin) from the command line:
//   npm run employee:create -- <username>
// The password is read twice from the terminal without echo.
import { ConfigError, loadConfig } from "../config.js";
import { openDatabase } from "../db/client.js";
import { bootstrapFirstAdmin, hasEmployees } from "../employees.js";

/** Reads one line from the terminal without showing what is typed. */
function promptHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  return new Promise((resolve, reject) => {
    let input = "";
    const finish = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
      stdout.write("\n");
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n" || char === "\u0004") {
          finish();
          resolve(input);
          return;
        }
        if (char === "\u0003") {
          finish();
          reject(new Error("Cancelled."));
          return;
        }
        if (char === "\u007f" || char === "\b") {
          input = [...input].slice(0, -1).join("");
        } else {
          input += char;
        }
      }
    };
    // Turn echo off before showing the prompt, so no typed character is echoed.
    stdin.setEncoding("utf8");
    stdin.setRawMode(true);
    stdout.write(question);
    stdin.resume();
    stdin.on("data", onData);
  });
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main(): Promise<void> {
  const username = process.argv[2];
  if (username === undefined || process.argv.length > 3) {
    fail("Usage: npm run employee:create -- <username>");
  }
  if (!process.stdin.isTTY) {
    fail("Run this command in a terminal: it reads the password without echo.");
  }

  let config;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      fail(`Invalid configuration: ${error.message}`);
    }
    throw error;
  }

  // Errors below set exitCode and return instead of calling fail():
  // process.exit would skip the finally block that closes the database.
  const db = openDatabase(config.databasePath);
  try {
    // Checked before the prompt, so the owner does not type a password for nothing.
    // bootstrapFirstAdmin checks again inside its transaction.
    if (hasEmployees(db)) {
      console.error("Employees already exist.");
      process.exitCode = 1;
      return;
    }

    const password = await promptHidden("Password: ");
    const repeated = await promptHidden("Repeat password: ");
    if (password !== repeated) {
      console.error("The passwords do not match.");
      process.exitCode = 1;
      return;
    }

    const result = await bootstrapFirstAdmin(db, username, password);
    if (!result.ok) {
      console.error(result.message);
      process.exitCode = 1;
      return;
    }
    const { employee } = result;
    console.log(
      `Created Employee "${employee.username}" (id ${employee.id}) with the role ${employee.role}.`,
    );
  } finally {
    db.$client.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
