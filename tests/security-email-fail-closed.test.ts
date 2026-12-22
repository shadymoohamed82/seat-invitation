/**
 * Email journey is BLOCKED on Shady's domain/sender decision
 * (free sender + domain/SPF/DKIM). Until that decision lands the
 * platform must fail closed honestly: no mail transport, no
 * "email sent / check your email" copy, no fake sending anywhere,
 * and guests/door never meet an email step. This guard pins that
 * state so a future slice cannot quietly fake a sender; when the
 * real journey ships, this test is replaced by its proof tests
 * in the same package.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("email journey fails closed until domain/sender decision", () => {
  it("no mail transport dependency is installed", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    const deps = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
    } as Record<string, string>;
    const mailDeps = Object.keys(deps).filter((d) =>
      /nodemailer|resend|sendgrid|postmark|mailgun|smtp|ses/i.test(d),
    );
    expect(mailDeps).toEqual([]);
  });

  it("no source claims an email was sent or asks anyone to check email", () => {
    const offenders: string[] = [];
    const claim =
      /email (has been |was )?sent|sent you an email|check your email|verification email|verify your email/i;
    for (const file of walk(join(ROOT, "src"))) {
      if (claim.test(readFileSync(file, "utf8"))) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it("no source opens an SMTP/mail transport", () => {
    const offenders: string[] = [];
    const transport =
      /createTransport|sendMail\s*\(|smtp\.|SMTP_HOST|EMAIL_FROM|MAIL_FROM/;
    for (const file of walk(join(ROOT, "src"))) {
      if (transport.test(readFileSync(file, "utf8"))) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });
});
