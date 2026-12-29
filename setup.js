import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
const key = () => randomBytes(48).toString("hex");
if (existsSync(".env")) console.log(".env allaqachon bor");
else writeFileSync(".env", `JWT_SECRET=${key()}\nCSRF_SECRET=${key()}\nORIGIN=http://localhost:3000\n`, { mode: 0o600 });
