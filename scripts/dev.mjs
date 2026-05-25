import { spawn } from "node:child_process";

const children = [
  {
    name: "frontend",
    color: "\u001b[36m",
    command: process.platform === "win32" ? "npm.cmd" : "npm",
    args: ["run", "dev:frontend"],
  },
  {
    name: "backend",
    color: "\u001b[33m",
    command: process.platform === "win32" ? "npm.cmd" : "npm",
    args: ["run", "dev:backend"],
  },
  {
    name: "article-hub",
    color: "\u001b[35m",
    command: process.platform === "win32" ? "npm.cmd" : "npm",
    args: ["run", "dev"],
    cwd: "article-source-hub",
  },
];

const runningChildren = children.map((child) => {
  const subprocess = spawn(child.command, child.args, {
    cwd: child.cwd ?? process.cwd(),
    env: process.env,
    shell: process.platform === "win32",
    stdio: ["inherit", "pipe", "pipe"],
  });

  subprocess.stdout.on("data", (chunk) => {
    process.stdout.write(`${child.color}[${child.name}]\u001b[0m ${chunk}`);
  });

  subprocess.stderr.on("data", (chunk) => {
    process.stderr.write(`${child.color}[${child.name}]\u001b[0m ${chunk}`);
  });

  subprocess.on("exit", (code) => {
    if (code !== 0) {
      shutdown(code ?? 1);
    }
  });

  return subprocess;
});

let exiting = false;

function shutdown(code = 0) {
  if (exiting) {
    return;
  }

  exiting = true;

  for (const child of runningChildren) {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  }

  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
