# Security audit checklist

Status pada build Docker lokal:

| Control | Status | Evidence |
|---|---|---|
| Database not published externally | Pass | Compose publishes PostgreSQL only to `127.0.0.1:${DB_PORT}` |
| API not published by combined Compose | Pass | API has no host port |
| Least-privilege container users | Pass | Go and Next.js runtime containers use non-root users |
| Parameterized database access | Pass | pgx positional parameters used |
| Password hashing | Pass | PBKDF2-SHA256, 100.000 iterations, random salt |
| Session cookies | Pass | HttpOnly, Secure, SameSite=Lax; session token stored as SHA-256 |
| Login lockout | Pass | Five failures and 15-minute lock behavior |
| Project/role authorization | Pass | Session middleware and project-scoped queries |
| Upload limits/signature checks | Pass | Module limits/signature checks present |
| Secrets outside source | Pass | `.env` ignored; examples contain placeholders |
| API image vulnerability scan | Pass (Trivy) | API image: 0 critical/high findings for OS and Go binaries |
| Frontend image vulnerability scan | Pass (Trivy) | Frontend image: 0 critical/high OS and Node package findings in latest local rescan |
| Structured/migration backup procedure | Documented | Migration and deployment runbooks |
| TLS termination | Local limitation | Required reverse proxy/TLS for production |
| External penetration test | External prerequisite | Not claimed until independent test |

## Residual production gates

Do not expose to untrusted networks until TLS, DNS, backup/restore, centralized logging, secret rotation, vulnerability scanning, rate limiting, CSP compatibility, and independent penetration testing are completed. Local HTTP is intended for trusted workstation use only.
